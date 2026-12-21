// --qa: --qa-allow, the .qa.json file and the printed lines.
import fs from 'node:fs';
import path from 'node:path';
import { die } from './util.mjs';
import { QA } from './qa-limits.mjs';

// --qa-allow "static@6-8,flicker" -> [{ check, start, end }] (no range: the whole video).
export const QA_CHECKS = ['blank', 'blown-out', 'static', 'flicker', 'loop', 'text', 'contrast'];
export function parseQaAllow(value) {
  if (value === undefined) return [];
  if (value === true || !String(value).trim()) die('--qa-allow needs a list, e.g. --qa-allow static@6-8,flicker');
  return String(value).split(',').map((s) => s.trim()).filter(Boolean).map((item) => {
    const m = /^([a-z-]+)(?:@(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?))?$/.exec(item);
    if (!m) die(`--qa-allow: cannot read "${item}" (use check or check@start-end in seconds, e.g. static@6-8)`);
    if (!QA_CHECKS.includes(m[1])) die(`--qa-allow: unknown check "${m[1]}" (one of: ${QA_CHECKS.join(', ')})`);
    if (m[2] === undefined) return { check: m[1] };
    const start = Number(m[2]), end = Number(m[3]);
    if (end <= start) die(`--qa-allow: in "${item}" the end must be after the start`);
    return { check: m[1], start, end };
  });
}

export function qaReport({ file, out, kind, width, height, fps, duration, picture, textWarnings, white, ms, allow = [] }) {
  const all = [...picture.warnings, ...textWarnings].sort((a, b) => a.start - b.start);
  // Warnings the user said are intended (--qa-allow) become notes, when they lie wholly inside the allowed range.
  const tol = fps ? 1 / fps : 0.005;
  const allowed = (w) => allow.some((a) => a.check === w.check && (a.start === undefined || (w.start >= a.start - tol && w.end <= a.end + tol)));
  const warnings = all.filter((w) => !allowed(w));
  const allowedWarnings = all.filter(allowed);
  const notes = [...picture.notes, ...allowedWarnings.map((w) => ({ ...w, allowed: true, message: `${w.message} (allowed by --qa-allow)` }))]
    .sort((a, b) => a.start - b.start);
  const report = {
    file: path.resolve(out), kind, width, height, ...(kind === 'video' ? { fps } : {}), ...(Number.isFinite(duration) ? { duration } : {}),
    ok: warnings.length === 0, warnings, notes, ...(picture.metrics ? { metrics: picture.metrics } : {}),
    ...(allow.length ? { allow } : {}), checks: picture.checks, safeArea: height > width ? 'top 10%, bottom 15%, sides 5%' : '5% on every side',
    thresholds: { ...QA, white: +(white / 255).toFixed(3) }, ms,
  };
  fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
  const allowedNote = allowedWarnings.length ? `, ${allowedWarnings.length} allowed` : '';
  const lines = [`QA  ${warnings.length ? `${warnings.length} warning(s)` : 'no warnings'}${allowedNote}  (${file})`];
  for (const w of warnings) lines.push(`QA  WARN  ${w.check.padEnd(9)} ${w.message}`);
  const clean = picture.checks.filter((c) => !warnings.some((w) => w.check === c));
  if (clean.length) lines.push(`QA  OK    ${clean.join(', ')}`);
  for (const nt of notes) lines.push(`QA  NOTE  ${nt.check.padEnd(9)} ${nt.message}`);
  console.log(lines.join('\n'));
  return report;
}
