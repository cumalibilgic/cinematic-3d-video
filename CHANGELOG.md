# Changelog

All notable changes to this project are listed here. Versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

### Added
- The repository is now a Claude Code plugin marketplace (`.claude-plugin/marketplace.json`): install with
  `/plugin install cinematic-3d-video --marketplace cumalibilgic/cinematic-3d-video`. The `git clone` install still
  works unchanged.

### Changed
- The README opens with badges, a one-line pitch and example prompts to paste (#26).

## [0.3.1] - 2026-11-29

Faster renders, fewer tokens per use, and better contributor docs.

### Changed
- `--workers` now starts its extra Chrome instances together and closes all browsers at once; a 4-worker render
  finished 20-40% sooner in our tests, with visually identical frames (#21).
- PNG frames (`--stills`, `--png`, `--alpha`) are captured with `optimizeForSpeed`: capture is up to about twice as fast
  with the same pixels; still PNGs written by `--stills` are about 1.6x larger on disk (#19).
- `SKILL.md` is about 18% shorter: multi-scene, audio and transparent-video notes moved to `references/formats.md`, and
  the tool check is just `--doctor` (#24).
- The skill now reviews stills as one `--sheet` contact sheet instead of several full-size PNGs, which costs far fewer
  tokens (#22).
- CI runs on push only for `main` and version tags, so a pull request branch is no longer tested twice (#18).

### Added
- `CONTRIBUTING.md` with setup, test and pull request guidelines (#16).
- `clamp`, `remap` and `smoothstep` documented in `references/contract.md` (#14), and a "Command-line errors" section
  in `references/troubleshooting.md` (#17).

### Fixed
- `README.tr.md` now matches `README.md` (macOS install, zip note, requirements, page contract) (#15).

## [0.3.0] - 2026-11-29

Four contributions from @Ohualtex: new math helpers, a more robust CLI and dev server.

### Added
- `clamp`, `remap` and `smoothstep` in the starter's `lib/math.js`; `clamp01` now builds on `clamp` (#10, thanks
  @Ohualtex).
- The `--serve` server sends more MIME types (`.webp`, `.bin`, `.wav`, `.ogg`, `.m4a`, `.mp4`, `.webm`, `.exr`),
  supports HTTP Range requests (206/416) and Content-Length, and answers 404 for directories (#12, thanks @Ohualtex).
- Unknown flags are rejected with a "did you mean" suggestion (#13, thanks @Ohualtex).

### Fixed
- Ctrl+C (SIGINT) and SIGTERM now stop ffmpeg, close the browser sessions and server, and remove the temporary
  `.work` folder; exit codes are 130 and 143 (#11, thanks @Ohualtex).
- An invalid `CHROME_PATH` is reported as an error instead of being ignored, and `--doctor` shows it (#13, thanks
  @Ohualtex).

## [0.2.0] - 2026-11-29

Three new features contributed by @Ohualtex.

### Added
- `--check` verifies a scene without rendering: WebGL, `window.__ready`, `window.seek(t)` at the start and middle of the
  timeline, and no page errors or failed loads; it exits non-zero with the list of errors otherwise (#7, thanks
  @Ohualtex).
- `--size` presets: `720p`, `1080p` (the default), `4k`, `vertical`, `reels` and `shorts` (all 1080x1920), `square`,
  or `WxH`; `--width`/`--height` still override them (#8, thanks @Ohualtex).
- `examples/audio-reactive`: a scene that pulses with the `--audio` track through `audio(t)` and still animates without
  one (#9, thanks @Ohualtex).

## [0.1.1] - 2026-11-29

Six fixes and one feature contributed by @Ohualtex.

### Added
- Transparent renders from the starter: `createStage({ alpha: true })`, or `--alpha --query alpha` on the starter,
  drops the background, floor and fog; bloom is off in alpha mode because it would make the background opaque (#5,
  thanks @Ohualtex).

### Changed
- Numeric and enum flags are validated with clear errors, and `--flag=value` works as well as `--flag value`.
  `--blur` and `--workers` no longer accept decimal values (they used to be rounded) (#3, thanks @Ohualtex).

### Fixed
- `seg()` with a zero or negative duration, `keys()` with one keyframe or duplicate times, and `keys()` returning the
  caller's own arrays at the ends (#1, thanks @Ohualtex).
- Remote cache entries are written atomically, so parallel workers no longer corrupt the cache (#2, thanks @Ohualtex).
- The motion-blur loop stops as soon as ffmpeg exits, and `--serve` reports an invalid or busy port clearly (#4,
  thanks @Ohualtex).
- The stage updates the camera, renderer and composer when the window is resized (#6, thanks @Ohualtex).

## [0.1.0] - 2026-11-28

First tagged release.

### Added
- `scripts/render.mjs`: deterministic frame-by-frame renderer (headless Chrome/Edge over DevTools + ffmpeg, no npm
  dependencies) with stills, contact sheets (`--sheet`), live preview (`--serve`), supersampling (`--scale`),
  motion blur (`--blur`, `--shutter`), transparent WebM/ProRes (`--alpha`), parallel workers (`--workers`),
  soundtrack muxing with a loudness envelope for music-reactive scenes (`--audio`), an on-disk cache for remote files
  and a toolchain check (`--doctor`).
- `templates/starter/`: Three.js starter scene (glossy hero, rings, particles, bloom, camera path, HTML title) and
  `lib/` helpers (stage, easing, keyframes, seeded random, audio).
- Three.js r170 vendored in `templates/starter/vendor/three`, so scenes render without internet.
- `examples/`: logo and title reveal, product turntable and camera fly-through, with preview GIFs in the READMEs.
- `templates/blender/render_blender.py`: headless Blender/Cycles template (GPU through OptiX/CUDA/HIP/Metal/oneAPI when
  available), tested on Blender 5.3.
- `scripts/selftest.mjs` end-to-end tests (including an offline render of the starter and the examples) and a GitHub
  Actions workflow that runs them and renders the starter's stills.
- `SKILL.md`, `references/` (page contract, cinematography, troubleshooting, Blender) and English/Turkish READMEs.

### Changed
- The starter's look was tuned by eye on real renders: lower exposure and reflections, a higher bloom threshold, a
  satin floor, round particles, a camera that stays outside the rings, and an HDR clamp before the bloom that stops
  single-pixel highlights from blooming into squares.

### Fixed
- A missing ffmpeg made a video render hang; it now stops with a clear message.
- `--audio` hung with ffmpeg 9.1 on some mono tracks (its AAC encoder never finished); the soundtrack is now muxed as stereo.
- `--serve` keeps the preview server running instead of exiting.
- The Blender template no longer uses `use_nodes` on Blender 5 (deprecated, removed in 6.0) and enables only the
  devices of the chosen GPU backend.

[Unreleased]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.3.1...HEAD
[0.3.1]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/cumalibilgic/cinematic-3d-video/releases/tag/v0.1.0
