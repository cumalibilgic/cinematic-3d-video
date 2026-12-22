// Self-test: where the finished video ends up. Run all files with: node scripts/selftest.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { placeVideo } from '../lib/util.mjs';
import { probe, qaJson, run, SIZE, smoke, tmp } from './helpers.mjs';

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
