// Self-test: --qa checks. Run all files with: node scripts/selftest.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BT709, EXAMPLES, SIZE, canvasScene, colorTags, evalScript, evals, firstFrameRGBA, hasEncoder, here, meanVolume, ok, probe, qaChecks, qaJson, render, root, run, runEval, smoke, tmp, writeScene } from './helpers.mjs';

test('--qa: the starter has no warnings as a video and as stills', () => {
  const starter = path.join(tmp, 'starter-qa');
  fs.cpSync(path.join(root, 'templates', 'starter'), starter, { recursive: true });
  const f = path.join(tmp, 'starter-qa.mp4');
  const out = ok([path.join(starter, 'index.html'), '--out', f, '--qa', ...SIZE]);
  assert.match(out, /^QA {2}no warnings {2}\(/m);
  assert.match(out, /^QA {2}OK {4}blank, blown-out, static, flicker, text, contrast$/m);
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

test('--qa-loop finds loops that jump or repeat a frame, and passes seamless and eased ones', () => {
  // A ball on a circle, one turn in 3 s (90 frames): the frame after the last is seek(3) = seek(0).
  const ball = (angle) => canvasScene(`loop-${angle.length}`, 3, `const D = 3, a = ${angle}; bg(0);
    g.fillStyle = '#f6c'; g.beginPath(); g.arc(c.width / 2 + Math.cos(a) * c.width * 0.3, c.height / 2 + Math.sin(a) * c.height * 0.3, c.height * 0.2, 0, 7); g.fill();`);
  const cases = {
    seamless: ['2 * Math.PI * t / D', []],
    eased: ['2 * Math.PI * (0.5 - 0.5 * Math.cos(Math.PI * t / D))', []], // stops at the seam: tiny steps there are fine
    jump: ['1.7 * Math.PI * t / D', [/the loop jumps/]],
    // Back at the start one frame early. Two turns, so a step is clearly more than the noise of compression (with one turn
    // the seam was 0.42 and the limit 0.425, and macOS landed on the other side).
    hitch: ['4 * Math.PI * t / (D - 1 / 30)', [/the loop hitches: the last frame repeats the first/]],
  };
  for (const [name, [angle, expected]] of Object.entries(cases)) {
    const f = path.join(tmp, `loop-${name}.mp4`);
    run([ball(angle), '--out', f, '--qa', '--qa-loop', ...SIZE]);
    const report = qaJson(`${f}.qa.json`);
    const loopWarnings = report.warnings.filter((w) => w.check === 'loop');
    assert.equal(loopWarnings.length, expected.length, `${name}: ${JSON.stringify(report.warnings)}`);
    expected.forEach((re, i) => assert.match(loopWarnings[i].message, re, name));
    assert.ok(report.checks.includes('loop') && Number.isFinite(report.metrics.loopSeam), name);
  }
  // Without --qa-loop the seam is not checked; --qa-allow loop turns the warning into a note.
  const plain = path.join(tmp, 'loop-plain.mp4');
  ok([ball(cases.jump[0]), '--out', plain, '--qa', ...SIZE]);
  assert.ok(!qaJson(`${plain}.qa.json`).checks.includes('loop'));
  const allowed = path.join(tmp, 'loop-allowed.mp4');
  ok([ball(cases.jump[0]), '--out', allowed, '--qa', '--qa-loop', '--qa-allow', 'loop', ...SIZE]);
  assert.ok(qaJson(`${allowed}.qa.json`).notes.some((n) => n.check === 'loop' && n.allowed));
  for (const [args, msg] of [[['--qa-loop'], /--qa-loop needs --qa/], [['--qa', '--qa-loop', '--stills', '1'], /not --stills/]]) {
    const r = run([smoke, ...args, '--out', path.join(tmp, 'loop-x.mp4'), ...SIZE]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, msg);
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
    ['wobble', /--qa-allow: unknown check "wobble" \(one of: blank, blown-out, static, flicker, loop, text, contrast\)/],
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

test('trackText() treats a Group as hidden when all of its meshes have faded out (#93)', () => {
  const d = path.join(tmp, 'qa-3d-group');
  fs.cpSync(path.join(root, 'templates', 'starter'), d, { recursive: true });
  // Two Groups of two letter planes slide past the right edge from 1 s. "FADED GROUP" fades its letters' materials out
  // first, so it is not shown when it reaches the edge; "SHOWN GROUP" does not, and is cut off.
  fs.writeFileSync(path.join(d, 'index.html'), fs.readFileSync(path.join(d, 'index.html'), 'utf8')
    .replace(/<script type="module">[\s\S]*<\/script>/, `<script type="module">
import { THREE, createStage, installTimeline, trackText } from './lib/stage.js';
const stage = createStage({ bloom: null });
const { scene, camera } = stage;
camera.position.set(0, 0, 10); camera.lookAt(0, 0, 0);
const group = (y) => {
  const g = new THREE.Group();
  for (const x of [-0.6, 0.6]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
    m.position.x = x;
    g.add(m);
  }
  g.position.y = y;
  scene.add(g);
  return g;
};
const faded = group(1.5), shown = group(-1.5);
trackText(faded, 'FADED GROUP', camera);
trackText(shown, 'SHOWN GROUP', camera);
installTimeline({ duration: 2, update: (t) => {
  for (const m of faded.children) m.material.opacity = t < 0.9 ? 1 : 0.1;
  faded.position.x = shown.position.x = t < 1 ? 0 : 6;
}, render: stage.render });
</script>`).replace(/<div id="title".*<\/div>/, ''));
  const f = path.join(tmp, 'qa-3d-group.mp4');
  ok([path.join(d, 'index.html'), '--out', f, '--qa', ...SIZE]);
  const texts = qaJson(f + '.qa.json').warnings.filter((w) => w.check === 'text').map((w) => w.text);
  assert.deepEqual(texts, ['SHOWN GROUP'], JSON.stringify(texts));
});

test('--qa contrast: text that is hard to read against what is behind it is reported, readable text is not', () => {
  // One still per case: a 1280x720 page with a background and one line of text. Large text starts at 24 px at 1080p,
  // so at 720p at 15.8 px: 40 px is large, 12 and 16 px are small.
  const page = (name, bg, style, text = 'SAMPLE TEXT') => writeScene(`contrast-${name}`, `<!doctype html><meta charset=utf-8>
    <body style="margin:0;background:${bg}"><div style="position:absolute;left:15%;top:40%;font-family:Arial;${style}">${text}</div>
    <script>window.__duration = 1; window.seek = () => {}; window.__ready = true;</script>`);
  const check = (name, bg, style) => {
    const dir = path.join(tmp, `contrast-${name}-out`);
    run([page(name, bg, style), '--stills', '0.5', '--qa', '--out', dir, '--width', '1280', '--height', '720']);
    const report = qaJson(`${dir}.qa.json`);
    return { warn: report.warnings.find((w) => w.check === 'contrast'), ratio: report.metrics?.textContrast?.['SAMPLE TEXT'], report };
  };
  const cases = {
    whiteOnWhite: ['#ffffff', 'color:#f2f2f2;font-size:40px;font-weight:700', true],
    blackOnWhite: ['#ffffff', 'color:#000;font-size:16px', false],
    greySmall: ['#ffffff', 'color:#777;font-size:12px', true],     // 4.5:1 is needed for small text, #777 on white is 4.48:1
    greyLarge: ['#ffffff', 'color:#777;font-size:40px', false],    // ... and 3:1 for large text
    shadowed: ['#ffffff', 'color:#fff;font-size:40px;text-shadow:0 2px 8px rgba(0,0,0,.8)', false], // a dark shadow keeps it readable
    faintShadow: ['#ffffff', 'color:#fff;font-size:40px;text-shadow:0 2px 8px rgba(0,0,0,.2)', true], // a faint one does not
    busy: ['linear-gradient(90deg,#000 0 50%,#fff 50% 100%)', 'color:#fff;font-size:40px;left:40%', true], // half of it sits on white
  };
  for (const [name, [bg, style, expectWarning]] of Object.entries(cases)) {
    const { warn, ratio, report } = check(name, bg, style);
    assert.equal(Boolean(warn), expectWarning, `${name}: ratio ${ratio}, ${JSON.stringify(report.warnings)}`);
    assert.ok(Number.isFinite(ratio), `${name}: no contrast measured`);
    if (warn) assert.match(warn.message, /text "SAMPLE TEXT" is hard to read against what is behind it .*contrast [\d.]+:1, needs (3|4\.5):1/);
  }
  assert.ok(check('grey-again', '#ffffff', 'color:#777;font-size:12px').ratio < 4.5);
});

test('--qa contrast: gradient text and text with its own fill colour (#94)', () => {
  // Gradient text paints a background through the glyphs (background-clip: text) with a transparent fill, and
  // -webkit-text-fill-color overrides color. Both must be hidden when the background is captured, and measured by
  // what is drawn, not by color.
  const still = (name, style) => {
    const scene = writeScene(`gradient-${name}`, `<!doctype html><meta charset=utf-8>
      <body style="margin:0;background:#fff"><div style="position:absolute;left:15%;top:40%;font:700 40px Arial;${style}">GRADIENT TEXT</div>
      <script>window.__duration = 1; window.seek = () => {}; window.__ready = true;</script>`);
    const dir = path.join(tmp, `gradient-${name}-out`);
    ok([scene, '--stills', '0.5', '--qa', '--out', dir, '--width', '1280', '--height', '720']);
    const report = qaJson(`${dir}.qa.json`);
    return { warn: report.warnings.some((w) => w.check === 'contrast'), ratio: report.metrics?.textContrast?.['GRADIENT TEXT'], report };
  };
  const clip = 'background-clip:text;-webkit-background-clip:text;';
  const cases = {
    paleGradient: [`${clip}-webkit-text-fill-color:transparent;background-image:linear-gradient(90deg,#fff,#e8e8e8)`, true],
    darkGradient: [`${clip}color:transparent;background-image:linear-gradient(90deg,#000,#1e2a5a)`, false],
    paleFill: ['color:#000;-webkit-text-fill-color:#f2f2f2', true],   // looks pale on white, whatever color says
    darkFill: ['color:#f2f2f2;-webkit-text-fill-color:#111', false],
  };
  for (const [name, [style, expectWarning]] of Object.entries(cases)) {
    const { warn, ratio, report } = still(name, style);
    assert.ok(Number.isFinite(ratio), `${name}: no contrast measured, ${JSON.stringify(report.metrics?.textContrast)}`);
    assert.equal(warn, expectWarning, `${name}: ratio ${ratio}, ${JSON.stringify(report.warnings)}`);
  }
});

test('--qa contrast reads SVG text and modern CSS colours', () => {
  // On a dark page. SVG text is painted with fill, not color; oklch() and the like stay as written in computed styles.
  const still = (name, html) => {
    const scene = writeScene(`colour-${name}`, `<!doctype html><meta charset=utf-8>
      <body style="margin:0;background:#101418;font:700 40px Arial">${html}
      <script>window.__duration = 1; window.seek = () => {}; window.__ready = true;</script>`);
    const dir = path.join(tmp, `colour-${name}-out`);
    ok([scene, '--stills', '0.5', '--qa', '--out', dir, '--width', '1280', '--height', '720']);
    const report = qaJson(`${dir}.qa.json`);
    return { warn: report.warnings.some((w) => w.check === 'contrast'), ratio: report.metrics?.textContrast?.['COLOUR TEXT'], report };
  };
  const svg = (attrs, box = '') => `<svg ${box} width="900" height="200" style="position:absolute;left:15%;top:40%;color:#fff"><defs><linearGradient id="g"><stop stop-color="#fff"/><stop offset="1" stop-color="#9cf"/></linearGradient></defs><text x="0" y="60" ${attrs}>COLOUR TEXT</text></svg>`;
  const div = (style) => `<div style="position:absolute;left:15%;top:40%;${style}">COLOUR TEXT</div>`;
  const cases = {
    svgWhite: [svg('fill="#fff"'), false],
    svgDark: [svg('fill="#1a1e22"'), true],            // whatever color says
    svgGradient: [svg('fill="url(#g)"'), false],
    svgOutline: [svg('fill="none" stroke="#fff"'), false],
    // 4 units in a viewBox drawn 10x larger is 40 px: large text, for which 3:1 is enough (#6b6b6b on this page is 3.4:1).
    svgScaled: [svg('fill="#6b6b6b" style="font-size:4px" transform="translate(0 -40)"', 'viewBox="0 0 90 20"').replace('y="60"', 'y="50"'), false],
    oklchWhite: [div('color:oklch(1 0 0)'), false],
    oklchDark: [div('color:oklch(0.2 0.01 250)'), true],
    oklchShadow: [div('color:#101418;text-shadow:0 0 6px oklch(1 0 0 / 0.9)'), false],
  };
  for (const [name, [html, expectWarning]] of Object.entries(cases)) {
    const { warn, ratio, report } = still(name, html);
    assert.ok(Number.isFinite(ratio), `${name}: no contrast measured, ${JSON.stringify(report.metrics?.textContrast)}`);
    assert.equal(warn, expectWarning, `${name}: ratio ${ratio}, ${JSON.stringify(report.warnings)}`);
  }
});

test('--qa leaves out text that waits outside its mask (overflow: hidden)', () => {
  // Title reveals: the line waits below its mask, inside the bottom margin. Not seen, so not reported.
  const line = (text, left, top, mask, style = '') => `<div style="position:absolute;left:${left}px;top:${top}px;width:260px;height:44px;${mask}"><div style="font:700 40px/1.1 Arial;color:#fff;${style}">${text}</div></div>`;
  const html = line('WAITING', 100, 620, 'overflow:hidden', 'transform:translateY(100%)')
    + line('HALF', 400, 655, 'overflow:hidden', 'transform:translateY(50%)')      // half shown: still reported
    + line('NO MASK', 700, 620, '', 'transform:translateY(100%)')
    + '<div style="position:absolute;inset:0;overflow:hidden"><div style="position:absolute;left:1240px;top:300px;font:700 40px Arial;color:#fff;white-space:nowrap">CUT OFF</div></div>' // the frame's own edge
    + '<div style="overflow:hidden;width:10px;height:10px"><div style="position:absolute;left:1000px;top:670px;font:700 40px Arial;color:#fff">ESCAPES</div></div>'; // not its containing block: no mask
  const scene = writeScene('masked-text', `<!doctype html><meta charset=utf-8><body style="margin:0;background:#101418;overflow:hidden">${html}
    <script>window.__duration = 1; window.seek = () => {}; window.__ready = true;</script>`);
  const dir = path.join(tmp, 'masked-text-out');
  ok([scene, '--stills', '0.5', '--qa', '--out', dir, '--width', '1280', '--height', '720']);
  const texts = qaJson(`${dir}.qa.json`).warnings.filter((w) => w.check === 'text').map((w) => w.text).sort();
  assert.deepEqual(texts, ['CUT OFF', 'ESCAPES', 'HALF', 'NO MASK']);
});

test('loadPicture() keeps a light screenshot readable and in its colours, and an SVG sharp', () => {
  const d = path.join(tmp, 'picture');
  fs.cpSync(path.join(root, 'templates', 'starter'), d, { recursive: true });
  // A white page with a green and a dark block, over the starter's bloom and tone mapping.
  fs.writeFileSync(path.join(d, 'app.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90" fill="#fff"/><rect x="20" y="20" width="50" height="50" fill="#12b981"/><rect x="90" y="20" width="50" height="50" fill="#0f172a"/></svg>');
  const page = (file) => fs.writeFileSync(path.join(d, 'index.html'), `<!doctype html><meta charset=utf-8><style>body{margin:0}</style>
    <script type="importmap">{ "imports": { "three": "./vendor/three/build/three.module.min.js", "three/addons/": "./vendor/three/examples/jsm/" } }</script>
    <script type="module">import { createStage, installTimeline, loadPicture } from './lib/stage.js';
    const stage = createStage(); stage.camera.position.z = 10;
    const p = await loadPicture('./${file}', { width: 8 }).catch((e) => { // end at once instead of waiting for --timeout
      console.error(e.message); window.seek = () => {}; window.__duration = 1; window.__ready = true; throw e; });
    stage.scene.add(p);
    console.log('PICTURE', p.name, p.material.map.image.width, p.geometry.parameters.height);
    installTimeline({ duration: 1, update() {}, render: stage.render });</script>`);
  page('app.svg');
  const f = path.join(tmp, 'picture.png');
  const out = ok([path.join(d, 'index.html'), '--stills', '0', '--out', f, '--qa-strict', '--verbose', '--width', '640', '--height', '360']);
  assert.match(out, /PICTURE app\.svg 2048 4\.(49|5)/);
  const at = firstFrameRGBA(f, 640, 360);
  // 8 units cover 70% of the frame. Each colour at 0.7 of its light: #fff -> 218, #12b981 -> 14 158 109, #0f172a -> 11 18 34.
  const near = (x, y, want) => at(x, y).slice(0, 3).forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 4, `${x},${y}: ${at(x, y)} instead of ${want}`));
  near(320, 180, [218, 218, 218]);
  near(224, 180, [14, 158, 109]);
  near(418, 180, [11, 18, 34]);
  page('missing.png');
  const bad = run([path.join(d, 'index.html'), '--check']);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /loadPicture: could not load \.\/missing\.png/);
});

test('installCaptions() draws captions that pass --qa over a bright picture, in both formats', () => {
  const d = path.join(tmp, 'captions');
  fs.cpSync(path.join(root, 'templates', 'starter'), d, { recursive: true });
  fs.writeFileSync(path.join(d, 'captions.srt'), '1\n00:00:00,000 --> 00:00:01,000\nCaptions stay readable on any picture\n\n2\n00:00:01,500 --> 00:00:02,500\nTwo lines\nare <b>fine</b> too\n');
  fs.writeFileSync(path.join(d, 'index.html'), `<!doctype html><meta charset=utf-8><link rel="stylesheet" href="./fonts/fonts.css">
<body style="margin:0;height:100vh;overflow:hidden;background:repeating-linear-gradient(45deg,#fff 0 40px,#ffe08a 40px 80px)"><script type="module">
import { installCaptions, parseCaptions } from './lib/captions.js';
const captions = installCaptions(parseCaptions(await (await fetch('./captions.srt')).text()), { words: true });
await Promise.all([...document.fonts].map((f) => f.load()));
window.seek = (t) => captions.update(t); window.seek(0); window.__ready = true;</script>`);
  for (const size of [['--width', '640', '--height', '360'], ['--width', '360', '--height', '640']]) {
    const out = path.join(d, size[1]);
    ok([path.join(d, 'index.html'), '--stills', '0.5,1.2,2', '--out', out, '--qa', ...size]);
    const report = qaJson(`${out}.qa.json`);
    assert.deepEqual(report.warnings.filter((w) => w.check !== 'blown-out' && w.check !== 'blank'), [], JSON.stringify(report.warnings));
    const files = ['000.50', '001.20', '002.00'].map((t) => fs.readFileSync(path.join(out, `frame_${t}s.png`)));
    assert.ok(!files[0].equals(files[1]) && !files[1].equals(files[2]) && !files[0].equals(files[2]), 'a caption, none, and another one');
  }
});

test('--qa contrast measures text when it is fully shown, not while it fades in or out', () => {
  // Black text on white fades in over 1 s and out over the last 1 s: half shown, it is grey on white (low contrast).
  const scene = canvasScene('contrast-fade', 4, `bg(t); document.getElementById('t').style.opacity = Math.min(1, t, 4 - t);`,
    '<div id=t style="position:absolute;left:10%;top:10%;padding:4px;background:#fff;color:#000;font:700 28px Arial;opacity:0">FADING TITLE</div>');
  const f = path.join(tmp, 'contrast-fade.mp4');
  ok([scene, '--out', f, '--qa', ...SIZE]);
  const report = qaJson(`${f}.qa.json`);
  assert.ok(!report.warnings.some((w) => w.check === 'contrast'), JSON.stringify(report.warnings));
  assert.ok(report.metrics.textContrast['FADING TITLE'] > 15, JSON.stringify(report.metrics.textContrast));
  // --alpha: what will be behind the text is not known, so contrast is not among the checks.
  if (hasEncoder('libvpx-vp9')) {
    const a = path.join(tmp, 'contrast-alpha.webm');
    ok([scene, '--out', a, '--alpha', '--qa', '--duration', '1', ...SIZE]);
    assert.ok(!qaJson(`${a}.qa.json`).checks.includes('contrast'));
  }
});

test('--qa contrast checks 3D text from trackText() and page text that window.__qaHideText() can hide', () => {
  // On a light grey stage: a light 3D label is hard to read, a dark one is not. Their colours are measured from the
  // frame (light and tone mapping change them), by drawing it with and without the text.
  const d = path.join(tmp, 'contrast-3d');
  fs.cpSync(path.join(root, 'templates', 'starter'), d, { recursive: true });
  fs.writeFileSync(path.join(d, 'index.html'), fs.readFileSync(path.join(d, 'index.html'), 'utf8')
    .replace(/<script type="module">[\s\S]*<\/script>/, `<script type="module">
import { THREE, createStage, installTimeline, trackText } from './lib/stage.js';
const stage = createStage({ bloom: null, background: 0xd8d8d8 });
const { scene, camera } = stage;
camera.position.set(0, 0, 10); camera.lookAt(0, 0, 0);
const label = (color, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.8), new THREE.MeshBasicMaterial({ color })); m.position.y = y; scene.add(m); return m; };
trackText(label(0xf4f4f4, 1), 'PALE 3D', camera);
trackText(label(0x151515, -1), 'DARK 3D', camera);
installTimeline({ duration: 1, update: () => {}, render: stage.render });
</script>`).replace(/<div id="title".*<\/div>/, ''));
  const dir = path.join(tmp, 'contrast-3d-out');
  ok([path.join(d, 'index.html'), '--stills', '0.5', '--qa', '--out', dir, ...SIZE]);
  const r = qaJson(`${dir}.qa.json`);
  assert.deepEqual(r.warnings.filter((w) => w.check === 'contrast').map((w) => w.text), ['PALE 3D'], JSON.stringify(r.warnings));
  assert.ok(r.metrics.textContrast['PALE 3D'] < 1.5 && r.metrics.textContrast['DARK 3D'] > 7, JSON.stringify(r.metrics.textContrast));

  // A canvas page reports its text's colour itself and hides it on request; without __qaHideText it is not checked.
  const hook = (hide) => `<script>let hidden = false; ${hide ? 'window.__qaHideText = (h) => { hidden = h; };' : ''}
    window.__qaText = () => [{ text: 'YELLOW', x0: 40, y0: 70, x1: 200, y1: 110, color: '#ffe680', size: 36 }];</script>`;
  const draw = 'g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); if (!window.hidden) { g.fillStyle = "#ffe680"; g.font = "36px sans-serif"; g.fillText("YELLOW", 40, 105); }';
  for (const hide of [true, false]) {
    const scene = canvasScene(`contrast-canvas-${hide}`, 1, draw.replace('window.hidden', 'hidden'), hook(hide));
    const out = path.join(tmp, `contrast-canvas-${hide}-out`);
    ok([scene, '--stills', '0.5', '--qa', '--out', out, ...SIZE]);
    const rep = qaJson(`${out}.qa.json`);
    assert.equal(rep.warnings.some((w) => w.check === 'contrast' && w.text === 'YELLOW'), hide, JSON.stringify(rep.warnings));
  }
});

test('--qa --sheet frames the stills that have a warning in red and names their checks', () => {
  // Dark blue until 2 s, then white (blank, blown-out, and white text on it is unreadable): stills at 0.5 and 2.5 s.
  const scene = writeScene('sheet-qa', `<!doctype html><body style="margin:0;background:#235">
    <div id=a style="position:absolute;left:30%;top:40%;font:700 60px Arial;color:#fff">TITLE</div>
    <script>window.__duration = 4; window.seek = (t) => { document.body.style.background = t > 2 ? '#fff' : '#235'; }; window.seek(0); window.__ready = true;</script>`);
  const d = path.join(tmp, 'sheet-qa');
  const out = run([scene, '--stills', '0.5,2.5', '--qa', '--sheet', '--out', d, '--width', '640', '--height', '360']).out;
  assert.match(out, /sheet\.png \(2x1, 1 framed in red by --qa\)/);
  // The sheet is 1280x360: the left cell (0.5 s) has no red border, the right one (2.5 s) has.
  const px = (x, y) => [...spawnSync('ffmpeg', ['-v', 'error', '-i', path.join(d, 'sheet.png'), '-vf', `crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 20 }).stdout];
  const red = ([r, g, b]) => r > 180 && g < 80 && b < 80;
  assert.ok(!red(px(1, 180)) && !red(px(638, 180)), `left cell: ${px(1, 180)}`);
  assert.ok(red(px(641, 180)) && red(px(1278, 180)) && red(px(960, 1)), `right cell: ${px(641, 180)} ${px(960, 1)}`);
  // Without --qa the sheet has no marks.
  const plain = path.join(tmp, 'sheet-plain');
  assert.match(ok([scene, '--stills', '0.5,2.5', '--sheet', '--out', plain, '--width', '640', '--height', '360']), /sheet\.png \(2x1\)/);
});

test('--qa contrast catches a short stretch where text is hard to read in a long shot', () => {
  // White text on dark blue for 6 s, except 3.2-4.6 s where the background is near white. Measuring only a few moments
  // per text (1, 3 and 5 s) missed it; the check looks every 0.5 s while the text is shown.
  const scene = writeScene('contrast-gap', `<!doctype html><body style="margin:0;background:#235">
    <div style="position:absolute;left:20%;top:40%;font:700 50px Arial;color:#fff">LOW</div>
    <script>window.__duration = 6; window.seek = (t) => { document.body.style.background = t > 3.2 && t < 4.6 ? '#eee' : '#235'; }; window.seek(0); window.__ready = true;</script>`);
  const f = path.join(tmp, 'contrast-gap.mp4');
  ok([scene, '--out', f, '--qa', '--width', '640', '--height', '360', '--fps', '10']);
  const w = qaJson(`${f}.qa.json`).warnings.find((x) => x.check === 'contrast');
  assert.ok(w, 'no contrast warning');
  assert.ok(w.start >= 3.2 && w.start <= 3.8 && w.end >= 4 && w.end <= 4.6, `${w.start}-${w.end}`);
});

test('--qa checks each of several texts with the same wording, and numbers them', () => {
  // Three "200 OK": the 2nd is unreadable, the 3rd runs out of the frame. The page rebuilds them on every seek, and
  // the 1st is gone in the second half: the others keep their numbers.
  const d = canvasScene('qa-same-text', 2, `bg(t); box.innerHTML = [[60, 30, '#fff', t < 1 ? 1 : 0], [60, 130, '#234', 1], [285, 30, '#fff', 1]]
    .map(([x, y, c, o]) => '<b style="position:absolute;font:700 16px Arial;white-space:nowrap;left:' + x + 'px;top:' + y + 'px;color:' + c + ';opacity:' + o + '">200 OK</b>').join('');`, '<div id=box></div>');
  const reports = ['1', '2'].map((workers) => {
    const f = path.join(tmp, `qa-same-text-${workers}.mp4`);
    ok([d, '--out', f, '--qa', '--workers', workers, ...SIZE]);
    return qaJson(f + '.qa.json');
  });
  for (const r of reports) {
    const contrast = r.warnings.filter((w) => w.check === 'contrast' && w.message.includes('#2')), text = r.warnings.filter((w) => w.check === 'text');
    assert.equal(contrast.length, 1, JSON.stringify(r.warnings));
    assert.match(contrast[0].message, /^text "200 OK" #2 is hard to read/);
    assert.equal(contrast[0].text, '200 OK');
    assert.deepEqual(text.map((w) => w.message.split(' is ')[0]), ['text "200 OK" #3'], JSON.stringify(text));
    assert.ok(r.metrics.textContrast['200 OK #1'] > 4.5 && r.metrics.textContrast['200 OK #2'] < 3, JSON.stringify(r.metrics.textContrast));
  }
});

test('--qa names the object that hides a 3D text the most, not the first one in front of it', () => {
  const d = path.join(tmp, 'qa-covered-by');
  fs.cpSync(path.join(root, 'templates', 'starter'), d, { recursive: true });
  // A thin bar is in front of the first SIGN from the start, a wall in the second half. The second SIGN has only a bar.
  fs.writeFileSync(path.join(d, 'index.html'), fs.readFileSync(path.join(d, 'index.html'), 'utf8')
    .replace(/<script type="module">[\s\S]*<\/script>/, `<script type="module">
import { THREE, createStage, installTimeline, trackText } from './lib/stage.js';
const stage = createStage({ bloom: null });
const { scene, camera } = stage;
camera.position.set(0, 0, 10); camera.lookAt(0, 0, 0);
const add = (w, h, color, x, y, z, name = '') => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), new THREE.MeshBasicMaterial({ color })); o.position.set(x, y, z); o.name = name; scene.add(o); return o; };
trackText(add(4, 1, 0xffffff, 0, 1.5, 0), 'SIGN', camera);
trackText(add(4, 1, 0xffffff, 0, -1.5, 0), 'SIGN', camera);
add(0.5, 1.2, 0xff0000, -1.5, 1.5, 0.5, 'bar');
add(0.5, 1.2, 0xff0000, -1.5, -1.5, 0.5, 'low bar');
const wall = add(2, 1.2, 0x00ff00, 9, 1.5, 0.5, 'wall');
installTimeline({ duration: 2, update: (t) => { wall.position.x = t < 1 ? 9 : 1; }, render: stage.render });
</script>`).replace(/<div id="title".*<\/div>/, ''));
  const f = path.join(tmp, 'qa-covered-by.mp4');
  ok([path.join(d, 'index.html'), '--out', f, '--qa', ...SIZE]);
  const covered = qaJson(f + '.qa.json').warnings.filter((w) => w.covered);
  assert.deepEqual(covered.map((w) => [w.message.split(' is ')[0], w.coveredBy]).sort(), [['text "SIGN" #1', 'wall'], ['text "SIGN" #2', 'low bar']], JSON.stringify(covered));
});

test('--qa reports 3D text that an object in front of it hides (#102)', () => {
  const d = path.join(tmp, 'qa-covered');
  fs.cpSync(path.join(root, 'templates', 'starter'), d, { recursive: true });
  // Six text planes, each with something at its place. Only LINE (a tube across a panel), and BLOCKS (instances that
  // move in front of the text after the first frame) are hidden for long enough to be reported.
  fs.writeFileSync(path.join(d, 'index.html'), fs.readFileSync(path.join(d, 'index.html'), 'utf8')
    .replace(/<script type="module">[\s\S]*<\/script>/, `<script type="module">
import { THREE, createStage, installTimeline, trackText } from './lib/stage.js';
const stage = createStage({ bloom: null });
const { scene, camera } = stage;
camera.position.set(0, 0, 10); camera.lookAt(0, 0, 0);
const mat = (o) => new THREE.MeshBasicMaterial({ color: 0xffffff, ...o });
const add = (geo, m, x, y, z, name = '') => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.name = name; scene.add(o); return o; };
const text = (label, x, y, opts) => trackText(add(new THREE.PlaneGeometry(2.4, 0.8), mat(), x, y, 0), label, camera, opts);
const box = new THREE.BoxGeometry(0.6, 1.2, 0.1), red = mat({ color: 0xff0000 });
text('LINE', -2.5, 2, { panel: true });   add(new THREE.CylinderGeometry(0.08, 0.08, 3).rotateZ(Math.PI / 2), red, -2.5, 2, 0.5, 'ecg line');
text('BEHIND', 2.5, 2);                   add(box, red, 2.5, 2, -1);
text('FAINT', -2.5, 0);                   add(box, mat({ transparent: true, opacity: 0.15 }), -2.5, 0, 0.5);
text('PASSING', 2.5, 0);                  const passing = add(box, red, 9, 0, 0.5);
text('HIDDEN BOX', -2.5, -2);             add(box, red, -2.5, -2, 0.5).visible = false;
text('BLOCKS', 2.5, -2);
const blocks = new THREE.InstancedMesh(box, red, 2); blocks.name = 'blocks'; scene.add(blocks);
text('PANEL PAST THE EDGE', 8, 3.4, { panel: true });
installTimeline({ duration: 2, update: (t) => {
  passing.position.x = t > 1 && t < 1.2 ? 2.5 : 9;
  for (let i = 0; i < 2; i++) blocks.setMatrixAt(i, new THREE.Matrix4().makeTranslation(t < 0.5 ? -0.5 + i * 0.7 : 2 + i, -2, 0.5));
  blocks.instanceMatrix.needsUpdate = true;
}, render: stage.render });
</script>`).replace(/<div id="title".*<\/div>/, ''));
  const f = path.join(tmp, 'qa-covered.mp4');
  ok([path.join(d, 'index.html'), '--out', f, '--qa', ...SIZE]);
  const warnings = qaJson(f + '.qa.json').warnings.filter((w) => w.check === 'text');
  assert.deepEqual(warnings.map((w) => w.text).sort(), ['BLOCKS', 'LINE'], JSON.stringify(warnings));
  const line = warnings.find((w) => w.text === 'LINE'), blocks = warnings.find((w) => w.text === 'BLOCKS');
  assert.match(line.message, /text "LINE" is partly hidden at .*: "ecg line" is in front of it \(up to \d+% covered\)/);
  assert.ok(line.covered > 0.08 && line.covered < 0.4, `covered ${line.covered}`);
  assert.ok(blocks.start >= 0.45 && blocks.covered > 0.3, JSON.stringify(blocks));
});
