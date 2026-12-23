// Self-test: audio, the remote-file cache and the example scenes. Run all files with: node scripts/selftest.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BT709, EXAMPLES, SIZE, canvasScene, colorTags, evalScript, evals, firstFrameRGBA, hasEncoder, here, meanVolume, ok, probe, qaChecks, qaJson, render, root, run, runEval, smoke, tmp, writeScene } from './helpers.mjs';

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
  // A track shorter than the video ends early; it must not cut the video (it used to, with -shortest).
  const short = path.join(tmp, 'short.wav'), longVideo = path.join(tmp, 'audio_short.mp4');
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=0.5', short]).status, 0);
  ok([smoke, '--out', longVideo, '--duration', '2', '--audio', short, ...SIZE]);
  const { video, audio } = probe(longVideo);
  assert.equal(video.nb_read_frames, '60', 'every video frame is kept');
  assert.ok(audio, 'audio stream present');
});

test('--sfx mixes sound cues at scene times, over silence or over --audio, and follows --start', () => {
  const dir = path.join(tmp, 'sfx'); fs.mkdirSync(path.join(dir, 'snd'), { recursive: true });
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=880:d=0.3', path.join(dir, 'snd', 'beep.wav')]);
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=220:d=4', '-af', 'volume=-20dB', path.join(dir, 'bed.wav')]);
  const cues = path.join(dir, 'cues.json');
  fs.writeFileSync(cues, JSON.stringify([{ file: 'snd/beep.wav', at: 1 }, { file: 'snd/beep.wav', at: 1.6, db: -12 }]));

  const alone = path.join(tmp, 'sfx_alone.mp4');
  ok([smoke, '--out', alone, '--duration', '2', '--sfx', cues, ...SIZE]);
  assert.ok(probe(alone).audio, 'audio stream present');
  assert.ok(meanVolume(alone, 0, 0.8) < -70, 'silent before the first cue');
  const loud = meanVolume(alone, 1.02, 0.2), soft = meanVolume(alone, 1.62, 0.2);
  assert.ok(loud > -30, `the cue at 1 s is heard (${loud} dB)`);
  assert.ok(loud - soft > 9 && loud - soft < 15, `"db": -12 makes the second cue about 12 dB quieter (${loud} vs ${soft})`);

  // Over music, and with --start 0.5 the cue at scene time 1 s is at 0.5 s in the file.
  const over = path.join(tmp, 'sfx_over.mp4');
  ok([smoke, '--out', over, '--duration', '1.5', '--start', '0.5', '--audio', path.join(dir, 'bed.wav'), '--sfx', cues, ...SIZE]);
  const bed = meanVolume(over, 0.05, 0.3), cue = meanVolume(over, 0.52, 0.2);
  assert.ok(bed > -60 && bed < -35, `the music plays under the cues (${bed} dB)`);
  assert.ok(cue > -30, `the cue moved with --start (${cue} dB)`);
});

test('--sfx plays built-in sounds without any sound file', () => {
  const cues = path.join(tmp, 'built-in-cues.json'), f = path.join(tmp, 'built-in.mp4');
  fs.writeFileSync(cues, JSON.stringify([{ sound: 'hit', at: 1 }, { sound: 'click', at: 1.9, db: -6 }]));
  ok([smoke, '--out', f, '--duration', '2', '--sfx', cues, ...SIZE]);
  assert.ok(meanVolume(f, 0, 0.8) < -60, 'silent before the hit');
  assert.ok(meanVolume(f, 1, 0.4) > -25, `the hit is heard: ${meanVolume(f, 1, 0.4)} dB`);
});

test('--sfx keeps --audio-fade at the end of a short track, and --audio-start past the music still fails', () => {
  const dir = path.join(tmp, 'sfx-fade'); fs.mkdirSync(dir, { recursive: true });
  const music = path.join(dir, 'm3.wav'), beep = path.join(dir, 'beep.wav');
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=220:d=3', '-af', 'volume=6dB', music]);
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=880:d=0.3', beep]);
  const cues = path.join(dir, 'cues.json');
  fs.writeFileSync(cues, JSON.stringify([{ file: 'beep.wav', at: 0.5 }, { file: 'beep.wav', at: 4 }]));
  // A 3 s track in a 5 s video fades out over 1.5 s before it ends, with or without cues.
  const plain = path.join(tmp, 'fade_plain.mp4'), mixed = path.join(tmp, 'fade_sfx.mp4');
  ok([smoke, '--out', plain, '--duration', '5', '--audio', music, '--audio-fade', '1.5', ...SIZE]);
  ok([smoke, '--out', mixed, '--duration', '5', '--audio', music, '--audio-fade', '1.5', '--sfx', cues, ...SIZE]);
  const full = meanVolume(mixed, 1, 0.1), tailPlain = meanVolume(plain, 2.85, 0.1), tailMixed = meanVolume(mixed, 2.85, 0.1);
  assert.ok(full - tailMixed > 15, `the music fades before it ends (${full} dB at 1 s, ${tailMixed} dB at 2.85 s)`);
  assert.ok(Math.abs(tailMixed - tailPlain) < 3, `same fade as without --sfx (${tailMixed} vs ${tailPlain} dB)`);
  assert.ok(meanVolume(mixed, 4.02, 0.2) > -30, 'a cue after the music ends keeps its level');
  // Cues without music are the whole sound, so they fade out at the end of the video.
  const long = path.join(dir, 'long.json'), cuesOnly = path.join(tmp, 'fade_cues.mp4');
  fs.writeFileSync(long, JSON.stringify([{ file: 'm3.wav', at: 0 }]));
  ok([smoke, '--out', cuesOnly, '--duration', '3', '--sfx', long, '--audio-fade', '1.5', ...SIZE]);
  assert.ok(meanVolume(cuesOnly, 1, 0.1) - meanVolume(cuesOnly, 2.85, 0.1) > 15, 'cues without music fade out at the end');
  // The track is 3 s long: starting it at 99 s is an error, as it is without --sfx.
  const late = run([smoke, '--out', path.join(tmp, 'late.mp4'), '--duration', '2', '--audio', music, '--audio-start', '99', '--sfx', cues, ...SIZE]);
  assert.equal(late.code, 1, late.out);
  assert.match(late.out, /--audio-start 99s is at or past the end of the track/);
});

test('--loudnorm brings a quiet track to the target loudness', () => {
  const quiet = path.join(tmp, 'quiet.wav');
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=220:d=4', '-af', 'volume=-35dB', quiet]);
  const f = path.join(tmp, 'loudnorm.mp4');
  ok([smoke, '--out', f, '--duration', '3', '--audio', quiet, '--loudnorm', '-16', ...SIZE]);
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', f, '-vn', '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS\s*\n\s*Threshold/.exec(r.stderr)?.[1]);
  assert.ok(Math.abs(lufs + 16) < 1.5, `integrated loudness near -16 LUFS (got ${lufs})`);
});

test('--audio-start plays the track from that second, in the file and in audio(t)', () => {
  // 1 s of silence, then 1 s of a loud tone: from second 1 on the track is loud.
  const wav = path.join(tmp, 'quiet-loud.wav');
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-f', 'lavfi', '-i', 'sine=f=440:d=1',
    '-filter_complex', '[0]atrim=0:1[s];[s][1]concat=n=2:v=0:a=1', wav]).status, 0);
  // The scene paints the top white as loud as audio(0.1) says, so the first frame shows what the page was given.
  const scene = writeScene('audio-start', `<!doctype html><meta charset=utf-8><body style="margin:0"><canvas id=c></canvas><script>
    const c = document.getElementById('c'); c.width = innerWidth; c.height = innerHeight; const g = c.getContext('2d');
    window.__duration = 0.5;
    window.seek = () => { const A = window.__audio; const lvl = A ? A.rms[Math.floor(0.1 * A.rate)] : 0;
      g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height * lvl); };
    window.seek(0); window.__ready = true;</script>`);
  const plain = path.join(tmp, 'as-plain.mp4'), shifted = path.join(tmp, 'as-shifted.mp4'), both = path.join(tmp, 'as-both.mp4');
  ok([scene, '--out', plain, '--audio', wav, ...SIZE]);
  ok([scene, '--out', shifted, '--audio', wav, '--audio-start', '1', ...SIZE]);
  ok([scene, '--out', both, '--audio', wav, '--audio-start', '0.5', '--start', '0.5', '--duration', '0.5', ...SIZE]); // track second 1 at video 0
  assert.equal(firstFrameRGBA(plain, 320, 180)(160, 5)[0], 0, 'from second 0 the page hears silence');
  assert.ok(firstFrameRGBA(shifted, 320, 180)(160, 5)[0] > 200, 'from second 1 the page hears the tone');
  assert.ok(meanVolume(plain, 0, 0.4) < -60, 'the file starts silent');
  assert.ok(meanVolume(shifted, 0, 0.4) > -30, 'the file starts on the tone');
  assert.ok(meanVolume(both, 0, 0.4) > -30, '--audio-start and --start add up');
  for (const [args, msg] of [[['--audio-start', '1'], /--audio-start needs --audio/], [['--audio', wav, '--audio-start', '5'], /past the end of the track/]]) {
    const r = run([scene, '--out', path.join(tmp, 'as-x.mp4'), ...args, ...SIZE]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, msg);
  }
});

test('--audio-fade fades the sound out where the video ends, or where a shorter track ends', () => {
  const tone = path.join(tmp, 'tone10.wav'), shortTone = path.join(tmp, 'tone1.wav');
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=440:d=10', tone]).status, 0);
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=440:d=1', shortTone]).status, 0);
  const plain = path.join(tmp, 'nofade.mp4'), faded = path.join(tmp, 'fade.mp4'), fadedShort = path.join(tmp, 'fade_short.mp4');
  ok([smoke, '--out', plain, '--duration', '2', '--audio', tone, ...SIZE]);
  ok([smoke, '--out', faded, '--duration', '2', '--audio', tone, '--audio-fade', '1', ...SIZE]);
  ok([smoke, '--out', fadedShort, '--duration', '2', '--audio', shortTone, '--audio-fade', '0.5', ...SIZE]);
  assert.ok(Math.abs(meanVolume(faded, 0.1, 0.5) - meanVolume(plain, 0.1, 0.5)) < 1, 'untouched before the fade');
  assert.ok(meanVolume(faded, 1.75, 0.2) < meanVolume(plain, 1.75, 0.2) - 10, 'quiet at the end of the video');
  assert.ok(meanVolume(fadedShort, 0.75, 0.2) < meanVolume(fadedShort, 0.1, 0.2) - 6, 'a 1 s track fades before its own end');
  assert.equal(probe(fadedShort).video.nb_read_frames, '60');
  const bad = run([smoke, '--out', path.join(tmp, 'x.mp4'), '--audio-fade', '1', ...SIZE]);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /--audio-fade needs --audio/);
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

test('a remote file whose server says it changes (no-store) is fetched again for every render', async () => {
  const remote = spawn(process.execPath, ['-e', `let n = 0; require('http').createServer((q, r) => { n++; r.writeHead(200, { 'content-type': 'text/javascript', 'access-control-allow-origin': '*', 'cache-control': 'no-store' }); r.end('export const n = ' + n); }).listen(0, '127.0.0.1', function () { console.log(this.address().port); });`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const port = Number(await new Promise((res) => remote.stdout.once('data', res)));
  try {
    const scene = writeScene('live-data', `<!doctype html><meta charset=utf-8><body><script type=module>
      import { n } from 'http://127.0.0.1:${port}/data.js';
      console.log('ANSWER', n); window.__duration = 1; window.seek = () => {}; window.__ready = true;</script>`);
    const answer = () => Number(/ANSWER (\d+)/.exec(ok([scene, '--check', '--verbose', '--cache-dir', path.join(tmp, 'cache-live')]))[1]);
    const first = answer();
    assert.ok(answer() > first, 'the second render got the old answer');
  } finally {
    remote.kill();
  }
});

test('--start past the end of the track says that the video is silent', () => {
  const beep = path.join(tmp, 'short-beep.wav');
  assert.equal(spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=d=1', beep]).status, 0);
  const args = (start) => [smoke, '--audio', beep, '--start', start, '--duration', '0.2', '--out', path.join(tmp, 'past-sound.mp4'), ...SIZE];
  assert.match(ok(args('1.5')), /Warning: the video is silent: the sound ends 0\.5 s before/);
  assert.doesNotMatch(ok(args('0.5')), /silent/);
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
    fs.cpSync(path.join(root, 'examples', n), dir, { recursive: true });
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

test('the app-promo and podcast-clip examples pass --qa in portrait and landscape', () => {
  for (const n of ['app-promo', 'podcast-clip']) for (const [w, h] of [[180, 320], [320, 180]]) {
    const out = ok([path.join(root, 'examples', n, 'index.html'), '--root', root, '--out', path.join(tmp, `qa-${n}-${w}x${h}.mp4`), '--qa-strict', '--workers', 'auto', '--width', String(w), '--height', String(h)]);
    assert.match(out, /^QA {2}no warnings/m, `${n} ${w}x${h}`);
  }
});

test('the vertical-social, kinetic-type, 3d-title and data-bars examples pass --qa in portrait and landscape', () => {
  // All four are meant for any aspect ratio: text stays in the safe area and readable, and nothing freezes or blows
  // out. 3d-title's text is 3D (trackText), so this also covers trackText on an InstancedMesh; data-bars places HTML
  // labels over moving 3D bars every frame.
  for (const [n, w, h] of [['vertical-social', 180, 320], ['vertical-social', 320, 180], ['kinetic-type', 320, 180], ['kinetic-type', 180, 320],
    ['3d-title', 320, 180], ['3d-title', 180, 320], ['data-bars', 320, 180], ['data-bars', 180, 320]]) {
    const f = path.join(tmp, `qa-${n}-${w}x${h}.mp4`);
    const out = ok([path.join(root, 'examples', n, 'index.html'), '--root', root, '--out', f, '--qa-strict', '--workers', 'auto', '--width', String(w), '--height', String(h)]);
    assert.match(out, /^QA {2}no warnings/m, `${n} ${w}x${h}`);
  }
  assert.equal(probe(path.join(tmp, 'qa-vertical-social-180x320.mp4')).video.nb_read_frames, '210');
  assert.equal(probe(path.join(tmp, 'qa-kinetic-type-320x180.mp4')).video.nb_read_frames, '270');
  assert.equal(probe(path.join(tmp, 'qa-3d-title-320x180.mp4')).video.nb_read_frames, '180');
  assert.equal(probe(path.join(tmp, 'qa-data-bars-180x320.mp4')).video.nb_read_frames, '210');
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
