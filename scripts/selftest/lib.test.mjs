// Self-test: the renderer's modules in scripts/lib, called directly (mostly without Chrome, about ten seconds). Run all files with: node scripts/selftest.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import { root, run, tmp } from './helpers.mjs';
import { closestFlag, parseArgs, parseNumberOpt, parseSizeOpt, stillName } from '../lib/cli.mjs';
import { exampleNames, initProject, lookNames, nextSteps, sceneHints } from '../lib/init.mjs';
import { analyseAudio, readSoundCues } from '../lib/audio.mjs';
import { makeSound, SOUND_NAMES } from '../lib/sounds.mjs';
import { qaPicture, runsOf } from '../lib/qa-picture.mjs';
import { contrastMoments, qaText, textContrast, textNames } from '../lib/qa-text.mjs';
import { parseQaAllow } from '../lib/qa-report.mjs';
import { openSession } from '../lib/chrome.mjs';

test('cli: options, switches before the scene, and typos', () => {
  assert.deepEqual(parseArgs(['--check', 'a.html', '--fps=24', '--out', 'v.mp4', '--loudnorm']), { _: ['a.html'], check: true, fps: '24', out: 'v.mp4', loudnorm: true });
  assert.equal(closestFlag('heigth'), 'height');
  assert.equal(closestFlag('siz'), 'size');
  assert.equal(closestFlag('audoi'), 'audio');
  assert.equal(closestFlag('x'), null);
  assert.equal(closestFlag('foo'), null);
  assert.equal(closestFlag(''), null);
  assert.equal(closestFlag('something-else'), null);
  assert.throws(() => parseArgs(['--heigth', '2']), /Unknown option --heigth \(did you mean --height\?\)/);
});

test('chrome: one that starts but never answers is stopped and replaced once, then reported', async () => {
  // A stand-in: a process that does nothing, and a DevTools address that accepts the connection and stays silent.
  const sockets = [], server = net.createServer((s) => { sockets.push(s); s.on('error', () => {}); });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  const started = [];
  const launch = async () => {
    const proc = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: ['ignore', 'ignore', 'pipe'] });
    const userDir = fs.mkdtempSync(path.join(tmp, 'c3v-silent-'));
    started.push({ proc, userDir });
    return { proc, userDir, wsUrl: `ws://127.0.0.1:${server.address().port}/` };
  };
  try {
    await assert.rejects(openSession('chrome', { width: 320, height: 180, scale: 1, children: new Set(), launch, answerMs: 300 }),
      /Chrome started but did not answer within 0\.3 s, twice\./);
    assert.equal(started.length, 2);
    for (const { proc, userDir } of started) {
      assert.ok(proc.exitCode !== null || proc.signalCode !== null, 'the silent Chrome is still running');
      assert.ok(!fs.existsSync(userDir), 'leftover profile folder');
    }
  } finally {
    for (const { proc } of started) proc.kill();
    sockets.forEach((s) => s.destroy());
    server.close();
  }
});

test('cli: numbers, sizes and still names', () => {
  assert.equal(parseNumberOpt(undefined, 30, '--fps'), 30);
  assert.equal(parseNumberOpt('12.5', 30, '--fps'), 12.5);
  assert.throws(() => parseNumberOpt(true, 30, '--fps'), /--fps requires a numeric value/);
  assert.throws(() => parseNumberOpt('0', 30, '--fps', { min: 0, exclusiveMin: true }), /greater than 0/);
  assert.throws(() => parseNumberOpt('2.5', 1, '--workers', { integer: true }), /must be an integer/);
  assert.deepEqual(parseSizeOpt('vertical'), [1080, 1920]);
  assert.deepEqual(parseSizeOpt('story'), [1080, 1920]);
  assert.deepEqual(parseSizeOpt('tiktok'), [1080, 1920]);
  assert.deepEqual(parseSizeOpt('ultrawide'), [2560, 1080]);
  assert.deepEqual(parseSizeOpt('640x360'), [640, 360]);
  assert.throws(() => parseSizeOpt('huge'), /--size must be one of/);
  assert.deepEqual([0.5, 12, 0.125].map(stillName), ['000.50', '012.00', '000.125']);
});

test('init: copies the starter into a new or empty folder and never overwrites', () => {
  const files = (d) => fs.readdirSync(d, { recursive: true }).map(String).sort();
  const starter = path.join(root, 'templates', 'starter');
  const dir = path.join(tmp, 'new', 'my video');
  const r = run(['--init', dir]);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(files(dir), files(starter));
  assert.ok(r.out.includes(`"${path.join(dir, 'index.html')}"`) || r.out.includes('my video'), r.out);
  fs.writeFileSync(path.join(dir, 'index.html'), 'mine');
  assert.throws(() => initProject(dir), /is not empty, so nothing was copied/);
  assert.equal(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), 'mine');
  fs.mkdirSync(path.join(tmp, 'empty'));
  assert.ok(fs.existsSync(initProject(path.join(tmp, 'empty'))));
  fs.writeFileSync(path.join(tmp, 'a-file'), '');
  assert.throws(() => initProject(path.join(tmp, 'a-file')), /is a file/);
  assert.throws(() => initProject(true), /--init needs a folder name/);
  assert.throws(() => initProject(path.join(starter, 'sub')), /outside templates\/starter/);
  assert.match(run(['--init', 'my', 'video']).out, /takes no scene \(got "video"\)/);
  // The printed commands quote paths with spaces.
  assert.match(nextSteps(path.join(process.cwd(), 'my video', 'index.html'), path.join(process.cwd(), 'render.mjs')), /node render\.mjs "my video[\\/]index\.html" --serve/);
});

test('init --example: the example with the starter around it, and commands that fit it', () => {
  for (const name of exampleNames()) {
    const dir = path.join(tmp, 'examples', name), html = fs.readFileSync(initProject(dir, { example: name }), 'utf8');
    assert.ok(fs.existsSync(path.join(dir, 'lib', 'stage.js')));
    assert.doesNotMatch(html, /templates\/starter|repository root|render\.mjs|To use it elsewhere/, name);
    assert.ok(!fs.existsSync(path.join(dir, 'preview.webp')), name);
    // Every file the page names is there, and apart from comments it is the example.
    for (const [, file] of html.matchAll(/["'](\.\/[^"']+\.(?:js|css|png|srt))["']/g)) assert.ok(fs.existsSync(path.join(dir, file)), `${name}: ${file}`);
    const code = (text) => text.replaceAll('../../templates/starter/', './').split(/\r?\n/).filter((l) => !l.startsWith('//')).join('\n');
    assert.equal(code(html), code(fs.readFileSync(path.join(root, 'examples', name, 'index.html'), 'utf8')), name);
  }
  assert.equal(sceneHints({ example: 'vertical-social' }).size, '--size vertical');
  assert.deepEqual(sceneHints({ example: 'pulse' }), { size: '', stills: '2.4,5.4,8.4,11.4', sfx: '' }); // 12 s, the sum of its shots
  assert.throws(() => initProject(path.join(tmp, 'x1'), { example: 'plse' }), /--example needs one of: .*pulse.* \(got "plse"\)/);
  assert.throws(() => initProject(path.join(tmp, 'x1'), { example: true }), /--example needs one of/);
  assert.ok(!fs.existsSync(path.join(tmp, 'x1')), 'a wrong name leaves no folder behind');
  const r = run(['--init', path.join(tmp, 'from-social'), '--example', 'vertical-social']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /--size vertical --stills [\d.,]+ --sheet/);
  assert.match(run(['--example', 'pulse']).out, /--example goes with --init/);
});

test('init --look: a complete folder, with sounds that fall inside the video', () => {
  assert.deepEqual(lookNames(), ['bold-pop', 'bright-minimal', 'dark-studio']);
  for (const look of lookNames()) {
    const dir = path.join(tmp, 'looks', look), html = fs.readFileSync(initProject(dir, { look }), 'utf8');
    for (const [, file] of html.matchAll(/["'](\.\/[^"']+\.(?:js|css))["']/g)) assert.ok(fs.existsSync(path.join(dir, file)), `${look}: ${file}`);
    const { stills, sfx } = sceneHints({ look }), seconds = Number(stills.split(',').at(-1)) / 0.95;
    assert.equal(sfx, 'cues.json');
    for (const cue of JSON.parse(fs.readFileSync(path.join(dir, sfx), 'utf8'))) assert.ok(cue.at < seconds, `${look}: ${cue.sound} at ${cue.at}`);
  }
  const x2 = path.join(tmp, 'x2');
  assert.throws(() => initProject(x2, { look: 'dark' }), /--look needs one of: bold-pop, bright-minimal, dark-studio \(got "dark"\)/);
  assert.throws(() => initProject(x2, { look: true }), /--look needs one of/);
  assert.throws(() => initProject(x2, { look: 'bold-pop', example: 'pulse' }), /--look or --example, not both/);
  assert.ok(!fs.existsSync(x2), 'a wrong name leaves no folder behind');
  const r = run(['--init', path.join(tmp, 'from-look'), '--look', 'bold-pop']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /--out \S*video\.mp4"? --sfx \S*cues\.json/);
  assert.match(run(['--look', 'bold-pop']).out, /--look goes with --init/);
});

test('audio: sound cues are read relative to their file, and a bad one is named', () => {
  const dir = path.join(tmp, 'cues'), json = path.join(dir, 'cues.json');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'hit.wav'), '');
  const read = (cues) => { fs.writeFileSync(json, JSON.stringify(cues)); return readSoundCues(json); };
  assert.deepEqual(read([{ file: 'hit.wav', at: 2 }, { file: 'hit.wav', at: 0, db: -3 }]),
    [{ file: path.join(dir, 'hit.wav'), at: 2, db: 0 }, { file: path.join(dir, 'hit.wav'), at: 0, db: -3 }]);
  assert.throws(() => read([{ file: 'hit.wav', at: 1 }, { file: 'hit.wav', at: -1 }]), /cue 2 \(hit\.wav\) needs "at"/);
  assert.throws(() => read([]), /non-empty array/);
});

test('audio: built-in sounds are valid, start and end quietly, and are the same on every run', () => {
  for (const name of SOUND_NAMES) {
    const wav = makeSound(name), samples = new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length));
    assert.equal(wav.toString('latin1', 0, 4) + wav.toString('latin1', 8, 12), 'RIFFWAVE', name);
    const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / 32767;
    assert.ok(peak > 0.2 && peak <= 0.81, `${name}: peak ${peak}`);
    assert.ok(Math.abs(samples[0]) < 300 && Math.abs(samples.at(-1)) < 300, `${name} clicks at an end`);
    assert.ok(wav.equals(makeSound(name)), `${name} differs between runs`);
  }
  assert.equal(makeSound('drone', 3).length, 44 + 3 * 48000 * 2);
  assert.throws(() => makeSound('unknown'), /no built-in sound "unknown"/);
  assert.throws(() => makeSound('hit', 0), /duration must be a number of seconds, 0\.02 to 600/);
  assert.throws(() => makeSound('hit', NaN), /duration must be a number of seconds, 0\.02 to 600/);
  const json = path.join(tmp, 'built-in.json');
  const read = (cue) => { fs.writeFileSync(json, JSON.stringify([cue])); return readSoundCues(json); };
  assert.deepEqual(read({ sound: 'hit', at: 1 }), [{ sound: 'hit', at: 1, db: 0 }]);
  assert.throws(() => read({ sound: 'bang', at: 1 }), /no built-in sound "bang" \(there are: whoosh, /);
  assert.throws(() => read({ sound: 'hit', file: 'hit.wav', at: 1 }), /not both/);
  assert.throws(() => read({ sound: 'drone', at: 0, dur: 0 }), /"dur" must be/);
  const listed = run(['--list-sounds']);
  assert.equal(listed.code, 0, listed.out);
  for (const name of SOUND_NAMES) assert.match(listed.out, new RegExp(`^${name}\\s+\\d+(?:\\.\\d+)? s$`, 'm'), name);
});

test('audio: the envelope stays in step with a long track', () => {
  // A beep at 170 s of a 180 s track. Windows of a whole number of samples were a little short of 1/60 s, so the beep was
  // read at 170.42 s, and the track looked 0.45 s longer than it is.
  const wav = path.join(tmp, 'beep.wav');
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', "aevalsrc='if(between(t,170,170.1),0.9*sin(2*PI*440*t),0)':s=8000:d=180", wav], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const { rate, rms } = analyseAudio(wav, 181);
  assert.equal(rate, 60);
  assert.equal(rms.length, 180 * rate);
  const beep = rms.findIndex((v) => v > 0.3) / rate;
  assert.ok(Math.abs(beep - 170) <= 1 / rate, `beep read at ${beep.toFixed(3)} s`);
});

test('qa: --qa-allow ranges, and runs of frames', () => {
  assert.deepEqual(runsOf(6, (i) => [1, 2, 5].includes(i)), [[1, 2], [5, 5]]);
  assert.deepEqual(parseQaAllow(undefined), []);
  const [a, b] = parseQaAllow('static@6-8,flicker');
  assert.deepEqual([a.check, a.start, a.end, b.check], ['static', 6, 8, 'flicker']);
  assert.throws(() => parseQaAllow('nonsense'), /--qa-allow/);
});

const W = 1920, H = 1080;
const rect = (text, id, o = {}) => ({ text, id, x0: 400, y0: 400, x1: 600, y1: 460, color: [255, 255, 255, 1], opacity: 1, size: 48, weight: 700, halo: null, ...o });
const samples = (rectsAt, n = 60, fps = 30) => Array.from({ length: n }, (_, i) => ({ t: i / fps, rects: rectsAt(i / fps), cover: true }));

test('qa text: edges, short stretches, and numbers for texts with the same wording', () => {
  const run = (s, size = { width: W, height: H }) => qaText(s, { ...size, stills: false, fps: 30 });
  assert.deepEqual(run(samples(() => [rect('OK', 'html 1')])), []);
  assert.match(run(samples(() => [rect('OUT', 'html 1', { x1: W + 5 })]))[0].message, /^text "OUT" is cut off at the right edge at 0\.00-1\.97 s/);
  assert.match(run(samples(() => [rect('LOW', 'html 1', { y1: H - 10 })]))[0].message, /inside the bottom 5% safe margin/);
  // Two badges outside for 0.2 s each: neither reaches 0.25 s, and their times are not added up.
  assert.deepEqual(run(samples((t) => (t < 0.19 ? ['html 1', 'html 2'].map((id) => rect('200 OK', id, { x1: W + 5 })) : []))), []);
  const two = samples(() => [rect('200 OK', 'html 2'), rect('200 OK', 'html 10', { x1: W + 5 }), rect('ONE', 'html 1')]);
  assert.deepEqual(run(two).map((w) => w.message.split(' is ')[0]), ['text "200 OK" #2']);
  assert.deepEqual([...textNames(two).values()].map((n) => n.name).sort(), ['200 OK #1', '200 OK #2', 'ONE']);
});

test('qa contrast: when each text is looked at, and the ratio', () => {
  const size = { width: W, height: H };
  // Both badges share the moments; a fading title is only looked at while fully shown.
  const both = contrastMoments(samples(() => [rect('200 OK', 'html 1'), rect('200 OK', 'html 2')]), size);
  assert.deepEqual(both.map((m) => m.items.map((r) => r.id)), Array(4).fill(['html 1', 'html 2']));
  assert.ok(contrastMoments(samples((t) => [rect('FADE', 'html 1', { opacity: Math.min(1, t) })]), size).every((m) => m.t >= 0.95 - 1e-9));
  // A 3D title that assembles from cubes is not looked at while only a small part of it is there.
  const cubes = (t) => [rect('CUBES', 'page 1', { page: true, hideable: true, color: null, x1: 400 + Math.min(200, 2 + 200 * t) })];
  assert.deepEqual(contrastMoments(samples(cubes), size).map((m) => m.t >= 0.24), [true, true, true, true]);
  // With --workers the frames arrive mixed, four stretches at a time: the same moments are looked at.
  const inOrder = samples(() => [rect('TITLE', 'html 1')], 240), mixed = Array.from({ length: 240 }, (_, i) => inOrder[(i % 4) * 60 + Math.floor(i / 4)]);
  assert.deepEqual(contrastMoments(mixed, size).map((m) => m.t), contrastMoments(inOrder, size).map((m) => m.t));
  const ratio = (color, bg, o) => textContrast([bg], rect('A', 'html 1', { color, ...o }));
  assert.ok(Math.abs(ratio([255, 255, 255, 1], [0, 0, 0]) - 21) < 0.01);
  assert.equal(ratio([80, 80, 80, 1], [80, 80, 80]), 1);
  assert.ok(ratio([80, 80, 80, 1], [80, 80, 80], { halo: [0, 0, 0, 0.9] }) > 2, 'a dark outline helps');
});

test('qa picture: a frozen stretch, a black gap and a clean video', () => {
  // Statistics as qaVideoFrames() makes them: d1 is the mean change from the frame before.
  const frame = ({ d1 = 3, mean = 100, ...o }) => ({ min: 10, max: 200, mean, white: 0, cells: Array(4).fill(mean), d1, dc1: Array(5).fill(d1), dc2: Array(5).fill(d1), ...o });
  const check = (frames) => qaPicture(frames, frames.map((_, i) => i / 30), { stills: false, duration: frames.length / 30, fps: 30, alpha: false }).warnings.map((w) => w.check);
  const frames = (o = () => ({})) => Array.from({ length: 120 }, (_, i) => frame(o(i)));
  assert.deepEqual(check(frames()), []);
  assert.deepEqual(check(frames((i) => (i > 30 && i < 90 ? { d1: 0 } : {}))), ['static']);
  assert.ok(check(frames((i) => (i > 40 && i < 70 ? { min: 0, max: 2, mean: 1 } : {}))).includes('blank'));
});

test('--hello becomes a normal render of its scene, keeps the given options and refuses what does not fit', async () => {
  const { helloOptions } = await import('../lib/hello.mjs');
  const o = helloOptions({ _: [], hello: ' Çağrı & Co ', size: 'vertical' });
  assert.ok(fs.existsSync(o._[0]) && fs.existsSync(o.sfx), `${o._[0]}, ${o.sfx}`);
  assert.equal(new URLSearchParams(o.query).get('name'), 'Çağrı & Co');
  assert.equal(o.out, 'hello.mp4');
  assert.equal(o.size, 'vertical');
  assert.equal(helloOptions({ _: [], hello: 'A', out: 'a.webm' }).out, 'a.webm');
  // a PNG sequence and stills cannot hold the sounds, and stills keep their own default folder
  assert.equal(helloOptions({ _: [], hello: 'A', out: 'f/%04d.png' }).sfx, undefined);
  const stills = helloOptions({ _: [], hello: 'A', stills: '1' });
  assert.deepEqual([stills.sfx, stills.out], [undefined, undefined]);
  assert.throws(() => helloOptions({ _: [], hello: true }), /needs the name/);
  assert.throws(() => helloOptions({ _: ['Lovelace'], hello: 'Ada' }), /quotes/);
  assert.throws(() => helloOptions({ _: [], hello: 'x'.repeat(41) }), /41 characters/);
  assert.throws(() => helloOptions({ _: [], hello: 'A', query: 'a=1' }), /--query cannot be used with --hello/);
});

test('install hints name a command for the system, or a download page where there is none', async () => {
  const { installHint } = await import('../lib/tools.mjs');
  const only = (...names) => (name) => names.includes(name);
  assert.match(installHint('ffmpeg', { platform: 'win32' }), /winget install Gyan\.FFmpeg, then open a new terminal/);
  assert.match(installHint('chrome', { platform: 'darwin', has: only('brew') }), /: brew install --cask google-chrome, then/);
  assert.match(installHint('ffmpeg', { platform: 'darwin', has: only() }), /brew install ffmpeg \(needs Homebrew/);
  assert.match(installHint('ffmpeg', { platform: 'linux', has: only('apt-get') }), /sudo apt-get install -y ffmpeg/);
  assert.match(installHint('ffmpeg', { platform: 'linux', has: only('pacman') }), /sudo pacman -S ffmpeg/);
  assert.match(installHint('ffmpeg', { platform: 'linux', has: only() }), /https:\/\/ffmpeg\.org/);
  assert.match(installHint('node', { platform: 'linux', has: only('apt-get') }), /https:\/\/nodejs\.org/);
});

test('server: handles HEAD, bad URIs, null bytes, 404 and extra MIME types', async () => {
  const { startServer } = await import('../lib/server.mjs');
  const dir = path.join(tmp, 'srv-test');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<h1>hi</h1>');
  fs.writeFileSync(path.join(dir, 'model.obj'), 'v 0 0 0');
  fs.writeFileSync(path.join(dir, 'track.flac'), '0123456789');
  const { server, port } = await startServer(dir);
  const base = `http://127.0.0.1:${port}`;
  try {
    const head = await fetch(`${base}/index.html`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), '11');
    assert.equal(await head.text(), '');

    const obj = await fetch(`${base}/model.obj`);
    assert.equal(obj.status, 200);
    assert.equal(obj.headers.get('content-type'), 'text/plain; charset=utf-8');

    const flac = await fetch(`${base}/track.flac`, { method: 'HEAD', headers: { Range: 'bytes=2-5' } });
    assert.equal(flac.status, 206);
    assert.equal(flac.headers.get('content-type'), 'audio/flac');
    assert.equal(flac.headers.get('content-range'), 'bytes 2-5/10');
    assert.equal(await flac.text(), '');

    assert.equal((await fetch(`${base}/%E0%A4%A`)).status, 400);
    assert.equal((await fetch(`${base}/index.html%00.js`)).status, 400);
    assert.equal((await fetch(`${base}/missing.html`)).status, 404);
  } finally {
    await new Promise((res) => server.close(res));
  }
});

test('server: a drive root as the folder, and a file that cannot be read, do not break it', async () => {
  const { startServer } = await import('../lib/server.mjs');
  const dir = path.join(tmp, 'server-unreadable');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'a.txt'), 'hello');
  const drive = path.parse(dir).root;
  const top = await startServer(drive);
  try {
    const res = await fetch(`http://127.0.0.1:${top.port}/${path.relative(drive, dir).split(path.sep).map(encodeURIComponent).join('/')}/a.txt`);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'hello');
  } finally { top.server.close(); }

  // A stand-in for a locked file: opening it fails after its size was read.
  const { server, port } = await startServer(dir);
  const open = fs.createReadStream, log = console.error, printed = [];
  fs.createReadStream = (file, o) => open(`${file}.gone`, o);
  console.error = (line) => printed.push(line);
  try {
    await assert.rejects(fetch(`http://127.0.0.1:${port}/a.txt`).then((r) => r.text()));
    assert.match(printed[0], /could not read .*a\.txt.*ENOENT/);
  } finally { fs.createReadStream = open; console.error = log; }
  try {
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/a.txt`)).text(), 'hello');
  } finally { server.close(); }
});

test('the scene must be inside --root: other drives are refused, a folder named "..x" is not', () => {
  const dir = path.join(tmp, '..x');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 's.html'), '<script>window.seek = () => {}; window.__duration = 1; window.__ready = true;</script>');
  const bad = [path.join(tmp, 'elsewhere'), ...(process.platform === 'win32' ? ['Q:\\scenes'] : [])];
  for (const root of bad) {
    const r = run([path.join(dir, 's.html'), '--root', root, '--check']);
    assert.equal(r.code, 1);
    assert.match(r.out, /the scene must live inside --root \(/);
  }
  const good = run([path.join(dir, 's.html'), '--root', tmp, '--check']);
  assert.equal(good.code, 0, good.out);
});

test('package.json has no dependencies, and npx finds the renderer', () => {
  const p = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(p).filter((k) => /dependencies/i.test(k)), []);
  assert.equal(p.private, true);
  assert.ok(fs.existsSync(new URL(`../../${p.bin['cinematic-3d-video']}`, import.meta.url)));
});

test('npx gets every file --init copies: the examples and the templates, without the README previews', () => {
  const dir = path.join(tmp, 'npm-package');
  for (const d of ['examples', 'templates']) fs.cpSync(path.join(root, d), path.join(dir, d), { recursive: true });
  const p = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ ...p, version: '0.0.0' })); // npm pack wants a version, npx from GitHub does not
  const r = spawnSync('npm pack --dry-run --json --offline', { cwd: dir, encoding: 'utf8', shell: true }); // a shell, because npm is a .cmd file on Windows
  assert.equal(r.status, 0, r.stderr);
  // npm 12 prints an object keyed by package name, older versions an array
  const packed = Object.values(JSON.parse(r.stdout))[0].files.map((f) => f.path).filter((f) => /^(examples|templates)\//.test(f));
  // npm always leaves out .DS_Store, editor swap files and *.orig
  const files = ['examples', 'templates'].flatMap((d) => fs.readdirSync(path.join(dir, d), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && !/^\.|\.orig$/.test(e.name)).map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/')));
  assert.deepEqual(packed.sort(), files.filter((f) => !/\/preview\.(webp|gif)$/.test(f)).sort());
});

test('cache: round-trips entries and removes corrupt metadata and body', async () => {
  const { readCacheEntry, writeCacheEntry } = await import('../lib/cache.mjs');
  const dir = path.join(tmp, 'cache');
  fs.mkdirSync(dir, { recursive: true });
  const key = path.join(dir, 'entry');
  const payload = Buffer.from('hello-cache');
  writeCacheEntry(key, payload, { url: 'https://example.com/a.js', headers: [{ name: 'content-type', value: 'text/javascript' }] });
  const entry = readCacheEntry(key);
  assert.ok(entry);
  assert.equal(Buffer.from(entry.body, 'base64').toString('utf8'), 'hello-cache');
  assert.equal(entry.meta.url, 'https://example.com/a.js');

  // Corrupt JSON removes both .json and .bin
  fs.writeFileSync(key + '.json', '{not json');
  assert.equal(readCacheEntry(key), null);
  assert.equal(fs.existsSync(key + '.json'), false);
  assert.equal(fs.existsSync(key + '.bin'), false);

  // Missing/non-array headers removes both files too
  writeCacheEntry(key, payload, { url: 'https://example.com/b.js' });
  assert.equal(readCacheEntry(key), null);
  assert.equal(fs.existsSync(key + '.json'), false);
  assert.equal(fs.existsSync(key + '.bin'), false);
});

test('qaReport: writes JSON report and tracks allowed warnings as notes', async () => {
  const { qaReport } = await import('../lib/qa-report.mjs');
  const file = path.join(tmp, 'report.qa.json');
  const out = path.join(tmp, 'video.mp4');
  const picture = {
    warnings: [
      { check: 'static', start: 2, end: 4, message: 'nothing moves at 2.00-4.00 s' },
      { check: 'flicker', start: 5, end: 5, message: '1 frame flickers' },
    ],
    notes: [],
    checks: ['blank', 'static', 'flicker'],
  };
  const printed = [];
  const origLog = console.log;
  console.log = (s) => printed.push(s);
  try {
    const r = qaReport({
      file, out, kind: 'video', width: 1280, height: 720, fps: 30, duration: 8,
      picture, textWarnings: [], white: 250, ms: 12,
      allow: [{ check: 'static', start: 2, end: 4 }],
    });
    assert.equal(r.ok, false);
    assert.equal(r.warnings.length, 1);
    assert.equal(r.warnings[0].check, 'flicker');
    assert.equal(r.notes.length, 1);
    assert.equal(r.notes[0].allowed, true);
    assert.match(printed[0], /QA {2}1 warning\(s\), 1 allowed/);
    const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(onDisk.ok, false);
    assert.equal(onDisk.warnings.length, 1);
    assert.equal(onDisk.notes.length, 1);
  } finally {
    console.log = origLog;
  }
});
