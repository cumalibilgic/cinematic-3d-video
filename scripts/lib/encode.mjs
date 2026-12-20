// ffmpeg settings shared by every way to make a video: codecs and colour tags, the index position, the GIF copy.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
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
