# Guide

Claude runs all of this for you. This page is for rendering by hand, or for changing a scene yourself.
[Türkçe](guide.tr.md) · [Back to the README](../README.md)

- [Quick start](#quick-start)
- [Options](#options)
- [Render the examples](#render-the-examples)
- [Captions](#captions)
- [Make a video from Blender frames](#make-a-video-from-blender-frames)
- [Use your own page](#use-your-own-page)
- [Offline use and fonts](#offline-use-and-fonts)
- [What is in the repository](#what-is-in-the-repository)
- [Known limits](#known-limits)

## Quick start

One command makes a five-second video with your name in it, without installing the skill. It needs Node.js, ffmpeg, Chrome or Edge,
and git, and writes `hello.mp4` to the current folder:

```bash
npx --allow-git=root github:cumalibilgic/cinematic-3d-video --hello "Ada"
```

npm 12 downloads from GitHub only with `--allow-git=root` (without it: `EALLOWGIT`). The option counts for this one command, and older
versions ignore it. If PowerShell says that running scripts is disabled, type `npx.cmd` instead of `npx`.

In a copy of the repository the same is `node scripts/render.mjs --hello "Ada"`. Add `--size vertical` for a phone, or `--out ada.mp4`
for another name. If a tool is missing, `--doctor` prints the command that installs it.

You can also start a scene of your own this way, from a [ready-made look](#render-the-examples). It prints the commands that preview
and render the scene:

```bash
npx --allow-git=root github:cumalibilgic/cinematic-3d-video --init my-video --look dark-studio
```

The printed commands point into npx's download cache, which npm may clear. To run them later, put the npx part in front of the
scene instead, for example `npx --allow-git=root github:cumalibilgic/cinematic-3d-video my-video/index.html --serve`.

To work with a copy of the repository instead, run these in its folder:

```bash
# 1. check that Node, ffmpeg and Chrome are there
node scripts/render.mjs --doctor

# 2. render 2 seconds of a test scene
node scripts/render.mjs templates/smoke-test.html --out smoke.mp4 --duration 2 --width 640 --height 360

# 3. make a folder with the starter scene and look at a few frames
node scripts/render.mjs --init my-video
node scripts/render.mjs my-video/index.html --stills 0,3,5.6,7.5 --out my-video/stills

# 4. render the full video
node scripts/render.mjs my-video/index.html --out my-video/video.mp4 --scale 2
```

The log says which WebGL renderer was used, so you can see whether the GPU is doing the work.

## Options

Add these to `node scripts/render.mjs my-video/index.html`. `--help` lists all of them.

### Look before you render

| Option | What it does |
|---|---|
| `--serve` | Opens a preview address for your browser: play, pause, go through the frames, show the safe area. It reloads when you save the scene. It has no sound, and a scene that moves with the music does not react there ([see below](#check-a-music-scene)). Give it the `--size` and `--fps` of the video. `--port 8080` picks the port, `--port 0` a free one |
| `--check` | Checks the scene (WebGL, page errors, failed loads, missing fonts) without rendering |
| `--stills 0,2,4,6 --out stills` | Renders only these seconds, as PNG |
| `--sheet` | With `--stills`: also puts them in one image |

### Size and quality

| Option | What it does |
|---|---|
| `--size vertical` | `720p`, `1080p` (default), `1440p`, `4k`, `vertical` / `reels` / `shorts` / `story` / `tiktok` (1080x1920), `portrait` (1080x1350), `square`, `ultrawide` (2560x1080), or `WxH`. `--width` and `--height` override it |
| `--scale 2` | Renders at twice the size and scales down, for smoother edges |
| `--blur 8 --shutter 0.5` | Motion blur: 8 sub-frames per frame, shutter open for half a frame |

### Sound

| Option | What it does |
|---|---|
| `--audio track.mp3` | Adds a soundtrack. The scene can read its loudness with `audio(t)` |
| `--audio-start 30` | Starts the track at its 30th second, for example at the chorus |
| `--audio-fade 1.5` | Fades the music out over the last 1.5 s instead of cutting it off (`--sfx` sounds keep their level; without music they fade) |
| `--sfx cues.json` | Adds sound effects at scene times: `[{ "file": "hit.wav", "at": 2.5 }]`. Without files, use the built-in sounds: `{ "sound": "whoosh", "at": 1 }`, also `riser`, `hit`, `click`, `pop`, `ping`, `boom`, `glitch`, `chime` and `drone` (`--list-sounds` prints them) |
| `--loudnorm` | Sets the loudness to -14 LUFS, the level of most video platforms |

#### Check a music scene

The `--serve` preview does not read the music, so `audio(t)` gives zeros there and the scene moves as if it were silent. To see
it react, add `--audio` to stills or to a short piece of the video:

```bash
# two frames: pick a time on a beat of your track and one between beats
node scripts/render.mjs scene.html --audio track.mp3 --stills 1,1.25 --sheet --out stills
# seconds 8 to 12 with sound, small and quick (360x640 for a vertical video)
node scripts/render.mjs scene.html --audio track.mp3 --start 8 --end 12 --width 640 --height 360 --out check.mp4
```

Give both the same `--audio-start` as the final video, so the frames follow the same part of the track. The strength of the
pulse is scaled to the loudest moment up to the last still or the end of the clip, so judge the timing here; to see the
strength as in the final video, add a still near the end of the video.

### Output

| Option | What it does |
|---|---|
| `--out video.mp4` | `.mp4`, `.mov` or `.webm` |
| `--out logo.webm --alpha --query alpha` | Transparent background (WebM VP9, or `.mov` for ProRes 4444) |
| `--out frames/frame_%05d.png` | Numbered PNG frames for After Effects, Premiere or DaVinci |
| `--poster 4` | Also writes the frame at 4 s as `video.poster.png`, for a cover image |
| `--gif` | Also writes `video.gif`, a small looping preview |
| `--share 10` | Also writes `video.share.mp4`, a copy of at most 10 MB for chats and mail. A long video gets a smaller picture |

[`references/formats.md`](../references/formats.md) has more on sound, transparency and other formats.

### Automatic checks

| Option | What it does |
|---|---|
| `--qa` | Warns about black, too dark or blown-out frames, frozen or flickering stretches, and text that is cut off, covered or hard to read. Writes `video.mp4.qa.json`. With `--sheet`, frames with a warning get a red border |
| `--qa-strict` | Exits with code 1 when there is a warning |
| `--qa-allow flicker@2-3` | Accepts an effect the scene means to have |
| `--qa-loop` | Checks that a loop has no visible seam |

### Speed

| Option | What it does |
|---|---|
| `--workers 4` | Four Chrome instances render parts of the video at once. `auto` picks 1-4 for your computer |
| `--compositing gpu` | Where Chrome puts the page together; WebGL stays on the GPU. The default, `auto`, switches to the CPU when screenshots are slow. The CPU was 8-12x faster on an AMD laptop and 1.5-2x slower on an NVIDIA one |
| `--timeout 180` | Waits up to 180 s for a scene with large models or many textures (default 60) |

## Render the examples

The examples share the starter's `lib/`, so render them from the repository root with `--root .`:

```bash
node scripts/render.mjs examples/pulse/index.html --root . --out pulse.mp4 --scale 2
node scripts/render.mjs examples/audio-reactive/index.html --root . --audio track.mp3 --out music.mp4
node scripts/render.mjs examples/vertical-social/index.html --root . --size vertical --out social.mp4
```

| Example | What it shows |
|---|---|
| [`pulse`](../examples/pulse) | A launch film with five shots and cuts |
| [`title-reveal`](../examples/title-reveal) | A logo and title reveal |
| [`product-turntable`](../examples/product-turntable) | A product turning in studio light |
| [`fly-through`](../examples/fly-through) | A camera flight |
| [`kinetic-type`](../examples/kinetic-type) | Words built letter by letter |
| [`3d-title`](../examples/3d-title) | A 3D title built from cubes, checked by `--qa` like page text |
| [`data-bars`](../examples/data-bars) | Bars and counters that grow, with labels that follow the 3D bars |
| [`vertical-social`](../examples/vertical-social) | A 1080x1920 product ad ending on a call-to-action card |
| [`app-promo`](../examples/app-promo) | An app promo made from three screenshots, one sentence per screen |
| [`podcast-clip`](../examples/podcast-clip) | A microphone, a wave that follows the voice (`--audio`) and captions from `captions.srt` |
| [`audio-reactive`](../examples/audio-reactive) | A stage that pulses with `--audio`, and still moves without it |

To make one your own, start a new folder from it, with everything it needs inside:

```bash
node scripts/render.mjs --init my-video --example pulse
```

Or start from a ready-made look, with its own object, motion and sounds:

```bash
node scripts/render.mjs --init my-video --look dark-studio
```

| Look | What it shows | Good for |
|---|---|---|
| `dark-studio` | A camera lens on a polished dark floor, one slow camera move (10 s) | Watches, cosmetics, electronics |
| `bright-minimal` | A phone that builds its own screen, then cards lift off it (8 s) | Apps, finance, health, education |
| `bold-pop` | A bouncing ball, three hard cuts, a new colour at each (7 s) | Reels, sales, young brands |

The command prints what to run next. The sounds are in `cues.json`; leave `--sfx` out for a silent video.

## Captions

Most social videos are watched without sound. Put an SRT or WebVTT file next to the scene and draw it into the video:

```js
import { installCaptions, parseCaptions } from './lib/captions.js';
const captions = installCaptions(parseCaptions(await (await fetch('./captions.srt')).text()), { words: true });
// in update(t):
captions.update(t);
```

`words: true` highlights the word being said. The starter brings `lib/captions.js`; in a folder made with an older version, copy the
file from `templates/starter/lib/`.

## Make a video from Blender frames

Blender writes one PNG per frame. This turns them into a video, with sound, checks and a cover image:

```bash
node scripts/render.mjs --from-frames frames --fps 30 --out video.mp4 --audio music.mp3 --qa --poster
```

It works with numbered PNGs (`frame_0001.png`, ...) of any program. Use the `--fps` they were made for. If a frame is missing
or damaged, it says which one. `--qa` checks the picture here, not the text.

## Use your own page

Any web page can be rendered if it defines `window.seek(t)` (draw the frame for second `t`, synchronously) and
`window.__duration`, and sets `window.__ready = true`. It can use Three.js, plain WebGL, Canvas, SVG or a GSAP timeline.
Everything that moves must depend only on `t`. See [`references/contract.md`](../references/contract.md).

### Film finish

Scenes made from the starter can add a film look in their `createStage({...})` call. All three are off by default and
are left out of transparent video:

```js
const stage = createStage({ /* ... */ vignette: 0.4, grain: 0.05, dof: { focus: 8 } });
// in update(t), to keep the hero sharp while the camera moves:
stage.setFocus(camera.position.distanceTo(hero.position));
```

| Option | What it does |
|---|---|
| `vignette: 0.4` | Darkens the corners (0..1; 0.3-0.5 is subtle). Shows most on light backgrounds |
| `grain: 0.05` | Film grain (0..1; 0.04-0.08 is subtle). The same frame always gets the same grain. It makes the file much bigger: a 3-second 1080p clip went from 0.5 to 2.4 MB at 0.07 |
| `dof: { focus: 8 }` | Depth of field: what is `focus` units from the camera stays sharp, the rest blurs. `aperture` (default 0.001) sets how fast, `maxblur` (default 0.006) how much. Rendering is slower, because the scene is drawn twice |

With grain, `--qa` cannot tell a still shot from a moving one, and `--blur` averages the grain, so it looks weaker. Depth
of field treats every object as solid: a glow or glass in front of the hero, and particles, are blurred by their own depth
or by what is behind them. It needs a perspective camera.

## Offline use and fonts

Three.js r170 and two fonts, Inter and JetBrains Mono, come with the starter, so it renders without internet and its text
looks the same on every computer. `--check` warns when a scene asks for a font the computer does not have.

Anything else a scene downloads (fonts, models, addons from a CDN) is kept in `~/.cache/cinematic-3d-video` after the
first render, so later renders work offline. `--no-cache` turns this off. Files whose server says that they
change (`Cache-Control: no-store` or `no-cache`) are not kept.

## What is in the repository

| Path | What it is |
|---|---|
| `SKILL.md` | The instructions Claude follows |
| `references/` | Page contract, cinematography, six tested looks, your own logo and screenshots, formats, Blender, troubleshooting |
| `scripts/render.mjs`, `scripts/lib/` | The renderer: Chrome and ffmpeg, no npm dependencies |
| `scripts/selftest.mjs` | The tests, see [CONTRIBUTING.md](../CONTRIBUTING.md) |
| `templates/starter/` | The Three.js starter scene, with Three.js and the fonts |
| `templates/blender/` | The Blender template (Cycles, on the GPU if there is one) |
| `templates/hello/` | The scene of `--hello` |
| `templates/smoke-test.html` | A small scene that checks your tools |
| `examples/` | The scenes listed above |
| `evals/` | Compares two versions of the skill on the same requests, see [evals/README.md](../evals/README.md) |
| `.claude-plugin/` | Lets Claude Code install this repository as a plugin |

## Known limits

- **Look:** the starter was tuned by eye on an NVIDIA GPU (Chrome 158). Another GPU, or no GPU, can look slightly
  different, so check a few stills first.
- **Motion blur** multiplies the render time by the `--blur` value, so keep it for the final render. It is averaged in
  gamma space, which is fine for typical motion.
- **Transparent video:** `--alpha` makes the page transparent, and the scene must not draw a background either. The starter
  handles this with `--query alpha` (or `createStage({ alpha: true })`): no background, floor, fog or bloom.
- **Height:** at least 160 px; headless Chrome hangs below that, so the renderer refuses it.
- **Blender:** run on Blender 4.2 LTS, 4.5 LTS and 5.3, on NVIDIA (OptiX), AMD (HIP) and the CPU (`--device cpu`, about 3x
  slower than that AMD GPU). Try `--frames 2` first on a new computer. Settings and times are in
  [`references/blender.md`](../references/blender.md). This is the template's unchanged output:

  ![Blender template output](../templates/blender/preview.gif)
