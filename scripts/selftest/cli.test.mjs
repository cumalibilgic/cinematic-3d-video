// Self-test: command line: options, errors, --doctor, --serve, --check. Run all files with: node scripts/selftest.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BT709, EXAMPLES, SIZE, canvasScene, colorTags, evalScript, evals, firstFrameRGBA, hasEncoder, here, meanVolume, ok, probe, qaChecks, qaJson, render, root, run, runEval, smoke, tmp, writeScene } from './helpers.mjs';
import { evaluate, openSession } from '../lib/chrome.mjs';
import { findChrome } from '../lib/tools.mjs';

test('toolchain doctor passes and lists ffprobe, encoders and drawtext', () => {
  const out = ok(['--doctor']);
  // Blender is optional: where it is missing (as on CI) the doctor still passes.
  for (const label of ['ffprobe', 'ffmpeg encoder libx264', 'ffmpeg encoder libvpx-vp9', 'ffmpeg encoder prores_ks', 'ffmpeg filter drawtext', 'Blender']) {
    assert.match(out, new RegExp(`^(OK|MISSING \\(optional\\))  ${label} `, 'm'), label);
  }
});

test('a second file name and single-dash options are errors, and -h prints the help', () => {
  // "scene.html video.mp4" used to ignore the second name and write out.mp4.
  const two = run([smoke, 'video.mp4', '--check']);
  assert.equal(two.code, 1, two.out);
  assert.match(two.out, /one scene at a time, but also got "video\.mp4".*--out/);
  const dash = run([smoke, '-o', 'video.mp4']);
  assert.equal(dash.code, 1, dash.out);
  assert.match(dash.out, /Unknown option -o: options start with two dashes/);
  assert.match(ok(['-h']), /--out video\.mp4/);
});

test('doctor skips .cmd wrappers Node.js cannot start and says so when only those are found (#45)', { skip: process.platform !== 'win32' && 'Windows only' }, () => {
  const dir = path.join(tmp, 'cmd-shim');
  fs.mkdirSync(dir, { recursive: true });
  for (const name of ['ffmpeg', 'ffprobe']) fs.writeFileSync(path.join(dir, `${name}.cmd`), `@echo off\r\n${name}.exe %*\r\n`);
  // The wrapper comes first on PATH: the real ffmpeg.exe behind it is used, with all its encoders.
  const both = run(['--doctor'], { env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH } }).out;
  assert.match(both, /^OK {2}FFmpeg — .*ffmpeg\.exe$/m);
  assert.match(both, /^OK {2}ffmpeg encoder libx264/m);
  // Only the wrapper: FFmpeg is missing, and the detail names the wrapper instead of every encoder.
  const only = run(['--doctor'], { env: { ...process.env, PATH: dir } });
  assert.equal(only.code, 1);
  assert.match(only.out, /MISSING {2}FFmpeg — only .*ffmpeg\.cmd was found, a wrapper script Node\.js cannot start; put the folder with ffmpeg\.exe on PATH/);
  assert.doesNotMatch(only.out, /encoder libx264/);
});

test('doctor finds Blender where the Windows installer puts it, off PATH, and names the newest (#83)', { skip: process.platform !== 'win32' && 'Windows only' }, () => {
  const pf = fs.mkdtempSync(path.join(tmp, 'program-files-'));
  for (const name of ['Blender 4.9', 'Blender 4.10', 'Blender Launcher']) {
    fs.mkdirSync(path.join(pf, 'Blender Foundation', name), { recursive: true });
    fs.writeFileSync(path.join(pf, 'Blender Foundation', name, 'blender.exe'), '');
  }
  // No real Blender on PATH, and Program Files pointed at the fake one (Chrome is passed with CHROME_PATH).
  const chrome = /^OK {2}Chrome or Edge — (.+)$/m.exec(ok(['--doctor']))[1];
  const PATH = process.env.PATH.split(path.delimiter).filter((d) => d && !fs.existsSync(path.join(d, 'blender.exe'))).join(path.delimiter);
  // Windows names are case-insensitive: drop ProgramFiles, Path and the like before setting them, or both copies reach
  // the child. A 64-bit process also gets ProgramFiles reset from ProgramW6432 when it starts, so that is set too.
  const withEnv = (vars) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !Object.keys(vars).some((v) => v.toUpperCase() === k.toUpperCase()))), ...vars });
  const programFiles = (dir) => ({ PROGRAMFILES: dir, PROGRAMW6432: dir, 'PROGRAMFILES(X86)': dir });
  const env = withEnv({ PATH, ...programFiles(pf), CHROME_PATH: chrome });
  const found = run(['--doctor'], { env });
  assert.equal(found.code, 0, found.out);
  const dir = path.join(pf, 'Blender Foundation', 'Blender 4.10');
  assert.ok(found.out.includes(`OK  Blender — Blender 4.10 at ${path.join(dir, 'blender.exe')}, not on PATH`), found.out);
  assert.ok(found.out.includes(`$env:Path = "${dir};$env:Path"`), found.out);
  // Nothing installed: an optional warning, and the toolchain still passes.
  const none = run(['--doctor'], { env: withEnv({ PATH, ...programFiles(tmp), CHROME_PATH: chrome }) });
  assert.equal(none.code, 0, none.out);
  assert.match(none.out, /^MISSING \(optional\) {2}Blender — only needed for the Blender template/m);
});

test('doctor reads the version of the Blender on PATH, and warns when it does not start (#83)', { skip: process.platform === 'win32' && 'needs a shell-script blender' }, () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'fake-blender-'));
  fs.writeFileSync(path.join(dir, 'blender'), '#!/bin/sh\n[ -n "$FAKE_FAIL" ] && exit 1\nprintf "Blender 4.2.3 LTS\\n\\tbuild date: 2024-10-21\\n"\n', { mode: 0o755 });
  const doctor = (extra = {}) => run(['--doctor'], { env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH, ...extra } });
  const good = doctor();
  assert.equal(good.code, 0, good.out);
  assert.ok(good.out.includes(`OK  Blender — Blender 4.2.3 (${path.join(dir, 'blender')})`), good.out);
  const bad = doctor({ FAKE_FAIL: '1' });
  assert.equal(bad.code, 0, bad.out);
  assert.match(bad.out, /^MISSING \(optional\) {2}Blender — .*did not start/m);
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

test('Chrome starts without its own background traffic (updates, sync, metrics)', { skip: process.platform === 'win32' && 'needs a shell-script chrome' }, () => {
  // A stand-in Chrome that writes down its arguments and exits: the render stops with "Chrome exited early".
  const dir = fs.mkdtempSync(path.join(tmp, 'fake-chrome-'));
  const argsFile = path.join(dir, 'args.txt');
  const chrome = path.join(dir, 'chrome');
  fs.writeFileSync(chrome, `#!/bin/sh\nprintf '%s\\n' "$@" > '${argsFile}'\nexit 3\n`, { mode: 0o755 });
  const r = run([smoke, '--check'], { env: { ...process.env, CHROME_PATH: chrome } });
  assert.notEqual(r.code, 0, r.out);
  const args = fs.readFileSync(argsFile, 'utf8').split('\n');
  for (const flag of ['--disable-background-networking', '--disable-component-update', '--disable-sync', '--metrics-recording-only', '--no-pings']) {
    assert.ok(args.includes(flag), `${flag} missing from: ${args.join(' ')}`);
  }
  // Chrome honours only the last --disable-features, so there must be exactly one, holding every feature.
  const features = args.filter((a) => a.startsWith('--disable-features='));
  assert.equal(features.length, 1, `one --disable-features, got: ${features.join(' ')}`);
  for (const f of ['OptimizationHints', 'OptimizationGuideModelDownloading', 'OptimizationGuideOnDeviceModel', 'MediaRouter', 'Translate']) {
    assert.ok(features[0].split('=')[1].split(',').includes(f), `${f} missing from ${features[0]}`);
  }
});

test('a process that outlives Chrome does not keep the command running', { skip: process.platform === 'win32' && 'needs a shell-script chrome' }, () => {
  const wrapper = path.join(tmp, 'chrome-with-a-leftover');
  fs.writeFileSync(wrapper, `#!/bin/sh\nsleep 100 &\nexec "${findChrome()}" "$@"\n`, { mode: 0o755 });
  const began = Date.now();
  const r = run([smoke, '--check'], { env: { ...process.env, CHROME_PATH: wrapper }, stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(r.code, 0, r.out);
  assert.ok(Date.now() - began < 90000, 'ended before the leftover process did');
});

test('a Chrome that does not start in time is stopped, and the command ends with a clear error', () => {
  // 1 ms is too short for any Chrome. The renderer used to leave it running and then wait for it forever.
  const isoTmp = fs.mkdtempSync(path.join(tmp, 'iso-start-'));
  const r = run([smoke, '--check'], { env: { ...process.env, C3V_CHROME_TIMEOUT_MS: '1', TEMP: isoTmp, TMP: isoTmp, TMPDIR: isoTmp }, timeout: 60000 });
  assert.equal(r.code, 1, `exit code ${r.code} (null: still running after 60 s)\n${r.out}`);
  assert.match(r.out, /Error: Chrome did not start within 0\.001 s\..*C3V_CHROME_TIMEOUT_MS/);
  assert.deepEqual(fs.readdirSync(isoTmp).filter((name) => name.startsWith('c3v-')), [], 'leftover Chrome profile folder');
});

test('--check names fonts the page asks for that this machine does not have, hidden text included', () => {
  const scene = writeScene('missing-font', `<!doctype html><meta charset=utf-8><body style="font-family: sans-serif">
    <h1 style="font-family: 'C3V No Such Font', sans-serif">Missing title</h1><p style="opacity: 0; font-family: 'C3V Hidden Font', monospace">Later</p>
    <p>Generic is fine</p><script>window.__duration = 1; window.seek = () => {}; window.__ready = true;</script>`);
  const out = ok([scene, '--check', ...SIZE]);
  assert.match(out, /WARN {2}Fonts: "C3V No Such Font" is not on this machine, so "Missing title" is drawn in "[^"]+"/);
  assert.match(out, /WARN {2}Fonts: "C3V Hidden Font" is not on this machine, so "Later"/);
  assert.doesNotMatch(out, /Generic is fine/);
  assert.match(out, /OK {2}No page errors or failed loads/); // the font check itself causes no reported errors
  const stills = run([scene, '--stills', '0', '--out', path.join(tmp, 'missing-font-stills'), ...SIZE]);
  assert.equal(stills.code, 0, stills.out);
  assert.match(stills.out, /Note: font "C3V No Such Font" is not on this machine/);
});

test('a font check that cannot run is skipped, and the render goes on', () => {
  // The page breaks setAttribute, which the check needs to tag elements: the check fails inside Chrome.
  const scene = writeScene('font-check-fails', `<!doctype html><meta charset=utf-8><body>
    <h1 style="font-family: 'C3V No Such Font', sans-serif">Title</h1>
    <script>Element.prototype.setAttribute = () => { throw new Error('no attributes here'); };
    window.__duration = 1; window.seek = () => {}; window.__ready = true;</script>`);
  const out = ok([scene, '--check', ...SIZE]);
  assert.match(out, /SKIP {2}Fonts: Chrome could not say which fonts it used/);
  assert.doesNotMatch(out, /WARN {2}Fonts|OK {2}Fonts/);
  const stills = run([scene, '--stills', '0', '--out', path.join(tmp, 'font-check-fails-stills'), ...SIZE]);
  assert.equal(stills.code, 0, stills.out);
});

test('the starter draws its text in the bundled fonts, so --check finds none missing', () => {
  const dir = path.join(tmp, 'starter-fonts');
  fs.cpSync(path.join(root, 'templates', 'starter'), dir, { recursive: true });
  const out = ok([path.join(dir, 'index.html'), '--check', ...SIZE]);
  assert.match(out, /OK {2}Fonts: every font the page asks for is available/);
  assert.doesNotMatch(out, /WARN {2}Fonts/);
});

test('--sfx and --loudnorm reject bad cue files and values with a clear message', () => {
  const dir = path.join(tmp, 'sfx-errors'); fs.mkdirSync(dir, { recursive: true });
  const write = (name, text) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };
  const beep = write('beep.wav', '');
  const cases = [
    [['--sfx', path.join(dir, 'none.json')], /--sfx file not found/],
    [['--sfx', write('bad.json', '{ nope')], /is not valid JSON/],
    [['--sfx', write('empty.json', '[]')], /non-empty array of cues/],
    [['--sfx', write('nofile.json', '[{"at": 1}]')], /--sfx cue 1 needs "file"/],
    [['--sfx', write('noat.json', '[{"file": "beep.wav"}]')], /--sfx cue 1 \(beep.wav\) needs "at"/],
    [['--sfx', write('neg.json', '[{"file": "beep.wav", "at": -1}]')], /needs "at"/],
    [['--sfx', write('db.json', '[{"file": "beep.wav", "at": 1, "db": "loud"}]')], /"db" must be a number/],
    [['--sfx', write('missing.json', '[{"file": "beep.wav", "at": 1}, {"file": "gone.wav", "at": 2}]')], /--sfx cue 2: sound file not found/],
    [['--loudnorm', '-14'], /--loudnorm needs --audio or --sfx/],
    [['--sfx', write('ok.json', '[{"file": "beep.wav", "at": 1}]'), '--loudnorm', '-2'], /--loudnorm must be at most -5/],
    [['--audio-fade', '1'], /--audio-fade needs --audio or --sfx/],
  ];
  for (const [args, msg] of cases) {
    const r = run([smoke, '--out', path.join(dir, 'x.mp4'), ...args, ...SIZE]);
    assert.equal(r.code, 1, `${args.join(' ')}: ${r.out}`);
    assert.match(r.out, msg, args.join(' '));
  }
  assert.ok(beep);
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

test('--stills after the end of the scene and --poster outside the video are pointed out', () => {
  const late = run([smoke, '--stills', '0,2,9', '--out', path.join(tmp, 'late'), ...SIZE]);
  assert.equal(late.code, 0, late.out);
  assert.match(late.out, /Note: --stills 9: after the end of the scene \(2s\)/);
  const poster = run([smoke, '--out', path.join(tmp, 'late.mp4'), '--start', '0.5', '--end', '0.7', '--poster', '0.1', ...SIZE]);
  assert.equal(poster.code, 0, poster.out);
  assert.match(poster.out, /Note: --poster 0\.1: outside the rendered part \(0\.5s to 0\.7s\)/);
  assert.doesNotMatch(run([smoke, '--out', path.join(tmp, 'late2.mp4'), '--duration', '0.2', '--poster', ...SIZE]).out, /Note: --/);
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

test('the output is written in the format its extension names, and other extensions are refused', () => {
  const info = (file) => {
    const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=format_name:stream=codec_name', '-of', 'json', file], { encoding: 'utf8' });
    const j = JSON.parse(r.stdout);
    return { format: j.format.format_name, codec: j.streams[0].codec_name };
  };
  const mov = path.join(tmp, 'ext.mov');
  ok([smoke, '--out', mov, '--duration', '0.5', ...SIZE]);
  assert.deepEqual(info(mov), { format: 'mov,mp4,m4a,3gp,3g2,mj2', codec: 'h264' });
  if (hasEncoder('libvpx-vp9')) {
    // It used to be an H.264 MP4 named .webm, which browsers may refuse to play.
    const webm = path.join(tmp, 'ext.webm');
    ok([smoke, '--out', webm, '--duration', '0.5', '--workers', '2', ...SIZE]);
    assert.deepEqual(info(webm), { format: 'matroska,webm', codec: 'vp9' });
    assert.equal(probe(webm).video.nb_read_frames, '15');
    assert.deepEqual(colorTags(webm), { pix_fmt: 'yuv420p', ...BT709 });
  }
  for (const [name, msg] of [['ext.gif', /cannot be a \.gif: render an \.mp4 and add --gif/], ['ext.avi', /must end in \.mp4, \.m4v, \.mov or \.webm/], ['noext', /must end in/]]) {
    const r = run([smoke, '--out', path.join(tmp, name), '--duration', '0.5', ...SIZE]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, msg);
    assert.ok(!fs.existsSync(path.join(tmp, name)), `${name} was written`);
  }
});

test('--stills with --out name.png writes that one file', () => {
  const f = path.join(tmp, 'single', 'cover.png');
  ok([smoke, '--stills', '1', '--out', f, ...SIZE]);
  assert.ok(fs.statSync(f).isFile(), 'a file, not a folder');
  for (const [args, msg] of [
    [['--stills', '1,2', '--out', path.join(tmp, 'two.png')], /holds one still, but --stills lists 2/],
    [['--stills', '1', '--out', path.join(tmp, 'one.jpg')], /--stills writes PNG files/],
    [['--stills', '1', '--sheet', '--out', path.join(tmp, 'sheet.png')], /--sheet needs a folder/],
  ]) {
    const r = run([smoke, ...args, ...SIZE]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, msg);
  }
});

test('scene folders with #, % and non-ASCII names load under --root', () => {
  for (const name of ['video #2', '100% done', 'çalışma klasörü']) {
    const dir = path.join(tmp, 'names', name);
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(smoke, path.join(dir, 'index.html'));
    const out = ok([path.join(dir, 'index.html'), '--root', path.join(tmp, 'names'), '--check', ...SIZE]);
    assert.match(out, /OK  No page errors or failed loads/, name);
  }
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
    [['--out'], /--out needs a file or folder path/],
    [['--audio'], /--audio needs an audio file path/],
    [['--root'], /--root needs a folder path/],
    [['--preset'], /--preset needs an x264 preset name/],
    [['--query'], /--query needs a query string/],
    [['--cache-dir'], /--cache-dir needs a folder path/],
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
  const src = fs.readFileSync(path.join(root, 'scripts', 'lib', 'cli.mjs'), 'utf8');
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
    [['--size', 'portrait'], 1080, 1350],
    [['--size', '1440p'], 2560, 1440],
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

test('--serve: the preview plays, pauses, steps and scrubs the scene, and reloads it when it is saved', async () => {
  const html = (color) => `<!doctype html><body><script>window.color = '${color}'; window.seek = (t) => { window.shown = t; }; window.__duration = 2; window.__ready = true;</script>`;
  const scene = writeScene('preview', html('red'));
  const srv = spawn(process.execPath, [render, scene, '--serve', '--port', '0', '--fps', '10', '--size', '640x360', '--query', 'a=1'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const children = new Set();
  let session = null;
  try {
    const base = await new Promise((resolve, reject) => {
      let out = '';
      srv.stdout.on('data', (d) => { out += d; const m = /(http:\/\/localhost:\d+)\/__preview/.exec(out); if (m) resolve(m[1].replace('localhost', '127.0.0.1')); });
      srv.on('exit', (code) => reject(new Error(`--serve ended with ${code}`)));
    });
    session = await openSession(findChrome(), { width: 1000, height: 700, scale: 1, children });
    const get = (js) => evaluate(session.S, js);
    const until = async (js) => {
      for (let i = 0; i < 150; i++) { if (await get(js)) return; await new Promise((r) => setTimeout(r, 100)); }
      assert.fail(`not within 15 s: ${js}`);
    };
    const key = (k, shiftKey = false) => get(`void dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', shiftKey: ${shiftKey} }))`);
    const scene$ = "document.getElementById('scene').contentWindow";
    await session.S('Page.navigate', { url: `${base}/__preview` });
    await until(`typeof page !== 'undefined' && page && ${scene$}.shown > 0`); // it plays by itself
    assert.equal(await get(`${scene$}.innerWidth + 'x' + ${scene$}.innerHeight + ${scene$}.location.search`), '640x360?a=1');
    await key(' ');
    const shown = await get(`${scene$}.shown`);
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(await get(`${scene$}.shown`), shown, 'Space pauses');
    await key('Home');
    await key('ArrowRight');
    assert.equal(await get(`${scene$}.shown`), 0.1);
    await key('ArrowRight', true);
    assert.equal(await get(`${scene$}.shown`), 1.1);
    await key('End');
    assert.equal(await get(`${scene$}.shown`), 1.9); // the last frame of the video, not the time after it
    await get(`void (() => { const s = document.getElementById('seek'); s.value = 5; s.dispatchEvent(new Event('input')); })()`);
    assert.equal(await get(`${scene$}.shown`), 0.5);
    // Another file in the folder does not reload the scene; the scene's own file does, and the time stays.
    fs.writeFileSync(path.join(path.dirname(scene), 'other.html'), 'x');
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(await get('load'), 1);
    fs.writeFileSync(scene, html('blue') + ' ');
    await until(`page && ${scene$}.color === 'blue' && ${scene$}.shown === 0.5`);
    // A scene that fails says so.
    fs.writeFileSync(scene, html('green').replace('window.shown = t;', "throw new Error('broken here');"));
    await until("document.getElementById('message').textContent.includes('broken here')");
  } finally {
    if (session) await session.close();
    srv.kill();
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

test('a scene stuck in an endless loop fails after --timeout instead of hanging', () => {
  const scene = writeScene('endless', '<!doctype html><body><script>window.__duration = 1; window.seek = () => {}; for (;;) {}</script>');
  const started = Date.now();
  const r = run([scene, '--check', '--timeout', '3', ...SIZE], { timeout: 60000 });
  assert.notEqual(r.code, null, 'the renderer hung');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /did not answer within --timeout 3s/);
  assert.ok(Date.now() - started < 30000, 'gave up long after --timeout');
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

test('a missing ffmpeg or an old Node.js is reported with how to install it', () => {
  const chrome = /^OK {2}Chrome or Edge — (.+)$/m.exec(ok(['--doctor']))[1];
  const empty = fs.mkdtempSync(path.join(tmp, 'no-tools-'));
  const env = { ...process.env, PATH: empty, Path: empty, CHROME_PATH: chrome };
  const how = /Install it (with: .*ffmpeg|from https:\/\/ffmpeg\.org)/i;
  const doctor = run(['--doctor'], { env });
  assert.equal(doctor.code, 1, doctor.out);
  assert.match(doctor.out, /MISSING {2}FFmpeg/);
  assert.match(doctor.out, how);
  const render = run([smoke, '--out', path.join(tmp, 'never.mp4')], { env });
  assert.equal(render.code, 1, render.out);
  assert.match(render.out, how);
  // Node.js before 22 has no WebSocket; this switch takes it away.
  const old = run([smoke, '--out', path.join(tmp, 'never.mp4')], { env: { ...process.env, NODE_OPTIONS: '--no-experimental-websocket' } });
  assert.equal(old.code, 1, old.out);
  assert.match(old.out, /Node\.js 22 or newer is needed.*Install it/);
});

test('a scene that breaks before it is ready stops soon and names the error; a slow one is waited for', async () => {
  const broken = {
    throws: ['<script>window.__duration = 1; nothing.here();</script>', /before it set window\.__ready.*nothing is not defined/],
    rejects: ['<script type="module">await Promise.reject(new Error("no model"));</script>', /before it set window\.__ready.*no model/],
    'no-script': ['<script type="module">import "./nope.js"; window.__ready = true;</script>', /before it set window\.__ready.*could not load the script .*nope\.js/],
  };
  for (const [name, [html, message]] of Object.entries(broken)) {
    // Far more patience than the test has: passing means that the renderer did not wait for --timeout.
    const r = run([writeScene(`broken-${name}`, html), '--check', '--timeout', '900', ...SIZE]);
    assert.equal(r.code, 1, `${name}: ${r.out}`);
    assert.match(r.out, message);
  }
  // An error does not end a scene that still waits for a file: this one takes longer than the renderer's patience.
  const server = spawn(process.execPath, ['-e', `require('http').createServer((q, r) => setTimeout(() => { r.setHeader('Access-Control-Allow-Origin', '*'); r.end('1'); }, 5000)).listen(0, '127.0.0.1', function () { console.log(this.address().port); })`], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise((resolve) => server.stdout.once('data', (d) => resolve(Number(d))));
    const ready = 'window.__duration = 1; window.seek = () => {}; window.__ready = true;';
    const slow = run([writeScene('broken-but-loading', `<script>fetch('http://127.0.0.1:${port}/model').then((r) => r.text()).then(() => { ${ready} });</script><script>nothing.here();</script>`), '--check', '--no-cache', ...SIZE]);
    assert.match(slow.out, /scene reported 1 error/, slow.out); // it became ready, and --check then reports the error
    assert.doesNotMatch(slow.out, /before it set window/);
  } finally { server.kill(); }
  // --allow-errors keeps waiting: this scene recovers after the renderer would have given up.
  const late = run([writeScene('broken-then-ready', '<script>setTimeout(() => { window.__duration = 1; window.seek = () => {}; window.__ready = true; }, 5000); nothing.here();</script>'), '--stills', '0', '--allow-errors', '--out', path.join(tmp, 'late'), ...SIZE]);
  assert.equal(late.code, 0, late.out);
});
