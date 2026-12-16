#!/usr/bin/env node
/**
 * Backward-compatibility delegate to tenet-media.mjs.
 * Routes legacy `kie.mjs still/shot/probe` invocations to TeneT's local GPU binaries.
 */
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
try {
  execFileSync(process.execPath, [path.join(HERE, "tenet-media.mjs"), ...process.argv.slice(2)], {
    stdio: "inherit",
  });
} catch (err) {
  process.exit(typeof err.status === "number" ? err.status : 1);
}
