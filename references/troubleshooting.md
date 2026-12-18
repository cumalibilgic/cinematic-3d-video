# Troubleshooting

## The renderer says the scene "never set window.__ready" or "stopped with an error before it set window.__ready"
The second message comes after about three seconds and names the error: a script threw or did not load, and nothing is loading any more.
Look at the lines printed above that message: page exceptions, `[load failed]` lines and 404s explain it almost every time.
- `[load failed] https://cdn.jsdelivr.net/...`: the machine is offline or blocks the CDN. Use the vendored copy (below).
- A module `import` that cannot be resolved: the import map in `index.html` is missing a `three/addons/` entry or has a typo,
  or the addon is not in `vendor/three` (404 on `vendor/three/examples/jsm/...`; see below).
- An error thrown inside your scene code before `installTimeline(...)` ran: fix it; the page never reaches the end of the script.
- A `GLTFLoader`/texture request that 404s: the file is outside the served folder. Put assets next to `index.html` (or pass `--root`).

## Offline / vendored Three.js
Nothing to do for the starter: Three.js r170 lives in `templates/starter/vendor/three` and the import map points there,
so a copied scene folder is self-contained (`render.mjs` serves the scene's folder). Only the addons the starter uses or
these references mention are included (post-processing, BokehPass, RoomEnvironment, GLTFLoader, RGBELoader). For another
one, copy it from the same version into `vendor/three/examples/jsm/`, or map that single file to the CDN in the import
map; `vendor/three/README.md` shows both.

Other remote files (fonts, models, CDN addons) are cached in `~/.cache/cinematic-3d-video` the first time the renderer
sees them and served from disk afterwards (`--cache-dir` moves it, `--no-cache` disables it), so only the first render
that uses them needs internet.

## Text looks different on another machine (`WARN  Fonts`)
`--check` prints `WARN  Fonts: "Segoe UI" is not on this machine, so "..." is drawn in "..."` (renders print it as a
`Note:`) when Chrome draws a text in another font than the first one its `font-family` list asks for. System fonts
differ between Windows, macOS and Linux, and Linux often substitutes a look-alike without saying so. Use the fonts that
ship with the starter (`Inter`, `JetBrains Mono`; link `fonts/fonts.css`) or add your font's `.woff2` with an
`@font-face` rule next to the scene. Text drawn on a canvas is not checked: `await fontsReady()` before drawing it.

## Black, empty or flickering frames
- Missing `preserveDrawingBuffer: true` on the WebGL renderer (the starter sets it).
- `seek()` is asynchronous. It must draw before it returns.
- The first frame is black: `installTimeline` calls `seek(0)` once; custom scenes must do the same before `__ready = true`.
- Lights/shadows flicker between frames: something depends on previous state or on `Math.random()`/real time.

## QA warnings (`--qa`)
`--qa` works with `--stills` and with a video render. It prints one line per problem and writes the details to
`<out>.qa.json` (for stills `<out folder>.qa.json`). Lines start with `QA  WARN`, `QA  OK` (checks that passed) or `QA  NOTE`
(worth knowing, not a fault). With `--sheet`, the stills that have a warning are framed in red on `sheet.png` and
labelled with the checks (`QA: contrast, text`), so the sheet shows where to look. It only warns: the exit code stays 0 unless `--qa-strict` is given. It adds under a
second to a render: the picture checks read a 320 px grey copy of the finished file, and the text check runs in the
same call that draws each frame.

| Warning | What it means | Fix |
|---|---|---|
| `blank ... every frame is black` / `a flat colour` / `fully transparent` | Nothing was drawn | Look at the page log above; check `seek(t)` draws (see "Black, empty or flickering frames") and that the camera looks at the hero |
| `blank ... the video starts/ends with ... frames` | More than 1 s of black or too dark frames at the start or end | Shorten the fade (0.5-0.8 s), or start the motion earlier |
| `blank ... black frames at A-B s` | A black or too dark stretch longer than 0.5 s in the middle | Shorten the dip to black, or light the scene in that stretch |
| `too dark` | The brightest pixel stays below about 15% grey: the frame reads as black on most screens | Raise `toneMappingExposure`, the key light or the environment; lift the background a little |
| `blown-out ... up to N% of the frame is near white` | Over 20% of the frame is nearly white (from `--qa-white`, default 0.98) for longer than 0.2 s; a shorter white flash is a note | Lower `toneMappingExposure` (0.7-0.9) or the bloom strength; keep bright backgrounds below pure white (#eef0f3, not #fff) |
| `static ... nothing moves at A-B s` | More than 1 s without any change | Keep a slow drift going: camera creep, particles, a light sweep (`references/cinematography.md`) |
| `flicker ... jump in brightness and straight back` | The whole frame or a quarter of it gets brighter or darker for one frame, then the same picture returns (a bright object rushing past the camera does not count) | Something depends on real time, `Math.random()` or the previous frame, or a light or material toggles for one frame |
| `loop ... the loop jumps` (`--qa-loop`) | Played on repeat, the step from the last frame back to the first is over 3x the steps around it | Make every motion a whole number of cycles over the duration: `Math.sin(TAU * t / D)`, rotation `TAU * k * t / D` (see "Seamless loops" in `references/cinematography.md`) |
| `loop ... the loop hitches` (`--qa-loop`) | The last frame is the same picture as the first, so it shows twice in a row (only judged where the frames around the seam clearly move) | The scene comes back to its start one frame early: use `t / D` with `D = window.__duration`, not `t / (D - 1 / fps)` |
| `text "..." is cut off at the right edge` | Visible HTML text runs past the frame | Smaller font (in `vh`), shorter text, or `white-space: normal` with a max width |
| `text "..." is partly hidden ...: "..." is in front of it` | For at least 0.5 s an object between the camera and a 3D text or panel covers 8% or more of it | Move the object behind the text, end it before the text, or bring the text forward; set `mesh.name` so the warning names it |
| `window.__qaText() threw ...` | The page's own text hook failed, so that text was not checked | Fix the error; with `trackText()`, pass the scene camera |
| `contrast ... text "..." is hard to read against what is behind it` | While fully shown, the text has less than 4.5:1 contrast (WCAG) with what is behind it, or 3:1 when large (24 px, or 18.5 px bold, at 1080p); 80% of the area behind it must reach that | Darken or blur the area behind the text (a gradient scrim, a darker floor), change the text colour, or add a dark `text-shadow` (alpha 0.5 or more counts) |
| `text "..." is inside the bottom 15% safe margin` | Text is closer to the edge than the safe area: 5% on every side, and for vertical video 10% at the top and 15% at the bottom, where social apps put their buttons and captions | Move it inwards (for vertical video, bottom at least `16vh`) |

For the contrast check the frame is drawn again every half second while a text is shown, with all HTML text made
transparent, so it measures
what is really behind each text; 3D text registered with `trackText` is left out of that frame too, and its colour is
measured from the frame (light and tone mapping change it), so it is checked the same way, as is gradient text
(`background-clip: text`), whose colour is the middle of its gradient as drawn; fades in and out are skipped, and with `--alpha` it is not run (the background is
not known yet). It adds a second or two to a render. Text that is fainter than 30% opacity, entirely off screen, waiting outside its mask (less than a quarter of it inside an
`overflow: hidden` parent), or out of place for less than 0.25 s (a title sliding in) is not reported. HTML text is found on its own. Text drawn in WebGL or on a canvas is only checked when the page reports
it: in the starter call `trackText(mesh, 'TITLE', camera)` once per text object (it checks the box around each mesh
in it, or each cube of an InstancedMesh, as drawn; instances scaled to zero count as hidden, see
`examples/3d-title`; a Group counts as faded out when all of its meshes are). For a surface with text on it (a UI panel with a canvas
texture, a screen, a sign) call `trackText(panel, 'request log', camera, { panel: true })`: only objects in front of it are
reported, not its contrast or the frame edges. Glows and smoke (transparent with a texture or a shader), glass, points, sprites and
1 px lines in front of text are not seen by that check, so look at the stills for those. Other pages can define `window.__qaText()` (see
`references/contract.md`).

A warning for an effect you want (a strobe, a held end card, a white flash) is turned into a note with
`--qa-allow`: `--qa-allow flicker@2-3,static@6-8` (a check, and optionally the seconds it may happen in; without
seconds, anywhere). Only warnings that lie wholly inside the given seconds are turned into notes, so others still show. A single still, though, is always checked. `QA  NOTE  blank` lines say the first or last frames are black or
dark for up to 1 s, which is normal for a fade in or out. `metrics` in the JSON file shows how close the clean
checks came to their limits.

## Very slow rendering
- The log line `WebGL renderer: ... SwiftShader` means software rendering (no GPU access). That is 10-50x slower. On a
  normal desktop with a GPU it should show your graphics card (`ANGLE (NVIDIA ... RTX ...)`). If it does not, update the
  GPU driver, close other Chrome headless instances, or try `--gl gpu` to see the real error instead of silently falling back.
- `Screenshots took about N ms each; restarting Chrome with --disable-gpu-compositing`: the screenshot was the slow
  step, not the scene (1-2 frames per second whatever the size), so the renderer moved the page compositor to the CPU;
  WebGL stays on the GPU. On a Windows laptop with AMD graphics that took each capture from about 600 ms to 40-65 ms
  (8-12x faster renders). On an NVIDIA machine CPU compositing made renders 1.5x (1080p) to 2x (4K) slower, so it is
  only used where the test screenshots are slow (250 ms or more on average). If a render still seems slower, compare
  1-2 s with `--compositing gpu` and `--compositing cpu`, which skip the test and keep one compositor.
- Render times of the examples on that AMD laptop (Windows 11, Ryzen 5 7535HS with Radeon 680M graphics, 16 GB,
  Chrome 159, on mains power), at 1920x1080 and 30 fps with the default settings, two runs each. `auto` switched to
  CPU compositing in every run (test screenshots 400-920 ms). *Total* is the whole command; *frames* is the
  renderer's own `Done (N s)`, which leaves out starting Chrome, loading the scene and, here, the screenshot test and
  the restart (together 6-12 s):

  | example | length | AMD total | AMD frames | NVIDIA total | NVIDIA frames |
  |---|---|---|---|---|---|
  | `title-reveal` | 5 s, 150 frames | 19 s | 11 s | 9 s | 7-8 s |
  | `product-turntable` | 5 s, 150 frames | 21 s | 12 s | 10-11 s | 8-9 s |
  | `fly-through` | 5 s, 150 frames | 21 s | 13 s | 10-22 s | 8-18 s |
  | `audio-reactive` (no `--audio`) | 5 s, 150 frames | 22-24 s | 12 s | 10-19 s | 8-15 s |
  | `3d-title` | 6 s, 180 frames | 31 s | 19-20 s | 11-22 s | 9-18 s |
  | `data-bars` | 7 s, 210 frames | 24-25 s | 16 s | 12-21 s | 10-17 s |
  | `vertical-social` | 7 s, 210 frames | 21-25 s | 15 s | 12-20 s | 11-16 s |
  | `kinetic-type` | 9 s, 270 frames | 27-28 s | 19-20 s | 15-24 s | 13-21 s |

  `vertical-social` at its own size (`--size vertical`, 1080x1920) took 23 s, 15 s of it frames. With
  `--compositing gpu` (no switch) `title-reveal` took 190 s and `3d-title` 169 s, 10x and 5.5x the `auto` totals.
  The NVIDIA columns are from a laptop with an RTX 4070 Laptop GPU and an Intel Core i7-14700HX (16 GB, Windows 11,
  Chrome 159, on mains power), with the same command, five runs each; `auto` kept the GPU compositor in every run.
  Their ranges are wide because the same render took either about 9 s or about 18 s (`3d-title`), in runs back to
  back. The GPU stayed cool (43 C) and mostly in a low power state (P5/P8, about 450 MHz), so the cause looks like
  power management, not heat. Compare renders on one machine in a row, and repeat a slow one before changing settings.
- `--workers auto` renders different parts of the video in parallel Chrome instances and picks how many (1-4) from
  the CPU count, the number of frames and free memory; the log line `--workers auto: N (...)` says why. On a
  28-thread machine 4 workers rendered the starter 2.1x faster on a GPU and 1.7x faster on software WebGL (at
  640x360); more than 4 was slower again, and with 4 CPU threads 2 workers were best. Each worker is a Chrome using about 1 GB at 1080p (2 GB
  with `--scale 2`). Give a number (`--workers 2`) to override it.
- Lower the cost per frame: `--scale 1` while iterating, shadow `mapSize` 1024, fewer particles, and `bloom: null` in
  `createStage()` if the shot does not need the glow (the starter has no setting for the bloom resolution).
- `--crf 18 --preset veryfast` is the default; slower presets cost minutes for tiny gains. For small files raise `--crf` (23-28).
- Time budget: `frames x seconds-per-frame`. Measure with `--stills` or a 2-second `--start/--end` range first.

## Odd sizes and formats
- `--width` and `--height` must be even (H.264 `yuv420p`).
- 4K: `--width 3840 --height 2160` works if the GPU has the memory; first test a still at that size.
- Vertical: `--width 1080 --height 1920`. Make the scene respond to aspect ratio (`camera.aspect = w/h` is set from `innerWidth/innerHeight`; widen the FOV or pull the camera back for portrait).
- Transparent video: `--alpha --out clip.webm` (VP9) or `clip.mov` (ProRes 4444). The page itself must be transparent:
  `createStage({ alpha: true })` (or passing `--query alpha` to the starter) enables WebGL alpha, clears to transparent,
  omits `scene.background`, sets `html, body { background: transparent }`, and skips `UnrealBloomPass` (which writes
  opaque alpha). For custom Three.js stages, configure `new WebGLRenderer({ alpha: true })`, no `scene.background`, and
  `html, body { background: transparent }` without bloom.
- Viewports shorter than about 160 px make headless Chrome stop answering screenshot requests. The renderer refuses
  `--height` below 160 (and a screenshot that takes over 60 s aborts with a message instead of hanging).

## Command-line errors
- `Unknown option --foo (did you mean --bar?)`: the renderer rejects flags it does not know instead of ignoring them.
  Use the suggested spelling, or check `node scripts/render.mjs --help`.
- `CHROME_PATH does not exist: ...`: the variable points to a missing file and is used instead of auto-detection.
  Fix the path or unset it; `node scripts/render.mjs --doctor` shows which browser it finds (or the same error).
- `Chrome did not start within 60 s`: the computer is very busy, or something (often antivirus software) holds Chrome
  back. Close other heavy programs and run it again; `C3V_CHROME_TIMEOUT_MS=120000` allows two minutes.
- `Chrome started but did not answer within 60 s`: Chrome hung right after it started. The renderer replaces it once by itself
  and stops only when the second one hangs too. The same advice and the same variable apply.
- `the scene reported N error(s) during the render`: the page threw outside `seek()` (a timer, promise or `requestAnimationFrame`
  callback), called `console.error`, or failed a load. The video or stills are written, but the exit code is 1 because
  they may be wrong. Fix the errors listed, or pass `--allow-errors` if they are harmless.
- `contact sheet: drawtext failed, writing it without time labels`: the ffmpeg build has no `drawtext` (check
  `--doctor`) or no font was found. The sheet is still written; install a full FFmpeg build to get the labels.
- `--start Ns is at or past the end of the scene`: the range starts after `window.__duration`. Pick an earlier `--start`,
  or pass `--end`/`--duration` to render past the scene's own length. `--end` must be after `--start`; with both
  `--end` and `--duration`, `--end` wins and a warning says so.
- Ctrl+C (SIGINT) or SIGTERM stops Chrome and ffmpeg and deletes the temporary `<out>.work` folder; the exit code is
  130 for Ctrl+C and 143 for SIGTERM. `--out` is only written when a render finishes, so just run it again.

## Platform notes
- **Windows:** Chrome and Edge are found automatically. Use PowerShell or CMD with backslashes
  (`node scripts\render.mjs templates\starter\index.html --out video.mp4`). Install tools with
  `winget install OpenJS.NodeJS.LTS` and `winget install Gyan.FFmpeg`, then open a new terminal.
- **macOS:** `brew install node ffmpeg`; Chrome is found under `/Applications`.
  Homebrew's `ffmpeg` has no `drawtext`, so `--sheet` has no time labels; everything else works. For the labels, run
  `brew install ffmpeg-full` and put `$(brew --prefix ffmpeg-full)/bin` first on PATH.
- **Linux/containers:** install `google-chrome` or `chromium`; running as root adds `--no-sandbox` automatically. Without a
  GPU the renderer falls back to SwiftShader (works, slowly).
- Set `CHROME_PATH` to use a specific browser binary.

## ffmpeg
- `ffmpeg not found on PATH`: run the install command in the message, then open a new terminal and restart Claude Code.
- Output plays but is huge: raise `--crf`. Output looks soft: lower `--crf` (16-18) and use `--scale 2`.
- Colours look shifted in a player compared with the browser preview: every video output (MP4, and WebM/MOV with
  `--alpha`) is converted with the BT.709 matrix and tagged BT.709 (`ffprobe` shows `color_space=bt709`). If you re-encode it yourself, keep
  `-colorspace bt709 -color_primaries bt709 -color_trc bt709` so players do not guess.
- The MP4 will not play on a phone: the pipeline already uses `yuv420p` and `+faststart`; check the file with `ffprobe` and re-render only if the size/fps differ from what you asked for.
