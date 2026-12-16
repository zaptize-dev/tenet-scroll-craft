#!/usr/bin/env node
/**
 * tenet-scroll-craft local asset generator (TeneT GPU pipeline).
 *
 * Replaces remote cloud generation with local TeneT Studio binaries:
 *   - ~/.local/bin/gen-image  (stills, img2img via --ref, RGBA cutouts via --transparent, --batch -)
 *   - ~/.local/bin/gen-video  (camera shots from head frame, 2..30s)
 *   - ~/.local/bin/sand3d-3d  (checked by probe for CPU/headless GLB/CAD geometry)
 *
 * COMMANDS
 *   still "<prompt>" <out.png> [--ar 16:9] [--width W --height H] [--ref a.png ...] [--transparent] [--steps N]
 *   batch <jobs.jsonl | ->
 *   shot  "<prompt>" <head.png> <out.mp4> [--tail b.png] [--dur 5] [--size 1280x736] [--audio none|generate]
 *   probe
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
    const genVideo = resolveLocalBin("gen-video");
    const sand3d = resolveLocalBin("sand3d-3d");
    const ff = findFullFfmpeg();

    console.log("tenet-media probe:");
    console.log(`  gen-image : ${genImage || "MISSING"}`);
    console.log(`  gen-video : ${genVideo || "MISSING"}`);
    console.log(`  sand3d-3d : ${sand3d || "not installed (optional for CAD/GLB 3D)"}`);
    console.log(`  ffmpeg    : ${ff.bin ? `${ff.bin} (${ff.filters} filters)` : "MISSING full build (>200 filters)"}`);

    if (!genImage || !genVideo || !ff.bin) {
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
      "--width", String(width),
      "--height", String(height),
    ];
    for (const r of refs) args.push("--ref", r);
    if (rest.includes("--transparent")) args.push("--transparent");
    const steps = flag(rest, "--steps");
    if (steps) args.push("--steps", String(steps));

    runSyncForeground(genImage, args);
    console.log(outAbs);
  } else if (cmd === "batch") {
    const [src] = rest;
    if (!src) throw new Error("usage: tenet-media.mjs batch <jobs.jsonl | ->");
    const genImage = resolveLocalBin("gen-image");
    if (!genImage) throw new Error("gen-image binary not found (expected ~/.local/bin/gen-image)");

    const raw = src === "-" ? fs.readFileSync(0, "utf8") : fs.readFileSync(path.resolve(src), "utf8");
    const normalizedLines = [];
    for (const [idx, line] of raw.split(/\r?\n/).entries()) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let job;
      try {
        job = JSON.parse(trimmed);
      } catch (e) {
        throw new Error(`invalid JSONL on line ${idx + 1}: ${e.message}`);
      }
      if (!job.prompt || !job.out) {
        throw new Error(`job on line ${idx + 1} requires "prompt" and "out"`);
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
        width,
        height,
      };
      if (job.transparent) normalized.transparent = true;
      if (job.steps) normalized.steps = Number(job.steps);
      const refList = Array.isArray(job.refs) ? job.refs : (job.ref ? [job.ref] : []);
      if (refList.length === 1) normalized.ref = path.resolve(refList[0]);
      else if (refList.length > 1) normalized.ref = refList.map((r) => path.resolve(r));
      normalizedLines.push(JSON.stringify(normalized));
    }
    if (!normalizedLines.length) throw new Error("batch input contains no jobs");

    runSyncForeground(genImage, ["--batch", "-"], { input: `${normalizedLines.join("\n")}\n` });
  } else if (cmd === "shot") {
    const [prompt, head, out] = rest;
    if (!prompt || !head || !out) {
      throw new Error('usage: tenet-media.mjs shot "<prompt>" <head.png> <out.mp4> [--tail b.png] [--dur 5] [--size 1280x736] [--audio none]');
    }
    const genVideo = resolveLocalBin("gen-video");
    if (!genVideo) throw new Error("gen-video binary not found (expected ~/.local/bin/gen-video)");

    const headAbs = path.resolve(head);
    if (!fs.existsSync(headAbs)) throw new Error(`first frame not found: ${headAbs}`);

    const tail = flag(rest, "--tail");
    let tailAbs = null;
    if (tail) {
      tailAbs = path.resolve(tail);
      if (!fs.existsSync(tailAbs)) throw new Error(`tail frame not found: ${tailAbs}`);
    }

    const durRaw = Number(flag(rest, "--dur", "5"));
    const seconds = Number.isFinite(durRaw) ? Math.max(2, Math.min(30, Math.round(durRaw))) : 5;
    const size = flag(rest, "--size", flag(rest, "--ar") === "9:16" ? "736x1280" : "1280x736");
    const audio = flag(rest, "--audio", "none");

    const outAbs = path.resolve(out);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });

    const args = [
      "--prompt", prompt,
      "--first-frame", headAbs,
      "--seconds", String(seconds),
      "--size", size,
      "--audio", audio,
      "--out", outAbs,
    ];
    if (tailAbs) args.push("--ref", tailAbs);

    runSyncForeground(genVideo, args);
    console.log(outAbs);
  } else {
    console.error(`tenet-scroll-craft local asset generator

  node tenet-media.mjs probe
  node tenet-media.mjs still "<prompt>" <out.png> [--ar 16:9] [--ref ref.png] [--transparent]
  node tenet-media.mjs batch <jobs.jsonl | ->
  node tenet-media.mjs shot  "<prompt>" <head.png> <out.mp4> [--tail tail.png] [--dur 5] [--size 1280x736] [--audio none]
`);
    process.exit(1);
  }
} catch (err) {
  console.error("ERROR:", err.message);
  process.exit(1);
}
