// Self-test: helpers, docs and evals/run.mjs (fast, no Chrome for most). Run all files with: node scripts/selftest.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BT709, EXAMPLES, SIZE, canvasScene, colorTags, evalScript, evals, firstFrameRGBA, hasEncoder, here, meanVolume, ok, probe, qaChecks, qaJson, render, root, run, runEval, smoke, tmp, writeScene } from './helpers.mjs';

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
  assert.equal(m.audio(0.15).low, 1); // inside the last sample
  assert.deepEqual(m.audio(0.2), { rms: 0, low: 0, mid: 0, high: 0 }); // the track has ended: silence, not its last value
  assert.equal(m.audio(99).low, 0);
  delete globalThis.window;
});

test('shotAt: which shot plays at t, its own clock, and cuts that motion blur cannot mix', async () => {
  const { shotAt } = await import(pathToFileURL(path.join(root, 'templates', 'starter', 'lib', 'math.js')));
  const shots = [['wide', 3], ['detail', 2.5], ['logo', 3.5]];
  assert.deepEqual(shotAt(shots, 0), { name: 'wide', index: 0, t: 0, dur: 3, p: 0 });
  assert.deepEqual(shotAt(shots, 3), { name: 'detail', index: 1, t: 0, dur: 2.5, p: 0 });
  assert.deepEqual(shotAt(shots, 4.25), { name: 'detail', index: 1, t: 1.25, dur: 2.5, p: 0.5 });
  assert.deepEqual(shotAt(shots, 99), { name: 'logo', index: 2, t: 3.5, dur: 3.5, p: 1 });
  assert.equal(shotAt(shots, -1).name, 'wide');
  assert.equal(shotAt([['a', 0.1], ['b', 0.2], ['c', 1]], 0.3).name, 'c'); // 0.1 + 0.2 > 0.3 in floating point
  assert.throws(() => shotAt([], 0), /at least one shot/);
  // --blur: every sub-frame of a frame (default shutter 0.5, centred on the frame) must be in the same shot
  const whole = [['wide', 3], ['detail', 2], ['logo', 4]]; // whole frames at every fps (2.5 s is 62.5 frames at 25 fps)
  for (const fps of [24, 25, 30, 50, 60]) {
    for (let f = 1; f < 9 * fps; f++) {
      const names = [-0.25, 0, 0.25].map((d) => shotAt(whole, (f + d) / fps).name);
      assert.equal(new Set(names).size, 1, `frame ${f} at ${fps} fps mixes ${names}`);
    }
    assert.equal(shotAt(whole, (3 * fps - 1) / fps).name, 'wide', `the cut comes a frame early at ${fps} fps`);
  }
});

test('motion helpers: stagger, spring, cycle, noise and shake', async () => {
  const m = await import(pathToFileURL(path.join(root, 'templates', 'starter', 'lib', 'math.js')));
  // stagger: item i starts i * gap later
  assert.equal(m.stagger(1.2, 2, 1, 0.1, 0.5, m.ease.linear), 0);
  assert.ok(Math.abs(m.stagger(1.45, 2, 1, 0.1, 0.5, m.ease.linear) - 0.5) < 1e-9);
  assert.equal(m.stagger(9, 5, 1, 0.1, 0.5), 1);
  // spring: 0 before start, overshoots, settles at 1; critically damped never overshoots
  const peak = (opts) => Math.max(...Array.from({ length: 3000 }, (_, i) => m.spring(i / 1000, 0, opts)));
  assert.equal(m.spring(0.4, 0.5), 0);
  assert.ok(peak() > 1.1 && peak() < 1.5, `overshoot ${peak()}`);
  assert.ok(Math.abs(m.spring(3, 0) - 1) < 1e-3, 'settled');
  assert.ok(peak({ damping: 1 }) <= 1 + 1e-9);
  assert.ok(peak({ damping: 0.1 }) > peak({ damping: 0.6 }), 'less damping wobbles more');
  // cycle: k whole turns over the duration, so the end is the start again
  assert.equal(m.cycle(0, 8), 0);
  assert.ok(Math.abs(m.cycle(8, 8, 3) - 6 * Math.PI) < 1e-12);
  // noise: deterministic, in -1..1, continuous, different per seed, fine for negative x
  let lo = 1, hi = -1, step = 0;
  for (let x = -50; x < 50; x += 0.001) {
    const v = m.noise(x, 5);
    lo = Math.min(lo, v); hi = Math.max(hi, v);
    step = Math.max(step, Math.abs(v - m.noise(x + 0.001, 5)));
  }
  assert.ok(lo >= -1 && hi <= 1 && hi - lo > 1.5, `range ${lo}..${hi}`);
  assert.ok(step < 0.01, `jumps by ${step} over 0.001`);
  assert.equal(m.noise(12.34, 9), m.noise(12.34, 9));
  assert.notEqual(m.noise(12.34, 9), m.noise(12.34, 10));
  // shake: three axes, within amount, and the same for the same t
  const s1 = m.shake(2.5, { amount: 0.1, seed: 4 });
  assert.equal(s1.length, 3);
  assert.ok(s1.every((v) => Math.abs(v) <= 0.1));
  assert.deepEqual(s1, m.shake(2.5, { amount: 0.1, seed: 4 }));
  assert.notDeepEqual(m.shake(2.5), m.shake(3.5));
  // loops: noise with a period and shake with loop repeat exactly, and stay smooth across the seam
  assert.ok(Math.abs(m.noise(0.3, 2, 4) - m.noise(4.3, 2, 4)) < 1e-12);
  assert.ok(Math.abs(m.noise(-0.7, 2, 4) - m.noise(3.3, 2, 4)) < 1e-12);
  assert.deepEqual(m.shake(0, { loop: 6 }).map((v) => +v.toFixed(12)), m.shake(6, { loop: 6 }).map((v) => +v.toFixed(12)));
  const seam = Math.max(...[0, 1, 2].map((k) => Math.abs(m.shake(5.999, { loop: 6, amount: 1 })[k] - m.shake(0, { loop: 6, amount: 1 })[k])));
  assert.ok(seam < 0.01, `shake jumps by ${seam} at the loop seam`);
  // all of them are re-exported by lib/stage.js for scenes (checked by reading it: stage.js imports three)
  assert.match(fs.readFileSync(path.join(root, 'templates', 'starter', 'lib', 'stage.js'), 'utf8'), /export \* from '\.\/math\.js'/);
});

test('motion helpers: envelope and pingPong', async () => {
  const m = await import(pathToFileURL(path.join(root, 'templates', 'starter', 'lib', 'math.js')));
  // envelope: fades in, holds at 1, fades out, 0 outside
  assert.equal(m.envelope(0, 1, 4, 1, 1, m.ease.linear), 0);
  assert.equal(m.envelope(1, 1, 4, 1, 1, m.ease.linear), 0);
  assert.equal(m.envelope(1.5, 1, 4, 1, 1, m.ease.linear), 0.5);
  assert.equal(m.envelope(3, 1, 4, 1, 1, m.ease.linear), 1);
  assert.equal(m.envelope(4.5, 1, 4, 1, 1, m.ease.linear), 0.5);
  assert.equal(m.envelope(5, 1, 4, 1, 1, m.ease.linear), 0);
  // short duration scales fades proportionally instead of jumping
  assert.ok(Math.abs(m.envelope(1, 0, 2, 5, 5, m.ease.linear) - 1) < 1e-9);
  assert.equal(m.envelope(1, 0, 0, 0.5, 0.5), 0);
  // pingPong: 0 -> 1 -> 0 seamlessly every period, handles negative t
  assert.ok(Math.abs(m.pingPong(0, 4, m.ease.linear)) < 1e-9);
  assert.ok(Math.abs(m.pingPong(2, 4, m.ease.linear) - 1) < 1e-9);
  assert.ok(Math.abs(m.pingPong(4, 4, m.ease.linear)) < 1e-9);
  assert.ok(Math.abs(m.pingPong(-1, 4, m.ease.linear) - 0.5) < 1e-9);
  assert.equal(m.pingPong(1, 0), 0);
});

test('captions: SRT and WebVTT are read, and the caption and word at a time', async () => {
  const { captionAt, parseCaptions } = await import(pathToFileURL(path.join(root, 'templates', 'starter', 'lib', 'captions.js')));
  const srt = '\uFEFF1\r\n00:00:01,000 --> 00:00:03,000\r\n<i>Hello</i> there\r\nsecond line\r\n\r\n2\r\n00:01:02,500 --> 00:01:04,000\r\n1 < 2 > 0 \u011f\u00fc\u015f\r\n\r\n3\r\n';
  assert.deepEqual(parseCaptions(srt), [{ start: 1, end: 3, text: 'Hello there\nsecond line' }, { start: 62.5, end: 64, text: '1 < 2 > 0 \u011f\u00fc\u015f' }]);
  assert.deepEqual(parseCaptions('WEBVTT\n\nNOTE made by hand\n\nintro\n00:05.000 --> 00:06.500 align:start\nB\n\n00:01.000 --> 00:02.000\n<c.loud>A</c>'),
    [{ start: 1, end: 2, text: 'A' }, { start: 5, end: 6.5, text: 'B' }]);
  assert.throws(() => parseCaptions('1\n00:00:03,000 --> 00:00:01,000\nX'), /cannot use the times in: 00:00:03,000/);
  assert.throws(() => parseCaptions('1\n00:00:03,000 -> 00:00:04,000\nX'), /no time line/);

  const cues = [{ start: 1, end: 3, text: 'one sesquipedalian\nword' }, { start: 2.8, end: 4, text: 'next' }];
  assert.equal(captionAt(cues, 0.99), null);
  assert.equal(captionAt(cues, 1).active, 0);
  assert.equal(captionAt(cues, 1.8).active, 1); // the long word lasts the longest
  assert.equal(captionAt(cues, 2.7).active, 2);
  assert.equal(captionAt(cues, 2.8).index, 1); // the later one of two that overlap
  assert.equal(captionAt(cues, 4), null);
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

test('the plugin manifest is ready for the plugin directory: version, name, icon, no export-ignore', () => {
  const json = (f) => JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin', f), 'utf8'));
  const plugin = json('plugin.json'), entry = json('marketplace.json').plugins[0];
  // Installed plugins update only when this version changes, so a release that forgets it reaches nobody.
  assert.equal(plugin.version, spawnSync(process.execPath, [render, '--version'], { encoding: 'utf8' }).stdout.trim());
  assert.equal(plugin.name, entry.name);
  assert.equal(entry.version, undefined, 'the version belongs in plugin.json only');
  assert.ok(plugin.description && plugin.author.name && plugin.license);
  const icon = fs.readFileSync(path.join(root, '.claude-plugin', 'icon.png'));
  const [w, h] = [icon.readUInt32BE(16), icon.readUInt32BE(20)];
  assert.ok(w === h && w >= 512 && w <= 2048 && icon.length < 2 * 2 ** 20, `icon: ${w}x${h}, ${icon.length} bytes`);
  const attributes = path.join(root, '.gitattributes');
  assert.ok(!fs.existsSync(attributes) || !/export-(ignore|subst)/.test(fs.readFileSync(attributes, 'utf8')), 'the directory refuses export-ignore');
});

test('the release zip command in CONTRIBUTING.md leaves out the evals and preview images, and nothing else', { skip: !fs.existsSync(path.join(root, '.git')) && 'not a git checkout' }, () => {
  const command = /git archive --format=zip .* vX\.Y\.Z -- (.+)/.exec(fs.readFileSync(path.join(root, 'CONTRIBUTING.md'), 'utf8'))[1];
  assert.ok(fs.readFileSync(path.join(root, '.github', 'workflows', 'release.yml'), 'utf8').includes(`HEAD -- ${command.trim()}`), 'release.yml builds the same zip');
  const pathspecs = command.trim().split(' ').map((s) => s.replace(/^'|'$/g, ''));
  const files = (...args) => { const r = spawnSync('git', ['ls-files', ...args], { cwd: root, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim().split('\n'); };
  const kept = new Set(files('--', ...pathspecs));
  const left = files().filter((f) => !kept.has(f));
  assert.ok(left.includes('evals/run.mjs') && left.includes('docs/pulse-en.webp') && left.includes('examples/pulse/preview.webp'), left.join(', '));
  assert.deepEqual(left.filter((f) => !/^evals\/|^examples\/[^/]+\/preview\.webp$|^docs\/[^/]+\.webp$|^templates\/blender\/preview\.gif$/.test(f)), []);
});

test('references/formats.md and both guides name every built-in sound', async () => {
  const { SOUND_LIST } = await import(pathToFileURL(path.join(root, 'scripts', 'lib', 'sounds.mjs')));
  const read = (...f) => fs.readFileSync(path.join(root, ...f), 'utf8');
  const table = read('references', 'formats.md').split('\n').filter((l) => /^ +\| `/.test(l)).join('\n');
  for (const { name, dur } of SOUND_LIST) {
    assert.ok(table.split('\n').some((l) => l.includes(`\`${name}\``) && l.includes(`${dur} s`)), `formats.md: ${name}, ${dur} s`);
    for (const guide of ['guide.md', 'guide.tr.md']) assert.match(read('docs', guide), new RegExp(`[\`"]${name}[\`"]`), `${guide}: ${name}`);
  }
});

// SKILL.md changes only together with eval numbers, so an example can be in the repository before it is listed there.
const NOT_IN_SKILL_YET = ['app-promo', 'podcast-clip'];

test('the examples list in the self-test matches examples/, SKILL.md and both READMEs', () => {
  const dirs = fs.readdirSync(path.join(root, 'examples')).filter((d) => fs.existsSync(path.join(root, 'examples', d, 'index.html')));
  assert.deepEqual([...dirs].sort(), [...EXAMPLES].sort());
  for (const doc of ['SKILL.md', 'README.md', 'README.tr.md']) {
    const text = fs.readFileSync(path.join(root, doc), 'utf8');
    for (const n of EXAMPLES.filter((e) => doc !== 'SKILL.md' || !NOT_IN_SKILL_YET.includes(e))) assert.ok(text.includes(`examples/${n}`) || text.includes(n), `${doc} does not mention ${n}`);
  }
});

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

  // Windows stops the trial with taskkill. Where taskkill cannot run (here: not on PATH), the trial is still stopped
  // (#95); without the fallback it would sleep its full 60 s.
  if (process.platform === 'win32') {
    const PATH = (env.PATH || process.env.PATH).split(path.delimiter).filter((d) => d && !fs.existsSync(path.join(d, 'taskkill.exe'))).join(path.delimiter);
    const noKill = Object.fromEntries(Object.entries(env).filter(([k]) => k.toUpperCase() !== 'PATH'));
    const slow2 = path.join(tmp, 'eval-timeout-no-taskkill');
    const t2 = runEval(['--ref', 'HEAD', '--model', 'claude-test', '--reps', '1', '--prompts', 'title-reveal', '--claude', fake, '--out', slow2, '--timeout', '0.05'], { env: { ...noKill, PATH, FAKE_SLEEP: '1' } });
    assert.equal(t2.code, 0, t2.out);
    const tr2 = JSON.parse(fs.readFileSync(path.join(slow2, 'results.json'), 'utf8')).trials[0];
    assert.equal(tr2.status, 'timeout');
    assert.ok(tr2.wallMs < 30000, `without taskkill, stopped after ${tr2.wallMs} ms`);
  }
});
