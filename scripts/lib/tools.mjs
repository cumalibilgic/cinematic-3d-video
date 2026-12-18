// Finds Chrome, ffmpeg, Blender and a font for drawtext; --doctor.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { die } from './util.mjs';

// The program spawn(name) runs: on Windows Node starts only .com and .exe files from PATH. A .cmd or .bat wrapper
// (from Scoop, Chocolatey or a script) cannot be started without a shell (Node 22+, CVE-2024-27980), so it is not
// one; shims=true finds those instead, for --doctor to explain why FFmpeg is missing.
export function which(name, { shims = false } = {}) {
  const extensions = process.platform !== 'win32' ? [''] : shims ? ['.cmd', '.bat'] : ['.com', '.exe'];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    const candidates = path.extname(name) ? [name] : extensions.map((ext) => name + ext);
    for (const candidate of candidates) {
      const p = path.join(dir, candidate);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

// How to install each tool, per system: the same commands as in the README.
const INSTALL = {
  win32: { node: 'winget install OpenJS.NodeJS.LTS', ffmpeg: 'winget install Gyan.FFmpeg', chrome: 'winget install Google.Chrome' },
  darwin: { node: 'brew install node', ffmpeg: 'brew install ffmpeg', chrome: 'brew install --cask google-chrome' },
};
const DOWNLOAD = { node: 'https://nodejs.org/en/download', ffmpeg: 'https://ffmpeg.org/download.html', chrome: 'https://www.google.com/chrome/' };
// Linux: only ffmpeg is the same package everywhere; distributions often ship an older Node.js, and Ubuntu's Chromium is a snap.
const LINUX_FFMPEG = [['apt-get', 'sudo apt-get install -y ffmpeg'], ['dnf', 'sudo dnf install -y ffmpeg-free'], ['pacman', 'sudo pacman -S ffmpeg']];

/** One sentence that says how to install a tool ('node', 'ffmpeg' or 'chrome') on this system. */
export function installHint(tool, { platform = process.platform, has = which } = {}) {
  const command = INSTALL[platform]?.[tool] ?? (platform === 'linux' && tool === 'ffmpeg' ? LINUX_FFMPEG.find(([manager]) => has(manager))?.[1] : undefined);
  if (!command) return `Install it from ${DOWNLOAD[tool]}, then open a new terminal.`;
  const brew = platform === 'darwin' && !has('brew') ? ' (needs Homebrew, https://brew.sh)' : '';
  return `Install it with: ${command}${brew}, then open a new terminal.`;
}

export function findChrome() {
  if (process.env.CHROME_PATH) {
    if (!fs.existsSync(process.env.CHROME_PATH)) {
      die(`CHROME_PATH does not exist: ${process.env.CHROME_PATH}`);
    }
    return process.env.CHROME_PATH;
  }
  const c = [];
  if (process.platform === 'win32') {
    const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
    for (const r of roots) {
      c.push(path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      c.push(path.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    }
  } else if (process.platform === 'darwin') {
    c.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
  } else {
    for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'microsoft-edge']) {
      const p = which(n); if (p) c.push(p);
    }
  }
  return c.find((p) => fs.existsSync(p)) || null;
}

// Blender is only needed for templates/blender. Its Windows installer and the macOS app do not put it on PATH, so look
// in the usual install places too: the newest "Blender Foundation\Blender X.Y" folder, or Blender.app.
function findBlender() {
  const onPath = which('blender');
  if (onPath) return { path: onPath, onPath: true };
  if (process.platform === 'win32') {
    const roots = [...new Set([process.env.PROGRAMFILES, process.env.PROGRAMW6432, process.env['PROGRAMFILES(X86)']].filter(Boolean))];
    const found = roots.flatMap((r) => {
      const base = path.join(r, 'Blender Foundation');
      let names = [];
      try { names = fs.readdirSync(base); } catch { return []; }
      return names.map((n) => ({ n, v: /^Blender (\d+)\.(\d+)$/.exec(n) }))
        .filter(({ n, v }) => v && fs.existsSync(path.join(base, n, 'blender.exe')))
        .map(({ n, v }) => ({ path: path.join(base, n, 'blender.exe'), version: `Blender ${v[1]}.${v[2]}`, major: +v[1], minor: +v[2] }));
    });
    found.sort((a, b) => b.major - a.major || b.minor - a.minor);
    if (found.length) return { ...found[0], onPath: false };
  } else if (process.platform === 'darwin') {
    const app = '/Applications/Blender.app/Contents/MacOS/Blender';
    if (fs.existsSync(app)) return { path: app, onPath: false };
  }
  return null;
}

export function runDoctor() {
  let failed = false, limited = false;
  // Optional parts only switch one feature off (named in the detail), so they warn instead of failing the check.
  const report = (label, ok, detail, { optional = false } = {}) => {
    console.log(`${ok ? 'OK' : optional ? 'MISSING (optional)' : 'MISSING'}  ${label}${detail ? ` — ${detail}` : ''}`);
    if (!ok && optional) limited = true;
    else if (!ok) failed = true;
  };

  const nodeMajor = Number(process.versions.node.split('.')[0]);
  report('Node.js 22+', Number.isFinite(nodeMajor) && nodeMajor >= 22, `v${process.versions.node}${nodeMajor >= 22 ? '' : `. ${installHint('node')}`}`);
  report('Built-in WebSocket', typeof globalThis.WebSocket === 'function',
    typeof globalThis.WebSocket === 'function' ? 'available' : 'upgrade Node.js to 22 or newer');

  const missing = (name, hint) => {
    const shim = which(name, { shims: true });
    return shim ? `only ${shim} was found, a wrapper script Node.js cannot start; put the folder with ${name}.exe on PATH ahead of it` : hint;
  };
  const ffmpegPath = which('ffmpeg');
  report('FFmpeg', Boolean(ffmpegPath), ffmpegPath || missing('ffmpeg', installHint('ffmpeg')));
  const ffprobePath = which('ffprobe');
  report('ffprobe', Boolean(ffprobePath), ffprobePath || missing('ffprobe', 'ships with FFmpeg; used to verify finished videos. Reinstall a full FFmpeg build'));
  if (ffmpegPath) {
    // Builds differ: distro and "essentials" builds can lack an encoder, and drawtext needs libfreetype.
    const list = (what) => {
      const r = spawnSync(ffmpegPath, ['-hide_banner', what], { encoding: 'utf8' });
      return r.status === 0 ? r.stdout || '' : '';
    };
    const encoders = list('-encoders'), filters = list('-filters');
    const has = (text, name) => new RegExp(`^\\s*\\S+\\s+${name.replace(/[-]/g, '\\$&')}\\s`, 'm').test(text);
    // Homebrew's "ffmpeg" has no drawtext; "ffmpeg-full" does, but Homebrew does not put it on PATH.
    const install = process.platform === 'darwin' ? 'run "brew install ffmpeg-full" and put "$(brew --prefix ffmpeg-full)/bin" first on PATH'
      : 'install a full FFmpeg build (e.g. gyan.dev "full" on Windows)';
    report('ffmpeg encoder libx264', has(encoders, 'libx264'), has(encoders, 'libx264') ? 'MP4 (H.264)' : `needed for every MP4 render; ${install}`);
    report('ffmpeg encoder libvpx-vp9', has(encoders, 'libvpx-vp9'), has(encoders, 'libvpx-vp9') ? 'WebM output (.webm, transparent with --alpha)' : `needed for .webm output; ${install}`, { optional: true });
    report('ffmpeg encoder prores_ks', has(encoders, 'prores_ks'), has(encoders, 'prores_ks') ? 'transparent MOV (--alpha)' : `needed for --alpha .mov; ${install}`, { optional: true });
    report('ffmpeg filter drawtext', has(filters, 'drawtext'), has(filters, 'drawtext') ? 'time labels on --sheet' : `--sheet works without it but has no time labels; ${install}`, { optional: true });
  }

  let chromePath = null;
  let chromeDetail = null;
  try {
    chromePath = findChrome();
    chromeDetail = chromePath || `${installHint('chrome')} If it is installed somewhere else, set CHROME_PATH`;
  } catch (err) {
    chromeDetail = err.message;
  }
  report('Chrome or Edge', Boolean(chromePath), chromeDetail);

  // Optional: only the Blender template needs it. On PATH, ask it for its version; elsewhere say how to call it.
  const blender = findBlender();
  if (!blender) {
    report('Blender', false, 'only needed for the Blender template (templates/blender); install it from blender.org', { optional: true });
  } else if (blender.onPath) {
    const r = spawnSync(blender.path, ['--version'], { encoding: 'utf8', timeout: 60000 });
    const version = r.status === 0 && /^Blender \d+\.\d+(\.\d+)?/m.exec(r.stdout || '');
    report('Blender', Boolean(version), version ? `${version[0]} (${blender.path})` : `${blender.path} did not start (blender --version failed); the Blender template needs a working Blender`, { optional: true });
  } else {
    const dir = path.dirname(blender.path);
    const add = process.platform === 'win32' ? `for one PowerShell session: $env:Path = "${dir};$env:Path"` : `export PATH="${dir}:$PATH"`;
    report('Blender', true, `${blender.version ? `${blender.version} ` : ''}at ${blender.path}, not on PATH: call it by that path, or put it on PATH (${add})`);
  }

  console.log(failed
    ? '\nToolchain is incomplete. Install what is marked MISSING, open a new terminal (and restart Claude Code, so it sees the new tools), then run --doctor again.'
    : `\nToolchain checks passed${limited ? ' (the optional features marked above are unavailable)' : ''}. Run the smoke-test render to verify WebGL and video encoding.`);
  return !failed;
}

// A font file for drawtext on Windows (forward slashes, drive colon escaped for the filter graph); null elsewhere,
// where fontconfig finds a default font.
export function sheetFont() {
  if (process.platform !== 'win32') return null;
  const dir = path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts');
  const file = ['segoeui.ttf', 'arial.ttf', 'tahoma.ttf', 'verdana.ttf'].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
  return file ? file.split(path.sep).join('/').replace(/:/g, '\\:') : null;
}
