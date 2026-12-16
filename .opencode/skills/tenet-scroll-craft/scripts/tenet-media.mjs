#!/usr/bin/env node
/**
 * tenet-scroll-craft local asset generator (TeneT GPU pipeline — images only).
 *
 * Uses `~/.local/bin/gen-image` (Qwen-Image-2.1-Turbo via single-load sd-server):
 *   - still "<prompt>" <out.png> [--ar 16:9] [--width W --height H] [--ref a.png ...] [--transparent]
 *   - batch <jobs.jsonl | ->
 *   - probe
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const AR_DIMENSIONS = {
  "16:9": [1344, 768],
  "9:16": [768, 1344],
  "3:4":  [896, 1152],
  "4:3":  [1152, 896],
  "1:1":  [1024, 1024],
};

function resolveLocalBin(name) {
  const candidates = [
    path.join(os.homedir(), ".local", "bin", name),
    `/usr/local/bin/${name}`,
    `/usr/bin/${name}`,
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  try {
    const out = execFileSync("which", [name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (out && fs.existsSync(out)) return out;
  } catch {
    // Not on PATH
  }
  return null;
}

function findFullFfmpeg() {
  const candidates = [
    process.env.SCROLLCRAFT_FFMPEG,
    "/usr/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    "/opt/homebrew/bin/ffmpeg",
    "ffmpeg",
  ].filter(Boolean);

  for (const c of candidates) {
    try {
      const out = execFileSync(c, ["-hide_banner", "-filters"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      const count = out.split("\n").length;
      if (count > 200) return { bin: c, filters: count };
    } catch {
      // Try next candidate
    }
  }
  return { bin: null, filters: 0 };
}

function flag(argv, name, dflt = null) {
  const i = argv.indexOf(name);
  return i > -1 && argv[i + 1] !== undefined ? argv[i + 1] : dflt;
}

function flags(argv, name) {
  const out = [];
  argv.forEach((a, i) => {
    if (a === name && argv[i + 1] !== undefined) out.push(argv[i + 1]);
  });
  return out;
}

function snap32(value) {
  const n = Math.max(256, Math.round(Number(value)));
  return Math.round(n / 32) * 32;
}

function resolveDimensions({ ar = "16:9", width, height }) {
  if (width !== undefined && height !== undefined) {
    const w = snap32(width);
    const h = snap32(height);
    if (w !== Number(width) || h !== Number(height)) {
      console.error(`Note: dimensions snapped to multiples of 32: ${w}x${h}`);
    }
    return [w, h];
  }
  const dims = AR_DIMENSIONS[ar];
  if (!dims) {
    throw new Error(`Unsupported --ar "${ar}". Supported: ${Object.keys(AR_DIMENSIONS).join(", ")} (or pass --width/--height multiples of 32).`);
  }
  return dims;
}

function runSyncForeground(bin, args, opts = {}) {
  const res = spawnSync(bin, args, {
    stdio: opts.input !== undefined ? ["pipe", "inherit", "inherit"] : "inherit",
    input: opts.input,
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`${path.basename(bin)} exited with status ${res.status}`);
  }
}

const [cmd, ...rest] = process.argv.slice(2);

try {
  if (cmd === "probe") {
    const genImage = resolveLocalBin("gen-image");
    const ff = findFullFfmpeg();

    console.log("tenet-media probe:");
    console.log(`  gen-image : ${genImage || "MISSING"}`);
    console.log(`  ffmpeg    : ${ff.bin ? `${ff.bin} (${ff.filters} filters)` : "MISSING full build (>200 filters)"}`);

    if (!genImage || !ff.bin) {
      process.exit(1);
    }
  } else if (cmd === "still") {
    const [prompt, out] = rest;
    if (!prompt || !out) {
      throw new Error('usage: tenet-media.mjs still "<prompt>" <out.png> [--ar 16:9] [--width W --height H] [--ref a.png] [--transparent]');
    }
    const genImage = resolveLocalBin("gen-image");
    if (!genImage) throw new Error("gen-image binary not found (expected ~/.local/bin/gen-image)");

    const [width, height] = resolveDimensions({
      ar: flag(rest, "--ar", "16:9"),
      width: flag(rest, "--width"),
      height: flag(rest, "--height"),
    });
    const refs = flags(rest, "--ref").map((r) => path.resolve(r));
    for (const r of refs) {
      if (!fs.existsSync(r)) throw new Error(`reference image not found: ${r}`);
    }

    const outAbs = path.resolve(out);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });

    const args = [
      "--prompt", prompt,
      "--out", outAbs,
      "--size", `${width}x${height}`,
    ];
    for (const r of refs) args.push("--ref", r);
    if (rest.includes("--transparent")) args.push("--transparent");
    const steps = flag(rest, "--steps");
    if (steps) args.push("--steps", String(steps));

    runSyncForeground(genImage, args);
    console.log(outAbs);
  } else if (cmd === "batch") {
    const [src] = rest;
    if (!src) throw new Error("usage: tenet-media.mjs batch <jobs.json|jobs.jsonl | ->");
    const genImage = resolveLocalBin("gen-image");
    if (!genImage) throw new Error("gen-image binary not found (expected ~/.local/bin/gen-image)");

    const raw = src === "-" ? fs.readFileSync(0, "utf8") : fs.readFileSync(path.resolve(src), "utf8");
    const trimmedRaw = raw.trim();
    const rawItems = trimmedRaw.startsWith("[")
      ? JSON.parse(trimmedRaw)
      : trimmedRaw.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));

    if (!Array.isArray(rawItems) || !rawItems.length) {
      throw new Error("batch input contains no jobs");
    }

    const normalizedItems = rawItems.map((job, idx) => {
      if (!job || !job.prompt || !job.out) {
        throw new Error(`job[${idx}] requires "prompt" and "out"`);
      }
      const [width, height] = resolveDimensions({
        ar: job.ar || "16:9",
        width: job.width,
        height: job.height,
      });
      const outAbs = path.resolve(job.out);
      fs.mkdirSync(path.dirname(outAbs), { recursive: true });

      const normalized = {
        prompt: job.prompt,
        out: outAbs,
        size: job.size || `${width}x${height}`,
      };
      if (job.transparent) normalized.transparent = true;
      if (job.steps) normalized.steps = Number(job.steps);
      if (job.seed !== undefined) normalized.seed = Number(job.seed);
      const refList = Array.isArray(job.refs) ? job.refs : (job.ref ? [job.ref] : []);
      if (refList.length) normalized.refs = refList.map((r) => path.resolve(r));
      return normalized;
    });

    runSyncForeground(genImage, ["--batch", "-"], { input: JSON.stringify(normalizedItems) });
  } else if (cmd === "shot") {
    console.error("ERROR: GPU video generation (gen-video / shot) has been removed from TeneT. Use batch photographic stills + --transparent layered heroes or Three.js WebGL scenes (or user-provided video files).");
    process.exit(1);
  } else {
    console.error(`tenet-scroll-craft local asset generator (images batch + probe)

  node tenet-media.mjs probe
  node tenet-media.mjs still "<prompt>" <out.png> [--ar 16:9] [--ref ref.png] [--transparent]
  node tenet-media.mjs batch <jobs.json|jobs.jsonl | ->
`);
    process.exit(1);
  }
} catch (err) {
  console.error("ERROR:", err.message);
  process.exit(1);
}
