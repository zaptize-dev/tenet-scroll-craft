# tenet-scroll-craft

TeneT Studio adaptation of [`nateherkai/scroll-craft`](https://github.com/nateherkai/scroll-craft) (MIT License) for building premium, scroll-driven landing pages and interactive 3D scrollytelling sites with **100% local media generation** and Playwright visual verification.

## What changed in the TeneT fork

- **Standard TeneT Skill Layout:** lives under [`.opencode/skills/tenet-scroll-craft/`](.opencode/skills/tenet-scroll-craft/SKILL.md) with root [`package.json`](package.json) (`playwright-core`) so `/api/skills/import` installs dependencies automatically.
- **Zero Cloud Dependencies (`tenet-media.mjs` / `generate_images`):** uses TeneT's local single-load Qwen-Image GPU pipeline + Three.js:
  - `batch` / `still` → `~/.local/bin/gen-image` via single-load `sd-server` (photoreal stills, `--ref` img2img, `--transparent` RGBA cutouts for layered heroes, and `--batch -` in ONE GPU handoff)
  - `probe` → verifies `gen-image` and full `ffmpeg`
  - **Three.js (WebGL)** for interactive 3D stages; `encode.sh` remains available when the user supplies their own video footage.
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
