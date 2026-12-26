// Self-test: rendering: video, stills, sheets, workers, motion blur, alpha, sequences. Run all files with: node scripts/selftest.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BT709, EXAMPLES, SIZE, canvasScene, colorTags, evalScript, evals, firstFrameRGBA, hasEncoder, here, meanVolume, noDrawtext, ok, probe, qaChecks, qaJson, render, root, run, runEval, smoke, tmp, writeScene } from './helpers.mjs';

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

test('--compositing: cpu gives the same frames, auto switches to it when screenshots are slow', () => {
  const starter = path.join(root, 'templates', 'starter', 'index.html');
  // A still of the starter with GPU and CPU compositing: the same picture (only the compositor moves to the CPU).
  const a = path.join(tmp, 'comp-gpu.png'), b = path.join(tmp, 'comp-cpu.png');
  ok([starter, '--stills', '4', '--out', a, '--compositing', 'gpu', ...SIZE]);
  ok([starter, '--stills', '4', '--out', b, '--compositing', 'cpu', ...SIZE]);
  const pa = firstFrameRGBA(a, 320, 180), pb = firstFrameRGBA(b, 320, 180);
  let diff = 0;
  for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) { const p = pa(x, y), q = pb(x, y); diff += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); }
  assert.ok(diff / (320 * 180 * 3) < 2, `mean difference per channel ${(diff / (320 * 180 * 3)).toFixed(2)}`);
  // auto, with the limit at 0 ms so any machine counts as slow. The WebGL backend is chosen with --gl rather than read
  // from the log, so a reworded message cannot make the test expect the wrong thing.
  const slow = { env: { ...process.env, C3V_SLOW_CAPTURE_MS: '0' } };
  const restarts = (out) => out.match(/restarting Chrome with --disable-gpu-compositing/g)?.length ?? 0;
  // Software WebGL composites on the CPU already, so auto never restarts there; on every machine.
  const f = path.join(tmp, 'comp-auto-sw.mp4');
  const s = run([starter, '--out', f, '--duration', '0.5', '--gl', 'software', ...SIZE], slow);
  assert.equal(s.code, 0, s.out);
  assert.equal(restarts(s.out), 0, s.out);
  assert.equal(probe(f).video.nb_read_frames, '15');
  // Hardware WebGL: Chrome is restarted with CPU compositing exactly once and the video still has every frame. --gl gpu
  // never falls back to software, so a success here means the GPU path ran. A machine without hardware WebGL (the
  // Windows CI runner) stops with the "not available" error instead; any other failure fails the test.
  const h = path.join(tmp, 'comp-auto-gpu.mp4');
  const r = run([starter, '--out', h, '--duration', '0.5', '--gl', 'gpu', ...SIZE], slow);
  if (r.code === 0) {
    assert.equal(restarts(r.out), 1, r.out);
    assert.equal(probe(h).video.nb_read_frames, '15');
  } else {
    assert.match(r.out, /WebGL is not available in headless Chrome/, r.out);
  }
  // --compositing gpu never restarts.
  const g = run([starter, '--out', path.join(tmp, 'comp-gpu.mp4'), '--duration', '0.2', '--compositing', 'gpu', ...SIZE], slow);
  assert.equal(g.code, 0, g.out);
  assert.doesNotMatch(g.out, /restarting Chrome/);
  // An --alpha video keeps its transparent background with CPU compositing.
  if (hasEncoder('libvpx-vp9')) {
    const w = path.join(tmp, 'comp-cpu.webm');
    ok([starter, '--out', w, '--duration', '0.2', '--alpha', '--query', 'alpha', '--compositing', 'cpu', ...SIZE]);
    assert.equal(firstFrameRGBA(w, 320, 180, 'libvpx-vp9')(2, 2)[3], 0, 'transparent corner');
  }
  const bad = run([starter, '--check', '--compositing', 'fast']);
  assert.notEqual(bad.code, 0);
  assert.match(bad.out, /--compositing must be one of: auto, gpu, cpu/);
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

test('--start/--end renders only that range', () => {
  const f = path.join(tmp, 'range.mp4');
  ok([smoke, '--out', f, '--start', '0.5', '--end', '1', '--fps', '20', ...SIZE]);
  assert.equal(probe(f).video.nb_read_frames, '10');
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

test('a blank first picture of a new Chrome does not end up in the video, in any worker', () => {
  // This page shows nothing but its background for the first seek() after it has loaded, like a canvas that is not on screen yet.
  const scene = writeScene('blank-first', `<!doctype html><meta charset=utf-8><body style="margin:0;background:#000"><div id=d style="position:fixed;inset:0;background:#fff"></div><script>
    let n = 0; window.__duration = 1; window.seek = () => { document.getElementById('d').style.visibility = n++ ? 'visible' : 'hidden'; }; window.__ready = true;</script>`);
  const d = path.join(tmp, 'blank-first');
  for (const compositing of ['cpu', 'auto']) {
    const out = path.join(d, compositing);
    ok([scene, '--out', path.join(out, 'f_%04d.png'), '--duration', '0.4', '--workers', '2', '--compositing', compositing, ...SIZE]);
    const files = fs.readdirSync(out).filter((f) => f.endsWith('.png')).sort();
    assert.equal(files.length, 12);
    for (const f of files) assert.ok(firstFrameRGBA(path.join(out, f), 320, 180)(160, 90)[0] > 250, `${compositing}: ${f} is blank`);
  }
});

test('--workers more than the frames divide into still renders every frame', () => {
  // 9 frames over 4 workers is 3+3+3; a fourth, empty block used to make ffmpeg fail.
  const f = path.join(tmp, 'w4of9.mp4');
  ok([smoke, '--out', f, '--duration', '0.3', '--workers', '4', ...SIZE]);
  assert.equal(probe(f).video.nb_read_frames, '9');
});

test('--workers auto picks the count from CPUs, frames and memory, and matches one worker', () => {
  // 30 frames are too few to pay back a second Chrome, whatever the machine.
  const short = run([smoke, '--out', path.join(tmp, 'wa1.mp4'), '--duration', '1', '--workers', 'auto', ...SIZE]);
  assert.equal(short.code, 0, short.out);
  assert.match(short.out, /--workers auto: 1 \(\d+ CPUs, 30 frames to capture, [\d.]+ GB free memory\)/);

  const one = path.join(tmp, 'wa-one.mp4'), auto = path.join(tmp, 'wa-auto.mp4');
  ok([smoke, '--out', one, '--duration', '4', ...SIZE]);
  const out = ok([smoke, '--out', auto, '--duration', '4', '--workers', 'auto', ...SIZE]);
  const [, count, freeGB] = /--workers auto: (\d+) \(\d+ CPUs, \d+ frames to capture, ([\d.]+) GB free memory\)/.exec(out) || [];
  const n = Number(count);
  const byCpu = Math.floor(os.availableParallelism() / 2);
  // Free memory as the renderer saw it: other test files render at the same time, so it moves.
  if (Number(freeGB) > 4) assert.equal(n, Math.max(1, Math.min(4, byCpu)), out); // 120 frames allow 4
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

test('--out frames/f_%04d.png writes a numbered PNG sequence, transparent with --alpha', () => {
  const dir = path.join(tmp, 'seq');
  const pngInfo = (file) => JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,pix_fmt,width,height', '-of', 'json', file], { encoding: 'utf8' }).stdout).streams[0];
  // Three workers each number from their own first frame, so the sequence has no gap or overlap.
  ok([smoke, '--out', path.join(dir, 'f_%04d.png'), '--duration', '1', '--workers', '3', '--qa', '--gif', ...SIZE]);
  const names = fs.readdirSync(dir).filter((n) => /^f_\d{4}\.png$/.test(n)).sort();
  assert.deepEqual(names, Array.from({ length: 30 }, (_, i) => `f_${String(i).padStart(4, '0')}.png`));
  assert.deepEqual(pngInfo(path.join(dir, 'f_0000.png')), { codec_name: 'png', pix_fmt: 'rgb24', width: 320, height: 180 });
  assert.ok(qaJson(path.join(dir, 'f.qa.json')).ok, 'QA reads the sequence back');
  assert.ok(fs.existsSync(path.join(dir, 'f.gif')), 'the GIF is made from the sequence');
  // A shorter render into the same name keeps the older frames, and says so.
  const again = ok([smoke, '--out', path.join(dir, 'f_%04d.png'), '--duration', '0.5', ...SIZE]);
  assert.match(again, /f_0015\.png and maybe more are left from an earlier render/);
  // The starter's transparent mode gives RGBA frames whose corners are see-through.
  const alphaDir = path.join(tmp, 'seq-alpha');
  ok([path.join(root, 'templates', 'starter', 'index.html'), '--query', 'alpha', '--alpha', '--out', path.join(alphaDir, '%03d.png'), '--duration', '0.1', ...SIZE]);
  assert.equal(pngInfo(path.join(alphaDir, '000.png')).pix_fmt, 'rgba');
  assert.equal(firstFrameRGBA(path.join(alphaDir, '000.png'), 320, 180)(2, 2)[3], 0);
  for (const [name, args, msg] of [
    ['x.png', [], /put the frame number in the name/],
    ['a%d_%d.png', [], /one frame-number pattern/],
    ['%03d.png', ['--audio', smoke], /a PNG sequence has no sound track/],
  ]) {
    const r = run([smoke, '--out', path.join(tmp, 'seq-bad', name), '--duration', '0.2', ...args, ...SIZE]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, msg);
  }
});

test('stills and contact sheet', () => {
  const d = path.join(tmp, 'stills');
  ok([smoke, '--stills', '0,0.5,1', '--sheet', '--out', d, ...SIZE]);
  assert.deepEqual(fs.readdirSync(d).sort(), ['frame_000.00s.png', 'frame_000.50s.png', 'frame_001.00s.png', 'sheet.png']);
});

test('--sheet puts portrait stills side by side, so the sheet stays small', () => {
  // Two per row made a 1920x3412 sheet out of four 1080x1920 stills.
  const d = path.join(tmp, 'sheet-portrait');
  ok([smoke, '--stills', '0,0.5,1,1.5', '--sheet', '--out', d, '--width', '1080', '--height', '1920']);
  const png = fs.readFileSync(path.join(d, 'sheet.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1920, 854]);
});

test('--sheet labels the stills and is written for a single still too', { skip: noDrawtext }, () => {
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

test('--sheet labels are as large on portrait stills as on landscape ones, relative to the cell width', { skip: noDrawtext }, () => {
  // Height of the label's grey box: rows near the top left where some pixel is grey (black at 50% over the white
  // still); the white letters inside the box are skipped that way.
  const scene = writeScene('sheet-white-2', '<!doctype html><body style="margin:0;background:#fff"><script>window.__duration=1;window.seek=()=>{};window.__ready=true;</script>');
  const boxHeight = (w, h) => {
    const dir = path.join(tmp, `sheet-${w}x${h}`);
    ok([scene, '--stills', '0.5', '--sheet', '--out', dir, '--width', String(w), '--height', String(h)]);
    const px = firstFrameRGBA(path.join(dir, 'sheet.png'), w, h);
    let rows = 0;
    for (let y = 0; y < h / 2; y++) {
      let grey = false;
      for (let x = 8; x < 60 && !grey; x++) grey = px(x, y)[0] > 90 && px(x, y)[0] < 170;
      rows += grey;
    }
    return rows;
  };
  const landscape = boxHeight(960, 540), portrait = boxHeight(540, 960);
  assert.ok(landscape > 20, `landscape label ${landscape}px`);
  // Same share of the width: 540/960 of the landscape label, give or take the box padding.
  assert.ok(portrait < landscape * 0.75 && portrait > landscape * 0.4, `portrait label ${portrait}px vs landscape ${landscape}px`);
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

test('--poster writes the frame at the output size, and --gif a looping preview', () => {
  const f = path.join(tmp, 'extras', 'clip.mp4');
  ok([smoke, '--out', f, '--duration', '1', '--poster', '0.5', '--gif', '--scale', '2', ...SIZE]);
  const poster = path.join(tmp, 'extras', 'clip.poster.png'), gifFile = path.join(tmp, 'extras', 'clip.gif');
  const info = (file) => JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-of', 'json', file], { encoding: 'utf8' }).stdout).streams[0];
  assert.deepEqual(info(poster), { codec_name: 'png', width: 320, height: 180 }, 'downscaled from the --scale 2 capture');
  assert.deepEqual(info(gifFile), { codec_name: 'gif', width: 320, height: 180 });
  // The poster is the video's own frame at 0.5 s (frame 15), only without compression.
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', f, '-i', poster, '-lavfi', '[0:v]select=eq(n\\,15)[a];[a][1:v]psnr', '-f', 'null', '-'], { encoding: 'utf8' });
  const psnr = Number(/average:([\d.]+|inf)/.exec(r.stderr)?.[1].replace('inf', '99'));
  assert.ok(psnr > 30, `poster differs from the frame at 0.5 s (PSNR ${psnr})`);
  // No value: the middle of the rendered range. A portrait GIF is limited by its height.
  const v = path.join(tmp, 'extras', 'tall.mp4');
  const out = ok([smoke, '--out', v, '--duration', '1', '--start', '1', '--poster', '--gif', '--width', '720', '--height', '1280']);
  assert.match(out, /tall\.poster\.png \(t=1\.5s\)/);
  assert.deepEqual(info(path.join(tmp, 'extras', 'tall.gif')), { codec_name: 'gif', width: 360, height: 640 });
  for (const [args, msg] of [[['--stills', '1', '--poster', '1'], /work with a video render/], [['--gif', '--alpha', '--out', path.join(tmp, 'a.webm')], /cannot keep a transparent/]]) {
    const r2 = run([smoke, ...args, ...SIZE]);
    assert.equal(r2.code, 1, r2.out);
    assert.match(r2.out, msg);
  }
});

test('--hello makes a video with sound in the current folder, with the name in the picture', () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'hello-'));
  const r = run(['--hello', 'Ada', ...SIZE, '--fps', '6'], { cwd: dir });
  assert.equal(r.code, 0, r.out);
  const { video, audio } = probe(path.join(dir, 'hello.mp4'));
  assert.equal(Number(video.nb_read_frames), 30);
  assert.ok(audio, 'no sound track');
  assert.match(r.out, /Your video: .*hello\.mp4/);
  const still = (name, file) => { ok(['--hello', name, '--stills', '4', '--out', path.join(dir, file), ...SIZE]); return fs.readFileSync(path.join(dir, file)); };
  assert.ok(!still('Ada', 'a.png').equals(still('Grace', 'b.png')), 'two names gave the same picture');
});

test('createStage() vignette, grain and dof: off by default, grain repeats for the same time, all skipped with --alpha', () => {
  const d = path.join(tmp, 'film-finish');
  fs.cpSync(path.join(root, 'templates', 'starter'), d, { recursive: true });
  // A flat grey frame: the options come from ?film=..., so every case is the same page.
  fs.writeFileSync(path.join(d, 'index.html'), `<!doctype html><meta charset=utf-8><style>body{margin:0}</style>
    <script type="importmap">{ "imports": { "three": "./vendor/three/build/three.module.min.js", "three/addons/": "./vendor/three/examples/jsm/" } }</script>
    <script type="module">import { createStage, installTimeline } from './lib/stage.js';
    const opts = JSON.parse(new URLSearchParams(location.search).get('film') || '{}');
    const stage = createStage({ background: 0x808080, bloom: null, envIntensity: 0, ...opts });
    console.log('PASSES', Boolean(stage.filmPass), Boolean(stage.dofPass));
    installTimeline({ duration: 1, update() { stage.setFocus(5); }, render: stage.render });</script>`);
  const W = 320, H = 180;
  const shot = (name, film, times = '0', extra = []) => {
    const out = path.join(d, name);
    const r = ok([path.join(d, 'index.html'), '--stills', times, '--out', out, '--verbose', '--width', String(W), '--height', String(H), '--query', `film=${encodeURIComponent(JSON.stringify(film))}`, ...extra]);
    return { out, passes: /PASSES (\w+) (\w+)/.exec(r)?.slice(1).join(' ') };
  };
  const frame = (out, t = '000.00') => path.join(out, `frame_${t}s.png`);
  const spread = (at) => { const v = []; for (let x = 100; x < 220; x++) v.push(at(x, 90)[1]); return Math.max(...v) - Math.min(...v); };

  const plain = shot('plain', {});
  assert.equal(plain.passes, 'false false', 'nothing extra by default');
  const p = firstFrameRGBA(frame(plain.out), W, H);
  assert.ok(Math.abs(p(4, 4)[1] - p(160, 90)[1]) <= 2 && spread(p) <= 2, 'the default frame is flat');

  const vig = firstFrameRGBA(frame(shot('vignette', { vignette: 0.6 }).out), W, H);
  assert.ok(vig(160, 90)[1] - vig(4, 4)[1] > 30, `corners darker: ${vig(4, 4)} vs ${vig(160, 90)}`);

  const g = shot('grain', { grain: 0.1 }, '0,0.5');
  assert.equal(g.passes, 'true false');
  assert.ok(spread(firstFrameRGBA(frame(g.out), W, H)) > 8, 'grain is visible');
  const again = shot('grain-again', { grain: 0.1 });
  assert.ok(fs.readFileSync(frame(g.out)).equals(fs.readFileSync(frame(again.out))), 'the same time gives the same grain');
  assert.ok(!fs.readFileSync(frame(g.out)).equals(fs.readFileSync(frame(g.out, '000.50'))), 'another time gives other grain');

  assert.equal(shot('dof', { dof: { focus: 5 } }).passes, 'false true');
  assert.equal(shot('alpha', { alpha: true, vignette: 0.5, grain: 0.1, dof: { focus: 5 } }, '0', ['--alpha']).passes, 'false false', 'skipped for transparent video');
});
