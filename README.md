# tenet-scroll-craft

TeneT Studio adaptation of [`nateherkai/scroll-craft`](https://github.com/nateherkai/scroll-craft) (MIT License) for building premium, scroll-driven landing pages and interactive 3D scrollytelling sites with **100% local media generation** and Playwright visual verification.

## What changed in the TeneT fork

- **Standard TeneT Skill Layout:** lives under [`.opencode/skills/tenet-scroll-craft/`](.opencode/skills/tenet-scroll-craft/SKILL.md) with root [`package.json`](package.json) (`playwright-core`) so `/api/skills/import` installs dependencies automatically.
- **Zero Cloud Dependencies (`tenet-media.mjs`):** replaces `kie.ai` with TeneT's local GPU pipeline:
  - `still` / `batch` → `~/.local/bin/gen-image` (photoreal stills, `--ref` img2img, `--transparent` RGBA cutouts for layered heroes, and `--batch -` sequential GPU execution)
  - `shot` → `~/.local/bin/gen-video` (`2..30s` first-frame camera shots with `--audio none` by default)
  - `probe` → verifies `gen-image`, `gen-video`, optional `sand3d-3d` (CPU GLB/CAD 3D), and full `ffmpeg`
  - `scripts/kie.mjs` stays as a thin backward-compatible wrapper delegating to `tenet-media.mjs`.
- **Auto-Detected Playwright & Chromium (`browser-env.mjs`):** resolves `playwright-core` from the build directory or skill package root, and finds both system browsers and `~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome`.
- **TeneT Project Isolation & 3D Serving:** `workspace.mjs` anchors builds to `<cwd>/scrollcraft` instead of walking up unrelated `.git` ancestors, and `serve.mjs` serves `.glb` and `.gltf` MIME types alongside `.mp4`, `.webp`, and `.avif`.

## Quick Verification

```bash
npm install
node .opencode/skills/tenet-scroll-craft/scripts/doctor.mjs
node .opencode/skills/tenet-scroll-craft/scripts/tenet-media.mjs probe
```

## Upstream Craft & Credits

Adapted from [nateherkai/scroll-craft](https://github.com/nateherkai/scroll-craft), preserving the original scroll engine (`engine/scrollcraft.js`, `engine/scrollcraft.css`), dense-GOP scrubber encoding (`scripts/encode.sh`), all 8 page grammars, feeling-curve discipline, fingerprint gate, and `shoot.mjs` contrast/dead-scroll/frozen-clip verification harness.

## License

MIT — see [LICENSE](LICENSE).
