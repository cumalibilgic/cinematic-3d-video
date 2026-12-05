#!/usr/bin/env node
/**
 * selftest.mjs - end-to-end checks for the renderer and the animation helpers.
 *
 *   node scripts/selftest.mjs            run everything (2-3 minutes, software WebGL is fine)
 *
 * Uses only Node's built-in test runner, ffmpeg/ffprobe and Chrome. Needs no network and no npm packages.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const render = path.join(here, 'render.mjs');
const smoke = path.join(root, 'templates', 'smoke-test.html');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'c3v-selftest-'));
const SIZE = ['--width', '320', '--height', '180'];
// Every scene in examples/: each is rendered offline, copied into the starter, and with --alpha below.
const EXAMPLES = ['title-reveal', 'product-turntable', 'fly-through', 'audio-reactive', 'vertical-social', 'kinetic-type'];

const run = (args, opts = {}) => {
  const r = spawnSync(process.execPath, [render, ...args], { encoding: 'utf8', timeout: 180000, ...opts });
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
/** Raw RGBA of the first frame (decoding VP9 with libvpx keeps the alpha plane). */
const firstFrameRGBA = (file, w, h, decoder) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', ...(decoder ? ['-c:v', decoder] : []), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, String(r.stderr));
  return (x, y) => [...r.stdout.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
};
const writeScene = (name, html) => { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'index.html'), html); return path.join(d, 'index.html'); };

test('toolchain doctor passes and lists ffprobe, encoders and drawtext', () => {
  const out = ok(['--doctor']);
  for (const label of ['ffprobe', 'ffmpeg encoder libx264', 'ffmpeg encoder libvpx-vp9', 'ffmpeg encoder prores_ks', 'ffmpeg filter drawtext']) {
    assert.match(out, new RegExp(`^(OK|MISSING \\(optional\\))  ${label} `, 'm'), label);
  }
});

test('doctor fails without libx264 and only warns about optional encoders and drawtext', { skip: process.platform === 'win32' && 'needs a shell-script ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'fake-ffmpeg-'));
  fs.writeFileSync(path.join(dir, 'ffmpeg'), '#!/bin/sh\ncase "$*" in *-encoders*) printf "%s\\n" "$FAKE_ENCODERS";; *-filters*) printf "%s\\n" "$FAKE_FILTERS";; esac\n', { mode: 0o755 });
  const doctor = (encoders) => run(['--doctor'], { env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH, FAKE_ENCODERS: encoders, FAKE_FILTERS: ' .. scale  V->V  Scale' } });

  const x264only = doctor(' V....D libx264              libx264 H.264\n V....D libx264rgb           libx264 H.264 RGB');
  assert.equal(x264only.code, 0, x264only.out);
  assert.match(x264only.out, /^OK  ffmpeg encoder libx264 /m);
  for (const name of ['encoder libvpx-vp9', 'encoder prores_ks', 'filter drawtext']) assert.match(x264only.out, new RegExp(`^MISSING \\(optional\\)  ffmpeg ${name} `, 'm'));
  assert.match(x264only.out, /optional features marked above are unavailable/);

  const none = doctor(' V....D libx264rgb           libx264 H.264 RGB\n VFS... prores_ks_vulkan     Apple ProRes');
  assert.notEqual(none.code, 0, none.out);
  assert.match(none.out, /^MISSING  ffmpeg encoder libx264 /m);
  assert.match(none.out, /^MISSING \(optional\)  ffmpeg encoder prores_ks /m);
  assert.match(none.out, /Toolchain is incomplete/);
});

test('math helpers', async () => {
  const m = await import(pathToFileURL(path.join(root, 'templates', 'starter', 'lib', 'math.js')));
  for (const [name, fn] of Object.entries(m.ease)) { assert.ok(Math.abs(fn(0)) < 1e-9, `${name}(0)`); assert.ok(Math.abs(fn(1) - 1) < 1e-9, `${name}(1)`); }
  assert.equal(m.clamp(-2, 0, 10), 0);
  assert.equal(m.clamp(5, 0, 10), 5);
  assert.equal(m.clamp(15, 10, 0), 10);
  assert.equal(m.remap(5, 0, 10, 100, 200), 150);
  assert.equal(m.remap(-5, 0, 10, 100, 200), 100);
  assert.equal(m.remap(15, 0, 10, 100, 200), 200);
  assert.equal(m.remap(5, 2, 2, 100, 200), 100);
  assert.equal(m.smoothstep(0, 10, -1), 0);
  assert.equal(m.smoothstep(0, 10, 5), 0.5);
  assert.equal(m.smoothstep(0, 10, 12), 1);
  assert.equal(m.smoothstep(2, 2, 2), 1);
  assert.equal(m.smoothstep(2, 2, 1), 0);
  assert.equal(m.seg(0, 1, 2, m.ease.linear), 0);
  assert.equal(m.seg(2, 1, 2, m.ease.linear), 0.5);
  assert.equal(m.seg(9, 1, 2, m.ease.linear), 1);
  assert.equal(m.seg(1, 1, 0, m.ease.linear), 1);
  assert.equal(m.seg(0, 1, 0, m.ease.linear), 0);
  assert.equal(m.seg(1, 1, -2, m.ease.linear), 1);
  assert.deepEqual(m.keys([[0, [0, 10]], [2, [4, 20]]], 1, m.ease.linear), [2, 15]);
  assert.equal(m.keys([[0, 5], [2, 9]], -3), 5);
  assert.equal(m.keys([[0, 5], [2, 9]], 99), 9);
  assert.equal(m.keys([[2, 7]], 0), 7);
  assert.equal(m.keys([[0, 0], [1, 10], [1, 50], [3, 60]], 1, m.ease.linear), 10);
  assert.equal(m.keys([[0, 0], [1, 10], [1, 50], [3, 60]], 2, m.ease.linear), 55);
  assert.equal(m.keys([[1, 10], [1, 50]], 1), 10);
  const startArr = [1, 2, 3];
  const endArr = [4, 5, 6];
  const kf = [[0, startArr], [2, endArr]];
  const outStart = m.keys(kf, -1);
  const outEnd = m.keys(kf, 5);
  assert.deepEqual(outStart, [1, 2, 3]);
  assert.deepEqual(outEnd, [4, 5, 6]);
  assert.notEqual(outStart, startArr);
  assert.notEqual(outEnd, endArr);
  assert.throws(() => m.keys([], 0), /at least one keyframe/);
  const a = m.rng(42), b = m.rng(42);
  for (let i = 0; i < 100; i++) { const v = a(); assert.equal(v, b()); assert.ok(v >= 0 && v < 1); }
  assert.deepEqual(m.audio(1), { rms: 0, low: 0, mid: 0, high: 0 }); // no window.__audio: silence
  globalThis.window = { __audio: { rate: 10, rms: [0, 1], low: [0, 1], mid: [0, 1], high: [0, 1] } };
  assert.equal(m.audio(0.05).rms, 0.5);
  assert.equal(m.audio(99).low, 1);
  delete globalThis.window;
});

test('video render: size, fps, frame count', () => {
  const f = path.join(tmp, 'plain.mp4');
  ok([smoke, '--out', f, '--duration', '1', ...SIZE]);
  const { video } = probe(f);
  assert.equal(video.nb_read_frames, '30');
  assert.equal(video.width, 320);
  assert.equal(video.height, 180);
  assert.equal(video.r_frame_rate, '30/1');
  assert.ok(!fs.existsSync(f + '.work'), 'work folder cleaned up');
});

test('temporary Chrome profile folders are removed after rendering', () => {
  const isoTmp = fs.mkdtempSync(path.join(tmp, 'iso-tmp-'));
  const starter = path.join(root, 'templates', 'starter', 'index.html');
  for (let i = 0; i < 2; i++) {
    const f = path.join(tmp, `cleanup-check-${i}.mp4`);
    const r = run([starter, '--out', f, '--duration', '0.5', '--workers', '4', ...SIZE], {
      env: { ...process.env, TEMP: isoTmp, TMP: isoTmp, TMPDIR: isoTmp },
    });
    assert.equal(r.code, 0, r.out);
  }
  const leftover = fs.readdirSync(isoTmp).filter((name) => name.startsWith('c3v-'));
  assert.deepEqual(leftover, [], `leftover Chrome profile folder(s): ${leftover.join(', ')}`);
});

test('MP4 output is converted and tagged as BT.709', () => {
  // Players read untagged HD video as BT.709; converting with ffmpeg's default BT.601 matrix shifted saturated colours.
  const scene = writeScene('bt709', '<!doctype html><body style="margin:0;background:#ff0000"><script>window.__duration=0.2;window.seek=()=>{};window.__ready=true;</script>');
  const f = path.join(tmp, 'bt709.mp4'), fw = path.join(tmp, 'bt709-workers.mp4');
  ok([scene, '--out', f, ...SIZE]);
  ok([scene, '--out', fw, '--workers', '2', ...SIZE]);
  for (const file of [f, fw]) assert.deepEqual(colorTags(file), { pix_fmt: 'yuv420p', ...BT709 }, file);
  // Decoding with the BT.709 matrix must give the red back.
  const d = spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt709:in_range=tv,format=rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 });
  assert.equal(d.status, 0, String(d.stderr));
  const px = [...d.stdout.subarray((90 * 320 + 160) * 3, (90 * 320 + 160) * 3 + 3)];
  assert.ok(px[0] > 245 && px[1] < 12 && px[2] < 12, `pure red came back as ${px}`);
});

test('the Blender encode line in references/blender.md writes BT.709 video', () => {
  const md = fs.readFileSync(path.join(root, 'references', 'blender.md'), 'utf8');
  const line = md.split('\n').find((l) => l.startsWith('ffmpeg ') && l.includes('frame_%04d.png'));
  assert.ok(line, 'encode line found');
  const py = fs.readFileSync(path.join(root, 'templates', 'blender', 'render_blender.py'), 'utf8');
  assert.ok(py.includes(line), 'render_blender.py shows the same encode line');
  const dir = fs.mkdtempSync(path.join(tmp, 'blender-'));
  fs.mkdirSync(path.join(dir, 'frames'));
  const g = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=320x180:d=0.1:r=30', path.join(dir, 'frames', 'frame_%04d.png')]);
  assert.equal(g.status, 0, String(g.stderr));
  const args = line.match(/"[^"]*"|\S+/g).slice(1).map((a) => a.replace(/^"|"$/g, ''));
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(colorTags(path.join(dir, 'video.mp4')), { pix_fmt: 'yuv420p', ...BT709 });
});

test('--start/--end renders only that range', () => {
  const f = path.join(tmp, 'range.mp4');
  ok([smoke, '--out', f, '--start', '0.5', '--end', '1', '--fps', '20', ...SIZE]);
  assert.equal(probe(f).video.nb_read_frames, '10');
});

test('--start past the scene end, --end before --start and --end with --duration are reported clearly', () => {
  const scene = writeScene('range-errors', '<!doctype html><script>window.__duration=1;window.seek=()=>{};window.__ready=true;</script>');
  const past = run([scene, '--out', path.join(tmp, 'past.mp4'), '--start', '5', ...SIZE]);
  assert.notEqual(past.code, 0);
  assert.match(past.out, /--start 5s is at or past the end of the scene \(window\.__duration = 1s\)/);
  assert.doesNotMatch(past.out, /Unknown duration/);
  const backwards = run([scene, '--out', path.join(tmp, 'back.mp4'), '--start', '0.8', '--end', '0.5', ...SIZE]);
  assert.notEqual(backwards.code, 0);
  assert.match(backwards.out, /--end \(0\.5s\) must be after --start \(0\.8s\)/);
  const f = path.join(tmp, 'end-and-duration.mp4');
  const both = ok([smoke, '--out', f, '--end', '0.5', '--duration', '2', ...SIZE]);
  assert.match(both, /using --end 0\.5s and ignoring --duration 2s/);
  assert.equal(probe(f).video.nb_read_frames, '15');
});

test('stills whose times round to the same two decimals get different files', () => {
  const d = path.join(tmp, 'stills-close');
  ok([smoke, '--stills', '0.001,0.004,0.5', '--out', d, ...SIZE]);
  assert.deepEqual(fs.readdirSync(d).sort(), ['frame_000.001s.png', 'frame_000.004s.png', 'frame_000.50s.png']);
});

test('progress is printed line by line when stderr is not a terminal', () => {
  const out = ok([smoke, '--out', path.join(tmp, 'progress.mp4'), '--duration', '1', ...SIZE]);
  assert.doesNotMatch(out, /\r/);
  const lines = out.split('\n').filter((l) => /^\s*frame \d+\/30 /.test(l));
  assert.ok(lines.length >= 5 && lines.length <= 11, lines.join('\n'));
  assert.match(lines.at(-1), /frame 30\/30 /);
});

test('--version prints the newest released version from the CHANGELOG', () => {
  const r = run(['--version']);
  assert.equal(r.code, 0, r.out);
  const released = /^## \[(\d+\.\d+\.\d+)\]/m.exec(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'))[1];
  assert.equal(r.out.trim(), released);
});

test('--blur keeps the frame count', () => {
  const f = path.join(tmp, 'blur.mp4');
  ok([smoke, '--out', f, '--duration', '1', '--blur', '4', ...SIZE]);
  assert.equal(probe(f).video.nb_read_frames, '30');
});

test('--workers matches a single-worker render', () => {
  const one = path.join(tmp, 'w1.mp4'), many = path.join(tmp, 'w3.mp4');
  ok([smoke, '--out', one, '--duration', '1', ...SIZE]);
  ok([smoke, '--out', many, '--duration', '1', '--workers', '3', ...SIZE]);
  assert.equal(probe(many).video.nb_read_frames, '30');
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', one, '-i', many, '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' });
  const avg = Number(/average:([\d.]+|inf)/.exec(r.stderr)?.[1].replace('inf', '99'));
  assert.ok(avg > 40, `frames differ between worker counts (PSNR ${avg})`);
});

test('--workers auto picks the count from CPUs, frames and memory, and matches one worker', () => {
  // 30 frames are too few to pay back a second Chrome, whatever the machine.
  const short = run([smoke, '--out', path.join(tmp, 'wa1.mp4'), '--duration', '1', '--workers', 'auto', ...SIZE]);
  assert.equal(short.code, 0, short.out);
  assert.match(short.out, /--workers auto: 1 \(\d+ CPUs, 30 frames to capture, [\d.]+ GB free memory\)/);

  const one = path.join(tmp, 'wa-one.mp4'), auto = path.join(tmp, 'wa-auto.mp4');
  ok([smoke, '--out', one, '--duration', '4', ...SIZE]);
  const out = ok([smoke, '--out', auto, '--duration', '4', '--workers', 'auto', ...SIZE]);
  const n = Number(/--workers auto: (\d+) /.exec(out)?.[1]);
  const byCpu = Math.floor(os.availableParallelism() / 2);
  if (os.freemem() > 4 * 2 ** 30) assert.equal(n, Math.max(1, Math.min(4, byCpu)), out); // 120 frames allow 4
  else assert.ok(n >= 1 && n <= 4, out);
  if (n > 1) assert.match(out, new RegExp(`, ${n} workers`));
  assert.equal(probe(auto).video.nb_read_frames, '120');
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', one, '-i', auto, '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' });
  const avg = Number(/average:([\d.]+|inf)/.exec(r.stderr)?.[1].replace('inf', '99'));
  assert.ok(avg > 40, `frames differ with --workers auto (PSNR ${avg})`);

  // --blur multiplies the captures: 1 s with --blur 4 is 120 captures.
  const blurred = ok([smoke, '--out', path.join(tmp, 'wa-blur.mp4'), '--duration', '1', '--blur', '4', '--workers', 'auto', ...SIZE]);
  assert.match(blurred, /--workers auto: \d \(\d+ CPUs, 120 frames to capture/);
  assert.match(run([smoke, '--out', path.join(tmp, 'wa-bad.mp4'), '--workers', 'many', ...SIZE]).out, /--workers must be a finite number \(got "many"\)/);
});

test('SKILL.md points to files that exist, and references/looks.md has its six looks', () => {
  const skill = fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8');
  const paths = [...skill.matchAll(/`((?:references|examples|templates|scripts)\/[\w./-]+)`/g)].map((m) => m[1]);
  assert.ok(paths.includes('references/looks.md'), 'SKILL.md should point to references/looks.md');
  for (const p of paths) assert.ok(fs.existsSync(path.join(root, p)), `SKILL.md mentions ${p}, which does not exist`);
  const looks = fs.readFileSync(path.join(root, 'references', 'looks.md'), 'utf8');
  const headings = [...looks.matchAll(/^## (.+)$/gm)].map((m) => m[1]).filter((h) => !h.startsWith('How to'));
  assert.equal(headings.length, 6, headings.join(', '));
  for (const h of headings) {
    const anchor = '#' + h.toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-');
    assert.ok(looks.includes(`](${anchor})`), `the table in looks.md does not link to "${h}"`);
  }
});

test('stills and contact sheet', () => {
  const d = path.join(tmp, 'stills');
  ok([smoke, '--stills', '0,0.5,1', '--sheet', '--out', d, ...SIZE]);
  assert.deepEqual(fs.readdirSync(d).sort(), ['frame_000.00s.png', 'frame_000.50s.png', 'frame_001.00s.png', 'sheet.png']);
});

test('--sheet labels the stills and is written for a single still too', () => {
  // On Windows drawtext crashed without a font file and the sheet silently lost its labels; one still wrote no sheet.
  const scene = writeScene('sheet-white', '<!doctype html><body style="margin:0;background:#fff"><script>window.__duration=1;window.seek=()=>{};window.__ready=true;</script>');
  const labelled = (file, w, h) => {
    const px = firstFrameRGBA(file, w, h);
    let dark = 0;
    for (let y = 9; y < 20; y++) for (let x = 9; x < 30; x++) dark += px(x, y)[0] < 200;
    return dark > 20;
  };
  const two = path.join(tmp, 'sheet-two');
  ok([scene, '--stills', '0,0.5', '--sheet', '--out', two, ...SIZE]);
  assert.ok(labelled(path.join(two, 'sheet.png'), 640, 180), 'no time label box on a two-still sheet');

  const d = path.join(tmp, 'sheet-one');
  const out = ok([scene, '--stills', '0.5', '--sheet', '--out', d, ...SIZE]);
  assert.doesNotMatch(out, /without time labels/);
  assert.deepEqual(fs.readdirSync(d).sort(), ['frame_000.50s.png', 'sheet.png']);
  assert.ok(labelled(path.join(d, 'sheet.png'), 320, 180), 'no time label box on a one-still sheet');
  assert.ok(firstFrameRGBA(path.join(d, 'sheet.png'), 320, 180)(300, 160)[0] > 250, 'rest of the cell is the white still');
});

test('--alpha writes a transparent WebM', { skip: !hasEncoder('libvpx-vp9') }, () => {
  const f = path.join(tmp, 'alpha.webm');
  ok([smoke, '--out', f, '--duration', '0.5', '--alpha', '--query', 'alpha', ...SIZE]);
  const px = firstFrameRGBA(f, 320, 180, 'libvpx-vp9');
  assert.equal(px(2, 2)[3], 0, 'corner is transparent');
  assert.equal(px(160, 90)[3], 255, 'centre of the cube is opaque');
  assert.deepEqual(colorTags(f), { pix_fmt: 'yuv420p', ...BT709 }); // VP9 keeps alpha in a side stream, so ffprobe shows yuv420p
});

test('--alpha writes a transparent ProRes 4444 .mov tagged BT.709', { skip: !hasEncoder('prores_ks') }, () => {
  const f = path.join(tmp, 'alpha.mov');
  ok([smoke, '--out', f, '--duration', '0.5', '--alpha', '--query', 'alpha', ...SIZE]);
  const px = firstFrameRGBA(f, 320, 180);
  assert.equal(px(2, 2)[3], 0, 'corner is transparent');
  assert.equal(px(160, 90)[3], 255, 'centre of the cube is opaque');
  const { pix_fmt, color_range, ...tags } = colorTags(f);
  assert.match(pix_fmt, /^yuva444p/); // the ProRes decoder reports 10 or 12 bit depending on the ffmpeg version
  assert.ok(color_range === 'tv' || color_range === undefined, color_range); // ProRes is always limited range; ffmpeg 6 does not report it
  assert.deepEqual(tags, { color_space: 'bt709', color_transfer: 'bt709', color_primaries: 'bt709' });
});

test('starter --alpha --query alpha preserves transparent background', () => {
  const starter = path.join(tmp, 'starter-alpha');
  fs.cpSync(path.join(root, 'templates', 'starter'), starter, { recursive: true });
  const outDir = path.join(tmp, 'starter-alpha-stills');
  ok([path.join(starter, 'index.html'), '--stills', '3', '--alpha', '--query', 'alpha', '--out', outDir, ...SIZE]);
  const px = firstFrameRGBA(path.join(outDir, 'frame_003.00s.png'), 320, 180);
  assert.equal(px(2, 2)[3], 0, 'corner is transparent');
  assert.equal(px(160, 90)[3], 255, 'centre of the hero is opaque');
});

test('--alpha rejects an mp4 output', () => {
  const r = run([smoke, '--out', path.join(tmp, 'x.mp4'), '--alpha', ...SIZE]);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /webm|mov/);
});

test('too-short viewports are rejected instead of hanging', () => {
  const r = run([smoke, '--out', path.join(tmp, 'tiny.mp4'), '--width', '320', '--height', '120']);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /at least 160/);
});

test('CLI validates numeric and enum options and supports --flag=value', () => {
  const cases = [
    [['--width=320', '--height=120'], /at least 160/],
    [['--width', 'abc'], /--width must be a finite number/],
    [['--width', '0'], /--width must be at least 2/],
    [['--fps', '0'], /--fps must be greater than 0/],
    [['--scale', '-1'], /--scale must be greater than 0/],
    [['--blur', '0'], /--blur must be at least 1/],
    [['--shutter', '0'], /--shutter must be greater than 0/],
    [['--workers', 'abc'], /--workers must be a finite number/],
    [['--timeout', 'abc'], /--timeout must be a finite number/],
    [['--crf', '99'], /--crf must be at most 51/],
    [['--duration', '0'], /--duration must be greater than 0/],
    [['--gl', 'vulkan'], /--gl must be one of/],
    [['--stills', '0,,2'], /--stills must be/],
    [['--check', '--stills', '0'], /--check cannot be combined with --stills/],
    [['--size', 'unknown'], /--size must be one of/],
    [['--size', '0x360'], /--size dimensions must be at least 2/],
    [['--size', '320x120'], /at least 160/],
    [['--size', '321x180'], /even numbers/],
    [['--widht', '1280'], /Unknown option --widht \(did you mean --width\?\)/],
    [['--not-a-flag'], /Unknown option --not-a-flag/],
  ];
  for (const [args, pattern] of cases) {
    const r = run([smoke, ...args]);
    assert.notEqual(r.code, 0, args.join(' '));
    assert.match(r.out, pattern, args.join(' '));
  }
  const badChrome = run(['--doctor'], { env: { ...process.env, CHROME_PATH: path.join(tmp, 'missing-chrome.exe') } });
  assert.notEqual(badChrome.code, 0);
  assert.match(badChrome.out, /CHROME_PATH does not exist/);
});

test('switches before the scene path do not swallow it; a missing scene fails', () => {
  // --check / --verbose / --sheet take no value, so the next argument is still the scene
  assert.match(ok(['--check', smoke, ...SIZE]), /OK\s+Contract:/);
  assert.match(ok(['--verbose', '--check', smoke, ...SIZE]), /OK\s+Contract:/);
  const d = path.join(tmp, 'switch-first');
  ok(['--sheet', smoke, '--stills', '0,0.5', '--out', d, ...SIZE]);
  assert.ok(fs.existsSync(path.join(d, 'sheet.png')), 'sheet.png written');
  for (const args of [[], ['--check'], ['--alpha', '--out', path.join(tmp, 'x.webm')], ['--out', path.join(tmp, 'x.mp4')]]) {
    const r = run(args);
    assert.notEqual(r.code, 0, args.join(' ') || '(no arguments)');
    assert.match(r.out, /no scene file given/, args.join(' ') || '(no arguments)');
  }
  const help = run(['--help']);
  assert.equal(help.code, 0, help.out);
  assert.match(help.out, /Usage/);
  // Every flag the parser accepts is documented, so none is left accepted but unused.
  const src = fs.readFileSync(render, 'utf8');
  const known = [...src.match(/const KNOWN_FLAGS = new Set\(\[([\s\S]*?)\]\)/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(known.length > 20, 'KNOWN_FLAGS parsed');
  for (const flag of known) assert.match(help.out, new RegExp(`--${flag}(?![\\w-])`), `--${flag} is in --help`);
  const cache = run([smoke, '--cache', '--check', ...SIZE]); // the cache is on by default; --cache was accepted and ignored
  assert.notEqual(cache.code, 0);
  assert.match(cache.out, /Unknown option --cache\b/);
});

test('--size presets and WxH set output dimensions and allow --width/--height overrides', () => {
  const checks = [
    [['--size', '400x200'], 400, 200],
    [['--size', '720p'], 1280, 720],
    [['--size', 'vertical', '--width', '360'], 360, 1920],
  ];
  for (const [idx, [args, ew, eh]] of checks.entries()) {
    const outDir = path.join(tmp, `size-${idx}`);
    ok([smoke, '--stills', '0', '--out', outDir, ...args]);
    const png = fs.readFileSync(path.join(outDir, 'frame_000.00s.png'));
    assert.equal(png.readUInt32BE(16), ew, args.join(' '));
    assert.equal(png.readUInt32BE(20), eh, args.join(' '));
  }
});

test('--serve validates --port and reports EADDRINUSE cleanly', async () => {
  for (const bad of ['abc', '-1', '70000']) {
    const r = run([smoke, '--serve', '--port', bad]);
    assert.notEqual(r.code, 0, bad);
    assert.match(r.out, /--port must be an integer/, bad);
  }
  const { createServer } = await import('node:http');
  const blocker = createServer();
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  try {
    const busyPort = blocker.address().port;
    const r = run([smoke, '--serve', '--port', String(busyPort)]);
    assert.notEqual(r.code, 0);
    assert.match(r.out, /already in use/);
  } finally {
    await new Promise((resolve) => blocker.close(resolve));
  }
});

test('--serve serves media MIME types and HTTP Range requests', async () => {
  const dir = path.join(tmp, 'serve-range');
  fs.mkdirSync(dir, { recursive: true });
  const scene = path.join(dir, 'index.html');
  fs.writeFileSync(scene, '<!doctype html><h1>ok</h1>');
  fs.writeFileSync(path.join(dir, 'clip.mp4'), '0123456789');
  fs.writeFileSync(path.join(dir, 'mesh.bin'), 'abcd');
  const srv = spawn(process.execPath, [render, scene, '--serve', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const port = await new Promise((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => reject(new Error('serve did not print URL')), 10000);
      srv.stdout.on('data', (d) => {
        buf += d;
        const m = /http:\/\/localhost:(\d+)\//.exec(buf);
        if (m) { clearTimeout(timer); resolve(Number(m[1])); }
      });
      srv.on('exit', (c) => { clearTimeout(timer); reject(new Error(`serve exited ${c}`)); });
    });
    const full = await fetch(`http://127.0.0.1:${port}/clip.mp4`);
    assert.equal(full.status, 200);
    assert.equal(full.headers.get('content-type'), 'video/mp4');
    assert.equal(full.headers.get('accept-ranges'), 'bytes');
    assert.equal(await full.text(), '0123456789');

    const part = await fetch(`http://127.0.0.1:${port}/clip.mp4`, { headers: { Range: 'bytes=2-5' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), 'bytes 2-5/10');
    assert.equal(await part.text(), '2345');

    const oob = await fetch(`http://127.0.0.1:${port}/clip.mp4`, { headers: { Range: 'bytes=99-' } });
    assert.equal(oob.status, 416);
    assert.equal(oob.headers.get('content-range'), 'bytes */10');

    const bin = await fetch(`http://127.0.0.1:${port}/mesh.bin`);
    assert.equal(bin.status, 200);
    assert.equal(bin.headers.get('content-type'), 'application/octet-stream');
  } finally {
    srv.kill();
    await new Promise((resolve) => srv.once('exit', resolve));
  }
});

test('--check verifies valid scenes and fails on contract or page errors', () => {
  const good = ok([smoke, '--check', ...SIZE]);
  assert.match(good, /OK\s+WebGL:/);
  assert.match(good, /OK\s+Contract:/);
  assert.match(good, /OK\s+No page errors/);

  const noSeek = writeScene('check-no-seek', '<!doctype html><script>window.__duration=1;window.__ready=true;</script>');
  const r1 = run([noSeek, '--check', ...SIZE]);
  assert.notEqual(r1.code, 0);
  assert.match(r1.out, /window\.seek/);

  const throwsInSeek = writeScene('check-throw', '<!doctype html><script>window.__duration=1;window.seek=(t)=>{if(t>0)throw new Error("boom")};window.__ready=true;</script>');
  const r2 = run([throwsInSeek, '--check', ...SIZE]);
  assert.notEqual(r2.code, 0);
  assert.match(r2.out, /boom/);

  const logsErr = writeScene('check-console-err', '<!doctype html><script>console.error("bad asset");window.__duration=1;window.seek=()=>{};window.__ready=true;</script>');
  const r3 = run([logsErr, '--check', ...SIZE]);
  assert.notEqual(r3.code, 0);
  assert.match(r3.out, /bad asset/);
});

test('page errors during a render exit non-zero unless --allow-errors', () => {
  // Errors thrown outside seek() and console.error do not stop the render, so they used to pass silently.
  const scene = writeScene('render-errors', `<!doctype html><meta charset=utf-8><body style="margin:0"><canvas id=c></canvas><script>
    const c = document.getElementById('c'); c.width = innerWidth; c.height = innerHeight; const g = c.getContext('2d');
    window.__duration = 1;
    window.seek = (t) => {
      g.fillStyle = '#08f'; g.fillRect(0, 0, c.width, c.height);
      if (t >= 0.5 && !window.__failed) { window.__failed = true; console.error('texture missing'); setTimeout(() => { throw new Error('async boom'); }); }
    };
    window.seek(0); window.__ready = true;</script>`);
  const f = path.join(tmp, 'errors.mp4');
  const r = run([scene, '--out', f, ...SIZE]);
  assert.notEqual(r.code, 0, r.out);
  assert.match(r.out, /reported 2 error\(s\) during the render/);
  assert.match(r.out, /texture missing/);
  assert.match(r.out, /async boom/);
  assert.match(r.out, /--allow-errors/);
  assert.ok(fs.existsSync(f), 'the video is still written');
  assert.equal(probe(f).video.nb_read_frames, '30');

  const allowed = run([scene, '--out', path.join(tmp, 'errors-allowed.mp4'), '--allow-errors', ...SIZE]);
  assert.equal(allowed.code, 0, allowed.out);
  assert.match(allowed.out, /Warning: the scene reported 2 error/);

  const d = path.join(tmp, 'errors-stills');
  const s = run([scene, '--stills', '0,0.6', '--out', d, ...SIZE]);
  assert.notEqual(s.code, 0, s.out);
  assert.match(s.out, /texture missing/);
  assert.ok(fs.existsSync(path.join(d, 'frame_000.60s.png')), 'stills are still written');
  ok([scene, '--stills', '0,0.6', '--out', path.join(tmp, 'errors-stills-ok'), '--allow-errors', ...SIZE]);
  ok([scene, '--stills', '0.2', '--out', path.join(tmp, 'errors-stills-clean'), ...SIZE]); // no error before t = 0.5
});

test('--audio: envelope reaches the page and the track is muxed (and offset by --start)', () => {
  const wav = path.join(tmp, 'a.wav');
  // 1 s of silence followed by 1 s of a loud tone
  const g = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-f', 'lavfi', '-i', 'sine=f=440:d=1',
    '-filter_complex', '[0]atrim=0:1[s];[s][1]concat=n=2:v=0:a=1', wav]);
  assert.equal(g.status, 0, String(g.stderr));
  const scene = writeScene('audio', `<!doctype html><meta charset=utf-8><body style="margin:0"><canvas id=c></canvas><script>
    const c = document.getElementById('c'); c.width = innerWidth; c.height = innerHeight; const g = c.getContext('2d');
    window.__duration = 2;
    window.seek = (t) => { const A = window.__audio; const lvl = A ? A.rms[Math.min(A.rms.length - 1, Math.floor(t * A.rate))] : 0.5;
      g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height * lvl); };
    window.seek(0); window.__ready = true;</script>`);
  const f = path.join(tmp, 'audio.mp4');
  ok([scene, '--out', f, '--audio', wav, ...SIZE]);
  assert.ok(probe(f).audio, 'audio stream present');
  const quiet = firstFrameRGBA(f, 320, 180);
  assert.equal(quiet(160, 5)[0], 0, 'silent start: nothing drawn');
  const g2 = path.join(tmp, 'audio_start1.mp4');
  ok([scene, '--out', g2, '--audio', wav, '--start', '1', ...SIZE]);
  assert.ok(firstFrameRGBA(g2, 320, 180)(160, 5)[0] > 200, 'starting at 1 s lands on the loud part');
});

test('remote files are cached, so a second render works offline', async () => {
  // The "CDN" runs in its own process: spawnSync below blocks this one's event loop, so it could not answer requests.
  const remote = spawn(process.execPath, ['-e', `require('http').createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/javascript', 'access-control-allow-origin': '*' }); r.end("export const color = '#ff8800';"); }).listen(0, '127.0.0.1', function () { console.log(this.address().port); });`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const port = Number(await new Promise((res) => remote.stdout.once('data', res)));
  const scene = writeScene('cdn', `<!doctype html><meta charset=utf-8><body style="margin:0"><canvas id=c></canvas><script type=module>
    import { color } from 'http://127.0.0.1:${port}/lib.js';
    const c = document.getElementById('c'); c.width = innerWidth; c.height = innerHeight; const g = c.getContext('2d');
    window.__duration = 1; window.seek = () => { g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); };
    window.seek(0); window.__ready = true;</script>`);
  const cacheDir = path.join(tmp, 'cache');
  const args = (name) => [scene, '--out', path.join(tmp, name), '--duration', '0.2', '--cache-dir', cacheDir, ...SIZE];
  ok(args('cdn1.mp4'));
  assert.ok(fs.readdirSync(cacheDir).length >= 2, 'cache populated');
  remote.kill();
  await new Promise((res) => remote.once('exit', res));
  ok(args('cdn2.mp4')); // remote is gone now
  const r = run([scene, '--out', path.join(tmp, 'cdn3.mp4'), '--duration', '0.2', '--no-cache', '--timeout', '3', ...SIZE]);
  assert.notEqual(r.code, 0, 'without the cache the render fails');
  assert.match(r.out, /load failed/);
  const px = firstFrameRGBA(path.join(tmp, 'cdn2.mp4'), 320, 180);
  assert.ok(px(160, 90)[0] > 200 && px(160, 90)[2] < 60, 'orange from the cached module');
});

test('concurrent remote cache writes leave no temp files and work offline', async () => {
  const remote = spawn(process.execPath, ['-e', `require('http').createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/javascript', 'access-control-allow-origin': '*' }); r.end("export const label = 'cached-ok';"); }).listen(0, '127.0.0.1', function () { console.log(this.address().port); });`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const port = Number(await new Promise((res) => remote.stdout.once('data', res)));
  try {
    const scene = writeScene('cdn-race', `<!doctype html><meta charset=utf-8><body style="margin:0"><canvas id=c></canvas><script type=module>
      import { label } from 'http://127.0.0.1:${port}/mod.js';
      const c = document.getElementById('c'); c.width = innerWidth; c.height = innerHeight; const g = c.getContext('2d');
      window.__duration = 0.2; window.seek = () => { g.fillStyle = label === 'cached-ok' ? '#00cc66' : '#ff0000'; g.fillRect(0, 0, c.width, c.height); };
      window.seek(0); window.__ready = true;</script>`);
    const cacheDir = path.join(tmp, 'cache-race');
    const runAsync = (args) => new Promise((resolve) => {
      const p = spawn(process.execPath, [render, ...args], { encoding: 'utf8' });
      let out = '';
      p.stdout.on('data', (d) => { out += d; });
      p.stderr.on('data', (d) => { out += d; });
      p.on('close', (code) => resolve({ code, out }));
    });
    const results = await Promise.all([
      runAsync([scene, '--stills', '0', '--out', path.join(tmp, 'race1'), '--cache-dir', cacheDir, ...SIZE]),
      runAsync([scene, '--stills', '0', '--out', path.join(tmp, 'race2'), '--cache-dir', cacheDir, ...SIZE]),
    ]);
    for (const r of results) assert.equal(r.code, 0, r.out);
    const files = fs.readdirSync(cacheDir);
    assert.equal(files.filter((f) => f.endsWith('.tmp')).length, 0, 'no leftover temp files');
    assert.ok(files.some((f) => f.endsWith('.bin')) && files.some((f) => f.endsWith('.json')), 'cache populated');
  } finally {
    remote.kill();
    await new Promise((res) => remote.once('exit', res));
  }
  const offline = run([path.join(tmp, 'cdn-race', 'index.html'), '--stills', '0', '--out', path.join(tmp, 'race-offline'), '--cache-dir', path.join(tmp, 'cache-race'), ...SIZE]);
  assert.equal(offline.code, 0, offline.out);
});

test('the starter and the examples render without any network request (vendored Three.js)', () => {
  // Every remote response would be written to the cache folder, and every failed one printed as "load failed",
  // so an empty cache folder and a clean log mean the page never left 127.0.0.1.
  const starter = path.join(tmp, 'starter');
  fs.cpSync(path.join(root, 'templates', 'starter'), starter, { recursive: true }); // the way users copy it
  const scenes = [[path.join(starter, 'index.html')],
    ...EXAMPLES.map((n) => [path.join(root, 'examples', n, 'index.html'), '--root', root])];
  for (const [scene, ...extra] of scenes) {
    const cacheDir = fs.mkdtempSync(path.join(tmp, 'nocache-'));
    const f = path.join(fs.mkdtempSync(path.join(tmp, 'offline-')), 'v.mp4');
    const out = ok([scene, ...extra, '--out', f, '--start', '3', '--end', '3.1', '--cache-dir', cacheDir, ...SIZE]);
    assert.doesNotMatch(out, /load failed|page error/, scene);
    assert.deepEqual(fs.readdirSync(cacheDir), [], `${scene} fetched something from the network`);
    const px = firstFrameRGBA(f, 320, 180);
    let lit = 0;
    for (let y = 0; y < 180; y += 6) for (let x = 0; x < 320; x += 6) lit += px(x, y).slice(0, 3).some((v) => v > 60);
    assert.ok(lit > 20, `${scene} rendered an (almost) black frame`);
  }
});

test('an example copied into a copy of the starter renders without --root', () => {
  // The recipe in SKILL.md and README.md: copy templates/starter/, drop the example in as index.html, fix the paths.
  for (const n of EXAMPLES) {
    const dir = path.join(tmp, `copied-${n}`);
    fs.cpSync(path.join(root, 'templates', 'starter'), dir, { recursive: true });
    const html = fs.readFileSync(path.join(root, 'examples', n, 'index.html'), 'utf8');
    fs.writeFileSync(path.join(dir, 'index.html'), html.replaceAll('../../templates/starter/', './'));
    const d = path.join(tmp, `copied-${n}-stills`);
    const out = ok([path.join(dir, 'index.html'), '--stills', '3', '--out', d, '--cache-dir', fs.mkdtempSync(path.join(tmp, 'nocache-')), ...SIZE]);
    assert.doesNotMatch(out, /load failed|page error/, n);
    const px = firstFrameRGBA(path.join(d, 'frame_003.00s.png'), 320, 180);
    let lit = 0;
    for (let y = 0; y < 180; y += 6) for (let x = 0; x < 320; x += 6) lit += px(x, y).slice(0, 3).some((v) => v > 60);
    assert.ok(lit > 20, `${n} rendered an (almost) black frame`);
  }
});

test('the examples are transparent with --alpha --query alpha (no fog or floor)', () => {
  for (const n of EXAMPLES) {
    const d = path.join(tmp, `alpha-${n}`);
    ok([path.join(root, 'examples', n, 'index.html'), '--root', root, '--stills', '3', '--alpha', '--query', 'alpha', '--out', d, ...SIZE]);
    const px = firstFrameRGBA(path.join(d, 'frame_003.00s.png'), 320, 180);
    let clear = 0, total = 0;
    for (let y = 0; y < 180; y += 4) for (let x = 0; x < 320; x += 4) { total++; clear += px(x, y)[3] === 0; }
    assert.ok(clear / total > 0.4, `${n}: only ${Math.round(100 * clear / total)}% of the frame is transparent`);
    assert.ok(clear / total < 0.98, `${n}: the subject is missing`);
  }
});

test('the examples list in the self-test matches examples/, SKILL.md and both READMEs', () => {
  const dirs = fs.readdirSync(path.join(root, 'examples')).filter((d) => fs.existsSync(path.join(root, 'examples', d, 'index.html')));
  assert.deepEqual([...dirs].sort(), [...EXAMPLES].sort());
  for (const doc of ['SKILL.md', 'README.md', 'README.tr.md']) {
    const text = fs.readFileSync(path.join(root, doc), 'utf8');
    for (const n of EXAMPLES) assert.ok(text.includes(`examples/${n}`) || text.includes(n), `${doc} does not mention ${n}`);
  }
});

test('the vertical-social and kinetic-type examples pass --qa in portrait and landscape', () => {
  // Both are meant for any aspect ratio: text stays in the safe area and nothing freezes or blows out.
  for (const [n, w, h] of [['vertical-social', 180, 320], ['vertical-social', 320, 180], ['kinetic-type', 320, 180], ['kinetic-type', 180, 320]]) {
    const f = path.join(tmp, `qa-${n}-${w}x${h}.mp4`);
    const out = ok([path.join(root, 'examples', n, 'index.html'), '--root', root, '--out', f, '--qa-strict', '--workers', 'auto', '--width', String(w), '--height', String(h)]);
    assert.match(out, /^QA {2}no warnings/m, `${n} ${w}x${h}`);
  }
  assert.equal(probe(path.join(tmp, 'qa-vertical-social-180x320.mp4')).video.nb_read_frames, '210');
  assert.equal(probe(path.join(tmp, 'qa-kinetic-type-320x180.mp4')).video.nb_read_frames, '270');
});

test('the starter eases its camera position and look target the same way', () => {
  const html = fs.readFileSync(path.join(root, 'templates', 'starter', 'index.html'), 'utf8');
  const pos = /keys\(camPath, t, (ease\.\w+)\)/.exec(html), look = /keys\(lookPath, t(?:, (ease\.\w+))?\)/.exec(html);
  assert.ok(pos && look, 'camera keyframe calls found');
  assert.equal(look[1], pos[1], 'lookPath uses a different easing (none means the inOutCubic default)');
});

test('the GIF recipe in references/formats.md runs and writes a looping GIF', () => {
  const md = fs.readFileSync(path.join(root, 'references', 'formats.md'), 'utf8');
  const line = md.split('\n').map((l) => l.trim()).find((l) => l.startsWith('ffmpeg -i video.mp4') && l.includes('palettegen'));
  assert.ok(line, 'GIF recipe found');
  const dir = fs.mkdtempSync(path.join(tmp, 'gif-'));
  ok([smoke, '--out', path.join(dir, 'video.mp4'), '--duration', '0.5', ...SIZE]);
  const args = line.match(/"[^"]*"|\S+/g).slice(1).map((a) => a.replace(/^"|"$/g, ''));
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const { video } = probe(path.join(dir, 'clip.gif'));
  assert.equal(video.codec_name, 'gif');
  assert.equal(video.width, 640);
  assert.ok(Number(video.nb_read_frames) >= 7, `${video.nb_read_frames} frames`);
});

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

test('--qa: the starter has no warnings as a video and as stills', () => {
  const starter = path.join(tmp, 'starter-qa');
  fs.cpSync(path.join(root, 'templates', 'starter'), starter, { recursive: true });
  const f = path.join(tmp, 'starter-qa.mp4');
  const out = ok([path.join(starter, 'index.html'), '--out', f, '--qa', ...SIZE]);
  assert.match(out, /^QA {2}no warnings {2}\(/m);
  assert.match(out, /^QA {2}OK {4}blank, blown-out, static, flicker, text$/m);
  const r = qaJson(f + '.qa.json');
  assert.equal(r.ok, true, JSON.stringify(r.warnings));
  assert.equal(r.kind, 'video');
  assert.ok(r.metrics.maxFlicker < r.thresholds.flicker, `flicker margin ${r.metrics.maxFlicker}`);
  assert.equal(probe(f).video.nb_read_frames, '240', 'the video itself is unchanged');

  const d = path.join(tmp, 'starter-qa-stills');
  const s = ok([path.join(starter, 'index.html'), '--stills', '0,2,4,6,7.5', '--sheet', '--out', d, '--qa-strict', ...SIZE]);
  assert.match(s, /^QA {2}no warnings/m);
  assert.deepEqual(qaJson(d + '.qa.json').warnings, []);
  assert.ok(fs.existsSync(path.join(d, 'sheet.png')));
});

test('--qa warns about black, frozen, flickering and blown-out video, and --qa-strict exits 1', () => {
  const cases = [
    ['qa-black', canvasScene('qa-black', 2, 'g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);'), ['blank'], /every frame is black/],
    // 0.4 s of black is a fade in (a note); 1 s of black in the middle is a fault.
    ['qa-gap', canvasScene('qa-gap', 3, 'if (t < 0.4 || (t >= 1.5 && t < 2.5)) { g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height); } else bg(t);'), ['blank'], /black frames at 1\.50-2\.47 s \(1\.00 s\)/],
    ['qa-frozen', canvasScene('qa-frozen', 4, 'bg(t < 1 ? t : t < 3 ? 1 : t - 2);'), ['static'], /nothing moves at 1\.00-3\.00 s/],
    ['qa-flicker', canvasScene('qa-flicker', 2, 'bg(t); if (Math.round(t * 30) % 2) { g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(0, 0, c.width / 2, c.height / 2); }'), ['flicker'], /jump in brightness and straight back/],
    ['qa-white', canvasScene('qa-white', 2, 'bg(t); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width * 0.4, c.height);'), ['blown-out'], /up to 40% of the frame is near white/],
  ];
  for (const [name, scene, checks, message] of cases) {
    const f = path.join(tmp, `${name}.mp4`);
    const r = run([scene, '--out', f, '--qa', ...SIZE]);
    assert.equal(r.code, 0, `${name}: --qa alone never changes the exit code\n${r.out}`);
    assert.match(r.out, new RegExp(`^QA {2}${checks.length} warning\\(s\\)`, 'm'), name);
    const report = qaJson(f + '.qa.json');
    assert.deepEqual(qaChecks(report), checks, `${name}: ${JSON.stringify(report.warnings)}`);
    assert.match(report.warnings[0].message, message, name);
    assert.ok(fs.existsSync(f), `${name}: the video is still written`);
  }
  assert.match(qaJson(path.join(tmp, 'qa-gap.mp4.qa.json')).notes[0].message, /starts with 0\.40 s of black frames \(a fade in\)/);

  const strict = run([path.join(tmp, 'qa-black', 'index.html'), '--out', path.join(tmp, 'qa-black-strict.mp4'), '--qa-strict', ...SIZE]);
  assert.equal(strict.code, 1, strict.out);
  assert.match(strict.out, /--qa-strict: QA reported 1 warning\(s\)/);
  assert.ok(fs.existsSync(path.join(tmp, 'qa-black-strict.mp4.qa.json')));
  // --qa-white moves the blown-out limit: at 0.5, the bright gradient end and the ball count as well.
  const f = path.join(tmp, 'qa-white-low.mp4');
  ok([path.join(tmp, 'qa-white', 'index.html'), '--out', f, '--qa', '--qa-white', '0.3', ...SIZE]);
  assert.ok(qaJson(f + '.qa.json').metrics.maxWhiteShare > 0.4);
});

test('--qa finds text outside the frame and the safe area, for landscape and vertical', () => {
  const html = '<div id=over style="position:absolute;top:40%;left:80%;color:#fff;font:700 10vh sans-serif;white-space:nowrap;opacity:0">OVERFLOWING TITLE</div>'
    + '<div style="position:absolute;bottom:10vh;left:30vw;color:#fff;font:4vh sans-serif">lower third</div>'
    + '<div id=slide style="position:absolute;top:10vh;left:30vw;color:#fff;font:4vh sans-serif">sliding in</div>'
    + '<div style="position:absolute;top:60vh;left:30vw;color:#fff;font:4vh sans-serif;opacity:.1">faint</div>';
  // OVERFLOWING TITLE runs past the right edge from 1 s on; "sliding in" is off the left edge for only 0.1 s.
  const scene = canvasScene('qa-text', 3, 'bg(t); document.getElementById("over").style.opacity = t >= 1 ? 1 : 0; document.getElementById("slide").style.left = (t >= 0.5 && t < 0.6 ? -5 : 30) + "vw";', html);
  const f = path.join(tmp, 'qa-text.mp4');
  const r = ok([scene, '--out', f, '--qa', ...SIZE]);
  assert.match(r, /QA {2}WARN {2}text {6}text "OVERFLOWING TITLE" is cut off at the right edge at 1\.00-2\.97 s/);
  const land = qaJson(f + '.qa.json');
  assert.deepEqual(land.warnings.map((w) => w.text), ['OVERFLOWING TITLE'], 'lower third is safe in landscape; a 0.1 s slide-in and faint text are ignored');
  assert.equal(land.safeArea, '5% on every side');

  const d = path.join(tmp, 'qa-text-vertical');
  ok([scene, '--stills', '0.5,2', '--out', d, '--qa', '--width', '180', '--height', '320']);
  const vert = qaJson(d + '.qa.json');
  assert.equal(vert.kind, 'stills');
  assert.equal(vert.safeArea, 'top 10%, bottom 15%, sides 5%');
  const byText = Object.fromEntries(vert.warnings.map((w) => [w.text, w]));
  assert.match(byText['lower third'].message, /inside the bottom 15% safe margin at 0\.50-2\.00 s/);
  assert.match(byText['OVERFLOWING TITLE'].message, /cut off at the right edge at 2\.00 s/);
  assert.match(byText['sliding in'].message, /cut off at the left edge at 0\.50 s/, 'a still is reported even for a single moment');
  assert.ok(!byText.faint);
});

test('--qa option errors, and transparent video is checked over grey', () => {
  for (const [args, pattern] of [
    [['--check', '--qa'], /--qa works with a video render or --stills, not with --check/],
    [['--qa-white', '0.9', '--stills', '0'], /--qa-white needs --qa/],
    [['--qa', '--qa-white', '2', '--stills', '0'], /--qa-white must be at most 1/],
    [['--qa', '--qa-white', '0', '--stills', '0'], /--qa-white must be greater than 0/],
  ]) {
    const r = run([smoke, ...args, '--out', path.join(tmp, 'qa-err'), ...SIZE]);
    assert.notEqual(r.code, 0, args.join(' '));
    assert.match(r.out, pattern, args.join(' '));
  }
  if (hasEncoder('libvpx-vp9')) {
    const f = path.join(tmp, 'qa-alpha.webm');
    ok([smoke, '--out', f, '--duration', '0.5', '--alpha', '--query', 'alpha', '--qa', ...SIZE]);
    assert.deepEqual(qaJson(f + '.qa.json').warnings, [], 'the cube over a transparent background is a picture');
    const empty = canvasScene('qa-empty', 0.5, 'g.clearRect(0, 0, c.width, c.height);');
    const e = path.join(tmp, 'qa-empty.webm');
    fs.writeFileSync(empty, fs.readFileSync(empty, 'utf8').replace('background:#000', 'background:transparent'));
    ok([empty, '--out', e, '--alpha', '--qa', ...SIZE]);
    assert.match(qaJson(e + '.qa.json').warnings[0].message, /every frame is fully transparent/);
  }
});

test('--qa does not call bright arches rushing past the camera flicker (fly-through)', () => {
  // At 1.6-2.9 s the camera is fastest: a lit pillar fills a quarter of the frame for one frame and is gone. Its
  // brightness jumps and comes back, but the picture after it is a new one, so it is motion, not flicker.
  const f = path.join(tmp, 'qa-fly-through.mp4');
  ok([path.join(root, 'examples', 'fly-through', 'index.html'), '--root', root, '--out', f, '--start', '1.6', '--end', '2.9', '--qa', ...SIZE]);
  const r = qaJson(f + '.qa.json');
  assert.deepEqual(r.warnings, []);
  assert.ok(r.metrics.maxFlicker < r.thresholds.flicker / 2, `flicker margin ${r.metrics.maxFlicker}`);
});

test('--qa-allow turns intended effects into notes, and a short white flash is a note', () => {
  // Strobe from 1 to 2 s, a 3-frame white flash at 2.5 s, and a hold from 3 to 4.5 s.
  const scene = canvasScene('qa-intended', 4.5, `bg(t < 3 ? t : 3);
    if (t >= 1 && t < 2 && Math.round(t * 30) % 2) { g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, 0, c.width / 2, c.height / 2); }
    if (t >= 2.5 && t < 2.6) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }`);
  const f = path.join(tmp, 'qa-intended.mp4');
  ok([scene, '--out', f, '--qa', ...SIZE]);
  const plain = qaJson(f + '.qa.json');
  assert.deepEqual(qaChecks(plain), ['flicker', 'static'], JSON.stringify(plain.warnings));
  assert.ok(plain.notes.some((n) => n.check === 'blown-out' && /a 0\.10 s white flash at 2\.50-2\.57 s/.test(n.message)), JSON.stringify(plain.notes));

  const g = path.join(tmp, 'qa-intended-allowed.mp4');
  const out = ok([scene, '--out', g, '--qa-strict', '--qa-allow', 'flicker@1-2,static@3-4.5', ...SIZE]);
  assert.match(out, /^QA {2}no warnings/m);
  const allowed = qaJson(g + '.qa.json');
  assert.equal(allowed.ok, true);
  assert.deepEqual(allowed.allow, [{ check: 'flicker', start: 1, end: 2 }, { check: 'static', start: 3, end: 4.5 }]);
  assert.deepEqual(allowed.notes.filter((n) => n.allowed).map((n) => n.check).sort(), ['flicker', 'static']);
  assert.match(out, /QA {2}NOTE {2}flicker .*\(allowed by --qa-allow\)/);

  // A range that does not cover the warning leaves it a warning.
  const h = path.join(tmp, 'qa-intended-narrow.mp4');
  const narrow = run([scene, '--out', h, '--qa-strict', '--qa-allow', 'static@3-3.5,flicker', ...SIZE]);
  assert.equal(narrow.code, 1, narrow.out);
  assert.deepEqual(qaChecks(qaJson(h + '.qa.json')), ['static']);

  for (const [value, pattern] of [
    ['wobble', /--qa-allow: unknown check "wobble" \(one of: blank, blown-out, static, flicker, text\)/],
    ['static@6', /--qa-allow: cannot read "static@6"/],
    ['static@8-6', /--qa-allow: in "static@8-6" the end must be after the start/],
  ]) {
    const r = run([scene, '--out', path.join(tmp, 'qa-err.mp4'), '--qa', '--qa-allow', value, ...SIZE]);
    assert.notEqual(r.code, 0, value);
    assert.match(r.out, pattern, value);
  }
  const r = run([scene, '--out', path.join(tmp, 'qa-err.mp4'), '--qa-allow', 'static', ...SIZE]);
  assert.match(r.out, /--qa-allow needs --qa/);
});

test('--qa checks 3D text registered with trackText() and text from window.__qaText()', () => {
  const d = path.join(tmp, 'qa-3d-text');
  fs.cpSync(path.join(root, 'templates', 'starter'), d, { recursive: true });
  // Two text planes: "SAFE 3D" in the middle, "EDGE 3D" sliding past the right edge from 1 s.
  fs.writeFileSync(path.join(d, 'index.html'), fs.readFileSync(path.join(d, 'index.html'), 'utf8')
    .replace(/<script type="module">[\s\S]*<\/script>/, `<script type="module">
import { THREE, createStage, installTimeline, trackText } from './lib/stage.js';
const stage = createStage({ bloom: null });
const { scene, camera } = stage;
camera.position.set(0, 0, 10); camera.lookAt(0, 0, 0);
scene.add(new THREE.AmbientLight(0xffffff, 1));
const plane = (w) => new THREE.Mesh(new THREE.PlaneGeometry(w, 0.8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
const safe = plane(2), edge = plane(3);
scene.add(safe, edge);
trackText(safe, 'SAFE 3D', camera);
trackText(edge, 'EDGE 3D', camera);
installTimeline({ duration: 2, update: (t) => { safe.rotation.y = t * 1.5; edge.position.set(t < 1 ? 0 : 6, -2, 0); }, render: stage.render });
</script>`).replace(/<div id="title".*<\/div>/, ''));
  const f = path.join(tmp, 'qa-3d-text.mp4');
  ok([path.join(d, 'index.html'), '--out', f, '--qa', ...SIZE]);
  const r = qaJson(f + '.qa.json');
  assert.deepEqual(r.warnings.map((w) => w.text), ['EDGE 3D'], JSON.stringify(r.warnings));
  assert.match(r.warnings[0].message, /"EDGE 3D" is cut off at the right edge at 1\.00-1\.97 s/);

  // A page without the starter can report its own canvas text; a hook that throws is reported, not fatal.
  const canvasText = canvasScene('qa-canvas-text', 1, 'bg(t); g.fillStyle = "#fff"; g.font = "30px sans-serif"; g.fillText("CANVAS", c.width - 40, 100);',
    '<script>window.__qaText = () => { if (window.boom) throw new Error("no boxes"); return [{ text: "CANVAS", x0: innerWidth - 40, y0: 75, x1: innerWidth + 70, y1: 105 }]; };</script>');
  const c1 = path.join(tmp, 'qa-canvas-text.mp4');
  ok([canvasText, '--out', c1, '--qa', ...SIZE]);
  assert.match(qaJson(c1 + '.qa.json').warnings[0].message, /"CANVAS" is cut off at the right edge/);
  fs.writeFileSync(canvasText, fs.readFileSync(canvasText, 'utf8').replace('<script>window.__qaText', '<script>window.boom = true; window.__qaText'));
  const c2 = path.join(tmp, 'qa-canvas-text-error.mp4');
  ok([canvasText, '--out', c2, '--qa', ...SIZE]);
  assert.match(qaJson(c2 + '.qa.json').warnings[0].message, /window\.__qaText\(\) threw "no boxes" at 0\.00-0\.97 s, so its text was not checked/);
});

// ---------------------------------------------------------------- evals/run.mjs (no model is called)
const evalScript = path.join(root, 'evals', 'run.mjs');
const evals = () => import(pathToFileURL(evalScript));
const runEval = (args, opts = {}) => {
  const r = spawnSync(process.execPath, [evalScript, ...args], { encoding: 'utf8', timeout: 180000, ...opts });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
};

test('evals: options, prompts and the --dry-run plan', async () => {
  const ev = await evals();
  const o = ev.parseArgs(['--ref', 'v0.4.0', '--ref=main', '--model', 'claude-opus-5-5', '--prompts', 'title-reveal, fly-through']);
  assert.deepEqual(o.refs, ['v0.4.0', 'main']);
  assert.deepEqual(o.prompts, ['title-reveal', 'fly-through']);
  assert.equal(o.reps, 2);
  assert.equal(o.timeoutMin, 20);
  assert.equal(o.dryRun, false);
  assert.equal(ev.parseArgs(['--ref', 'a', '--model', 'm', '--reps', '3', '--blind', '--dry-run']).reps, 3);
  for (const [args, pattern] of [
    [['--model', 'm'], /at least one --ref/],
    [['--ref', 'a'], /--model is required/],
    [['--ref', 'a', '--model', 'm', '--reps', '0'], /--reps must be a whole number/],
    [['--ref', 'a', '--model', 'm', '--reps', '1.5'], /--reps must be a whole number/],
    [['--ref', 'a', '--model', 'm', '--timeout', 'x'], /--timeout must be a number/],
    [['--ref', 'a', '--model'], /--model needs a value/],
    [['--ref', 'a', '--model', 'm', '--rpes', '2'], /Unknown option --rpes/],
  ]) assert.throws(() => ev.parseArgs(args), pattern, args.join(' '));

  const prompts = ev.loadPrompts();
  assert.deepEqual(prompts.map((p) => p.id), ['title-reveal', 'product-turntable', 'fly-through', 'vertical-social', 'audio-reactive']);
  assert.match(prompts.find((p) => p.id === 'vertical-social').prompt, /1080x1920/);
  assert.deepEqual(prompts.find((p) => p.id === 'audio-reactive').files, { 'track.wav': 'beat' });
  assert.throws(() => ev.selectPrompts(prompts, ['nope']), /unknown prompt id "nope"/);

  // Refs alternate their order every rep, so neither version always runs first.
  const order = ev.planTrials([{ name: 'a', sha: '1' }, { name: 'b', sha: '2' }], [{ id: 'p' }], 2).map((t) => t.ref);
  assert.deepEqual(order, ['a', 'b', 'b', 'a']);

  const out = path.join(tmp, 'eval-dry');
  const r = runEval(['--ref', 'HEAD', '--model', 'claude-opus-5-5', '--prompts', 'title-reveal,vertical-social', '--dry-run', '--out', out, '--claude', path.join(tmp, 'no-such-claude.exe')]);
  assert.equal(r.code, 0, r.out);
  const head = String(spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout).trim();
  assert.match(r.out, new RegExp(`HEAD \\(${head.slice(0, 7)}\\) = baseline`));
  assert.match(r.out, /trials\s+4 \(1 ref x 2 prompt x 2 rep\)/);
  assert.match(r.out, /cost\s+about \$\d+\.\d+-\$\d+\.\d+ in total/);
  assert.match(r.out, /may be noise/);
  assert.match(r.out, /CLAUDE_CODE_DISABLE_AUTO_MEMORY=1, --setting-sources project,local/);
  assert.ok(!fs.existsSync(out), 'a dry run writes nothing');
  assert.match(runEval(['--ref', 'no-such-ref-xyz', '--model', 'm', '--dry-run']).out, /git ref not found: no-such-ref-xyz/);
});

test('evals: reads cost, turns and tokens from claude json and stream-json output', async () => {
  const ev = await evals();
  const result = {
    type: 'result', subtype: 'success', is_error: false, num_turns: 12, duration_ms: 95000, total_cost_usd: 1.25,
    permission_denials: [{ tool_name: 'WebFetch' }], subagent_stats: { spawned: 0 },
    usage: { input_tokens: 1, output_tokens: 2, cache_creation_input_tokens: 3, cache_read_input_tokens: 4 },
    modelUsage: {
      'claude-opus-5-5': { inputTokens: 100, outputTokens: 2000, cacheReadInputTokens: 900000, cacheCreationInputTokens: 50000 },
      'claude-haiku-5-5': { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 0, cacheCreationInputTokens: 5 },
    },
  };
  const json = ev.parseClaudeOutput(JSON.stringify(result));
  assert.equal(json.ok, true);
  assert.equal(json.costUsd, 1.25);
  assert.equal(json.turns, 12);
  assert.deepEqual(json.tokens, { input: 110, output: 2020, cacheWrite: 50005, cacheRead: 900000 }); // summed over models
  assert.equal(json.permissionDenials, 1);
  assert.equal(json.skillLoaded, null); // no init line in plain json

  const { modelUsage, ...noModelUsage } = result;
  assert.deepEqual(ev.parseClaudeOutput(JSON.stringify(noModelUsage)).tokens, { input: 1, output: 2, cacheWrite: 3, cacheRead: 4 });

  const lines = [
    { type: 'system', subtype: 'init', skills: ['cinematic-3d-video', 'dataviz'], plugins: [{ name: 'core', path: 'builtin' }, { name: 'mine', path: '/x' }], mcp_servers: [{ name: 'db' }] },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'hi' }, { type: 'tool_use', name: 'Skill', input: { skill: 'cinematic-3d-video' } }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'C:\\p\\stills\\sheet.png' } }, { type: 'tool_use', name: 'Bash', input: { command: 'node x' } }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'index.html' } }] } },
    { ...result, total_cost_usd: 2, subtype: 'error_max_budget_usd', is_error: true },
  ].map((m) => JSON.stringify(m)).join('\n') + '\nnot json\n';
  const s = ev.parseClaudeOutput(lines);
  assert.equal(s.ok, false);
  assert.equal(s.subtype, 'error_max_budget_usd');
  assert.equal(s.costUsd, 2);
  assert.equal(s.skillLoaded, true);
  assert.equal(s.skillInvoked, true);
  assert.equal(s.imageReads, 1);
  assert.deepEqual(s.toolCalls, { Skill: 1, Read: 2, Bash: 1 });
  assert.deepEqual(s.extraPlugins, ['mine']);
  assert.deepEqual(s.mcpServers, ['db']);

  const empty = ev.parseClaudeOutput('');
  assert.equal(empty.hasResult, false);
  assert.equal(empty.costUsd, null);
});

test('evals: the report shows mean, min-max and differences, and warns about small samples', async () => {
  const ev = await evals();
  const trial = (ref, prompt, cost, extra = {}) => ({ id: `${ref}-${prompt}-${cost}`, ref, prompt, status: 'ok', costUsd: cost, turns: 10, wallMs: 60000,
    tokens: { input: 1, output: 1000, cacheWrite: 100, cacheRead: 5000 }, imageReads: 1, skillLoaded: true, skillInvoked: true, extraPlugins: [], mcpServers: [], permissionDenials: 0,
    video: { width: 1920, height: 1080, duration: 8, fps: 30 }, ...extra });
  const run = (reps) => ({
    id: 'test', model: 'm', reps, prompts: ['p'], refs: [{ name: 'base', sha: 'aaaaaaaa' }, { name: 'new', sha: 'bbbbbbbb' }],
    trials: [
      ...[2, 4, 6].slice(0, reps).map((c) => trial('base', 'p', c)),
      ...[1, 2, 3].slice(0, reps).map((c, i) => trial('new', 'p', c, i === 0 ? { status: 'no-video', video: null, error: 'no video in the project folder' } : {})),
    ],
  });
  const md = ev.renderReport(run(3));
  assert.doesNotMatch(md, /may be noise/);
  assert.match(md, /\| Success \| 3\/3 \(100%\) \| 2\/3 \(67%\) \| -33 pp \|/);
  assert.match(md, /\| Cost \(USD\) \| 4\.000 \[2\.000-6\.000\] \| 2\.000 \[1\.000-3\.000\] \| -50\.0% \|/);
  assert.match(md, /\| p \| 4\.000 \| 2\.000 \| -50\.0% \|/);
  assert.match(md, /no-video: no video in the project folder/);
  assert.match(md, /not an invoice/);
  const small = ev.renderReport(run(2));
  assert.ok(small.indexOf('may be noise') < small.indexOf('## Summary'), 'the warning is at the top');
  assert.equal(ev.summarize(run(2)).smallSample, true);
});

test('evals: a run with a stand-in claude records video, sheet and isolation, and blind scores add up', async () => {
  const fake = path.join(tmp, 'fake-claude.mjs');
  const log = path.join(tmp, 'fake-claude.log');
  fs.writeFileSync(fake, `import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
    const args = process.argv.slice(2);
    if (process.env.FAKE_SLEEP) await new Promise((r) => setTimeout(r, 60000));
    const audio = fs.existsSync('track.wav') ? spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 'track.wav'], { encoding: 'utf8' }).stdout.trim() : null;
    fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ args, cwd: process.cwd(), audio, memoryOff: process.env.CLAUDE_CODE_DISABLE_AUTO_MEMORY,
      skill: fs.existsSync('.claude/skills/cinematic-3d-video/SKILL.md'), evalsCopied: fs.existsSync('.claude/skills/cinematic-3d-video/evals') }) + '\\n');
    fs.mkdirSync('my-video', { recursive: true });
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24:duration=2', '-pix_fmt', 'yuv420p', 'my-video/video.mp4']);
    const say = (o) => console.log(JSON.stringify(o));
    say({ type: 'system', subtype: 'init', skills: ['cinematic-3d-video'], plugins: [], mcp_servers: [] });
    say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill: 'cinematic-3d-video' } }] } });
    say({ type: 'result', subtype: 'success', is_error: false, num_turns: 4, duration_ms: 1000, total_cost_usd: audio ? 0.5 : 0.25, permission_denials: [],
      modelUsage: { m: { inputTokens: 1, outputTokens: 2, cacheReadInputTokens: 3, cacheCreationInputTokens: 4 } } });
  `);
  const out = path.join(tmp, 'eval-run');
  const env = { ...process.env, FAKE_LOG: log };
  const r = runEval(['--ref', 'HEAD', '--model', 'claude-test', '--reps', '1', '--prompts', 'title-reveal,audio-reactive', '--claude', fake, '--out', out, '--blind'], { env });
  assert.equal(r.code, 0, r.out);

  const calls = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0].cwd, calls[1].cwd, 'every trial gets its own project folder');
  for (const c of calls) {
    assert.ok(c.skill, 'skill copied into .claude/skills');
    assert.ok(!c.evalsCopied, 'repository tooling is not copied');
    assert.equal(c.memoryOff, '1');
    const a = c.args.join(' ');
    for (const part of ['--model claude-test', '--setting-sources project,local', '--strict-mcp-config', '--no-session-persistence', '--permission-mode dontAsk', '--output-format stream-json']) {
      assert.ok(a.includes(part), `${part} in ${a}`);
    }
    assert.ok(!fs.existsSync(c.cwd), 'project folder removed afterwards');
  }
  assert.ok(Math.abs(Number(calls.find((c) => c.audio).audio) - 8) < 0.1, 'the audio prompt gets an 8 s track.wav');

  const res = JSON.parse(fs.readFileSync(path.join(out, 'results.json'), 'utf8'));
  assert.equal(res.model, 'claude-test');
  assert.deepEqual(res.trials.map((t) => t.status), ['ok', 'ok']);
  for (const t of res.trials) {
    assert.deepEqual(t.video, { width: 320, height: 180, fps: 24, duration: 2 });
    assert.deepEqual(t.videos, ['my-video/video.mp4']);
    assert.equal(t.skillLoaded, true);
    const sheet = fs.readFileSync(path.join(out, t.sheetFile));
    assert.deepEqual([sheet.readUInt32BE(16), sheet.readUInt32BE(20)], [960, 360], '5 frames in a 3x2 grid');
  }
  assert.match(fs.readFileSync(path.join(out, 'report.md'), 'utf8'), /\| Cost \(USD\) \| 0\.375 \[0\.250-0\.500\] \|/);

  const key = JSON.parse(fs.readFileSync(path.join(out, 'blind', 'key.json'), 'utf8'));
  assert.equal(Object.keys(key).length, 2);
  for (const name of Object.keys(key)) {
    assert.match(name, /^v-[0-9a-f]{6}$/);
    assert.ok(fs.existsSync(path.join(out, 'blind', `${name}.mp4`)) && fs.existsSync(path.join(out, 'blind', `${name}.sheet.png`)));
  }
  const scores = path.join(out, 'blind', 'scores.md');
  let md = fs.readFileSync(scores, 'utf8');
  assert.doesNotMatch(md, /HEAD/, 'the score sheet does not name the ref');
  md = md.replace(/^\| (v-\w+) \| (\S+) \|  \|  \|  \|  \|$/gm, (_, n, p) => `| ${n} | ${p} | ${p === 'audio-reactive' ? 4 : 2} | 3 | ${p === 'audio-reactive' ? 'yes' : 'no'} | ok |`);
  fs.writeFileSync(scores, md);
  const s = runEval(['--score', out]);
  assert.equal(s.code, 0, s.out);
  assert.match(s.out, /\| `HEAD` \| 2 \| 3\.00 \| 3\.00 \| 50% \|/);

  // A trial that runs past --timeout is stopped and counted as failed.
  const slow = path.join(tmp, 'eval-timeout');
  const t = runEval(['--ref', 'HEAD', '--model', 'claude-test', '--reps', '1', '--prompts', 'title-reveal', '--claude', fake, '--out', slow, '--timeout', '0.05'], { env: { ...env, FAKE_SLEEP: '1' } });
  assert.equal(t.code, 0, t.out);
  const tr = JSON.parse(fs.readFileSync(path.join(slow, 'results.json'), 'utf8')).trials[0];
  assert.equal(tr.status, 'timeout');
  assert.ok(tr.wallMs < 30000, `stopped after ${tr.wallMs} ms`);
});

test.after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });
