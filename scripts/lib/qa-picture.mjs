// --qa: picture checks (blank, blown out, frozen, flicker, loop).
import { spawn, spawnSync } from 'node:child_process';
import { die } from './util.mjs';
import { QA, fmtT, fmtRange } from './qa-limits.mjs';

const qaAnalysisSize = (w, h) => {
  const k = Math.min(1, QA.size / Math.max(w, h));
  return [Math.max(2, Math.round((w * k) / 2) * 2), Math.max(2, Math.round((h * k) / 2) * 2)];
};

// Grey value per pixel from ya8 (grey + alpha), composited over mid grey, and the numbers the checks need:
// brightness range, share of near-white pixels, and the mean brightness of each quarter of the frame (for flicker).
const QA_GRID = 2;
// Quarter of each pixel (0..3), computed once per frame size.
const qaCellMaps = new Map();
function qaCellMap(n, w) {
  const key = `${n}x${w}`;
  if (!qaCellMaps.has(key)) {
    const h = n / w, map = new Uint8Array(n);
    for (let i = 0; i < n; i++) map[i] = Math.floor(((i / w) | 0) * QA_GRID / h) * QA_GRID + Math.floor((i % w) * QA_GRID / w);
    qaCellMaps.set(key, map);
  }
  return qaCellMaps.get(key);
}
function qaFrame(buf, white, w) {
  const n = buf.length / 2, g = new Uint8Array(n), cellOf = qaCellMap(n, w);
  const cells = new Float64Array(QA_GRID * QA_GRID), counts = new Float64Array(QA_GRID * QA_GRID);
  let sum = 0, min = 255, max = 0, bright = 0;
  for (let i = 0; i < n; i++) {
    const y = buf[2 * i], a = buf[2 * i + 1];
    const v = a === 255 ? y : Math.round((y * a + 128 * (255 - a)) / 255);
    g[i] = v; sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
    if (v >= white) bright++;
    cells[cellOf[i]] += v; counts[cellOf[i]]++;
  }
  return { g, mean: sum / n, min, max, white: bright / n, cells: [...cells].map((s, k) => s / counts[k]) };
}
// How far frame i's brightness jumps away from its neighbours and comes straight back, in 0..255, for each quarter
// and the whole frame (the largest counts). It only counts where the picture itself comes back: frames i-1 and i+1
// differ by less than flickerReturn times the change into and out of frame i. A bright object rushing past the
// camera changes the brightness for a frame too, but the picture after it is a new one. Steady motion, fades and
// hard cuts score about 0.
function qaFlickerScore(prev, cur, next) {
  const spike = (a, b, c) => {
    const up = b - a, down = c - b;
    return up * down < 0 ? Math.min(Math.abs(up), Math.abs(down)) - Math.abs(c - a) : 0;
  };
  const level = (f) => [...f.cells, f.mean];
  const [a, b, c] = [level(prev), level(cur), level(next)];
  let s = 0;
  for (let k = 0; k < a.length; k++) {
    const comesBack = next.dc2[k] < QA.flickerReturn * Math.min(cur.dc1[k], next.dc1[k]);
    if (comesBack) s = Math.max(s, spike(a[k], b[k], c[k]));
  }
  return s;
}
// Mean absolute difference per quarter, then for the whole frame (same order as [...cells, mean]).
function qaCellDiffs(a, b, w) {
  const n = a.length, cellOf = qaCellMap(n, w), sums = new Float64Array(QA_GRID * QA_GRID + 1), counts = new Float64Array(QA_GRID * QA_GRID + 1);
  for (let i = 0; i < n; i++) {
    const c = cellOf[i];
    sums[c] += Math.abs(a[i] - b[i]); counts[c]++;
  }
  const last = QA_GRID * QA_GRID;
  for (let k = 0; k < last; k++) { sums[last] += sums[k]; counts[last] += counts[k]; }
  return [...sums].map((x, k) => x / counts[k]);
}

/** Per-frame statistics of a video file, streamed through ffmpeg so memory stays small. */
export function qaVideoFrames(input, { width, height, white, vp9Alpha }) {
  const file = input.at(-1);
  const [w, h] = qaAnalysisSize(width, height);
  const frameBytes = w * h * 2;
  const args = ['-v', 'error', '-nostdin', ...(vp9Alpha ? ['-c:v', 'libvpx-vp9'] : []), ...input,
    '-vf', `scale=${w}:${h}:flags=area,format=ya8`, '-f', 'rawvideo', '-pix_fmt', 'ya8', '-'];
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const frames = [];
    let pending = Buffer.alloc(0), prev = null, prev2 = null, first = null, err = '';
    ff.stdout.on('data', (chunk) => {
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      while (pending.length >= frameBytes) {
        const f = qaFrame(pending.subarray(0, frameBytes), white, w);
        pending = pending.subarray(frameBytes);
        f.dc1 = prev ? qaCellDiffs(f.g, prev, w) : null;   // change from the previous frame, per quarter and whole
        f.dc2 = prev2 ? qaCellDiffs(f.g, prev2, w) : null; // ... and from the one before (for flicker)
        f.d1 = f.dc1 ? f.dc1.at(-1) : null;
        prev2 = prev;
        prev = f.g;
        first ??= f.g;
        delete f.g;
        frames.push(f);
      }
    });
    ff.stderr.on('data', (d) => { err += d; });
    ff.on('error', reject);
    ff.on('close', (code) => {
      // The step from the last frame back to the first, for --qa-loop (same measure as d1).
      if (code === 0 && frames.length > 1) frames.seam = qaCellDiffs(first, prev, w).at(-1);
      return code === 0 ? resolve(frames) : reject(new Error(`QA could not decode ${file}: ${err.trim()}`));
    });
  });
}

export function qaStill(file, { width, height, white }) {
  const [w, h] = qaAnalysisSize(width, height);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-vf', `scale=${w}:${h}:flags=area,format=ya8`, '-f', 'rawvideo', '-pix_fmt', 'ya8', '-'], { maxBuffer: 1 << 26 });
  if (r.error || r.status !== 0 || r.stdout.length < w * h * 2) die(`QA could not read ${file}: ${r.stderr || r.error?.message || 'incomplete frame data'}`);
  const f = qaFrame(r.stdout.subarray(0, w * h * 2), white, w);
  delete f.g;
  return f;
}

// Consecutive indexes where pred holds, as [first, last] pairs.
export function runsOf(n, pred) {
  const runs = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    if (i < n && pred(i)) { if (start < 0) start = i; } else if (start >= 0) { runs.push([start, i - 1]); start = -1; }
  }
  return runs;
}
const emptyKind = (f) => (f.max - f.min <= QA.blankRange ? (f.mean < 24 ? 'black' : 'a flat colour') : f.max < QA.darkMax ? 'too dark' : null);

/** Warnings and notes for the frames of a video (`times[i]` is frame i's time) or for a set of stills. */
export function qaPicture(frames, times, { stills, duration, fps, alpha, loop = false }) {
  const warnings = [], notes = [];
  // With --alpha, transparent pixels are shown over mid grey, so an empty frame is a flat grey.
  const kinds = frames.map((f) => { const k = emptyKind(f); return alpha && k === 'a flat colour' && Math.abs(f.mean - 128) < 3 ? 'fully transparent' : k; });
  const describe = (a, b) => [...new Set(kinds.slice(a, b + 1).filter(Boolean))].join(' or ');
  if (stills) {
    frames.forEach((f, i) => {
      const t = times[i];
      if (kinds[i]) {
        const atEdge = t < QA.fadeSec || (Number.isFinite(duration) && t > duration - QA.fadeSec);
        (atEdge ? notes : warnings).push({ check: 'blank', start: t, end: t,
          message: `the still at ${fmtT(t)} is ${kinds[i]}${atEdge ? ' (fine if the video fades in or out there)' : ''}` });
      }
      if (f.white > QA.whiteShare) warnings.push({ check: 'blown-out', start: t, end: t, message: `${Math.round(f.white * 100)}% of the still at ${fmtT(t)} is near white` });
    });
    return { warnings, notes, checks: ['blank', 'blown-out', 'text', ...(alpha ? [] : ['contrast'])] };
  }

  const n = frames.length, dt = 1 / fps;
  const len = (a, b) => (b - a + 1) * dt;
  const empty = runsOf(n, (i) => kinds[i] !== null);
  if (empty.length === 1 && empty[0][0] === 0 && empty[0][1] === n - 1) {
    warnings.push({ check: 'blank', start: times[0], end: times[n - 1], message: `every frame is ${describe(0, n - 1)}` });
  } else {
    for (const [a, b] of empty) {
      const what = describe(a, b), span = `${fmtRange(times[a], times[b])} (${len(a, b).toFixed(2)} s)`;
      if (a === 0 || b === n - 1) {
        const edge = a === 0 ? 'starts' : 'ends';
        if (len(a, b) <= QA.fadeSec + 1e-9) notes.push({ check: 'blank', start: times[a], end: times[b], message: `the video ${edge} with ${len(a, b).toFixed(2)} s of ${what} frames (a fade ${a === 0 ? 'in' : 'out'})` });
        else warnings.push({ check: 'blank', start: times[a], end: times[b], message: `the video ${edge} with ${what} frames ${span}; keep a fade under ${QA.fadeSec} s` });
      } else if (len(a, b) > QA.gapSec + 1e-9) {
        warnings.push({ check: 'blank', start: times[a], end: times[b], message: `${what} frames ${span}` });
      }
    }
  }
  for (const [a, b] of runsOf(n, (i) => frames[i].white > QA.whiteShare)) {
    const worst = Math.max(...frames.slice(a, b + 1).map((f) => f.white));
    if (len(a, b) <= QA.flashSec + 1e-9) {
      notes.push({ check: 'blown-out', start: times[a], end: times[b], message: `a ${len(a, b).toFixed(2)} s white flash ${fmtRange(times[a], times[b])} (up to ${Math.round(worst * 100)}% of the frame)` });
      continue;
    }
    warnings.push({ check: 'blown-out', start: times[a], end: times[b], message: `up to ${Math.round(worst * 100)}% of the frame is near white ${fmtRange(times[a], times[b])}` });
  }
  // Frozen: frame i shows the same picture as frame i-1. A run of k such frames is k+1 identical frames.
  for (const [a, b] of runsOf(n, (i) => i > 0 && frames[i].d1 < QA.staticDiff)) {
    const first = a - 1;
    if (len(first, b) <= QA.staticSec + 1e-9) continue;
    if (kinds.slice(first, b + 1).every(Boolean)) continue; // a held black frame is reported as blank
    warnings.push({ check: 'static', start: times[first], end: times[b], message: `nothing moves ${fmtRange(times[first], times[b])} (${len(first, b).toFixed(2)} s)` });
  }
  // Flicker: the brightness of the whole frame or of one quarter jumps at frame i and comes straight back at i+1.
  // Steady motion, fades and hard cuts do not do that, and a quarter is large enough to average out small sparkles.
  const scores = frames.map((f, i) => (i > 0 && i < n - 1 ? qaFlickerScore(frames[i - 1], f, frames[i + 1]) : -Infinity));
  const flick = scores.flatMap((s, i) => (s > QA.flicker ? [i] : []));
  // The closest each check came to its limit, so a clean report still shows how much margin there was.
  const moving = frames.filter((f, i) => i > 0 && !kinds[i] && !kinds[i - 1]).map((f) => f.d1);
  const metrics = {
    maxWhiteShare: +Math.max(0, ...frames.map((f) => f.white)).toFixed(4),
    minChange: moving.length ? +Math.min(...moving).toFixed(3) : null,
    maxFlicker: n > 2 ? +Math.max(...scores).toFixed(3) : null,
  };
  // Loop seam: played on repeat, the last frame is followed by the first. That step should look like any other step:
  // not a jump (the end does not come back to the start) and not a repeat (the last frame equals the first, so the
  // same picture shows twice and the loop hitches).
  if (loop && n > 2 && frames.seam !== undefined) {
    // Compared with the steps on either side of the seam, not the whole video: a loop may ease in and out there.
    const near = (frames[1].d1 + frames[n - 1].d1) / 2;
    const seam = frames.seam, end = times[n - 1] + 1 / fps;
    metrics.loopSeam = +seam.toFixed(3);
    metrics.loopNearSteps = +near.toFixed(3);
    if (seam > Math.max(QA.loopRatio * near, QA.loopMin)) {
      warnings.push({ check: 'loop', start: times[n - 1], end: times[n - 1],
        message: `the loop jumps: going from the last frame back to the first changes ${(seam / Math.max(near, 1e-3)).toFixed(1)}x more than the frame steps around it (${seam.toFixed(2)} vs ${near.toFixed(2)}); make seek(${+end.toFixed(3)}) look like seek(${times[0]})` });
    } else if (near > QA.loopMoving && seam < QA.loopRepeat * near) {
      warnings.push({ check: 'loop', start: times[n - 1], end: times[n - 1],
        message: `the loop hitches: the last frame repeats the first, so it shows twice; the scene should come back to its start at ${+end.toFixed(3)} s, one frame after the last one rendered` });
    }
  }
  if (flick.length) {
    const shown = flick.slice(0, 8).map((i) => times[i].toFixed(2)).join(', ');
    warnings.push({ check: 'flicker', start: times[flick[0]], end: times[flick.at(-1)],
      message: `${flick.length} frame(s) jump in brightness and straight back, at ${shown}${flick.length > 8 ? ', ...' : ''} s` });
  }
  return { warnings, notes, metrics, checks: ['blank', 'blown-out', 'static', 'flicker', ...(loop ? ['loop'] : []), 'text', ...(alpha ? [] : ['contrast'])] };
}
