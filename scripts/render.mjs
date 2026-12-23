#!/usr/bin/env node
/**
 * render.mjs - deterministic frame-by-frame renderer for web-based 3D scenes.
 *
 * Opens an HTML scene in headless Chrome/Edge, steps a virtual clock one frame at a time
 * (calling window.seek(t)), screenshots each frame over the DevTools protocol and pipes it
 * into ffmpeg. Output does not depend on how fast the machine is, so a heavy scene still
 * comes out smooth.
 *
 * Zero npm dependencies: needs Node 22+ (global WebSocket), ffmpeg on PATH, and Chrome or Edge.
 *
 * Usage
 *   node render.mjs --doctor                              check the local toolchain
 *   node render.mjs --help                                this text
 *   node render.mjs --version                             print the version
 *   node render.mjs --list-sounds                         list the built-in sounds for --sfx and their default lengths
 *   node render.mjs --hello "Ada"                         make a first video with this name in it (hello.mp4, 5 s)
 *   node render.mjs --init my-video                       copy the starter scene into a new folder
 *   node render.mjs --init my-video --look dark-studio    start from a ready-made look: dark-studio, bright-minimal or bold-pop
 *   node render.mjs --init my-video --example pulse       start from one of the examples instead (see examples/)
 *   node render.mjs scene.html --check                    verify scene contract and WebGL without rendering
 *   node render.mjs scene.html --out video.mp4 [options]      render a video
 *   node render.mjs scene.html --stills 0,2.5,5 --out stills  render PNG stills for a quick look
 *   node render.mjs --from-frames frames --out video.mp4      a video from PNG frames of another program (Blender)
 *   node render.mjs scene.html --serve [--port 5173]           preview in a browser: play, pause, step, reload on save
 *   node render.mjs scene.html --stills 0,2,4 --sheet --out stills   also write a contact sheet (stills/sheet.png)
 *
 * Options
 *   --out video.mp4              .mp4, .m4v or .mov (H.264) or .webm (VP9); frames/f_%05d.png for a PNG sequence (frame
 *                                0 first; transparent with --alpha); with --stills a folder, or name.png for one still
 *   --width 1920 --height 1080   output size in pixels (both must be even)
 *   --size 1080p                 preset (720p, 1080p, 1440p, 4k, vertical, reels, shorts, story, tiktok, portrait, square, ultrawide) or WxH
 *   --fps 30                     frames per second
 *   --duration 8                 seconds; default is window.__duration set by the scene
 *   --start 0 --end 4            render only a time range (seconds)
 *   --scale 1                    render at N x size and downscale (2 = 4x supersampling, smoother edges)
 *   --crf 18 --preset veryfast   x264 quality (lower = better) and speed
 *   --audio track.mp3            mux an audio file (a longer one is cut to the video length)
 *   --audio-start 30             start the track at its 30th second (the drop, the chorus); audio(t) follows it
 *   --audio-fade 1.5             fade the sound out over its last N seconds (where the video or the track ends); over
 *                                music with --sfx only the music fades, cues without --audio fade at the video's end
 *   --sfx cues.json              sound effects at scene times, mixed over --audio (or over silence without it),
 *                                held near -3 dBFS where they overlap:
 *                                [{ "file": "hit.wav", "at": 2.5, "db": -3 }, ...]; files are relative to the JSON.
 *                                Built-in sounds need no file: { "sound": "whoosh", "at": 1 } (also riser, hit, click, pop,
 *                                ping, boom, glitch, chime, drone; "dur" sets the length in seconds; --list-sounds prints them)
 *   --loudnorm [-14]             normalise the sound to N LUFS (default -14, the level of most video platforms),
 *                                peaks at most -1.5 dBTP
 *   --from-frames frames         instead of a scene: a folder of numbered PNGs (frame_0001.png, ...) or a name such as
 *                                frames/frame_%04d.png. Set --fps to the rate they were rendered for. Works with the sound
 *                                options, --qa (picture checks), --poster, --gif, --alpha, --start, --end and --crf
 *   --poster 3.5                 also write <name>.poster.png, the frame at 3.5 s at full quality (no value: the middle)
 *   --gif                        also write <name>.gif, a looping preview (15 fps, long side 640 px, own palette)
 *   --share [10]                 also write <name>.share.mp4, a copy of at most N MB (default 10) for chats and mail;
 *                                the picture gets smaller when the length needs it
 *   --png                        capture PNG instead of JPEG q92 (slower, lossless capture)
 *   --gl auto|gpu|software       WebGL backend. auto = GPU, falls back to software if there is no WebGL
 *   --compositing auto|gpu|cpu   where Chrome composites the page (WebGL stays on the GPU). auto = GPU, but when the
 *                                first screenshots take 250 ms or more, restart Chrome with CPU compositing and say so
 *                                (on an AMD laptop that made renders 8-12x faster; on NVIDIA CPU was 1.5-2x slower)
 *   --timeout 60                 seconds to wait for the scene to set window.__ready
 *   --root dir                   folder served to the page (default: the scene's folder)
 *   --query "a=1&b"              append a query string to the scene URL (the page can read it from location.search)
 *   --port 5173                  port for --serve (default 5173; 0 for a random free port)
 *   --verbose                    print the page's console.log output as well
 *   --allow-errors               exit 0 even if the page threw, logged console.error or failed a load during the render, and
 *                                wait the whole --timeout for a scene that threw before it was ready
 *   --blur 8 --shutter 0.5       motion blur: average N sub-frames spread over a shutter of 0.5 frame
 *   --alpha                      transparent background; out must end in .webm (VP9) or .mov (ProRes 4444)
 *   --workers 4                  render with N parallel Chrome instances (big win on software WebGL / many cores);
 *                                auto picks N (1-4) from the CPU count, the frame count and free memory, and says why
 *   --sheet                      with --stills: also write sheet.png, all stills in one image with time labels
 *                                (with --qa, stills that have a warning are framed in red and name the checks)
 *   --qa                         check the frames for black/flat, too dark or blown-out pictures, frozen stretches,
 *                                flicker, and HTML text outside the frame or the safe area or hard to read against
 *                                what is behind it (contrast); prints QA lines and
 *                                writes <out>.qa.json (warnings only: the exit code does not change)
 *   --qa-strict                  like --qa, but exit 1 when there is a warning
 *   --qa-white 0.98              --qa: brightness (0..1) from which a pixel counts as blown out
 *   --qa-allow static@6-8,flicker  --qa: effects the scene means to have; warnings of these checks (blank, blown-out,
 *                                static, flicker, loop, text, contrast), within the seconds given, become notes
 *   --qa-loop                    --qa: the video is meant to play on repeat; warn when the last frame does not flow into
 *                                the first (the loop jumps, or repeats a frame and hitches)
 *   --no-cache                   do not cache remote files (CDN) on disk; default caches them so renders work offline
 *   --cache-dir dir              cache location (default ~/.cache/cinematic-3d-video)
 *
 * Audio: with --audio the loudness envelope (rms/low/mid/high, 60 per second, 0..1) is injected as
 * window.__audio before the page loads; see audio() in templates/starter/lib/math.js.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { once } from 'node:events';
import { die, placedElsewhere, placeVideo, withTimeout } from './lib/util.mjs';
import { parseArgs, parseNumberOpt, parseSizeOpt, stillName } from './lib/cli.mjs';
import { initProject, nextSteps, sceneHints } from './lib/init.mjs';
import { helloOptions, helloDone } from './lib/hello.mjs';
import { startServer } from './lib/server.mjs';
import { createPreview, PREVIEW_PATH } from './lib/preview.mjs';
import { which, findChrome, installHint, runDoctor, sheetFont } from './lib/tools.mjs';
import { capture, openSession, evaluate, SLOW_CAPTURE, captureSpeed, warmUp, autoWorkers } from './lib/chrome.mjs';
import { analyseAudio, mixCues, muxSound, readSoundCues } from './lib/audio.mjs';
import { SOUND_LIST } from './lib/sounds.mjs';
import { encoderArgs, faststartArgs, sharePlan, writeGif, writeShare } from './lib/encode.mjs';
import { checkFrameOptions, findFrames, renderFrames } from './lib/frames.mjs';
import { missingFonts, fontLines } from './lib/fonts.mjs';
import { qaVideoFrames, qaStill, qaPicture } from './lib/qa-picture.mjs';
import { TEXT_PROBE, coverEvery, qaText, HIDE_TEXT, SHOW_TEXT, qaContrast } from './lib/qa-text.mjs';
import { QA_CHECKS, parseQaAllow, qaReport } from './lib/qa-report.mjs';

// Keep in step with the newest release in CHANGELOG.md (the self-test checks it).
const VERSION = '0.14.0';

// A scene that has thrown an error, loads nothing and is still not ready gets this long to recover (a timer, a retry).
const BROKEN_MS = 3000;

async function main() {
  let o = parseArgs(process.argv.slice(2));
  const hello = o.hello !== undefined && !o.help && !o.version && !o.doctor;
  if (hello) o = helloOptions(o);
  const scene = o._[0];
  if (o.version) { console.log(VERSION); return; }
  if (o['list-sounds']) {
    for (const s of SOUND_LIST) console.log(`${s.name.padEnd(8)} ${s.dur} s`);
    return;
  }
  if (o.doctor) {
    if (!runDoctor()) process.exitCode = 1;
    return;
  }
  if (o.init !== undefined && !o.help) {
    if (scene) die(`--init makes a new folder and takes no scene (got "${scene}"); put a folder name with spaces in quotes`);
    const made = initProject(o.init, o);
    console.log(nextSteps(made, undefined, o.example === undefined && o.look === undefined ? {} : sceneHints(o)));
    return;
  }
  if (o.look !== undefined && !o.help) die('--look goes with --init: --init my-video --look dark-studio');
  if (o.example !== undefined && !o.help) die('--example goes with --init: --init my-video --example pulse');
  const fromFrames = o['from-frames'] !== undefined;
  if (!o.help && !scene && !fromFrames) die('no scene file given. Usage: node render.mjs <scene.html> [options] (--help lists all options)');
  if (o.help) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '')); return; }
  if (fromFrames) checkFrameOptions(o);
  else if (o._.length > 1) die(`one scene at a time, but also got "${o._[1]}". Name the output with --out, and put a path with spaces in quotes`);
  else if (!fs.existsSync(scene)) die(`scene file not found: ${scene}`);

  if (o.root === true || (o.root !== undefined && !String(o.root).trim())) die('--root needs a folder path');
  const root = path.resolve(o.root ?? path.dirname(scene ?? '.'));
  const relPath = path.relative(root, path.resolve(scene ?? '.'));
  // On Windows the relative path to another drive is an absolute one.
  if (path.isAbsolute(relPath) || relPath.split(path.sep)[0] === '..') die(`the scene must live inside --root (${root})`);
  const rel = relPath.split(path.sep).join('/');
  // Folder names may hold characters that mean something in a URL (#, %, ?), so each part is encoded.
  const relUrl = rel.split('/').map(encodeURIComponent).join('/');

  const [presetW, presetH] = parseSizeOpt(o.size);
  const width = parseNumberOpt(o.width, presetW, '--width', { min: 2, integer: true });
  const height = parseNumberOpt(o.height, presetH, '--height', { min: 2, integer: true });
  const fps = parseNumberOpt(o.fps, 30, '--fps', { min: 0, exclusiveMin: true });
  if (o.query === true) die('--query needs a query string, e.g. --query "a=1&b=2"');
  const query = o.query !== undefined ? String(o.query).trim().replace(/^\?/, '') : '';

  if (o.serve) {
    const rawPort = o.port;
    if (rawPort === true || (rawPort !== undefined && String(rawPort).trim() === '')) {
      die('--port requires a port number between 0 and 65535');
    }
    const reqPort = rawPort === undefined ? 5173 : Number(rawPort);
    if (!Number.isInteger(reqPort) || reqPort < 0 || reqPort > 65535) {
      die(`--port must be an integer between 0 and 65535 (got "${rawPort}")`);
    }
    const { port } = await startServer(root, reqPort, createPreview({ sceneUrl: `/${relUrl}${query && `?${query}`}`, width, height, fps })).catch((err) => {
      if (err && err.code === 'EADDRINUSE') {
        die(`Port ${reqPort} is already in use. Pass --port <n> (or --port 0 for a random port).`);
      }
      throw err;
    });
    console.log(`Serving ${root}\nPreview (play, pause, step; reloads when you save): http://localhost:${port}${PREVIEW_PATH}\nOnly the scene, as a real-time loop: http://localhost:${port}/${relUrl}?live${query && `&${query}`}\nCtrl+C to stop.`);
    return;
  }

  const scale = parseNumberOpt(o.scale, 1, '--scale', { min: 0, exclusiveMin: true });
  if (width % 2 || height % 2) die('--width and --height must be even numbers (required by yuv420p/H.264)');
  // Headless Chrome stops answering screenshot requests when the viewport is shorter than about 160 px.
  if (height < 160) die('--height must be at least 160 (shorter viewports make headless Chrome hang). Render larger and downscale the file with ffmpeg if you need a tiny video.');
  let stills = null;
  if (o.stills !== undefined) {
    if (o.stills === true || String(o.stills).trim() === '') die('--stills must be a comma-separated list of seconds, e.g. 0,2.5,5');
    const parts = String(o.stills).split(',');
    if (parts.some((p) => p.trim() === '')) die('--stills must be a comma-separated list of seconds, e.g. 0,2.5,5');
    stills = parts.map(Number);
    if (stills.some((n) => !Number.isFinite(n) || n < 0)) die('--stills must be a comma-separated list of non-negative seconds, e.g. 0,2.5,5');
  }
  const check = !!o.check;
  if (check && stills) die('--check cannot be combined with --stills');
  const alpha = !!o.alpha;
  if (o.out === true || (o.out !== undefined && !String(o.out).trim())) die('--out needs a file or folder path');
  const out = o.out !== undefined ? o.out : (stills ? 'stills' : alpha ? 'out.webm' : 'out.mp4');
  const ext = path.extname(out).toLowerCase();
  // The file is written in the format its extension names; anything else used to be an MP4 under another name.
  // A PNG sequence: the name holds a frame-number pattern such as %05d (ffmpeg's image2 naming).
  const sequence = !stills && !check && ext === '.png' && /%0?\d*d/.test(path.basename(out));
  if (!stills && !check && ext === '.png' && !sequence) die(`for a PNG sequence put the frame number in the name, e.g. --out frames/frame_%05d.png (got "${out}")`);
  if (sequence && (/%(?!0?\d*d)/.test(path.basename(out).replace(/%0?\d*d/, '')) || path.basename(out).match(/%0?\d*d/g).length > 1)) {
    die(`--out ${out}: use one frame-number pattern (%05d) and no other % in the file name`);
  }
  if (!stills && !check && ext === '.gif') die('--out cannot be a .gif: render an .mp4 and add --gif for a GIF copy');
  if (!stills && !check && !sequence && !['.mp4', '.m4v', '.mov', '.webm'].includes(ext)) {
    die(`--out must end in .mp4, .m4v, .mov or .webm (got "${out}")`);
  }
  // --stills writes a folder of PNGs, or one PNG when --out names a .png file.
  const stillFile = stills && ext === '.png' ? out : null;
  if (fromFrames && sequence) die('--from-frames makes a video: --out must end in .mp4, .m4v, .mov or .webm');
  if (stills && ['.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) die('--stills writes PNG files: use --out name.png for one still, or a folder name');
  if (stillFile && stills.length !== 1) die(`--out ${out} holds one still, but --stills lists ${stills.length}; give a folder name instead`);
  if (stillFile && o.sheet) die('--sheet needs a folder: use --out stills instead of a .png file');
  if (!stills && !check && alpha && !sequence && !['.webm', '.mov'].includes(ext)) die('--alpha needs an output ending in .webm (VP9), .mov (ProRes 4444) or a PNG sequence, e.g. --out logo.webm');
  const usePng = !!o.png || alpha || sequence; // a PNG sequence is lossless, so the capture is too
  const blur = parseNumberOpt(o.blur, 1, '--blur', { min: 1, integer: true });
  const shutter = parseNumberOpt(o.shutter, 0.5, '--shutter', { min: 0, exclusiveMin: true });
  const workersAuto = o.workers === 'auto';
  const workers = workersAuto ? 1 : parseNumberOpt(o.workers, 1, '--workers', { min: 1, integer: true });
  const timeout = parseNumberOpt(o.timeout, 60, '--timeout', { min: 0, exclusiveMin: true });
  if (o.preset === true || (o.preset !== undefined && !String(o.preset).trim())) die('--preset needs an x264 preset name (e.g. veryfast, medium, slow)');
  const preset = o.preset !== undefined ? String(o.preset) : 'veryfast';
  const crf = parseNumberOpt(o.crf, 18, '--crf', { min: 0, max: 51, integer: true });
  const t0 = parseNumberOpt(o.start, 0, '--start', { min: 0 });
  const endOpt = o.end !== undefined ? parseNumberOpt(o.end, 0, '--end', { min: 0 }) : undefined;
  const durationOpt = o.duration !== undefined ? parseNumberOpt(o.duration, 0, '--duration', { min: 0, exclusiveMin: true }) : undefined;
  if (!stills && endOpt !== undefined && !(endOpt > t0)) die(`--end (${endOpt}s) must be after --start (${t0}s)`);
  if (!stills && endOpt !== undefined && durationOpt !== undefined) {
    console.error(`Warning: --end and --duration were both given; using --end ${endOpt}s and ignoring --duration ${durationOpt}s.`);
  }
  const mode = o.gl === undefined ? 'auto' : String(o.gl);
  if (o.gl === true || !['auto', 'gpu', 'software'].includes(mode)) {
    die(`--gl must be one of: auto, gpu, software (got "${o.gl === true ? '' : o.gl}")`);
  }
  const compositing = o.compositing === undefined ? 'auto' : String(o.compositing);
  if (o.compositing === true || !['auto', 'gpu', 'cpu'].includes(compositing)) {
    die(`--compositing must be one of: auto, gpu, cpu (got "${o.compositing === true ? '' : o.compositing}")`);
  }
  // CPU compositing from the start with --compositing cpu; with auto, switched on below if screenshots are slow.
  let cpuCompositing = compositing === 'cpu';
  if (o.audio === true || (o.audio !== undefined && !String(o.audio).trim())) die('--audio needs an audio file path');
  const musicFile = o.audio !== undefined ? o.audio : null;
  if (musicFile && !fs.existsSync(musicFile)) die(`audio file not found: ${musicFile}`);
  if (o.sfx === true) die('--sfx needs a JSON file of sound cues');
  const sfx = o.sfx !== undefined ? readSoundCues(String(o.sfx)) : null;
  // With --sfx the music and the cues are mixed into one track up front (premixSound, below), and that track is used
  // as if it were the --audio file, starting at scene time 0: the envelope, --start and --audio-fade all follow it.
  let audioFile = musicFile;
  const hasSound = Boolean(musicFile || sfx);
  if (o.loudnorm !== undefined && !hasSound) die('--loudnorm needs --audio or --sfx');
  const loudnorm = o.loudnorm === undefined ? null : o.loudnorm === true ? -14 : parseNumberOpt(o.loudnorm, -14, '--loudnorm', { min: -70, max: -5 });
  if (o['audio-fade'] !== undefined && !hasSound) die('--audio-fade needs --audio or --sfx');
  const audioFade = parseNumberOpt(o['audio-fade'], 0, '--audio-fade', { min: 0 });
  if (o['audio-start'] !== undefined && !musicFile) die('--audio-start needs --audio');
  // Second of the track that plays at scene time 0.
  let audioStart = parseNumberOpt(o['audio-start'], 0, '--audio-start', { min: 0 });
  // Extra files next to the video: video.mp4 -> video.poster.png and video.gif.
  // For a sequence, the name without its frame number: frames/frame_%05d.png -> frames/frame.
  const outBase = path.join(path.dirname(out), path.basename(out, path.extname(out)).replace(/[-_.]?%0?\d*d/, '') || 'sequence');
  if (sequence && hasSound) die('a PNG sequence has no sound track: render an .mp4 or .mov for --audio or --sfx, or add the sound in your editor');
  if ((o.poster !== undefined || o.gif) && (stills || check)) die('--poster and --gif work with a video render (use --stills for single frames)');
  const posterAt = o.poster === undefined ? undefined : o.poster === true ? null : parseNumberOpt(o.poster, 0, '--poster', { min: 0 });
  const gif = !!o.gif;
  const shareMB = o.share === undefined ? null : o.share === true ? 10 : parseNumberOpt(o.share, 10, '--share', { min: 0, exclusiveMin: true });
  if (shareMB && (stills || check || sequence)) die('--share works with a video render');
  if (shareMB && alpha) die('--share writes an MP4, which has no transparency; render without --alpha for a copy to share');
  if (gif && alpha) die('--gif cannot keep a transparent background; render without --alpha for a GIF');
  if (o['cache-dir'] === true || (o['cache-dir'] !== undefined && !String(o['cache-dir']).trim())) die('--cache-dir needs a folder path');
  const qaStrict = !!o['qa-strict'];
  const qa = !!o.qa || qaStrict;
  if (o['qa-white'] !== undefined && !qa) die('--qa-white needs --qa');
  const qaWhite = Math.round(255 * parseNumberOpt(o['qa-white'], 0.98, '--qa-white', { min: 0, exclusiveMin: true, max: 1 }));
  if (o['qa-allow'] !== undefined && !qa) die('--qa-allow needs --qa');
  const qaAllow = parseQaAllow(o['qa-allow']);
  const qaLoop = !!o['qa-loop'];
  if (qaLoop && !qa) die('--qa-loop needs --qa');
  if (qaLoop && stills) die('--qa-loop checks a video render, not --stills');
  if (qa && check) die('--qa works with a video render or --stills, not with --check');
  const qaFile = qa ? `${path.resolve(sequence ? outBase : out)}.qa.json` : null;
  const textSamples = [];

  if (fromFrames) {
    if (!which('ffmpeg')) die(`ffmpeg not found on PATH. ${installHint('ffmpeg')}`);
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    await renderFrames(findFrames(o['from-frames']), { out, outBase, ext, fps, alpha, crf, preset, start: t0, end: endOpt ?? (durationOpt !== undefined ? t0 + durationOpt : undefined),
      musicFile, audioStart, audioFade, sfx, loudnorm, posterAt, gif, shareMB, qa, qaFile, qaWhite, qaAllow, qaLoop, qaStrict });
    return;
  }

  if (typeof WebSocket !== 'function') die(`Node.js 22 or newer is needed, and this is ${process.version}. ${installHint('node')}`);
  const chromePath = findChrome();
  if (!chromePath) die(`Chrome/Edge not found. ${installHint('chrome')} If it is installed somewhere else, set CHROME_PATH to its executable.`);
  // Without this check a missing ffmpeg shows up as a render that never finishes (nothing drains the pipe).
  if (((!stills && !check) || o.sheet || hasSound || qa) && !which('ffmpeg')) die(`ffmpeg not found on PATH. ${installHint('ffmpeg')}`);

  const { server, port } = await startServer(root);
  const origin = `http://127.0.0.1:${port}`;
  const url = `${origin}/${relUrl}${query && `?${query}`}`;
  const cache = o['no-cache'] ? null
    : { dir: o['cache-dir'] !== undefined ? path.resolve(o['cache-dir']) : path.join(os.homedir(), '.cache', 'cinematic-3d-video'), origin };

  const sessions = [];
  const children = new Set();
  const workDir = stills || check || sequence ? null : `${path.resolve(out)}.work`;
  let soundDir = null; // the premixed --sfx track, deleted with the rest
  let cleaned = false;
  const cleanup = async () => {
    if (cleaned) return;
    cleaned = true;
    for (const c of children) { try { c.kill(); } catch { /* already exited */ } }
    // Close every browser at once; each close() waits up to a few seconds for Chrome to exit and release its profile.
    await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => { /* ignore */ })));
    try { server.close(); } catch { /* ignore */ }
    if (workDir) { try { fs.rmSync(workDir, { recursive: true, force: true }); } catch { /* ignore */ } }
    if (soundDir) { try { fs.rmSync(soundDir, { recursive: true, force: true }); } catch { /* ignore */ } }
  };
  const onSignal = (sig) => {
    console.error(`\nInterrupted (${sig}), cleaning up...`);
    cleanup().finally(() => process.exit(sig === 'SIGINT' ? 130 : 143));
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    let software = mode === 'software';
    const open = async (sw, audio, probeGl = false) => {
      const s = await openSession(chromePath, { width, height, scale, verbose: !!o.verbose, alpha, cache, audio, software: sw, cpuCompositing, children, probeGl });
      sessions.push(s);
      return s;
    };
    const closeAll = async () => { while (sessions.length) await sessions.pop().close(); };

    // The audio envelope needs the video length, which comes from the scene, so the first page load is a probe
    // of the WebGL backend only; real sessions are opened after the duration is known.
    let probe = await open(software, undefined, true);
    let glName = probe.gl;
    if (!glName && mode === 'auto') {
      await closeAll();
      console.error('No hardware WebGL in headless Chrome, switching to software rendering (slower).');
      software = true;
      probe = await open(true, undefined, true);
      glName = probe.gl;
    }
    if (!glName) die('WebGL is not available in headless Chrome on this machine. Try --gl software.');
    console.error(`WebGL renderer: ${glName}`);

    const prepare = async ({ S, brokenBy }) => {
      const deadline = Date.now() + timeout * 1000;
      const notReady = 'The scene never set window.__ready = true. See references/contract.md (check the page console output above for errors).';
      // A page stuck in a loop never answers, so every call is bounded by the --timeout deadline, not only the polling.
      const bounded = (p) => withTimeout(p, Math.max(1000, deadline - Date.now()),
        `The scene did not answer within --timeout ${timeout}s (is a script stuck in an endless loop?). ${notReady}`);
      let brokenSince = null;
      await bounded(S('Page.navigate', { url }));
      while (!(await bounded(evaluate(S, 'window.__ready === true')))) {
        if (Date.now() > deadline) die(notReady);
        // Broken for BROKEN_MS on end: the rest of --timeout would be spent waiting for nothing.
        const why = o['allow-errors'] ? null : brokenBy();
        if (!why) brokenSince = null;
        else if (Date.now() - (brokenSince ??= Date.now()) >= BROKEN_MS) {
          die(`The scene stopped with an error before it set window.__ready = true: ${why}\nFix the scene, or pass --allow-errors to wait for the whole --timeout (${timeout}s) anyway.`);
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      if (!(await bounded(evaluate(S, 'typeof window.seek === "function"')))) die('The scene did not define window.seek(t). See references/contract.md.');
    };

    await prepare(probe);
    const sceneDuration = await evaluate(probe.S, 'window.__duration');
    const t1 = endOpt !== undefined ? endOpt : durationOpt !== undefined ? t0 + durationOpt : sceneDuration;
    if (!stills && endOpt === undefined && durationOpt === undefined && Number.isFinite(sceneDuration) && sceneDuration > 0 && t0 >= sceneDuration) {
      die(`--start ${t0}s is at or past the end of the scene (window.__duration = ${sceneDuration}s). Pick an earlier --start, or pass --end or --duration.`);
    }
    // Most scenes hold their last picture after the end, so a mistyped time looks like a normal frame.
    const sceneEnd = Number.isFinite(sceneDuration) && sceneDuration > 0 ? sceneDuration : Infinity;
    const late = stills ? stills.filter((t) => t > sceneEnd) : [];
    if (late.length) console.error(`Note: --stills ${late.join(', ')}: after the end of the scene (${sceneEnd}s)`);
    if (posterAt !== undefined && posterAt !== null && (posterAt > t1 || posterAt < t0)) console.error(`Note: --poster ${posterAt}: outside the rendered part (${t0}s to ${t1}s), so this picture is not in the video`);
    if (!stills && !(t1 > t0)) die('Unknown duration: pass --duration, or have the scene set window.__duration.');

    if (sfx && !check) {
      soundDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c3v-sound-'));
      audioFile = mixCues({ musicFile, audioStart, audioFade, sfx, end: stills ? Math.max(...stills) : t1, stills: Boolean(stills), dir: soundDir });
      audioStart = 0;
    }

    let audio = null;
    if (audioFile && !stills) {
      audio = analyseAudio(audioFile, t1 + 1, audioStart);
      if (!audio.rms.length) die(`--audio-start ${audioStart}s is at or past the end of the track`);
      console.error(`Audio envelope: ${audio.rms.length} samples (${audio.rate}/s) injected as window.__audio`);
      await closeAll();
      probe = await open(software, audio);
      await prepare(probe);
    } else if (audioFile && stills) {
      audio = analyseAudio(audioFile, Math.max(...stills) + 1, audioStart);
      await closeAll();
      probe = await open(software, audio);
      await prepare(probe);
    }

    // --compositing auto: when the screenshot itself is the slow step (about 600 ms at any size on an AMD laptop with
    // GPU compositing), restart Chrome with CPU compositing before anything is captured. Software WebGL already
    // composites on the CPU, and --check takes no screenshots.
    let warm = check; // captureSpeed() takes screenshots too, so a Chrome that stays needs no warm-up of its own
    if (compositing === 'auto' && !software && !check) {
      const ms = await captureSpeed(probe.S, t0);
      warm = true;
      if (ms >= SLOW_CAPTURE.ms) {
        console.error(`Screenshots took about ${Math.round(ms)} ms each; restarting Chrome with --disable-gpu-compositing (WebGL stays on the GPU; --compositing gpu keeps the GPU compositor).`);
        cpuCompositing = true;
        await closeAll();
        probe = await open(software, audio);
        await prepare(probe);
        warm = false;
      }
    }
    if (!warm) await warmUp(probe.S, t0);

    const fontReport = await missingFonts(probe.S, !!o.verbose);
    const missingFontLines = fontReport ? fontLines(fontReport) : [];
    if (!check) for (const line of missingFontLines) console.error(`Note: font ${line}`);

    if (check) {
      const mid = (t0 + t1) / 2;
      await evaluate(probe.S, `window.seek(${t0});`);
      await evaluate(probe.S, `window.seek(${mid});`);
      if (probe.errors.length) {
        die(`scene reported ${probe.errors.length} error(s):\n  - ${probe.errors.join('\n  - ')}`);
      }
      console.log(`OK  WebGL: ${glName}`);
      for (const line of missingFontLines) console.log(`WARN  Fonts: ${line}`);
      if (!fontReport) console.log('SKIP  Fonts: Chrome could not say which fonts it used (--verbose shows why)');
      else if (!missingFontLines.length) console.log('OK  Fonts: every font the page asks for is available');
      console.log(`OK  Contract: window.__ready = true, window.seek(t) verified at ${t0}s and ${mid.toFixed(2)}s`);
      console.log(`OK  Duration: ${(t1 - t0).toFixed(2)}s (${t0}s..${t1}s)`);
      console.log('OK  No page errors or failed loads');
      return;
    }

    // Exceptions thrown outside seek() (timers, promises, rAF callbacks), console.error and failed loads do not stop
    // the render, so they are counted here and turn the exit code non-zero once the output has been written.
    const failOnPageErrors = (used) => {
      const errs = used.flatMap((s) => s.errors);
      if (!errs.length) return;
      const shown = errs.slice(0, 10).join('\n  - ') + (errs.length > 10 ? `\n  - ... and ${errs.length - 10} more` : '');
      const list = `the scene reported ${errs.length} error(s) during the render:\n  - ${shown}`;
      if (o['allow-errors']) { console.error(`Warning: ${list}\n(--allow-errors: exiting with code 0)`); return; }
      die(`${list}\nThe output was written but may be wrong. Fix the scene, or pass --allow-errors to accept it.`);
    };

    // textAt: with --qa, the frame time under which the page's text boxes are recorded (read in the same call).
    // cover: whether this frame is also checked for objects in front of 3D text (window.__qaSkipCover tells trackText).
    const grab = async (S, t, textAt = null, png = usePng || stills, cover = true) => {
      const rects = await withTimeout(
        evaluate(S, `(async () => { window.seek(${t}); await Promise.race([new Promise(r => requestAnimationFrame(() => r())), new Promise(r => setTimeout(r, 500))]); ${textAt === null ? '' : `window.__qaSkipCover = ${!cover};`} return ${textAt === null ? 'null' : TEXT_PROBE}; })()`),
        60000, `window.seek(${t}) did not return within 60 s (is the scene stuck in an endless loop?)`);
      if (textAt !== null) textSamples.push({ t: textAt, rects, cover });
      return capture(S, png ? { format: 'png', optimizeForSpeed: true } : { format: 'jpeg', quality: 92 },
        `Chrome did not return a screenshot for t=${t}s within 60 s (is the scene stuck, or the viewport too small?)`);
    };

    // --qa contrast: redraw the moments to check with the text hidden and capture the area behind each text. With
    // --alpha what will be behind the text is not known yet, so it is not checked.
    const checkContrast = async (S) => {
      if (alpha) return { warnings: [], ratios: null };
      const captureBehind = async (t, { hidePage, showHtml = false }) => {
        await withTimeout(evaluate(S, `(async () => { if (typeof window.__qaHideText === 'function') window.__qaHideText(${hidePage}); window.seek(${t}); ${showHtml ? SHOW_TEXT : HIDE_TEXT}; await Promise.race([new Promise((r) => requestAnimationFrame(() => r())), new Promise((r) => setTimeout(r, 500))]); })()`), 60000, `window.seek(${t}) did not return within 60 s`);
        try {
          return await capture(S, { format: 'png', optimizeForSpeed: true }, `Chrome did not return a screenshot for t=${t}s`);
        } finally { await evaluate(S, `${SHOW_TEXT}; if (typeof window.__qaHideText === 'function') window.__qaHideText(false)`); }
      };
      return qaContrast(textSamples, { width, height, capture: captureBehind });
    };

    // ---- stills (+ optional contact sheet)
    if (stills) {
      fs.mkdirSync(stillFile ? path.dirname(path.resolve(out)) : out, { recursive: true });
      const files = [];
      for (const t of stills) {
        const file = stillFile ?? path.join(out, `frame_${stillName(t)}s.png`);
        fs.writeFileSync(file, await grab(probe.S, t, qa ? t : null));
        files.push(file);
        console.error('wrote ' + file);
      }
      let qaResult = null;
      if (qa) {
        const qaStart = Date.now();
        const frames = files.map((f) => qaStill(f, { width, height, white: qaWhite }));
        const picture = qaPicture(frames, stills, { stills: true, duration: sceneDuration, alpha });
        const contrast = await checkContrast(probe.S);
        const textWarnings = [...qaText(textSamples, { width, height, stills: true }), ...contrast.warnings];
        if (contrast.ratios) picture.metrics = { ...picture.metrics, textContrast: contrast.ratios };
        qaResult = qaReport({ file: qaFile, out, kind: 'stills', width, height, duration: sceneDuration, picture, textWarnings, white: qaWhite, ms: Date.now() - qaStart, allow: qaAllow });
      }
      // The contact sheet comes after --qa, so stills with a warning can be framed in red and labelled with its checks.
      if (o.sheet && files.length) {
        const marks = stills.map((t) => [...new Set((qaResult?.warnings || []).filter((w) => w.start - 1e-6 <= t && t <= w.end + 1e-6).map((w) => w.check))].sort((x, y) => QA_CHECKS.indexOf(x) - QA_CHECKS.indexOf(y)));
        const n = files.length;
        // Portrait and square stills go side by side: two per row made a sheet 3412 px high out of four 1080x1920 stills.
        const tall = height >= width;
        const cols = n === 1 ? 1 : Math.min(n, tall ? 5 : n > 4 ? 3 : 2);
        const rows = Math.ceil(n / cols);
        const cellW = Math.min(width, Math.floor(1920 / (tall && n > 1 ? Math.max(cols, 4) : cols) / 2) * 2), cellH = Math.round(cellW * height / width / 2) * 2;
        const args = ['-y', '-hide_banner', '-loglevel', 'error', '-nostdin'];
        files.forEach((f) => args.push('-i', f));
        // ffmpeg's drawtext finds fonts through fontconfig, which has no config on Windows (it crashes there), so give it
        // a font file. If drawtext still fails (an ffmpeg build without it), the sheet is written without labels.
        const font = sheetFont();
        // Label size from the cell's width (as if it were 16:9), so tall portrait cells do not get huge labels.
        const fontSize = Math.max(10, Math.round(Math.min(cellH, (cellW * 9) / 16) / 14));
        const fontArg = font ? `fontfile='${font}':` : '';
        const label = (i) => `,drawtext=${fontArg}text='${stills[i]}s':x=8:y=8:fontsize=${fontSize}:fontcolor=white:box=1:boxcolor=black@0.5` +
          (marks[i].length ? `,drawtext=${fontArg}text='QA\\: ${marks[i].join(', ')}':x=8:y=h-th-8:fontsize=${fontSize}:fontcolor=white:box=1:boxcolor=0xd01c1c@0.9:boxborderw=4` : '');
        const frame = (i) => (marks[i].length ? `,drawbox=x=0:y=0:w=iw:h=ih:color=0xd01c1c:t=${Math.max(3, Math.round(cellW / 160))}` : '');
        const layout = files.map((_, i) => `${(i % cols) * cellW}_${Math.floor(i / cols) * cellH}`).join('|');
        const build = (labels) => [...args, '-filter_complex',
          files.map((_, i) => `[${i}:v]scale=${cellW}:${cellH}${frame(i)}${labels ? label(i) : ''}[v${i}]`).join(';') + ';' +
          (n === 1 ? '[v0]null[o]' : files.map((_, i) => `[v${i}]`).join('') + `xstack=inputs=${n}:layout=${layout}:fill=black[o]`),
          '-map', '[o]', '-frames:v', '1', path.join(out, 'sheet.png')];
        let r = spawnSync('ffmpeg', build(true));
        if (r.status !== 0) {
          console.error('contact sheet: drawtext failed, writing it without time labels');
          r = spawnSync('ffmpeg', build(false));
        }
        if (r.status !== 0) console.error('could not build the contact sheet: ' + r.stderr);
        else {
          const marked = marks.filter((m) => m.length).length;
          console.error(`wrote ${path.join(out, 'sheet.png')} (${cols}x${rows}${marked ? `, ${marked} framed in red by --qa` : ''})`);
        }
      }
      failOnPageErrors([probe]);
      if (qaStrict && !qaResult.ok) die(`--qa-strict: QA reported ${qaResult.warnings.length} warning(s)`);
      return;
    }

    // ---- video
    const total = Math.max(1, Math.round((t1 - t0) * fps));
    if (shareMB) sharePlan({ maxMB: shareMB, seconds: total / fps, width, height, fps, sound: hasSound }); // an impossible size stops here, not after the render
    let nWorkers = workers;
    if (workersAuto) {
      const a = autoWorkers({ captures: total * blur, width, height, scale });
      nWorkers = a.n;
      console.error(`--workers auto: ${a.n} (${a.why})`);
    }
    // Each worker renders a block of `per` frames. Drop workers that would be left without a block (9 frames over 4
    // workers is 3+3+3, not 3+3+3+0): ffmpeg fails on an empty input.
    const per = Math.ceil(total / Math.min(nWorkers, total));
    nWorkers = Math.ceil(total / per);
    if (workDir) {
      fs.rmSync(workDir, { recursive: true, force: true });
      fs.mkdirSync(workDir, { recursive: true });
    }
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });

    const faststart = faststartArgs({ ext, alpha });

    // Path of frame i of a sequence (ffmpeg's %05d naming), replacing only in the file name so % in a folder name stays intact.
    const frameFile = (i) => path.join(path.dirname(out), path.basename(out).replace(/%(0?)(\d*)d/, (_, zero, n) => String(i).padStart(Number(n) || 0, zero ? '0' : ' ')));
    // Input arguments that read the finished output back (the video file, or the numbered PNGs at the render's rate).
    let finished = ['-framerate', String(fps), '-start_number', '0', '-i', out];

    let done = 0;
    const started = Date.now();
    // A terminal gets one line rewritten in place; a log file or CI gets a new line about every 10% instead of
    // thousands of carriage returns.
    const tty = Boolean(process.stderr.isTTY);
    const step = Math.max(1, Math.ceil(total / 10));
    let lastLogged = 0;
    const progress = () => {
      if (done !== total && (tty ? done % 10 !== 0 : done - lastLogged < step)) return;
      lastLogged = done;
      const rate = done / Math.max(0.001, (Date.now() - started) / 1000);
      const line = `  frame ${done}/${total}  ${rate.toFixed(1)} fps  eta ${Math.max(0, Math.round((total - done) / rate))}s`;
      process.stderr.write(tty ? `\r${line}   ` : `${line}\n`);
    };

    // Motion blur: capture `blur` sub-frames around each frame time and let ffmpeg average them (tmix),
    // keeping every blur-th result. The shutter is centred on the frame time.
    const renderChunk = async (S, i0, i1, file) => {
      const enc = encoderArgs({ ext, alpha, sequence, crf, preset });
      const vf = [];
      if (blur > 1) vf.push(`tmix=frames=${blur}`, `select='eq(mod(n,${blur}),${blur - 1})'`, 'setpts=PTS-STARTPTS');
      if (scale !== 1) vf.push(`scale=${width}:${height}:flags=lanczos`);
      vf.push(enc.vf);
      const ffArgs = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps * blur), '-c:v', usePng ? 'png' : 'mjpeg', '-i', '-',
        '-vf', vf.join(','), '-r', String(fps), ...enc.args, ...(sequence ? ['-start_number', String(i0)] : []), file];
      const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
      children.add(ff);
      let ffFailed = null;
      ff.on('error', (e) => { ffFailed = e.code === 'ENOENT' ? 'ffmpeg not found on PATH' : String(e); });
      ff.stdin.on('error', () => { /* surfaced through the exit code */ });
      let ffClosed = false;
      const ffExit = new Promise((resolve) => ff.on('close', (c) => { children.delete(ff); ffClosed = true; resolve(c); }));
      for (let i = i0; i < i1 && !ffFailed && !ffClosed; i++) {
        for (let j = 0; j < blur && !ffFailed && !ffClosed; j++) {
          const t = t0 + i / fps + (blur > 1 ? ((j + 0.5) / blur - 0.5) * shutter / fps : 0);
          const buf = await grab(S, t, qa && j === Math.floor(blur / 2) ? t0 + i / fps : null, undefined, i % coverEvery(fps) === 0);
          if (ffFailed || ffClosed) break;
          if (!ff.stdin.write(buf)) await Promise.race([once(ff.stdin, 'drain'), ffExit]); // ffmpeg may die mid-render
        }
        if (ffFailed || ffClosed) break;
        done++;
        progress();
      }
      ff.stdin.end();
      const code = await ffExit;
      if (ffFailed) die(ffFailed);
      if (code !== 0) die(`ffmpeg exited with code ${code}`);
    };

    // Extra Chrome instances for --workers, started together; each renders one contiguous block of frames.
    // allSettled, so a failed start never leaves another instance launching after cleanup has run.
    const launches = await Promise.allSettled(Array.from({ length: nWorkers - 1 }, async () => {
      const s = await open(software, audio);
      await prepare(s);
      await warmUp(s.S, t0);
      return s;
    }));
    const failed = launches.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
    const pool = [probe, ...launches.map((r) => r.value)];
    console.error(`Rendering ${total} frames (${t0}s to ${(t0 + total / fps).toFixed(2)}s) at ${width}x${height}${scale !== 1 ? ` (captured at ${scale}x)` : ''}, ${fps} fps`
      + `${blur > 1 ? `, motion blur x${blur}` : ''}${nWorkers > 1 ? `, ${nWorkers} workers` : ''}${alpha ? ', alpha' : ''}`);

    // A sequence is written straight to its files, each worker numbering from its first frame.
    const parts = pool.map((_, k) => (sequence ? out : path.join(workDir, `part${k}${ext}`)));
    await Promise.all(pool.map((s, k) => renderChunk(s.S, k * per, Math.min(total, (k + 1) * per), parts[k])));
    if (tty) process.stderr.write('\n');

    let video = parts[0];
    if (parts.length > 1 && !sequence) {
      const list = path.join(workDir, 'list.txt');
      fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
      video = path.join(workDir, `merged${ext}`);
      const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-nostdin', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', ...faststart, video]);
      if (r.status !== 0) die('could not join the rendered parts: ' + r.stderr);
    }
    if (audioFile) {
      const final = path.join(workDir, `final${ext}`);
      // The envelope was decoded up to a second past the video, so it shows whether the track (from --start on) runs out
      // first. With --sfx over music the fade was put on the music in the mix (mixCues): the cues keep their level.
      muxSound({ video, final, ext, audioFile, from: audioStart + t0, seconds: total / fps, soundSeconds: audio.rms.length / audio.rate - t0, loudnorm, audioFade: sfx && musicFile ? 0 : audioFade, faststart });
      video = final;
    }
    const saved = sequence ? out : await placeVideo(video, out);
    if (!sequence) finished = ['-i', saved];
    console.error(`Done: ${saved}${sequence ? ` (${total} files, ${frameFile(0)} to ${frameFile(total - 1)})` : ''}  (${((Date.now() - started) / 1000).toFixed(1)} s)`);
    // Frames of an earlier, longer render with the same name are not deleted, but they would be imported with these.
    if (sequence && fs.existsSync(frameFile(total))) console.error(`Warning: ${frameFile(total)} and maybe more are left from an earlier render; delete them before importing the sequence.`);
    if (posterAt !== undefined) {
      // Captured from the page as PNG (not decoded from the compressed video), at the output size.
      const t = posterAt ?? t0 + total / fps / 2;
      const file = `${outBase}.poster.png`;
      const shot = await grab(probe.S, t, null, true);
      if (scale === 1) fs.writeFileSync(file, shot);
      else {
        const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'png_pipe', '-i', '-', '-vf', `scale=${width}:${height}:flags=lanczos`, file], { input: shot });
        if (r.status !== 0) die('could not write the poster: ' + r.stderr);
      }
      console.error(`wrote ${file} (t=${+t.toFixed(3)}s)`);
    }
    if (gif) writeGif(finished, `${outBase}.gif`, { width, height, fps });
    if (shareMB) writeShare(saved, `${outBase}.share.mp4`, { maxMB: shareMB, seconds: total / fps, width, height, fps, sound: hasSound });
    let qaResult = null;
    if (qa) {
      const qaStart = Date.now();
      const frames = await qaVideoFrames(finished, { width, height, white: qaWhite, vp9Alpha: alpha && ext === '.webm' });
      const times = frames.map((_, i) => t0 + i / fps);
      const picture = qaPicture(frames, times, { stills: false, fps, alpha, loop: qaLoop });
      const contrast = await checkContrast(probe.S);
      const textWarnings = [...qaText(textSamples, { width, height, stills: false, fps }), ...contrast.warnings];
      if (contrast.ratios) picture.metrics = { ...picture.metrics, textContrast: contrast.ratios };
      qaResult = qaReport({ file: qaFile, out: saved, kind: 'video', width, height, fps, duration: t1 - t0, picture, textWarnings, white: qaWhite, ms: Date.now() - qaStart, allow: qaAllow });
    }
    if (saved !== out) die(placedElsewhere(out, saved));
    failOnPageErrors(pool);
    if (qaStrict && !qaResult.ok) die(`--qa-strict: QA reported ${qaResult.warnings.length} warning(s)`);
    if (hello) console.log(helloDone(out));
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await cleanup();
  }
}

// Do not force process.exit(0): an active --serve HTTP server must keep the
// event loop alive until the user presses Ctrl+C. Setting exitCode on errors
// still lets Node drain/close resources created by the renderer.
main().catch((e) => {
  console.error('\nError: ' + (e && e.message ? e.message : e));
  process.exitCode = 1;
});
