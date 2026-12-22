// ffmpeg settings shared by every way to make a video: codecs and colour tags, the index position, the GIF copy.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { die } from './util.mjs';

// Every output converts RGB to YUV with the BT.709 matrix and is tagged BT.709, limited range: untagged HD video is
// assumed to be BT.709 by players, while ffmpeg's default RGB to YUV matrix is BT.601, which shifts saturated colours.
// setparams as well as the encoder flags: newer ffmpeg takes the tags from the frames, which would say "unknown".
const bt709 = (pixFmt) => ({
  vf: `scale=out_color_matrix=bt709:out_range=tv,format=${pixFmt},setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv`,
  args: ['-pix_fmt', pixFmt, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'],
});

/** Last video filter and encoder arguments for an output with this extension. */
export function encoderArgs({ ext, alpha, sequence = false, crf, preset }) {
  if (sequence) return { vf: `format=${alpha ? 'rgba' : 'rgb24'}`, args: ['-c:v', 'png', '-f', 'image2'] }; // RGB, as captured
  if (ext === '.webm') {
    const c = bt709(alpha ? 'yuva420p' : 'yuv420p');
    return { vf: c.vf, args: ['-c:v', 'libvpx-vp9', ...c.args, '-crf', String(Math.max(crf + 6, 24)), '-b:v', '0', '-auto-alt-ref', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4'] };
  }
  if (alpha) {
    const c = bt709('yuva444p10le');
    return { vf: c.vf, args: ['-c:v', 'prores_ks', '-profile:v', '4444', ...c.args, '-vendor', 'apl0'] };
  }
  const c = bt709('yuv420p'); // H.264 in .mp4, .m4v or .mov
  return { vf: c.vf, args: ['-c:v', 'libx264', '-preset', preset, '-crf', String(crf), ...c.args, '-movflags', '+faststart'] };
}

/** Moves the index to the front of MP4/MOV files with H.264, so a browser can start playing before the download ends. */
export const faststartArgs = ({ ext, alpha }) => (!alpha && ext !== '.webm' ? ['-movflags', '+faststart'] : []);

/** Writes a looping GIF. input: the ffmpeg arguments that read the finished video. */
export function writeGif(input, file, { width, height, fps }) {
  // The recipe from references/formats.md: a palette built from the clip itself, so gradients do not band.
  const rate = Math.min(15, fps);
  const size = width >= height ? `${Math.min(640, width)}:-2` : `-2:${Math.min(640, height)}`;
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-nostdin', ...input, '-vf',
    `fps=${rate},scale=${size}:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
    '-loop', '0', file]);
  if (r.error || r.status !== 0) die(`could not write the GIF: ${r.stderr || r.error?.message || `exit code ${r.status}`}`);
  console.error(`wrote ${file} (${(fs.statSync(file).size / 2 ** 20).toFixed(1)} MB)`);
}

// --share: an MP4 of at most N megabytes for chats and mail. AAC is kept at 128 kbit/s where it fits, and takes at most a
// fifth of the bits where it does not. Below `bitsPerPixel` H.264 falls apart into blocks, so the picture gets smaller instead.
const SHARE = { soundKbps: 128, soundShare: 0.2, minKbps: 80, bitsPerPixel: 0.03, sizes: [1, 0.75, 2 / 3, 0.5, 1 / 3, 0.25] };

/** Picture size and bit rates of the copy; stops when not even the smallest picture would be watchable. */
export function sharePlan({ maxMB, seconds, width, height, fps, sound, smaller = 0 }) {
  const kbps = (maxMB * 8000 * 0.96) / seconds; // 4% for the container and for the encoder missing its target a little
  const soundKbps = sound ? Math.max(32, Math.min(SHARE.soundKbps, Math.floor(kbps * SHARE.soundShare))) : 0;
  const videoKbps = Math.floor(kbps - soundKbps);
  if (videoKbps < SHARE.minKbps) die(`--share ${maxMB}: ${+seconds.toFixed(1)} s do not fit into ${maxMB} MB in a watchable quality; allow at least ${Math.ceil(((SHARE.minKbps + (sound ? 32 : 0)) * seconds) / 8000 / 0.96 * 10) / 10} MB`);
  const even = (x) => Math.round(x / 2) * 2;
  const fits = SHARE.sizes.findIndex((s) => (videoKbps * 1000) / (width * s * height * s * fps) >= SHARE.bitsPerPixel);
  const k = SHARE.sizes[Math.min(SHARE.sizes.length - 1, (fits < 0 ? SHARE.sizes.length : fits) + smaller)];
  return { videoKbps, soundKbps, width: even(width * k), height: even(height * k) };
}

/** Writes the copy of the finished video `from`. A video that is small enough already is copied as it is. */
export function writeShare(from, file, { maxMB, seconds, width, height, fps, sound }) {
  const limit = maxMB * 1e6, size = () => fs.statSync(file).size;
  const done = (note) => console.error(`wrote ${file} (${(size() / 1e6).toFixed(1)} MB, ${note})`);
  if (/\.(mp4|m4v)$/i.test(from) && fs.statSync(from).size <= limit) { fs.copyFileSync(from, file); return done('the video fits as it is'); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c3v-share-'));
  try {
    // Two passes normally hit the size. A picture full of noise needs more bits than that even at the worst quality H.264
    // has: then the next try gets a lower rate and a smaller picture.
    for (let i = 0, rate = 1; i < SHARE.sizes.length; i++) {
      const plan = sharePlan({ maxMB, seconds, width, height, fps, sound, smaller: i });
      const video = ['-map', '0:v', '-vf', `scale=${plan.width}:${plan.height}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-b:v', `${Math.floor(plan.videoKbps * rate)}k`, '-passlogfile', path.join(dir, 'pass')];
      const pass = (n, rest) => spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-nostdin', '-i', from, ...video, '-pass', String(n), ...rest]);
      let r = pass(1, ['-an', '-f', 'null', '-']);
      if (!r.error && r.status === 0) r = pass(2, [...(sound ? ['-map', '0:a', '-c:a', 'aac', '-b:a', `${plan.soundKbps}k`, '-ac', '2'] : []), '-movflags', '+faststart', file]);
      if (r.error || r.status !== 0) die(`could not write the --share copy: ${r.stderr || r.error?.message || `exit code ${r.status}`}`);
      if (size() <= limit) return done(`at most ${maxMB} MB, ${plan.width}x${plan.height}`);
      rate *= Math.max(0.5, (limit / size()) * 0.95);
    }
    console.error(`Warning: ${file} is ${(size() / 1e6).toFixed(2)} MB, more than the ${maxMB} MB of --share`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
