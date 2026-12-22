// --from-frames: a video from PNG frames that another program rendered (Blender), with the sound, --qa, poster and GIF
// of a normal render.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyseAudio, mixCues, muxSound } from './audio.mjs';
import { encoderArgs, faststartArgs, sharePlan, writeGif, writeShare } from './encode.mjs';
import { qaPicture, qaVideoFrames } from './qa-picture.mjs';
import { qaReport } from './qa-report.mjs';
import { die, placedElsewhere, placeVideo } from './util.mjs';

// Options that steer Chrome or the scene. The frames are finished pictures, so these would silently do nothing.
const SCENE_ONLY = ['stills', 'sheet', 'check', 'serve', 'port', 'root', 'size', 'width', 'height', 'scale', 'blur', 'shutter', 'workers', 'gl',
  'compositing', 'query', 'timeout', 'png', 'no-cache', 'cache-dir', 'allow-errors'];

/** Stops on options that make no sense with --from-frames. */
export function checkFrameOptions(o) {
  if (o._.length) die(`--from-frames takes no scene (got "${o._[0]}")`);
  const bad = SCENE_ONLY.filter((name) => o[name] !== undefined);
  if (bad.length) die(`${bad.map((n) => `--${n}`).join(', ')} cannot be used with --from-frames: the frames are already rendered, and the video has their size`);
}

/** Size and transparency from a PNG's header; null when the file is not a complete PNG (a render that was cut off). */
function pngInfo(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size, head = Buffer.alloc(26), tail = Buffer.alloc(12);
    if (size < 57) return null;
    fs.readSync(fd, head, 0, 26, 0);
    fs.readSync(fd, tail, 0, 12, size - 12);
    if (head.toString('latin1', 1, 4) !== 'PNG' || tail.toString('latin1', 4, 8) !== 'IEND') return null;
    return { width: head.readUInt32BE(16), height: head.readUInt32BE(20), alpha: head[25] === 4 || head[25] === 6 };
  } finally { fs.closeSync(fd); }
}

/**
 * Finds the numbered PNGs. input: a folder with one set of them (frames), or a name with a number pattern
 * (frames/frame_%04d.png). Returns { dir, files, pattern, first, width, height, alpha }; files are names in frame order.
 */
export function findFrames(input) {
  if (input === true || !String(input).trim()) die('--from-frames needs the folder with the PNG frames, e.g. --from-frames frames');
  const full = path.resolve(String(input));
  const isDir = fs.existsSync(full) && fs.statSync(full).isDirectory();
  const named = /^(.*?)%0?\d*d(\.png)$/i.exec(path.basename(full));
  if (!isDir && !named) die(fs.existsSync(full) ? `--from-frames: ${input} is not a folder; pass the folder, or a name such as frames/frame_%04d.png` : `--from-frames: folder not found: ${input}`);
  const dir = isDir ? full : path.dirname(full);
  if (!fs.existsSync(dir)) die(`--from-frames: folder not found: ${dir}`);
  const sets = new Map(); // "frame_" + ".png" -> [{ name, digits }]
  for (const name of fs.readdirSync(dir)) {
    const m = /^(.*?)(\d+)(\.png)$/i.exec(name);
    if (!m || (named && (m[1] !== named[1] || m[3] !== named[2]))) continue;
    const key = `${m[1]}\0${m[3]}`;
    sets.set(key, [...(sets.get(key) || []), { name, digits: m[2] }]);
  }
  if (!sets.size) die(`--from-frames: no numbered PNG files (frame_0001.png, ...) ${named ? `named ${path.basename(full)} ` : ''}in ${dir}`);
  if (sets.size > 1) die(`--from-frames: ${dir} holds more than one set of frames; name one, e.g. ${[...sets.keys()].slice(0, 3).map((k) => path.join(String(input), k.replace('\0', '%04d'))).join(' or ')}`);
  const [[key, found]] = sets, [prefix, ext] = key.split('\0');
  const width = Math.min(...found.map((f) => f.digits.length)); // 0001 -> 4, and 1 ... 10 -> 1: right for padded and plain numbers
  const numbers = found.map((f) => Number(f.digits)), first = numbers.reduce((a, b) => Math.min(a, b)), last = numbers.reduce((a, b) => Math.max(a, b));
  const have = new Set(found.map((f) => f.name)), files = [], missing = [];
  for (let i = first; i <= last && missing.length < 1000; i++) {
    const name = `${prefix}${String(i).padStart(width, '0')}${ext}`;
    (have.has(name) ? files : missing).push(name);
  }
  const some = (list) => list.slice(0, 5).join(', ') + (list.length > 5 ? `, ... (${list.length === 1000 ? 'at least ' : ''}${list.length})` : '');
  if (missing.length) die(`--from-frames: frames are missing between ${first} and ${last}: ${some(missing)}. Render them, or move away frames left from another render.`);
  const infos = files.map((f) => pngInfo(path.join(dir, f)));
  const broken = files.filter((_, i) => !infos[i]);
  if (broken.length) die(`--from-frames: not complete PNG files: ${some(broken)} (was the render stopped?). Render them again.`);
  const other = files.filter((_, i) => infos[i].width !== infos[0].width || infos[i].height !== infos[0].height);
  if (other.length) die(`--from-frames: the frames differ in size: ${files[0]} is ${infos[0].width}x${infos[0].height}, but not ${some(other)}`);
  // ffmpeg's own pattern: a % in the name is written %%. It runs inside the folder, so the folder's name may hold anything.
  return { dir, files, first, pattern: `${prefix.replace(/%/g, '%%')}%0${width}d${ext}`, width: infos[0].width, height: infos[0].height, alpha: infos.every((i) => i.alpha) };
}

/** Encodes the frames and writes everything else that was asked for. The options are parsed and checked in render.mjs. */
export async function renderFrames(src, { out, outBase, ext, fps, alpha, crf, preset, start, end, musicFile, audioStart, audioFade, sfx, loudnorm, posterAt, gif, shareMB,
  qa, qaFile, qaWhite, qaAllow, qaLoop, qaStrict }) {
  const { width, height } = src, seconds = src.files.length / fps;
  if (width % 2 || height % 2) die(`the frames are ${width}x${height}, but video needs an even width and height; render them at ${width + width % 2}x${height + height % 2}`);
  if (alpha && !src.alpha) die('--alpha: the frames have no transparency. In Blender set scene.render.film_transparent = True and color_mode = "RGBA", then render again');
  const i0 = Math.round(start * fps), i1 = end === undefined ? src.files.length : Math.round(end * fps), total = i1 - i0;
  if (i1 > src.files.length || !(total > 0)) die(`the ${src.files.length} frames last ${+seconds.toFixed(3)} s at ${fps} fps, so ${+start.toFixed(3)} s to ${+(end ?? seconds).toFixed(3)} s is not a part of them`);
  const t0 = i0 / fps, t1 = i1 / fps, share = { maxMB: shareMB, seconds: total / fps, width, height, fps, sound: Boolean(musicFile || sfx) };
  if (shareMB) sharePlan(share);

  const workDir = `${path.resolve(out)}.work`;
  let soundDir = null, ff = null;
  const cleanup = () => {
    try { ff?.kill(); } catch { /* already exited */ }
    for (const d of [workDir, soundDir]) if (d) { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* ignore */ } }
  };
  const onSignal = (sig) => { console.error(`\nInterrupted (${sig}), cleaning up...`); cleanup(); process.exit(sig === 'SIGINT' ? 130 : 143); };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.mkdirSync(workDir, { recursive: true });
    let audioFile = musicFile, from = audioStart, audio = null;
    if (sfx) {
      soundDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c3v-sound-'));
      audioFile = mixCues({ musicFile, audioStart, audioFade, sfx, end: t1, dir: soundDir });
      from = 0;
    }
    if (audioFile) {
      audio = analyseAudio(audioFile, t1 + 1, from);
      if (!audio.rms.length) die(`--audio-start ${audioStart}s is at or past the end of the track`);
    }

    const began = Date.now(), enc = encoderArgs({ ext, alpha, crf, preset }), faststart = faststartArgs({ ext, alpha });
    console.error(`Encoding ${total} frames (${src.files[i0]} to ${src.files[i1 - 1]}, ${width}x${height}) at ${fps} fps: ${+(total / fps).toFixed(2)} s`);
    let video = path.join(workDir, `video${ext}`);
    const code = await new Promise((resolve, reject) => {
      ff = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-nostdin', '-f', 'image2', '-pattern_type', 'sequence', '-framerate', String(fps), '-start_number', String(src.first + i0), '-i', src.pattern,
        '-frames:v', String(total), '-vf', enc.vf, '-r', String(fps), ...enc.args, video], { cwd: src.dir, stdio: ['ignore', 'inherit', 'inherit'] });
      ff.on('error', reject);
      ff.on('close', resolve);
    });
    if (code !== 0) die(`ffmpeg exited with code ${code}`);
    if (audioFile) {
      const final = path.join(workDir, `final${ext}`);
      muxSound({ video, final, ext, audioFile, from: from + t0, seconds: total / fps, soundSeconds: audio.rms.length / audio.rate - t0, loudnorm, audioFade: sfx && musicFile ? 0 : audioFade, faststart });
      video = final;
    }
    const saved = await placeVideo(video, out);
    console.error(`Done: ${saved}  (${((Date.now() - began) / 1000).toFixed(1)} s)`);

    if (posterAt !== undefined) {
      const i = Math.min(src.files.length - 1, Math.round((posterAt ?? (t0 + t1) / 2) * fps)), file = `${outBase}.poster.png`;
      fs.copyFileSync(path.join(src.dir, src.files[i]), file);
      console.error(`wrote ${file} (${src.files[i]}, t=${+(i / fps).toFixed(3)}s)`);
    }
    if (gif) writeGif(['-i', saved], `${outBase}.gif`, { width, height, fps });
    if (shareMB) writeShare(saved, `${outBase}.share.mp4`, share);
    if (qa) {
      const qaStart = Date.now();
      const stats = await qaVideoFrames(['-i', saved], { width, height, white: qaWhite, vp9Alpha: alpha && ext === '.webm' });
      const picture = qaPicture(stats, stats.map((_, i) => t0 + i / fps), { stills: false, fps, alpha, loop: qaLoop });
      // Text is read from a web page; in finished pictures there is nothing to read it from.
      picture.checks = picture.checks.filter((c) => c !== 'text' && c !== 'contrast');
      const report = qaReport({ file: qaFile, out: saved, kind: 'video', width, height, fps, duration: t1 - t0, picture, textWarnings: [], white: qaWhite, ms: Date.now() - qaStart, allow: qaAllow });
      console.log('QA  SKIP  text, contrast: finished frames hold no text to read; look at the text yourself');
      if (qaStrict && !report.ok) die(`--qa-strict: QA reported ${report.warnings.length} warning(s)`);
    }
    if (saved !== out) die(placedElsewhere(out, saved));
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    cleanup();
  }
}
