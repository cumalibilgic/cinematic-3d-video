// Self-test: where the finished video ends up. Run all files with: node scripts/selftest.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { sharePlan, writeShare } from '../lib/encode.mjs';
import { capture } from '../lib/chrome.mjs';
import { placeVideo } from '../lib/util.mjs';
import { probe, qaJson, run, SIZE, smoke, tmp, writeScene } from './helpers.mjs';

test('placeVideo replaces the old video, and keeps the new one when the old one cannot be replaced', async () => {
  const dir = path.join(tmp, 'place'), at = (f) => path.join(dir, f), quick = { tries: 2, waitMs: 1 };
  fs.mkdirSync(dir);
  const make = (text) => { fs.writeFileSync(at('part.mp4'), text); return at('part.mp4'); };
  fs.writeFileSync(at('a.mp4'), 'old');
  assert.equal(await placeVideo(make('new'), at('a.mp4'), quick), at('a.mp4'));
  assert.equal(fs.readFileSync(at('a.mp4'), 'utf8'), 'new');
  // A folder with the video's name cannot be replaced on any system, as a file that a player has open on Windows.
  fs.mkdirSync(at('b.mp4'));
  assert.equal(await placeVideo(make('one'), at('b.mp4'), quick), at('b.new.mp4'));
  assert.equal(await placeVideo(make('two'), at('b.mp4'), quick), at('b.new-2.mp4'));
  assert.equal(fs.readFileSync(at('b.new.mp4'), 'utf8'), 'one');
  await assert.rejects(placeVideo(at('missing.mp4'), at('c.mp4'), quick), /ENOENT/);
});

test('a video that cannot be replaced is not lost: it is saved next to it, checked, and the command fails', () => {
  const out = path.join(tmp, 'busy.mp4'), saved = path.join(tmp, 'busy.new.mp4');
  fs.mkdirSync(out);
  const r = run([smoke, '--out', out, ...SIZE, '--duration', '0.5', '--qa']);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /could not replace .*busy\.mp4.*saved as .*busy\.new\.mp4/);
  assert.equal(Number(probe(saved).video.nb_read_frames), 15);
  assert.equal(qaJson(`${out}.qa.json`).file, saved);
  assert.ok(!fs.existsSync(`${out}.work`));
});

test('an error in the middle of a render ends the command and leaves nothing behind', () => {
  const scene = writeScene('breaks-later', '<!doctype html><script>window.__duration = 2; window.seek = (t) => { if (t > 0.5) throw new Error("boom"); }; window.__ready = true;</script>');
  const out = path.join(tmp, 'breaks.mp4');
  const r = run([scene, '--out', out, ...SIZE, '--workers', '2'], { timeout: 90000 });
  assert.equal(r.code, 1, `exit code ${r.code} (null: still running after 90 s)\n${r.out}`);
  assert.match(r.out, /boom/);
  assert.ok(!fs.existsSync(out) && !fs.existsSync(`${out}.work`));
});

test('a screenshot that Chrome refuses once is taken again; other errors are not repeated', async () => {
  const chrome = (...answers) => { let n = 0; return Object.assign(async () => { const a = answers[Math.min(n, answers.length - 1)]; n++; if (a instanceof Error) throw a; return { data: a }; }, { calls: () => n }); };
  const refused = new Error('Unable to capture screenshot'), quick = { waitMs: 1 };
  const once = chrome(refused, Buffer.from('ok').toString('base64'));
  assert.equal(String(await capture(once, {}, 'late', quick)), 'ok');
  const never = chrome(refused);
  await assert.rejects(capture(never, {}, 'late', quick), /Unable to capture/);
  assert.equal(never.calls(), 3);
  const closed = chrome(new Error('DevTools connection closed'));
  await assert.rejects(capture(closed, {}, 'late', quick), /closed/);
  assert.equal(closed.calls(), 1);
});

test('--share: bit rates and picture size for a file size', () => {
  const hd = { width: 1920, height: 1080, fps: 30 };
  assert.deepEqual(sharePlan({ maxMB: 10, seconds: 10, sound: true, ...hd }), { videoKbps: 7552, soundKbps: 128, width: 1920, height: 1080 });
  const long = sharePlan({ maxMB: 10, seconds: 60, sound: true, ...hd });
  assert.ok(long.width < 1920 && long.width % 2 === 0 && long.height % 2 === 0, 'a long video gets a smaller picture');
  assert.ok((long.videoKbps + long.soundKbps) * 60 <= 10 * 8000);
  assert.throws(() => sharePlan({ maxMB: 0.5, seconds: 60, sound: true, ...hd }), /do not fit into 0\.5 MB.*allow at least [\d.]+ MB/);
  // The size the message asks for is accepted.
  assert.ok(sharePlan({ maxMB: 0.9, seconds: 60, sound: true, ...hd }).videoKbps >= 80);
});

test('--share keeps noisy pictures under the size, with their sound, and copies a video that fits', () => {
  const big = path.join(tmp, 'big.mp4'), copy = path.join(tmp, 'big.share.mp4');
  const made = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'nullsrc=s=640x360:r=30:d=3,geq=random(1)*255:128:128', '-f', 'lavfi', '-i', 'sine=d=3', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', big], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const video = { seconds: 3, width: 640, height: 360, fps: 30, sound: true };
  assert.ok(fs.statSync(big).size > 1e6);
  writeShare(big, copy, { ...video, maxMB: 1 });
  assert.ok(fs.statSync(copy).size <= 1e6, `${fs.statSync(copy).size} bytes`);
  assert.equal(Number(probe(copy).video.nb_read_frames), 90);
  assert.equal(probe(copy).audio.codec_name, 'aac');
  writeShare(big, copy, { ...video, maxMB: 500 });
  assert.ok(fs.readFileSync(copy).equals(fs.readFileSync(big)));
});

test('--share on a render: the copy, and an impossible size is refused before rendering', () => {
  const out = path.join(tmp, 'shared.mp4');
  const r = run([smoke, '--out', out, ...SIZE, '--duration', '0.5', '--share']);
  assert.equal(r.code, 0, r.out);
  assert.equal(Number(probe(path.join(tmp, 'shared.share.mp4')).video.nb_read_frames), 15);
  const small = run([smoke, '--out', path.join(tmp, 'never.mp4'), ...SIZE, '--duration', '60', '--share', '0.1']);
  assert.equal(small.code, 1);
  assert.match(small.out, /--share 0\.1: 60 s do not fit/);
  assert.ok(!fs.existsSync(path.join(tmp, 'never.mp4')));
  assert.match(run([smoke, '--out', path.join(tmp, 'a.webm'), '--alpha', '--share']).out, /--share writes an MP4/);
  assert.match(run([smoke, '--stills', '0', '--share']).out, /--share works with a video render/);
});
