// Shared helpers for the self-test files in this folder (run them with: node scripts/selftest.mjs).
import { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';


const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const render = path.join(root, 'scripts', 'render.mjs');
const smoke = path.join(root, 'templates', 'smoke-test.html');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'c3v-selftest-'));
const SIZE = ['--width', '320', '--height', '180'];
// Every scene in examples/: each is rendered offline, copied into the starter, and with --alpha below.
const EXAMPLES = ['title-reveal', 'product-turntable', 'fly-through', 'audio-reactive', 'vertical-social', 'kinetic-type', '3d-title', 'data-bars', 'pulse', 'app-promo', 'podcast-clip'];

// How long one renderer or eval call may take; SELFTEST_TIMEOUT (seconds) raises it on slow machines.
const timeout = (Number(process.env.SELFTEST_TIMEOUT) || 180) * 1000;
// The renderer itself gives up on a scene that is not ready after 60 s. A CI machine can stall for longer than that, so
// with SELFTEST_TIMEOUT a scene gets half of that time, unless the test sets --timeout.
const patience = (args) => (process.env.SELFTEST_TIMEOUT && args.some((a) => /\.html$/.test(a)) && !args.includes('--timeout') ? ['--timeout', String(timeout / 2000)] : []);
const run = (args, opts = {}) => {
  const r = spawnSync(process.execPath, [render, ...args, ...patience(args)], { encoding: 'utf8', timeout, ...opts });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
};
const ok = (args) => { const r = run(args); assert.equal(r.code, 0, r.out); return r.out; };
const probe = (file) => {
  const r = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,codec_name,nb_read_frames,width,height,r_frame_rate', '-of', 'json', file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const streams = JSON.parse(r.stdout).streams;
  return { video: streams.find((s) => s.codec_type === 'video'), audio: streams.find((s) => s.codec_type === 'audio') };
};
/** Pixel format and colour tags of the first video stream. */
const colorTags = (file) => {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt,color_space,color_primaries,color_transfer,color_range', '-of', 'json', file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const { pix_fmt, color_range, color_space, color_transfer, color_primaries } = JSON.parse(r.stdout).streams[0];
  return { pix_fmt, color_range, color_space, color_transfer, color_primaries };
};
const BT709 = { color_range: 'tv', color_space: 'bt709', color_transfer: 'bt709', color_primaries: 'bt709' };
const hasEncoder = (name) => (spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout || '').includes(name);
/** false, or why a test of the --sheet labels is skipped: Homebrew's ffmpeg is built without drawtext. */
const noDrawtext = !/\sdrawtext\s/.test(spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout || '') && 'this ffmpeg has no drawtext filter';
/** Raw RGBA of the first frame (decoding VP9 with libvpx keeps the alpha plane). */
const firstFrameRGBA = (file, w, h, decoder) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', ...(decoder ? ['-c:v', decoder] : []), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, String(r.stderr));
  return (x, y) => [...r.stdout.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
};
const writeScene = (name, html) => { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'index.html'), html); return path.join(d, 'index.html'); };

/** Mean loudness in dB of `dur` seconds of sound from `start`. */
const meanVolume = (file, start, dur) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-ss', String(start), '-t', String(dur), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
  return Number(/mean_volume: (-?[\d.]+|-inf) dB/.exec(r.stderr)?.[1].replace('-inf', '-200'));
};

// ---------------------------------------------------------------- --qa
// Small 2D-canvas scenes: a moving gradient and ball (canvasScene), with the fault each test needs on top.
const canvasScene = (name, duration, seekBody, extraHtml = '') => writeScene(name, `<!doctype html><meta charset=utf-8>
  <body style="margin:0;background:#000;overflow:hidden">${extraHtml}<canvas id=c></canvas><script>
  const c = document.getElementById('c'); c.width = innerWidth; c.height = innerHeight; const g = c.getContext('2d');
  const bg = (t) => { const W = c.width, H = c.height, gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#123'); gr.addColorStop(1, '#468'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fc6'; g.beginPath(); g.arc(W * (0.2 + 0.6 * ((t * 0.3) % 1)), H / 2, H * 0.15, 0, 7); g.fill(); };
  window.__duration = ${duration}; window.seek = (t) => { ${seekBody} }; window.seek(0); window.__ready = true;</script>`);
const qaJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const qaChecks = (report) => report.warnings.map((w) => w.check).sort();

// ---------------------------------------------------------------- evals/run.mjs (no model is called)
const evalScript = path.join(root, 'evals', 'run.mjs');
const evals = () => import(pathToFileURL(evalScript));
const runEval = (args, opts = {}) => {
  const r = spawnSync(process.execPath, [evalScript, ...args], { encoding: 'utf8', timeout, ...opts });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
};

// Each test file runs in its own process with its own temporary folder.
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

export { BT709, EXAMPLES, SIZE, canvasScene, colorTags, evalScript, evals, firstFrameRGBA, hasEncoder, here, meanVolume, noDrawtext, ok, probe, qaChecks, qaJson, render, root, run, runEval, smoke, tmp, writeScene };
