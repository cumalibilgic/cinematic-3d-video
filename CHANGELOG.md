# Changelog

All notable changes to this project are listed here. Versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

### Added
- `createStage({ vignette, grain, dof })`: darker corners, film grain and depth of field, all off by default and left out of
  transparent video. The grain changes every frame but is the same for the same time, so renders repeat. `stage.setFocus(d)`
  lets a scene move the focus with the camera.

### Fixed
- `npx ... --init my-video --example app-promo` (or `podcast-clip`) brings the example's pictures and captions. They were missing from
  what npx downloads, so the new scene stopped with an error.
- The `npx` commands in the READMEs and guides work with npm 12, which refuses packages from GitHub unless `--allow-git=root` is given.

### Changed
- The READMEs start with the tools, now also for Linux and with git, which both `npx` and the plugin need; the Install section
  points there. CONTRIBUTING lists git too.
- The guides show how to start a scene from a ready-made look with `npx ... --init my-video --look dark-studio`, and how to
  run the printed commands later.
- The guides and `references/formats.md` and `contract.md` say that the `--serve` preview ignores the music, so `audio(t)` gives zeros there,
  and how to check a music scene with `--audio` on stills or a short clip.

## [0.15.0] - 2026-12-24

A new video no longer has to start from the same scene: pick one of three ready-made looks, each with its own object, motion and
sounds. Two new examples cover common jobs, an app promo made from screenshots and a podcast clip with captions. Existing scenes
need no change.

### Added
- `--init my-video --look dark-studio` starts a new video from a ready-made look with its own object, motion and sounds:
  `dark-studio` (a camera lens), `bright-minimal` (a phone and cards) or `bold-pop` (a bouncing ball and hard cuts).
- Two more examples: `app-promo` turns app screenshots into a promo, and `podcast-clip` shows a sound wave that follows the voice
  with captions from an SRT file. `--init --example` now also copies an example's own pictures and captions.

## [0.14.0] - 2026-12-22

`--serve` is now a real preview: pause, step through the frames, and see your change when you save. A new video can start from one of
the examples, captions can be drawn into the video, and `--share` adds a copy small enough for a chat or mail. On Windows a finished
video is no longer lost when the old one is still open in a player. Existing scenes need no change; a command that gives an option
without its value now stops instead of ignoring it.

### Added
- Three more built-in sounds for `--sfx`: `ping` (a short bright bell), `boom` (a deep impact) and `glitch` (a broken digital
  stutter). `--list-sounds` prints all of them with their default lengths.
- More `--size` presets: `story` and `tiktok` (1080x1920, the same as `vertical`) and `ultrawide` (2560x1080).
- New motion helpers in the starter: `envelope()` fades something in, holds it and fades it out (for titles and glows), and
  `pingPong()` goes from 0 to 1 and back in a seamless loop. Also the easing curves `inQuart`, `outQuart`, `inOutQuart`,
  `inBack` and `inOutBack`.
- With `--qa-allow`, the QA summary line also says how many warnings were allowed.
- `--serve` opens a preview you can pause, scrub and step through frame by frame, with the safe area on request. It reloads when you
  save the scene and stays at the same moment. `--size`, `--fps` and `--query` work with it.
- `--init my-video --example pulse` starts a new video from one of the examples.
- `--share` also writes `video.share.mp4`, a copy of at most 10 MB (or `--share 25`) for chats and mail.
- Captions: `lib/captions.js` in the starter draws an SRT or WebVTT file into the video and can highlight the word being said.
- A note when `--stills` or `--poster` name a time that is not in the video.
- `SECURITY.md`: how to report a security problem in private, and what rendering somebody else's scene means.

### Fixed
- A finished video is no longer lost when the old file is open in a player (Windows). It is saved next to it as `video.new.mp4`,
  and the command ends with an error that says so.
- The command always ends after its last message. A process that Chrome had started and that lived on kept it running (macOS, Linux).
- When Chrome refuses a single screenshot, it is asked again instead of giving up the whole render.
- `--root` works with a drive or file system root (`C:/`, `/`), a scene on another drive than `--root` is refused with a clear message,
  and a file that cannot be read no longer ends the whole render.
- An option given without its value (`--out`, `--audio`, `--root`, `--preset`, `--query`, `--cache-dir`) is an error. It was
  ignored, and the render went on with the default.
- An unknown option suggests a known one only when the two are close: `--x` or `--foo` no longer get an unrelated suggestion.
- A PNG sequence written into a folder whose name holds `%` keeps that folder name.
- A broken cache entry is removed whole, so it is fetched again instead of failing on every render.
- When ffmpeg cannot start at all, adding the sound, writing a GIF and `--qa` on a still say why instead of printing an empty error.
  ffmpeg no longer waits for keyboard input, which could stop a render started from another program.
- The local server of the renderer answers `HEAD` requests and refuses broken addresses, and it sends the right type for GIF,
  AVIF, OTF, OBJ, MTL, FLAC, AAC and text files.

## [0.13.0] - 2026-12-19

A first video now takes one command: `npx github:cumalibilgic/cinematic-3d-video --hello "Ada"` makes five seconds with sound
and your name, without installing the skill. When a tool is missing, you get the command that installs it, and a scene that
breaks while it starts is reported in seconds instead of after a minute. Existing scenes need no change, except one that throws an
error and becomes ready later by itself: it needs `--allow-errors`.

### Added
- `--hello "Ada"` makes a first video with one command: five seconds with sound and your name, written to `hello.mp4`. It also runs
  without a copy of the repository: `npx github:cumalibilgic/cinematic-3d-video --hello "Ada"`.
- `package.json`, without dependencies: for `npx`, `npm test` and `npm run doctor`.
- `.claude-plugin/plugin.json` and an icon, which Anthropic's plugin directory needs before it can list the skill.

### Changed
- When Node.js, ffmpeg or Chrome is missing, `--doctor` and the renderer print the command that installs it on your system.
- An installed plugin gets something new only with a release, not with every commit on `main`. The READMEs say how to update it,
  and how to turn on automatic updates.
- `.gitattributes` is gone: the plugin directory refuses a repository with `export-ignore`. The release zip still leaves
  out the evals and preview images; the command in `CONTRIBUTING.md` now names them.

### Fixed
- A scene that breaks while it starts (an uncaught error, a script that does not load) ends the command after about three
  seconds and the message names the error. The renderer printed the error but then waited for the whole `--timeout`, 60 s. A
  scene that is still loading files is waited for as before, and `--allow-errors` waits the whole time.

## [0.12.0] - 2026-12-18

Videos about your own product: `loadPicture()` shows a screenshot, logo or photo as it is, and seven built-in sounds give a
video sound without any files. Claude reads about half as much starter code before it writes a scene and opens fewer and
smaller images while it checks one (both by @250541024, #137 and #138). `--qa` gives fewer false warnings, and
music-reactive scenes stay in step with long tracks. Existing scenes need no change; a second file name on the command line
is now an error instead of being ignored.

### Added
- `loadPicture()` in the starter puts the user's own screenshot, logo or photo into the 3D scene, readable and in its own
  colours. As a plain texture a white app screen turned into a glowing blank card, and an SVG logo was blurred. The new
  `references/assets.md` says how to use such files.
- Built-in sounds for `--sfx`, so a video need not be silent when there is no sound file: `{ "sound": "whoosh", "at": 1 }`, also
  `riser`, `hit`, `click`, `pop`, `chime` and `drone`. They are made by code: nothing to download, no licence to check.

### Fixed
- A second file name (`render.mjs scene.html video.mp4`, or a path with spaces without quotes) is an error that points to
  `--out`. It was ignored, and the video went to `out.mp4`. `-h` prints the help, and other single-dash options are named.
- Music-reactive scenes stay in step with long tracks: `audio(t)` fell behind the sound by 0.15 s per minute, so after three
  minutes the picture hit almost half a second late. `--audio-fade` on a track that ends before the video now ends with it.
- Remote files whose server says that they change (`Cache-Control: no-store`, `no-cache` or `max-age=0`, such as live data) are
  fetched for every render. They were kept forever after the first one.
- A render that starts after the end of the sound says that the video is silent.
- A Chrome that starts but then never answers is replaced once, and a second one ends the command with a clear error. The
  renderer used to wait for it forever, without a message.
- The first picture of each Chrome can no longer be an empty background: with `--workers` that could be a blank frame in the
  middle of the video. Very likely seen once, in a still on a slow Mac; the first picture is now taken early and thrown away.
- `--qa` reads the colour of SVG text (`fill`, `stroke`, gradients) and of modern CSS colours such as `oklch()`. White SVG or
  `oklch()` text on a dark picture was reported as hard to read, and dark SVG text could pass.
- `--qa` no longer reports a title that waits outside its mask (`overflow: hidden`) as inside the safe margin.
- With `--workers` the contrast check of `--qa` looks at the same moments as with one worker. It skipped most of the video
  before the last worker's part.
- `--qa` no longer calls a 3D title hard to read while only its first pieces are there: `examples/3d-title` got this warning
  when rendered with one worker.

### Changed
- The starter's `--qa` code moved from `lib/stage.js` to the new `lib/qa.js`, so the file Claude reads before it writes a
  scene is half as long. `trackText()` is still imported from `lib/stage.js`; scenes need no change.
- Claude opens fewer and smaller images: `SKILL.md` says to look only at the contact sheet (a full-size still only for a text
  warning or a detail the sheet cannot show) and to check the finished MP4 in one small image instead of two or three full
  frames. `--sheet` puts portrait and square stills side by side: four 1080x1920 stills give 1920x854, not 1920x3412.

## [0.11.0] - 2026-12-17

Blender renders get the same finish as Three.js scenes: `--from-frames` turns their PNG frames into a video with sound,
picture checks and a cover image. `--init` starts a project with one command on every system, and the self-test now runs
on macOS as well as Linux and Windows. `--qa` no longer misses an unreadable text that shares its wording with another,
and a Chrome that does not start no longer leaves the renderer hanging. The READMEs open with a new PULSE film by
@250541024 (#121). Existing scenes render as before; only `render.mjs` copied on its own, without `scripts/lib`, stops
working.

### Added
- `--from-frames frames` makes a video from numbered PNG frames of another program, such as Blender, with the encoding,
  `--audio`, `--sfx`, `--loudnorm`, `--qa` (picture checks), `--poster`, `--gif` and `--alpha` of a normal render. Missing,
  cut-off or differently sized frames are named instead of ending up in the video. It replaces the ffmpeg command in the
  Blender guide.
- `--init my-video` copies the starter scene into a new folder and prints the next commands: one command for Windows,
  macOS and Linux instead of `cp -r` or `Copy-Item`. It never overwrites a folder that has files in it.

### Changed
- The READMEs open with a new PULSE launch film, in English in `README.md` and in Turkish in `README.tr.md`. The
  five-shot `examples/pulse` stays and is linked under the examples.
- Chrome gets 60 s to start instead of 20, since a busy machine can need more; `C3V_CHROME_TIMEOUT_MS` changes it.
- The contrast check of `--qa` is up to about twice as fast in scenes with many texts: Chrome captures the next moment while
  ffmpeg works on the last ones. The results are the same.
- `scripts/render.mjs` is split into modules in `scripts/lib/`; options, output and messages are the same. Copy the whole
  `scripts` folder, not `render.mjs` alone. The modules have their own fast tests (`SELFTEST_FILES=lib`).

### Fixed
- On macOS `--doctor` names the Homebrew package that has `drawtext` (`ffmpeg-full`). The self-test now runs on macOS too,
  for every pull request.
- `--qa` checks every text when several share their wording. Of two "200 OK" badges only one had its contrast measured,
  so an unreadable second one passed. They are now told apart and numbered in page order in messages and in
  `metrics.textContrast` (`"200 OK" #2`); texts with their own wording are reported as before.
- `--qa` names the object that hides a 3D text the most. It kept the name of the first one that passed in front of it.
- The docs say what `--audio-fade` does with `--sfx` but no music: the cues fade out at the end of the video.
- When Chrome did not start in time, the renderer printed the error and then hung, because that Chrome kept running. It
  now stops Chrome, deletes its temporary profile and exits with code 1. The same goes for a Chrome that fails while
  its page is being set up.

## [0.10.0] - 2026-12-16

Text that looks the same on every machine, and sound. The starter ships its own fonts and `--check` names the ones a
computer lacks; `--sfx` places sound effects at scene times and `--loudnorm` sets the loudness of video platforms; Chrome
makes far fewer requests of its own. All of this is Emre Cansever's work (#115, #116, #117), and it started from making
a trailer for a mobile game with the skill. The READMEs are short now, with the details in a guide. Existing scenes
render as before; one that asks for a font the computer lacks now gets a note about it.

### Added
- The starter ships two fonts, Inter (titles, captions) and JetBrains Mono (code, data, HUDs), in
  `templates/starter/fonts` with `fonts.css` (SIL OFL 1.1, Latin and Latin Extended, 184 KB). The starter, the six
  looks and all examples now ask for them first. They asked for "Segoe UI", "Arial Black" and Consolas, which a Linux
  render machine usually lacks: there the same scene was drawn in DejaVu, Liberation or a fontconfig look-alike without
  a word, so a video changed from machine to machine.
- `--check` asks Chrome which font it really drew each text with (hidden text included) and prints
  `WARN  Fonts: "Segoe UI" is not on this machine, so "..." is drawn in "Inter"` when that is not the first font of its
  `font-family` list; stills and video renders print the same as `Note:` lines. Generic families are not checked. If
  Chrome cannot answer, the check is skipped (`SKIP  Fonts`), never the render.
- `fontsReady()` in `lib/stage.js` resolves once every `@font-face` font of the page has loaded, and
  `installTimeline()` waits for it before it sets `window.__ready`, so no frame is drawn in a fallback font. Await it
  before drawing text on a canvas once at start-up (`examples/3d-title` does, and outlines its letters, 4 px apart, so
  the cubes keep the weight Arial Black gave them).
- `--sfx cues.json` mixes sound effects in at scene times (`[{ "file": "hit.wav", "at": 2.5, "db": -3 }]`), over the
  `--audio` track or over silence. The mix is made before the render, so `audio(t)` and `--start` follow it;
  `--audio-fade` fades the music where it ends (the video's end or a shorter track's) and leaves the cues at their
  level, and `--audio-start` past the end of the music is still an error. A limiter holds overlapping sounds near
  -3 dBFS, which reduces clipping (AAC encoding can raise sharp peaks again; `--loudnorm` sets an exact level). A
  trailer with music and seven effects needed a hand-written ffmpeg `filter_complex` before.
- `--loudnorm [LUFS]` normalises the sound (default -14 LUFS, peaks at most -1.5 dBTP), before `--audio-fade`.

### Changed
- Both READMEs are short front pages now: examples, one way to install (the others fold out), what to ask. The options,
  the examples table, the repository contents and the known limits moved to `docs/guide.md` and `docs/guide.tr.md`.
- The example previews are animated WebP instead of GIF, in the bundled fonts: sharper, smoother (20 fps) and without
  colour bands in the glow. PULSE is twice as wide as before, 1280 px.

### Fixed
- Chrome makes far fewer requests of its own during a render. It was started without the flags that turn off
  component and field-trial updates, Safe Browsing lists, sync, metrics, pings and the optimization-guide downloads,
  so a render that needs no network still tried to reach Google's servers (about 20 attempts to the update servers in
  one self-test run behind a strict proxy). The update requests stop completely; on Windows a few others remain
  (`accounts.google.com`, `www.google.com`, `clients2.google.com`, `www.gstatic.com`), for which there is no flag yet.
  The renderer now passes `--disable-background-networking`, `--disable-component-update`, `--disable-sync`,
  `--disable-features=OptimizationHints,...` and the related flags; a self-test reads the arguments of a stand-in
  Chrome to keep them there.

## [0.9.0] - 2026-12-15

A release about the first result. Two requests, a coffee ad and a launch film, were given to the skill as a new user
would give them, and what went wrong was fixed: it now picks Three.js or Blender by what the video is about, reads its
guides before writing a scene, knows how to cut between shots, and renders Blender scenes several times faster. Asked
again with the same words (one try each), both videos came out clearly better at the first attempt. `--qa` sees objects
in front of 3D text. The new flagship example, PULSE, is Berkay Tatar's work (#109). No behaviour changes for existing scenes.

### Added
- `--qa` warns when an object in front of a 3D text hides part of it, and names the object (#102); in a product test a
  line ran across a dashboard panel's text with no warning. `trackText(mesh, label, camera, { panel: true })` registers a
  surface with text on it (a UI panel, a screen) for this check only. Pages without the starter can report
  `covered` and `coveredBy` from `window.__qaText()`. Checked five times a second, as every text costs two small draws.
- `examples/pulse/`: a 12-second launch film for a made-up API monitoring tool, now at the top of the README (#104). It
  grew out of the product test in #92: five shots cut with `shotAt()`, a match cut from a heartbeat line to the chart of
  a panel, a service map, an outage told in a close-up, and a logo lit letter by letter as the heartbeat passes under it.
- Videos with cuts (#101): `shotAt(shots, t)` in the starter's `lib/math.js` says which shot is playing and gives it its
  own clock, and `references/cinematography.md` has a recipe: shot list, a camera per shot, match cuts, rhythm. In a
  product test a request for a multi-shot launch video gave one continuous camera move. The cut is placed just outside
  the shutter, so `--blur` does not mix two shots in one frame.

### Changed
- `templates/blender/render_blender.py` denoises on the GPU when it renders there and keeps the scene in memory between
  frames (#100): 1.5 instead of 6.2 s per frame on an RTX 4070 Laptop GPU, with the same picture (SSIM 0.9996). Cycles
  denoises on the CPU by default, and the GPU waited for it. `references/blender.md` has the settings and a table of
  what samples, volumes and resolution cost.
- `SKILL.md` now chooses between Three.js and Blender at the start, by what the video is about, has the cinematography
  guide and the matching look read before any scene is written, and asks for an estimate and the user's OK before a
  render of more than about 10 minutes (#99). In two product tests the guides were mostly skipped, a coffee ad only
  looked real after the user complained, and a render of over an hour started without a word.
- `references/cinematography.md`: objects should belong to the subject, their identifying detail should read at the size
  shown, and secondary objects are placed, not scattered.
- The README recommends one way to install (the plugin), says what each way gives you, and how to stay on a release (#103).

### Fixed
- `trackText()` looked only at the object's own material to tell whether the text had faded out, and a `THREE.Group`
  has none, so a Group of letter or line meshes that faded out by their materials still counted as shown (#93).
  `--qa` then checked it while it was invisible and could report it as cut off or hard to read. It now looks at the
  materials of every visible mesh in the object: the text is faded out when all of them are below 30% opacity.
- `--qa` contrast misjudged gradient text and text with its own fill colour (#94). Gradient text (`background-clip:
  text`) stayed visible in the capture meant to show what is behind it, and its `color` was used although the glyphs
  are painted by the gradient, so pale gradient text on white measured 20:1. `-webkit-text-fill-color` was ignored
  in the same way. Both are now hidden for that capture, a fill colour is read where it is set, and the colour of
  gradient text is measured from the frame (one more capture, only when such text is shown); pale gradient text on
  white now measures 1.2:1 and is reported.
- `evals/run.mjs` stopped a trial past `--timeout` on Windows only through `taskkill`; when it could not run or failed,
  the trial went on (#95). It now falls back to stopping the child process itself, as on Linux and macOS.

## [0.8.0] - 2026-12-14

A release for Blender users and for data videos. The Blender template picks its device (`--device auto|gpu|cpu`),
has been run on Blender 4.2 LTS, 4.5 LTS and 5.3 and on NVIDIA, AMD and the CPU, and is covered by the self-test
where Blender is installed; `--doctor` finds Blender even off PATH. A new example animates data: bars, counters and
labels that follow the 3D bars. The troubleshooting guide lists how long every example takes on an AMD and an NVIDIA
laptop. Half of this release is Berkay Tatar's work (#78, #80, #87, #88). No behaviour changes for existing scenes.

### Added
- The Blender template takes `--device auto|gpu|cpu` (#68). `auto`, the default, works as before: a GPU if Cycles finds
  one, else the CPU. `gpu` stops with exit code 1 when there is no GPU instead of rendering slowly on the CPU, and
  `cpu` always uses the CPU. The CPU path has now been run (Blender 5.3.1, Windows): the same frames as on the GPU
  (SSIM 0.99999), at about 36 s per 1920x1080 frame at 64 samples on a Ryzen 5 7535HS against about 13 s on an
  RX 6550M through HIP. The template header, `references/blender.md` and both READMEs now list AMD (HIP) and CPU.
- The self-test renders one frame with the Blender template when `blender` is on PATH, and skips it otherwise (#69).
  It runs from an empty folder with a relative `--out`, on the CPU (320x180, 4 samples, about 2-3 s), and checks the
  frame landed in that folder, so the bug fixed in #67 (frames written to `C:\frames\`) would now fail it; run
  against the template from before #67, it does.
- `--doctor` reports Blender, as optional (#83): its version when `blender` is on PATH, or a warning if it does not
  start. Off PATH it looks where the installers put it: the newest `Blender Foundation\Blender X.Y` in Program Files
  on Windows, or `/Applications/Blender.app`. It prints that full path and the line that puts it on PATH for one
  shell. A missing Blender is an optional warning and does not make the toolchain incomplete.
- `examples/data-bars`: animated data (#84). Five bars grow out of a floor one after another with a small spring, a
  counter above each ticks up with tabular figures (no sideways jitter), and the headline counts to the latest value.
  The labels are HTML placed over the 3D bars every frame, so they follow the camera and `--qa` checks them as page
  text. Replace `DATA` with your numbers. It passes `--qa` with no warnings at 16:9, 9:16, 4:5, 1:1 and 720p; both
  READMEs show its preview.
- `references/troubleshooting.md` lists how long each of the 8 examples takes on an AMD laptop with
  `--compositing auto` (#82): 19-31 s per example at 1920x1080 (5-9 s of video), against 190 s for `title-reveal`
  and 169 s for `3d-title` with `--compositing gpu`. The same table has times on an NVIDIA laptop (RTX 4070): 9-24 s,
  varying up to 2x between back-to-back runs as the GPU's power state changed.

### Changed
- The Blender template has been run on Blender 4.2 LTS (4.2.23) and 4.5 LTS (4.5.17), from the portable zips, with
  `--frames 2 --samples 16` and `--device auto` (HIP on an AMD GPU) and `cpu` (#81). No change was needed: the frames
  match 5.3's (SSIM 0.994 and 0.999), AgX is used on both, and the Blender self-test passes with either on PATH. The
  template header, `references/blender.md` and both READMEs list these versions instead of "not run on 4.x"; 4.0,
  4.1, 4.3 and 4.4 have not been run.

## [0.7.0] - 2026-12-13

The first release with a second contributor (Berkay Tatar). Renders no longer crawl on machines where Chrome's
screenshots are slow (8-12x faster on an AMD laptop, unchanged on NVIDIA); a new example builds a 3D title from cubes
and is checked by `--qa`, whose 3D text boxes are now measured accurately; the Blender template writes its frames
where you asked; and CI tests Windows too. No behaviour changes for existing scenes: `--compositing auto` only acts
where screenshots take 250 ms or more.

### Added
- `examples/3d-title`: a 3D title built from cubes (one per pixel of the text drawn on a hidden canvas, so no font
  file) that fly in from the depth and lock into place, then a slow camera move and a light sweep (#71). It is
  registered with `trackText()`, works at any aspect ratio and passes `--qa` with no warnings at 16:9, 9:16, 4:5,
  1:1 and 720p (contrast 4.4-4.6:1); both READMEs show its preview.
- `--compositing auto|gpu|cpu`: where Chrome composites the page; WebGL stays on the GPU either way. With `auto`, the
  default, the renderer times a few screenshots before capturing and, when they take 250 ms or more on average,
  restarts Chrome with `--disable-gpu-compositing` and says so in one line. On a Windows laptop with AMD graphics each
  capture took about 600 ms at any size, which held every render to 1-2 frames per second; on the CPU it took 40-65 ms
  and the starter rendered 8-12x faster (1 s at 640x360: 18.8 s to 1.6 s; at 1080p: 19.2 s to 2.4 s) with the same
  frames (SSIM 0.9998). On an NVIDIA machine CPU compositing made renders 1.5x (1080p) to 2x (4K) slower, so there
  the GPU compositor is kept. `gpu` and `cpu` force one and skip the test.

### Changed
- Both READMEs have a "Made with cinematic-3d-video" section, starting with the RepoDNA promo by @Cihanak1 (#47), and
  say how to add a video there (#72).
- CI also runs on Windows (#70), where both maintainers work and where problems such as #44, #45 and #67 showed up:
  `--doctor` and the command-line, rendering and helper tests, Windows-only tests included (about 11 minutes). The
  picture-analysis and media tests stay on Linux: without a GPU, software WebGL made the whole self-test take 35
  minutes on the Windows runner. Tags are tested on Linux only.
- `SELFTEST_FILES=cli,unit` runs only some test files, and `SELFTEST_TIMEOUT=600` allows each render 600 s instead of
  180 s, for slow machines (a test hit the 180 s limit on the Windows runner and on an AMD laptop).

### Fixed
- `trackText()` measured one box around the whole object, whose corners mix near and far when it is turned or spread
  in depth, so `--qa` reported 3D text that was well inside the frame as cut off. It now projects each mesh's own box
  (each instance's for an InstancedMesh) and skips instances scaled to zero, which are hidden.
- The Blender template wrote its frames to the drive root instead of the working folder: Blender resolves a relative
  output path against the root when no .blend file is open, so `--out frames` wrote `C:\frames\` on Windows and the
  encode line in `references/blender.md` found nothing. `--out` is now made absolute first. Found with Blender 5.3.1
  on Windows, where the template also ran on an AMD GPU (Cycles through HIP) for the first time.

## [0.6.0] - 2026-12-13

The `--qa` contrast check now covers 3D text and looks every half second instead of at three moments, so short
stretches of unreadable text no longer pass; the contact sheet frames stills with a QA warning in red. No behaviour
changes beyond that: a render or a sheet without warnings looks exactly as in 0.5.0.

### Added
- The `--qa` contrast check also covers 3D text registered with the starter's `trackText()`: the frame is drawn once
  without it to see what is behind it, and its colour is taken from the frame, since light and tone mapping change it.
  Other pages can take part by defining `window.__qaHideText(hidden)` and can give `color` and `size` in
  `window.__qaText()` boxes (`references/contract.md`).
- With `--stills --sheet --qa`, the stills that have a QA warning are framed in red on `sheet.png` and labelled with
  the checks (`QA: blank, contrast`), and the renderer says how many. A sheet without warnings looks as before.

### Fixed
- The `--qa` contrast check measured each text at only three moments, so text that was hard to read for a second or
  two of a longer shot could pass. It now looks every 0.5 s while the text is fully shown (at most 40 times per text);
  on the examples at 1080p this adds about a second.

## [0.5.0] - 2026-12-13

Automatic picture checks (`--qa`: black, blown-out, frozen and flickering frames, text outside the safe area or too
low in contrast, loops that jump), six tested looks, two new examples, motion helpers, PNG sequences, posters, GIF
previews, soundtrack offsets and fades, `--workers auto`, and a range of rendering and `--doctor` fixes.
Behaviour changes: `--out clip.webm` without `--alpha` is now a real VP9 WebM instead of an H.264 file under that name,
and output names other than `.mp4`, `.m4v`, `.mov`, `.webm` and `.png` sequences are refused; a soundtrack shorter
than the video no longer cuts the video short.

### Added
- `--qa` checks that HTML text can be read: at up to three moments while each text is fully shown, the frame is drawn
  again with the text hidden and the area behind it is compared with the text colour as a WCAG contrast ratio (4.5:1,
  or 3:1 for large text; a dark shadow or outline counts). It warns as `contrast` and lists every text's ratio in
  `metrics.textContrast`. On the examples and the starter it measured 8.6:1 to 20.9:1, except vertical-social, whose
  white text on orange was 2.9:1: that example now has a soft dark text-shadow (and a new preview). It adds 1-3 s to
  a render; with `--alpha` it is skipped.
- Preview GIFs for `examples/kinetic-type` and `examples/vertical-social`, shown in both READMEs.
- Motion helpers in the starter's `lib/math.js` (also exported by `lib/stage.js`), all pure functions of `t`:
  `stagger()` for staggered entrances, `spring()` for a landing that overshoots and settles, `cycle()` for angles
  that loop seamlessly, `noise()` for smooth seeded drift and `shake()` for a handheld camera; `noise()` and
  `shake()` can repeat over a loop's length. `references/cinematography.md` shows where to use each.
- `--out frames/frame_%05d.png` writes a numbered PNG sequence for editors and compositing (frame 0 first, lossless
  RGB, RGBA with `--alpha`). Parallel workers number from their own first frame, so the sequence has no gaps;
  `--qa`, `--gif` and `--poster` read it back, and frames left over from an earlier, longer render are pointed out.
- `--audio-start 30` plays the soundtrack from its 30th second (the drop or the chorus) at scene time 0; the
  loudness envelope that `audio(t)` reads is shifted the same way, and it adds up with `--start`.
- `--size portrait` (1080x1350, the 4:5 feed post) and `--size 1440p` (2560x1440).
- `--qa-loop` (with `--qa`) checks a video meant to play on repeat: it warns when the step from the last frame back to
  the first is over 3x the frame steps around it (the loop jumps) or when the last frame repeats the first (the loop
  hitches). It compares with the steps next to the seam, so a loop that eases in and out there passes. Measured: a
  seamless canvas loop scores 1.1x, a 3D loop with bloom and particles 1.2x, a loop cut short 7.9x and the starter
  (not a loop) 59x. `references/cinematography.md` has a new "Seamless loops" section.
- `evals/run.mjs` compares versions (git refs) of the skill: it runs the requests in `evals/prompts.json` with
  `claude -p` and one pinned `--model`, each trial in a new empty project folder with auto memory, user settings,
  account-synced plugins and MCP servers switched off, and reports cost in dollars, time, turns, input/output/cache
  tokens and success (a playable video) per ref, with mean, min-max and the difference to the first ref. `--dry-run`
  prints the plan and a cost estimate, `--blind` prepares a blind review of the videos and `--score` adds it up.
  See `evals/README.md`. Release zips leave `evals/` out.
- `--qa` checks a video render or `--stills` for black, flat or too dark frames, blown-out frames for over 0.2 s
  (`--qa-white`, default 0.98), stretches over 1 s where nothing moves, flicker (the brightness of the frame or a
  quarter of it jumps for one frame and the same picture comes back) and text that is cut off or inside the safe area
  (5% on every side; 10% top and 15% bottom for vertical video). It prints `QA  WARN` / `QA  OK` / `QA  NOTE` lines
  and writes `<out>.qa.json`; fades of up to 1 s at the start and end and shorter white flashes are notes, not
  warnings. It only warns; `--qa-strict` exits 1 when there is a warning, and `--qa-allow flicker@2-3,static` turns
  warnings for effects the scene means to have into notes. HTML text is found on its own; 3D text is checked when
  registered with the starter's new `trackText(mesh, label, camera)`, and any page can report its own text boxes with
  an optional `window.__qaText()`. It adds under a second to an 8-second 1080p render (0.3-0.9 s, depending on the
  machine). `SKILL.md` adds `--qa` to the stills step, and `references/troubleshooting.md` explains each warning.
- `references/looks.md`: six tested looks (neon night, dark studio, bright minimal, golden hour, deep space, bold
  pop) with exact values for the starter's stage, fog, lights, materials and title, and which briefs each one suits.
  Each was rendered from the starter and passed `--qa` without warnings. `SKILL.md` points to it from the brief step
  and from its reference table.
- `--workers auto` picks the number of parallel Chrome instances (1 to 4) from the CPU count, the number of frames to
  capture and free memory, and prints why. On the starter, 4 workers were fastest with 28 CPU threads (2.1x one
  worker on a GPU at 1080p, 1.7x on software WebGL at 640x360) and 2 with 4 threads; more than 4 was slower. The
  default stays 1.

- Two examples: `examples/vertical-social`, a 7-second 1080x1920 product ad (the product drops in, an offer pops,
  and it ends on a call-to-action card inside the vertical safe area), and `examples/kinetic-type`, 9 seconds of
  words built letter by letter over speed lines. Both work in portrait and landscape and pass `--qa` in both;
  `SKILL.md` and the READMEs list them, and the self-test renders them with the other examples.

- `--audio-fade 1.5` fades the soundtrack out over its last 1.5 seconds, where the video ends or, when the track is
  shorter, where the track ends, instead of cutting the music off mid-note.
- `--poster 4` also writes `<name>.poster.png`, the frame at 4 s captured from the page as PNG at the output size
  (without a value, the middle of the video): a cover image without compression artefacts.
- `--gif` also writes `<name>.gif`, a looping preview at 15 fps with the long side at 640 px, using the palette
  recipe from `references/formats.md`.

### Fixed
- On Windows, `--doctor` looked for FFmpeg the way a shell does and could pick an `ffmpeg.cmd` wrapper, which Node.js
  cannot start, then report every encoder as missing (#45). It now finds the `.exe` the renders really use, and when
  only a wrapper is on PATH it says so.
- `--sheet` time labels on portrait stills were almost twice as large as on landscape ones (sized from the cell
  height); they are now sized from the cell width, the same share of the sheet either way.
- `--out clip.webm` without `--alpha` wrote an H.264 MP4 under the .webm name, which browsers may refuse to play; it is
  now VP9 WebM. Other extensions (`.gif`, `.avi`, none) used to give an MP4 under that name too and are now refused
  with a hint (`--gif` for a GIF). `.mp4`, `.m4v` and `.mov` stay H.264.
- `--stills 2 --out cover.png` created a folder named `cover.png`; a `.png` name now writes that one file.
- A scene in a folder whose name holds `#` or `%` did not load with `--root` (the URL was not encoded).
- A soundtrack shorter than the video cut the video to the track's length (`-shortest`); now every frame is kept
  and the sound just ends early. The "change only the sound" recipe in `references/formats.md` pads with `apad`
  for the same reason.
- `audio(t)` returns silence after the track ends instead of holding its last loudness value.
- `--workers N` failed with an ffmpeg error when the frames did not divide into N blocks (9 frames over 4 workers
  left the fourth empty); workers without frames are now dropped.
- A scene stuck in an endless loop hung the renderer forever, whatever `--timeout` said; loading now gives up after
  `--timeout`, and a `window.seek(t)` call that does not return after 60 s fails the render with the frame's time.

### Changed
- The self-test is split into five files by area (`scripts/selftest/*.test.mjs`) that `node scripts/selftest.mjs`
  runs in parallel: 150 s instead of about 400 s on a 28-thread machine. `--test-name-pattern` still selects tests
  and `SELFTEST_CONCURRENCY=1` runs one file at a time.
- The release zip leaves out the preview GIFs (`export-ignore`); the skill never reads them, and the zip shrinks
  from 4.1 MB to 0.36 MB.
- `SKILL.md` suggests `--workers auto` for the final render instead of `--workers 4`.
- `SKILL.md` tells Claude to derive a video's look (palette, light, camera, composition) from the brief alone, not
  from other videos it remembers making: being different from them is not a goal, and the same brief should get a
  result of the same quality.

## [0.4.0] - 2026-12-01

Renders that fail loudly, correct BT.709 colour, a stricter `--doctor`, and many small CLI and documentation fixes.
Behaviour changes: a render now exits 1 when the page reports errors (`--allow-errors` restores the old exit code),
`--cache` is gone (it did nothing), and video colours are tagged BT.709, so re-rendered files look slightly different
in players (now correct).

### Added
- A ready-made `cinematic-3d-video.zip` on each release for the web and desktop apps.
- `references/formats.md` has a GIF recipe with `palettegen`/`paletteuse` (a palette built from the clip itself).
- `--version` prints the renderer's version.
- Progress goes to a new line about every 10% when stderr is not a terminal (CI, log files), instead of one line
  rewritten with carriage returns.
- `--doctor` also checks `ffprobe`, the `libx264` encoder (both required), and the `libvpx-vp9` and `prores_ks` encoders
  and the `drawtext` filter (optional: they only switch off `--alpha` WebM/MOV and `--sheet` labels).
- `--allow-errors` lets a render exit 0 even when the page reported errors.
- The repository is now a Claude Code plugin marketplace (`.claude-plugin/marketplace.json`): install with
  `/plugin install cinematic-3d-video --marketplace cumalibilgic/cinematic-3d-video`. The `git clone` install still
  works unchanged.
- `SKILL.md` lists which example to start from for each kind of video, and the examples, `SKILL.md` and the READMEs
  explain how to use an example outside the repository (copy the starter, swap in the example, fix one path).

### Removed
- `--cache`: it was accepted but did nothing (the cache is on by default; `--no-cache` turns it off). It is now
  rejected as an unknown option.

### Fixed
- The product-turntable, fly-through and audio-reactive examples skip their fog and floor with `--query alpha`, so
  `--alpha` renders of them are transparent around the subject, as the starter's are.
- The starter eases its camera look target with `inOutSine` like the camera position (it used the `inOutCubic`
  default), so the aim no longer lags or leads the move.
- `--start` at or past the scene's `window.__duration` names the problem instead of "Unknown duration"; `--end` before
  `--start` is rejected up front, and `--end` with `--duration` warns that `--end` wins.
- Stills whose times round to the same two decimals (`0.001,0.004`) no longer overwrite each other: the file name
  gets more decimals only when needed (`frame_000.001s.png`).
- `--sheet` time labels work on Windows: ffmpeg's `drawtext` crashed there without a font file and the sheet was
  silently written without labels. A sheet is also written for a single still now, and a failed label pass is reported.
- Docs match the code: `references/contract.md` describes the `<out>.work/` folder instead of a `.partial.mp4` file,
  the self-test takes about 2 minutes everywhere, `references/troubleshooting.md` no longer suggests a bloom resolution
  setting the starter does not have, `--help` lists `--help`, and `.gitignore` drops the stale `*.partial.mp4` rule.
- MP4 output is now converted from RGB with the BT.709 matrix and tagged BT.709 (`yuv420p`, limited range). With the
  default JPEG capture it used to be BT.601 full range (`yuvj420p`) without primaries or transfer tags, so saturated
  colours shifted in players. Transparent WebM (VP9) and MOV (ProRes 4444) output from `--alpha` is converted and
  tagged the same way, and so is the ffmpeg line in `references/blender.md` and `render_blender.py`.

### Changed
- A render now exits non-zero when the page throws outside `seek()`, calls `console.error` or fails a load while
  rendering. The output is still written; the errors are listed at the end.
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

[Unreleased]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.15.0...HEAD
[0.15.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/cumalibilgic/cinematic-3d-video/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/cumalibilgic/cinematic-3d-video/releases/tag/v0.1.0
