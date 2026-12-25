<h1 align="center">cinematic-3d-video</h1>

<p align="center">
  <b>Type one sentence, get a rendered 3D video.</b><br>
  A <a href="https://docs.claude.com">Claude skill</a> that writes a 3D scene as code, renders it frame by frame and hands you an MP4.
</p>

<p align="center">
  <a href="https://github.com/cumalibilgic/cinematic-3d-video/actions/workflows/ci.yml"><img src="https://github.com/cumalibilgic/cinematic-3d-video/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/cumalibilgic/cinematic-3d-video/releases"><img src="https://img.shields.io/github/v/release/cumalibilgic/cinematic-3d-video" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/cumalibilgic/cinematic-3d-video" alt="License: MIT"></a>
</p>

<p align="center">
  <a href="README.tr.md">Türkçe</a> · <a href="#examples">Examples</a> · <a href="#install">Install</a> · <a href="#what-to-ask">What to ask</a> · <a href="docs/guide.md">Guide</a>
</p>

<p align="center">
  <img src="docs/pulse-en.webp" width="100%" alt="PULSE: a 12-second launch film for a made-up API monitoring tool"><br>
  <sub>PULSE, a launch film for a made-up API monitoring tool: 12 seconds, three shots, all code. By <a href="https://github.com/250541024">@250541024</a>.</sub>
</p>

## Quick start

**1.** Install the skill inside Claude Code (it also needs [Node.js, git, ffmpeg and Chrome or Edge](#install)):

```
/plugin install cinematic-3d-video --marketplace cumalibilgic/cinematic-3d-video
```

**2.** Ask for a video:

> Make a 10-second cinematic 3D intro for "AURORA" with glowing rings and a slow camera orbit.

**3.** Claude writes the scene, checks a few still frames, renders the video and gives you the MP4.

Want to see it work first? With the tools below installed, this makes a five-second video with your name in it:

```bash
npx github:cumalibilgic/cinematic-3d-video --hello "Ada"
```

It is saved as `hello.mp4` in the current folder. If npx asks whether to install the package, answer `y`.

To start a scene of your own, pick a ready-made look: `dark-studio`, `bright-minimal` or `bold-pop`
([what they look like](docs/guide.md#render-the-examples)). This makes the folder `my-video` and prints the commands that preview and render it:

```bash
npx github:cumalibilgic/cinematic-3d-video --init my-video --look dark-studio
```

## Examples

<table>
  <tr>
    <td align="center"><a href="examples/title-reveal"><img src="examples/title-reveal/preview.webp" width="236" alt="Logo and title reveal"></a><br><sub>Title reveal</sub></td>
    <td align="center"><a href="examples/product-turntable"><img src="examples/product-turntable/preview.webp" width="236" alt="Product turntable"></a><br><sub>Product turntable</sub></td>
    <td align="center" rowspan="3"><a href="examples/vertical-social"><img src="examples/vertical-social/preview.webp" width="284" alt="Vertical social ad"></a><br><sub>Vertical ad for Reels and Shorts</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="examples/fly-through"><img src="examples/fly-through/preview.webp" width="236" alt="Camera fly-through"></a><br><sub>Camera fly-through</sub></td>
    <td align="center"><a href="examples/3d-title"><img src="examples/3d-title/preview.webp" width="236" alt="3D title built from cubes"></a><br><sub>3D title</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="examples/kinetic-type"><img src="examples/kinetic-type/preview.webp" width="236" alt="Kinetic typography"></a><br><sub>Kinetic typography</sub></td>
    <td align="center"><a href="examples/data-bars"><img src="examples/data-bars/preview.webp" width="236" alt="Animated data"></a><br><sub>Animated data</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="examples/app-promo"><img src="examples/app-promo/preview.webp" width="236" alt="App promo from screenshots"></a><br><sub>App promo from your screenshots</sub></td>
    <td align="center"><a href="examples/podcast-clip"><img src="examples/podcast-clip/preview.webp" width="160" alt="Podcast clip with captions"></a><br><sub>Podcast clip with captions</sub></td>
  </tr>
</table>

There is also [`audio-reactive`](examples/audio-reactive), a scene that pulses with your music, and
[`pulse`](examples/pulse), another launch film for PULSE, with five shots.

## Install

The plugin command in [Quick start](#quick-start) is the recommended way. You also need these tools on your computer:

| Tool | Windows | macOS ([Homebrew](https://brew.sh)) | Linux (Debian, Ubuntu) |
|---|---|---|---|
| Node.js 22+ | `winget install OpenJS.NodeJS.LTS` | `brew install node` | [nodejs.org](https://nodejs.org/en/download) |
| git | `winget install Git.Git` | `brew install git` | `sudo apt install git` |
| ffmpeg | `winget install Gyan.FFmpeg` | `brew install ffmpeg` | `sudo apt install ffmpeg` |
| Chrome or Edge | Edge is already there | `brew install --cask google-chrome` | [google.com/chrome](https://www.google.com/chrome/) |
| Blender 4.x or 5.x (optional, for photoreal work) | `winget install BlenderFoundation.Blender` | [blender.org](https://www.blender.org/download/) | [blender.org](https://www.blender.org/download/) |

Open a new terminal afterwards, and restart Claude Code so it sees the new tools. On Linux, the Node.js of your distribution can be
older than 22. A GPU is not required, but it makes rendering much faster.

To check that everything is there:

```bash
npx github:cumalibilgic/cinematic-3d-video --doctor
```

It marks what is missing and says how to install it. Without git, this command and the plugin command both stop with an error.

<details>
<summary><b>Update the plugin, or install it on an older Claude Code</b></summary>

To update, run these and restart Claude Code:

```bash
claude plugin marketplace update cinematic-3d-video
claude plugin update cinematic-3d-video@cinematic-3d-video
```

To get new releases automatically, turn it on once: type `/plugin` in Claude Code, open the **Marketplaces** tab, select
`cinematic-3d-video` and turn on auto-update. It is off by default.

On Claude Code older than 2.1.275, add the marketplace first:

```
/plugin marketplace add cumalibilgic/cinematic-3d-video
/plugin install cinematic-3d-video@cinematic-3d-video
```

</details>

<details>
<summary><b>Claude.ai or the desktop app</b></summary>

Download [`cinematic-3d-video.zip`](https://github.com/cumalibilgic/cinematic-3d-video/releases/latest/download/cinematic-3d-video.zip)
from the latest release and upload it under *Settings, Capabilities, Skills*. The skill needs a session that can run
Node, ffmpeg and Chrome, so it works best in Claude Code or a desktop session with code execution.

To build the zip yourself, zip the `cinematic-3d-video` folder; the zip must contain that folder with `SKILL.md` inside.

</details>

<details>
<summary><b>As a skill folder, to edit the skill or stay on a release</b></summary>

Use this instead of the plugin, not next to it: Claude would see the skill twice.

```bash
# macOS / Linux
git clone https://github.com/cumalibilgic/cinematic-3d-video ~/.claude/skills/cinematic-3d-video
# Windows (PowerShell)
git clone https://github.com/cumalibilgic/cinematic-3d-video "$env:USERPROFILE\.claude\skills\cinematic-3d-video"
```

Run `git pull` in that folder to update. `git clone` follows `main`, where finished work lands between
[releases](https://github.com/cumalibilgic/cinematic-3d-video/releases); an installed plugin gets only releases. To keep the folder on the latest release, run this in it, and again after `git fetch` to move to a newer one:

```bash
git checkout "$(git describe --tags --abbrev=0 origin/main)"
```

</details>

<details>
<summary><b>Antigravity (App, CLI, IDE)</b></summary>

`SKILL.md` follows the open Agent Skills format. Antigravity finds it in its global skills folder, or in
`.agents/skills/cinematic-3d-video` inside a workspace:

```bash
# macOS / Linux
git clone https://github.com/cumalibilgic/cinematic-3d-video ~/.gemini/config/skills/cinematic-3d-video
# Windows (PowerShell)
git clone https://github.com/cumalibilgic/cinematic-3d-video "$env:USERPROFILE\.gemini\config\skills\cinematic-3d-video"
```

</details>

## What to ask

Describe the video; Claude runs the commands. Some prompts to start from:

- *"A 6-second product turntable of a glossy black wireless earbud case on a reflective floor, soft studio light."*
- *"A camera fly-through of a neon city made of floating cubes, 15 seconds, 4k, with motion blur."*
- *"A transparent logo sting for 'NOVA' I can drop over my YouTube videos."*
- *"An abstract loop that pulses with `track.mp3`, square format for Instagram."*

Claude looks at a sheet of still frames before the full render, so you can steer the look early ("warmer light",
"slower camera").

## How it works

```
scene.html (Three.js)  -->  headless Chrome, one frame at a time  -->  ffmpeg  -->  video.mp4
```

The renderer steps a virtual clock instead of recording in real time, so a heavy scene takes longer to render but never
stutters. It has no npm dependencies. For photoreal work there is a headless Blender path.

## Made with cinematic-3d-video

<table>
  <tr>
    <td width="400"><img src="https://github.com/user-attachments/assets/0bfd4584-9e16-4e26-b852-092b5c7579d4" width="380" alt="RepoDNA promo video"></td>
    <td><b><a href="https://github.com/Cihanak1/RepoDNA">RepoDNA</a> promo</b> by <a href="https://github.com/Cihanak1">@Cihanak1</a><br>30 seconds, in 16:9 and 4:5 (<a href="https://github.com/cumalibilgic/cinematic-3d-video/issues/47">#47</a>)</td>
  </tr>
</table>

Made one? [Open an issue](https://github.com/cumalibilgic/cinematic-3d-video/issues/new?template=video.yml) with a link or a GIF, and it can
be added here.

## More

- [Guide](docs/guide.md): render by hand, every common option, the examples, what is in the repository, known limits
- [Page contract](references/contract.md): render your own web page, with or without Three.js
- [Troubleshooting](references/troubleshooting.md): black frames, slow renders, QA warnings
- [Contributing](CONTRIBUTING.md): tests and pull requests

Thanks to [@250541024](https://github.com/250541024), [@EmreCansever](https://github.com/EmreCansever),
[@Ohualtex](https://github.com/Ohualtex) and [@Cihanak1](https://github.com/Cihanak1) for their contributions.

MIT licensed, see [LICENSE](LICENSE). If this skill saved you time, a ⭐ helps other people find it.
