// Built-in sounds for --sfx, made from sine waves and noise: no files to find and no licence to check.
const RATE = 48000, TAU = 2 * Math.PI;

/** Seeded noise in -1..1, so a sound is the same on every run. */
const noise = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
};
/** Band-pass filter whose centre frequency may move: call it once per sample. */
const band = (q) => {
  let low = 0, mid = 0;
  return (x, hz) => {
    const f = 2 * Math.sin(Math.PI * Math.min(hz, RATE / 7) / RATE);
    low += f * mid;
    mid += f * (x - low - mid / q);
    return mid;
  };
};
const sweep = (a, b, p) => a * (b / a) ** p; // a to b in equal musical steps

// Each: default length in seconds, loudest sample (0..1), and make(dur), which returns a function of time t that is
// called for every sample in order.
const SOUNDS = {
  whoosh: { dur: 0.8, peak: 0.5, make: (d) => { const n = noise(1), f = band(1.2); return (t) => { const p = t / d; return f(n(), p < 0.5 ? sweep(250, 2600, 2 * p) : sweep(2600, 400, 2 * p - 1)) * Math.sin(Math.PI * p) ** 2; }; } },
  riser: { dur: 2, peak: 0.45, make: (d) => { const n = noise(2), f = band(3); let ph = 0; return (t) => { const p = t / d; ph += sweep(90, 360, p) / RATE; return (f(n(), sweep(300, 5000, p)) + 0.35 * Math.sin(TAU * ph)) * p * p; }; } },
  hit: { dur: 1.4, peak: 0.8, make: () => { const n = noise(3), f = band(0.8); let ph = 0; return (t) => { ph += (42 + 110 * Math.exp(-t * 22)) / RATE; return Math.sin(TAU * ph) * Math.exp(-t * 3.6) + 0.7 * f(n(), 1400) * Math.exp(-t * 38); }; } },
  click: { dur: 0.06, peak: 0.35, make: () => { const n = noise(4); return (t) => (0.5 * n() + Math.sin(TAU * 2100 * t)) * Math.exp(-t * 130); } },
  pop: { dur: 0.16, peak: 0.4, make: () => { let ph = 0; return (t) => { ph += (320 + 620 * Math.min(1, t / 0.06)) / RATE; return Math.sin(TAU * ph) * Math.exp(-t * 26); }; } },
  ping: { dur: 0.45, peak: 0.38, make: () => (t) => (Math.sin(TAU * 1046.5 * t) + 0.35 * Math.sin(TAU * 2093 * t) * Math.exp(-t * 6)) * Math.exp(-t * 9) },
  boom: { dur: 2.2, peak: 0.8, make: () => { const n = noise(6), f = band(0.7); let ph = 0; return (t) => { ph += (32 + 65 * Math.exp(-t * 9)) / RATE; return Math.sin(TAU * ph) * Math.exp(-t * 2.1) + 0.45 * f(n(), 260) * Math.exp(-t * 14); }; } },
  glitch: { dur: 0.28, peak: 0.45, make: () => { const n = noise(7), f = band(2.2); return (t) => { const gate = ((Math.floor(t * 55) * 37) % 5) < 3 ? 1 : 0.08; const hz = 420 + ((Math.floor(t * 32) * 197) % 1800); return gate * (0.65 * f(n(), hz) + 0.35 * Math.sign(Math.sin(TAU * hz * 0.25 * t))); }; } },
  chime: { dur: 2.4, peak: 0.35, make: () => (t) => [[880, 1, 2], [1318.5, 0.6, 2.6], [1760, 0.35, 3.6], [2637, 0.2, 5]].reduce((s, [hz, a, fall]) => s + a * Math.sin(TAU * hz * t) * Math.exp(-t * fall), 0) },
  // A quiet bed under a whole video: give it the video's length as "dur".
  drone: { dur: 10, peak: 0.25, make: () => { const n = noise(5), f = band(0.7); return (t) => [[55, 1], [82.41, 0.7], [110, 0.5], [110.4, 0.5], [164.81, 0.25]].reduce((s, [hz, a], i) => s + a * Math.sin(TAU * hz * t) * (0.75 + 0.25 * Math.sin(TAU * t * (0.07 + 0.03 * i) + i)), 0) + 0.25 * f(n(), 500); } },
};
export const SOUND_NAMES = Object.keys(SOUNDS);
export const SOUND_LIST = SOUND_NAMES.map((name) => ({ name, dur: SOUNDS[name].dur }));

/** A built-in sound as a mono 16-bit WAV file (a Buffer). */
export function makeSound(name, dur) {
  if (!Object.hasOwn(SOUNDS, name)) throw new Error(`no built-in sound "${name}" (there are: ${SOUND_NAMES.join(', ')})`);
  const entry = SOUNDS[name];
  const length = dur === undefined ? entry.dur : dur;
  if (typeof length !== 'number' || !Number.isFinite(length) || length < 0.02 || length > 600) {
    throw new Error(`sound "${name}" duration must be a number of seconds, 0.02 to 600 (got ${dur})`);
  }
  const { peak, make } = entry, n = Math.max(1, Math.round(length * RATE)), at = make(length), x = new Float64Array(n);
  // Soft edges, so nothing starts or ends with a click; the drone comes and goes slowly.
  const fadeIn = name === 'drone' ? Math.min(1.5, length / 3) : 0.002, fadeOut = name === 'drone' ? Math.min(2, length / 3) : Math.min(0.03, length / 3);
  let most = 1e-9;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    x[i] = at(t) * Math.min(1, t / fadeIn, (length - t) / fadeOut);
    most = Math.max(most, Math.abs(x[i]));
  }
  const wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0, 'latin1'); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8, 'latin1');
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'latin1'); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round((x[i] / most) * peak * 32767), 44 + i * 2);
  return wav;
}
