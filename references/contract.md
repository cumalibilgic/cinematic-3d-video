# The page contract

`scripts/render.mjs` can render **any** web page that follows this contract. The starter uses Three.js, but plain
WebGL, Canvas 2D, SVG, GSAP/anime.js timelines, regl or Babylon work the same way (`templates/smoke-test.html` is a
dependency-free WebGL example).

| Name | Required | Meaning |
|---|---|---|
| `window.seek(t)` | yes | Draw the frame for time `t` (seconds, float) **synchronously**, then return. |
| `window.__ready = true` | yes | Set once everything is loaded and `seek(0)` would show a complete frame. |
| `window.__duration` | no | Length in seconds. Without it pass `--duration`. |
| `window.__audio` | injected | With `--audio`: `{ rate, rms, low, mid, high }`, 60 samples/s, each 0..1, available before your scripts run. Read it from `seek(t)` (see `audio(t)` in `lib/math.js`). |
| `window.__qaText()` | no | Only read by `--qa`: returns `[{ text, x0, y0, x1, y1 }]` in CSS pixels for text the page draws itself (3D or canvas text), checked like HTML text. Optional per box: `id` (tells boxes with the same text apart, the same in every frame; otherwise their order counts), `covered` (share 0..1 hidden by objects in front), `coveredBy` (their name), `panel: true` (check only that), `color` (any CSS colour; otherwise measured from the frame), `size` (font size in px; otherwise the box height). The starter's `trackText(mesh, label, camera)` defines it. |
| `window.__qaHideText(hidden)` | no | Only read by `--qa`, for the contrast check of the text `__qaText()` reports: while `true`, frames drawn by `seek(t)` leave that text out. Without it, that text is not checked for contrast. `trackText` defines it. |
| `--query "a&b=1"` | option | Appended to the page URL, so a page can switch behaviour (for example `alpha`) via `location.search`. |
| `?live` in the URL | convention | Play as a real-time loop in a normal browser tab (`render.mjs scene.html --serve` prints the link, and one to a preview with pause, frame steps and reload on save, which needs only `seek`, `__duration` and `__ready`). Neither has sound or `window.__audio`, so `audio(t)` gives zeros there. |

## What the renderer does

1. Serves the scene's folder on a local HTTP port (so ES modules, `fetch` and model/texture loading work; `file://` would not).
2. Opens the page in headless Chrome at `width x height` with `deviceScaleFactor = --scale`.
3. Waits for `window.__ready === true`.
4. For each frame `i`: `seek(start + i/fps)`, waits one animation frame so the compositor has the new pixels,
   captures a JPEG (q92, or PNG with `--png`/`--alpha`) and writes it to ffmpeg's stdin. With `--blur N` it captures
   N sub-frames around the frame time (so `seek` may be called with times slightly before `start`, or beyond the
   end; hold values outside your timeline, as `seg()` and `keys()` do) and ffmpeg averages them. With `--workers N`
   different blocks of frames go to different Chrome instances and the parts are joined without re-encoding.
5. ffmpeg encodes H.264 (`yuv420p` converted and tagged as BT.709, `+faststart`) into a temporary `<out>.work/` folder
   (one part per worker, then joined and muxed with the audio). The result is moved to `--out` only when every step
   succeeded and the folder is removed, so a stopped render never leaves a file that looks finished.

## Writing `seek(t)` correctly

- Pure function of `t`: the same `t` always gives the same image. Derive positions, rotations, opacity, light
  intensity and camera from `t` with helpers like `seg()` and `keys()` (`templates/starter/lib/math.js`).
  The same file has three smaller helpers:
  - `clamp(x, min, max)` limits `x` to the range (bounds given in either order work).
  - `remap(x, inMin, inMax, outMin, outMax)` maps `x` linearly from one range to another, clamped to the target range;
    if `inMin === inMax` it returns `outMin`.
  - `smoothstep(edge0, edge1, x)` is 0 at `edge0`, 1 at `edge1` and eases smoothly (Hermite) in between, clamped
    outside; with equal edges it steps from 0 to 1 at `edge0`.
- Canvas/WebGL contexts need `preserveDrawingBuffer: true`; the screenshot is taken after `seek` returns, and without
  it some drivers present an empty buffer.
- Render with `devicePixelRatio` (e.g. `renderer.setPixelRatio(devicePixelRatio)`); `--scale 2` relies on it for supersampling.
- Size the canvas from `innerWidth/innerHeight`, not hard-coded numbers, so any `--width/--height` works.
- Anything asynchronous (GLTFLoader, TextureLoader, fonts) must finish before `__ready = true`:
  ```js
  const gltf = await new GLTFLoader().loadAsync('./models/hero.glb');
  await fontsReady();            // from lib/stage.js; outside the starter: await document.fonts.ready
  window.__ready = true;
  ```
  `installTimeline()` waits for `fontsReady()` itself before it sets `__ready`. A browser fetches a web font only when
  visible text needs it, so a canvas drawn once at start-up (a texture for a 3D title) must `await fontsReady()` first.
- `--check` asks Chrome which font it really drew each text with and prints `WARN  Fonts: ...` when that is not the
  first font in its `font-family` list (a system font this machine lacks, or one Linux replaced with a look-alike);
  renders print the same as `Note:` lines. Generic families (`sans-serif`) are not checked.
- Physics or particle simulations that depend on the previous frame are not allowed. Either express them in closed
  form of `t`, or precompute the whole simulation into an array before `__ready` and index it by `t`.
- CSS animations and `setTimeout` do not follow the virtual clock. Drive DOM styles from `update(t)`.

## Debugging

`render.mjs` prints page exceptions, `console.error`, failed loads (e.g. an unreachable CDN) and 404s. Use `--verbose`
for `console.log` too. If any of these happen during a render, the output is still written but the command exits
non-zero with the list of errors; pass `--allow-errors` to accept the result anyway. If the scene never becomes ready you get an error pointing back to this contract; when a script threw and nothing is loading any more, it comes after about three seconds instead of the whole `--timeout`.
Add `?live` and open the served URL in a real browser to use the dev tools.
