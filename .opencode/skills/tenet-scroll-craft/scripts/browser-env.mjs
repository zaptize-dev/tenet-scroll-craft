/**
 * Shared Playwright + Chromium resolution for tenet-scroll-craft.
 *
 * Resolves `playwright-core` from the build directory first, then walks up from
 * the skill directory so a project folder never fails simply because it has no
 * local node_modules. Discovers installed Chrome/Chromium or cached Playwright
 * Chromium binaries (sorted newest revision first).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

function findPlaywrightFromPackage(startDir) {
  let dir = path.resolve(startDir);
  for (let i = 0; i < 6; i++) {
    const pkg = path.join(dir, "package.json");
    if (fs.existsSync(pkg)) {
      try {
        const mod = createRequire(pkg)("playwright-core");
        if (mod?.chromium) return mod;
      } catch {
        // Keep walking up until we find a package tree that provides playwright-core.
      }
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

export function loadPlaywrightChromium(cwd = process.cwd()) {
  const fromCwd = findPlaywrightFromPackage(cwd);
  if (fromCwd) return { chromium: fromCwd.chromium, from: "cwd" };

  const fromSkill = findPlaywrightFromPackage(HERE);
  if (fromSkill) return { chromium: fromSkill.chromium, from: "skill" };

  return { chromium: null, from: null };
}

function findPlaywrightCachedChromes() {
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    path.join(os.homedir(), ".cache", "ms-playwright"),
    path.join(os.homedir(), "AppData", "Local", "ms-playwright"),
  ].filter((r) => r && fs.existsSync(r));

  const hits = [];
  for (const root of roots) {
    let entries = [];
    try {
      entries = fs.readdirSync(root);
    } catch {
      continue;
    }
    const chromiumDirs = entries
      .filter((name) => /^chromium-\d+/i.test(name))
      .sort((a, b) => {
        const na = parseInt(a.replace(/\D+/g, ""), 10) || 0;
        const nb = parseInt(b.replace(/\D+/g, ""), 10) || 0;
        return nb - na;
      });
    for (const dir of chromiumDirs) {
      hits.push(
        path.join(root, dir, "chrome-linux64", "chrome"),
        path.join(root, dir, "chrome-linux", "chrome"),
        path.join(root, dir, "chrome-win64", "chrome.exe"),
        path.join(root, dir, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
      );
    }
  }
  return hits;
}

export function findChromeBinary() {
  const candidates = [
    process.env.SCROLLCRAFT_CHROME,
    // Windows
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
    // macOS
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    // Linux system browsers
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
    // Pre-installed Playwright Chromium caches (used on headless Linux servers)
    ...findPlaywrightCachedChromes(),
  ];

  return candidates.find((p) => p && fs.existsSync(p)) || null;
}
