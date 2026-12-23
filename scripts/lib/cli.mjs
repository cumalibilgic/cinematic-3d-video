// Command line: known options, parsing, numbers, sizes and still names.
import { die } from './util.mjs';

const KNOWN_FLAGS = new Set([
  'doctor', 'help', 'version', 'list-sounds', 'init', 'example', 'look', 'hello', 'from-frames', 'root', 'serve', 'port', 'size', 'width', 'height', 'fps', 'scale',
  'stills', 'sheet', 'check', 'alpha', 'out', 'png', 'blur', 'shutter', 'workers',
  'timeout', 'crf', 'preset', 'start', 'end', 'duration', 'gl', 'audio', 'query',
  'no-cache', 'cache-dir', 'verbose', 'allow-errors', 'qa', 'qa-strict', 'qa-white', 'qa-allow', 'qa-loop',
  'audio-fade', 'audio-start', 'poster', 'gif', 'share', 'compositing', 'sfx', 'loudnorm',
]);
// Switches that never take a value: `--check scene.html` must not read the scene path as the value of --check.
const BOOLEAN_FLAGS = new Set(['doctor', 'help', 'version', 'list-sounds', 'serve', 'sheet', 'check', 'alpha', 'png', 'verbose', 'no-cache', 'allow-errors', 'qa', 'qa-strict', 'qa-loop', 'gif']);

export function closestFlag(name) {
  if (!name) return null;
  const maxDist = name.length <= 2 ? 1 : Math.min(3, Math.floor(name.length / 2));
  let best = null, bestDist = maxDist + 1;
  for (const flag of KNOWN_FLAGS) {
    const dp = Array.from({ length: name.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= flag.length; j++) dp[0][j] = j;
    for (let i = 1; i <= name.length; i++) {
      for (let j = 1; j <= flag.length; j++) {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (name[i - 1] === flag[j - 1] ? 0 : 1)
        );
      }
    }
    if (dp[name.length][flag.length] < bestDist) {
      bestDist = dp[name.length][flag.length];
      best = flag;
    }
  }
  return best;
}

export function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--') && a.length > 2) {
      const eq = a.indexOf('=');
      if (eq !== -1) {
        o[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const next = argv[i + 1];
        if (BOOLEAN_FLAGS.has(a.slice(2)) || next === undefined || next.startsWith('--')) o[a.slice(2)] = true;
        else { o[a.slice(2)] = next; i++; }
      }
    } else if (a === '-h') o.help = true;
    else if (/^-[a-z]/i.test(a)) die(`Unknown option ${a}: options start with two dashes. Run --help for options.`);
    else o._.push(a);
  }
  for (const key of Object.keys(o)) {
    if (key === '_') continue;
    if (!KNOWN_FLAGS.has(key)) {
      const hint = closestFlag(key);
      die(`Unknown option --${key}${hint ? ` (did you mean --${hint}?)` : ''}. Run --help for options.`);
    }
  }
  return o;
}

export function parseNumberOpt(val, fallback, flag, { min = -Infinity, max = Infinity, integer = false, exclusiveMin = false } = {}) {
  if (val === undefined) return fallback;
  if (val === true || String(val).trim() === '') die(`${flag} requires a numeric value`);
  const n = Number(val);
  if (!Number.isFinite(n)) die(`${flag} must be a finite number (got "${val}")`);
  if (integer && !Number.isInteger(n)) die(`${flag} must be an integer (got "${val}")`);
  if (exclusiveMin ? n <= min : n < min) die(`${flag} must be ${exclusiveMin ? 'greater than' : 'at least'} ${min} (got ${n})`);
  if (n > max) die(`${flag} must be at most ${max} (got ${n})`);
  return n;
}

const SIZE_PRESETS = {
  '720p': [1280, 720],
  '1080p': [1920, 1080],
  '1440p': [2560, 1440],
  '4k': [3840, 2160],
  vertical: [1080, 1920],
  reels: [1080, 1920],
  shorts: [1080, 1920],
  story: [1080, 1920],
  tiktok: [1080, 1920],
  portrait: [1080, 1350], // 4:5, the tallest a feed post shows
  square: [1080, 1080],
  ultrawide: [2560, 1080],
};

export function parseSizeOpt(val) {
  if (val === undefined) return [1920, 1080];
  if (val === true || String(val).trim() === '') {
    die(`--size requires a preset (${Object.keys(SIZE_PRESETS).join(', ')}) or WxH (e.g. 1280x720)`);
  }
  const key = String(val).trim().toLowerCase();
  if (Object.hasOwn(SIZE_PRESETS, key)) return SIZE_PRESETS[key];
  const m = /^(\d+)x(\d+)$/.exec(key);
  if (m) {
    const w = Number(m[1]), h = Number(m[2]);
    if (w < 2 || h < 2) die(`--size dimensions must be at least 2 (got "${val}")`);
    return [w, h];
  }
  die(`--size must be one of ${Object.keys(SIZE_PRESETS).join(', ')} or WxH (got "${val}")`);
}

// File name part for a still at t seconds: 000.50 as before, with more decimals only when two decimals would round
// (0.125 -> 000.125), so different times never share a file.
export function stillName(t) {
  let d = 2;
  while (d < 6 && Number(t.toFixed(d)) !== t) d++;
  return t.toFixed(d).padStart(d + 4, '0');
}
