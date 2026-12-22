// Starts and stops headless Chrome, the DevTools client, page sessions, and how many to run at once.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { withTimeout } from './util.mjs';
import { enableCache } from './cache.mjs';

const QUIET_CHROME_FLAGS = [
  '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-default-apps',
  '--disable-extensions', '--disable-domain-reliability', '--disable-client-side-phishing-detection',
  '--metrics-recording-only', '--no-pings',
  // Optimization-guide model downloads, Cast discovery and Translate are features, not switches. Chrome reads only the
  // last --disable-features, so every feature to turn off goes in this one list.
  '--disable-features=OptimizationHints,OptimizationGuideModelDownloading,OptimizationGuideOnDeviceModel,MediaRouter,Translate',
];

// How long Chrome may take to start. It normally needs a second or two; a busy CI machine has taken more than 20 s.
// C3V_CHROME_TIMEOUT_MS overrides it (the self-test sets 1 to force the failure).
const CHROME_START_MS = Number(process.env.C3V_CHROME_TIMEOUT_MS) || 60000;

/** Waits up to ms for a child process to exit. */
const waitExit = (proc, ms) => new Promise((resolve) => {
  if (proc.exitCode !== null || proc.signalCode !== null) return resolve();
  const onExit = () => { clearTimeout(t); resolve(); };
  const t = setTimeout(() => { proc.off('exit', onExit); resolve(); }, ms);
  t.unref();
  proc.once('exit', onExit);
});

const removeProfile = (dir) => {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* chrome may still hold files */ }
};

/** Ends a Chrome that cannot be asked to close, with its child processes. One left running would keep Node.js alive. */
async function killChrome({ proc, userDir }) {
  if (proc.pid && proc.exitCode === null && proc.signalCode === null) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore', timeout: 10000 });
    try { proc.kill('SIGKILL'); } catch { /* already exited */ }
    await waitExit(proc, 3000);
  }
  proc.stderr.destroy(); // a surviving grandchild can hold the pipe open
  removeProfile(userDir);
}

// `children` holds the process until the session is ready, so a cleanup in the meantime stops it too.
async function launchChrome(chromePath, { software, cpuCompositing, width, height, children }) {
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c3v-'));
  const args = [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${userDir}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--ignore-gpu-blocklist',
    // No traffic of Chrome's own: component and field-trial updates, Safe Browsing lists, sync, metrics, pings.
    // Without these a render contacted update servers (redirector.gvt1.com) about 20 times, although the scene and
    // Three.js are served locally; behind a strict proxy or offline those requests only add noise and delays. A few
    // requests on Windows (accounts.google.com, www.gstatic.com and the like) have no flag that stops them.
    ...QUIET_CHROME_FLAGS,
    `--window-size=${width},${height}`, 'about:blank',
  ];
  if (software) args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  // WebGL still runs on the GPU; only the page compositor moves to the CPU, so a screenshot is not read back from the
  // GPU. Measured on 2026-12-13: on a Windows laptop with AMD graphics a capture went from about 600 ms (at any size)
  // to 40-65 ms; on an NVIDIA machine renders got 1.5x (1080p) to 2x (4K) slower. So --compositing auto only turns it
  // on where screenshots are slow (see SLOW_CAPTURE).
  if (cpuCompositing) args.push('--disable-gpu-compositing');
  if (process.platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0) args.push('--no-sandbox');

  const proc = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  children.add(proc);
  const started = new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not start within ${CHROME_START_MS / 1000} s. Close other heavy programs and try again, or allow more time with C3V_CHROME_TIMEOUT_MS (milliseconds).`)), CHROME_START_MS);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Chrome exited early (code ${code})`)); });
    proc.on('error', (e) => { clearTimeout(timer); reject(e); });
  });
  try {
    return { proc, wsUrl: await started, userDir };
  } catch (e) {
    children.delete(proc);
    await killChrome({ proc, userDir });
    throw e;
  }
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.listeners = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id) {
        const p = this.pending.get(m.id);
        if (p) { this.pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
      } else this.listeners.forEach((l) => l(m));
    });
    ws.addEventListener('close', () => {
      for (const p of this.pending.values()) p.reject(new Error('DevTools connection closed'));
      this.pending.clear();
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', () => rej(new Error('Cannot connect to DevTools')), { once: true });
    });
    return new CDP(ws);
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify(msg)); });
  }
  on(fn) { this.listeners.push(fn); }
  close() { try { this.ws.close(); } catch { /* already closed */ } }
}

/**
 * A new Chrome with one page, ready for commands. A Chrome can start and then never answer (seen once on a macOS CI
 * runner: the render waited without a word until it was stopped), so it is replaced once and then reported.
 * `gl` in the result is the WebGL renderer's name, or null. `launch` and `answerMs` are there for the self-test.
 */
export async function openSession(chromePath, { software, cpuCompositing, width, height, children, launch = launchChrome, answerMs = CHROME_START_MS, ...page }) {
  for (let attempt = 1; ; attempt++) {
    const chrome = await launch(chromePath, { software, cpuCompositing, width, height, children });
    const silent = `Chrome started but did not answer within ${answerMs / 1000} s`;
    try {
      return await withTimeout(attachSession(chrome, { width, height, ...page }), answerMs, silent);
    } catch (e) {
      await killChrome(chrome);
      if (e.message !== silent) throw e;
      if (attempt === 2) throw new Error(`${silent}, twice. Close other heavy programs and try again, or allow more time with C3V_CHROME_TIMEOUT_MS (milliseconds).`);
      console.error(`${silent}; trying once more with a new one.`);
    } finally {
      children.delete(chrome.proc);
    }
  }
}

async function attachSession(chrome, { width, height, scale, verbose, alpha, cache, audio, probeGl }) {
  const cdp = await CDP.connect(chrome.wsUrl);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (method, params) => cdp.send(method, params, sessionId);
  await S('Page.enable');
  await S('Runtime.enable');
  await S('Log.enable');
  await S('Network.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  if (alpha) await S('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  if (audio) await S('Page.addScriptToEvaluateOnNewDocument', { source: `window.__audio = ${JSON.stringify(audio)};` });
  if (cache) await enableCache(cdp, S, sessionId, cache);
  const urls = new Map();
  const errors = [];
  const loading = new Set(); // requests without an answer yet
  let stopped = null; // the first error that ends a script: an uncaught exception, or a script that did not load
  const logErr = (tag, detail) => {
    console.error(`\n[${tag}] ${detail}`);
    errors.push(`${tag}: ${detail}`);
  };
  cdp.on((m) => {
    if (m.sessionId !== sessionId) return;
    // Failed script/module/asset loads (e.g. the CDN is unreachable) are the most common reason a scene never becomes ready.
    if (m.method === 'Network.requestWillBeSent') loading.add(m.params.requestId);
    else if (m.method === 'Network.loadingFinished' || m.method === 'Network.loadingFailed') loading.delete(m.params.requestId);
    const noScript = m.params?.type === 'Script' && ((m.method === 'Network.loadingFailed' && !m.params.canceled) || (m.method === 'Network.responseReceived' && m.params.response.status >= 400));
    if (noScript) stopped ??= `could not load the script ${m.params.response?.url || urls.get(m.params.requestId) || ''}`.trim();
    if (m.method === 'Network.requestWillBeSent') urls.set(m.params.requestId, m.params.request.url);
    // A cache miss for a request the page never sent is DevTools reading a stylesheet back from the cache (the CSS
    // domain does that when the font check enables it), not a load of the scene.
    else if (m.method === 'Network.loadingFailed' && m.params.errorText === 'net::ERR_CACHE_MISS' && !urls.has(m.params.requestId)) { /* ignore */ }
    else if (m.method === 'Network.loadingFailed' && !m.params.canceled) logErr('load failed', `${urls.get(m.params.requestId) || ''} (${m.params.errorText})`);
    else if (m.method === 'Network.responseReceived' && m.params.response.status >= 400 && !m.params.response.url.endsWith('/favicon.ico')) logErr('load failed', `${m.params.response.url} (HTTP ${m.params.response.status})`);
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !(m.params.entry.url || '').endsWith('/favicon.ico')) logErr('page log', `${m.params.entry.text} ${m.params.entry.url || ''}`.trim());
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      logErr('page error', d.exception?.description || d.text);
      stopped ??= String(d.exception?.description || d.text).split('\n')[0];
    } else if (m.method === 'Runtime.consoleAPICalled') {
      const text = m.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
      if (m.params.type === 'error') logErr('page console.error', text);
      else if (m.params.type === 'warning' && verbose) console.error('[page warn]', text);
      else if (verbose) console.error('[page]', text);
    }
  });
  const close = async () => {
    // Ask the browser to shut down cleanly first so child processes (GPU, renderer, Crashpad) release locks on Windows.
    try { await withTimeout(cdp.send('Browser.close'), 1500, 'Browser.close timeout'); } catch { /* fall back to kill */ }
    cdp.close();
    await waitExit(chrome.proc, 1000);
    // Also when Chrome has closed: a process it started can live on and hold its error output open, and that alone would
    // keep this command running after its last message.
    await killChrome(chrome);
  };
  const gl = probeGl ? await evaluate(S, GL_PROBE) : null; // the first call that needs the GPU process
  // Why the scene cannot become ready any more, or null: a script ended with an error and nothing is loading.
  const brokenBy = () => (stopped && !loading.size ? stopped : null);
  return { S, close, errors, gl, brokenBy };
}

export async function evaluate(S, expression) {
  const r = await S('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('Page error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}

/**
 * A screenshot as a Buffer. Chrome sometimes refuses a single one ("Unable to capture screenshot", seen on a macOS CI
 * runner in the middle of a render) and takes the next, so it is asked again before a whole render is given up.
 */
export async function capture(S, params, timeoutMessage, { tries = 3, waitMs = 250 } = {}) {
  for (let i = 1; ; i++) {
    try {
      return Buffer.from((await withTimeout(S('Page.captureScreenshot', params), 60000, timeoutMessage)).data, 'base64');
    } catch (e) {
      if (i >= tries || !/unable to capture/i.test(e.message)) throw e;
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

const GL_PROBE = `(() => {
  const c = document.createElement('canvas');
  const g = c.getContext('webgl2') || c.getContext('webgl');
  if (!g) return null;
  const e = g.getExtension('WEBGL_debug_renderer_info');
  return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
})()`;

/**
 * Draws and captures one frame that is thrown away. The first screenshot of a new Chrome can come before the page's
 * canvas is on screen and then shows only the background (seen once on a slow macOS runner). Waits up to 5 s for the
 * first animation frame, as shaders may still be compiling.
 */
export async function warmUp(S, t) {
  await withTimeout(evaluate(S, `(async () => { window.seek(${t}); await Promise.race([new Promise(r => requestAnimationFrame(() => r())), new Promise(r => setTimeout(r, 5000))]); })()`),
    60000, `window.seek(${t}) did not return within 60 s (is the scene stuck in an endless loop?)`);
  await withTimeout(S('Page.captureScreenshot', { format: 'jpeg', quality: 92 }), 60000, 'Chrome did not return a first screenshot within 60 s');
}

// --compositing auto: Chrome is restarted with CPU compositing when the mean of `samples` test screenshots is `ms` or
// more. Where the screenshot was not the bottleneck a capture took 20-65 ms; on the AMD laptop where it was, captures
// alternated between about 50-200 ms and 550-970 ms (mean about 450 ms, about 600 ms over a whole render), so the
// mean is used, not the median. C3V_SLOW_CAPTURE_MS overrides the limit (the self-test sets 0 to force the restart).
export const SLOW_CAPTURE = {
  samples: 8,
  ms: process.env.C3V_SLOW_CAPTURE_MS !== undefined ? Number(process.env.C3V_SLOW_CAPTURE_MS) : 250,
};

// Mean time of a few screenshots, each of a newly drawn frame (seek, one animation frame, capture), in ms.
export async function captureSpeed(S, t0) {
  const ms = [];
  for (let k = 0; k < SLOW_CAPTURE.samples; k++) {
    await evaluate(S, `(async () => { window.seek(${t0 + k * 0.05}); await Promise.race([new Promise(r => requestAnimationFrame(() => r())), new Promise(r => setTimeout(r, 500))]); })()`);
    const start = performance.now();
    await withTimeout(S('Page.captureScreenshot', { format: 'jpeg', quality: 92 }), 60000, 'Chrome did not return a test screenshot within 60 s');
    ms.push(performance.now() - start);
    // Three quick ones in a row: not a slow machine, so stop here and keep the check short on fast ones.
    if (ms.length === 3 && Math.max(...ms) < SLOW_CAPTURE.ms / 2) break;
  }
  return ms.reduce((a, b) => a + b, 0) / ms.length;
}

// Measured on the starter at 1080p: with 28 logical CPUs 4 workers were fastest, on GPU and on software WebGL (2.1x
// and 1.7x faster than one), and 6-16 were slower again; with 8 CPUs 2 and 4 were equal; with 4 CPUs 2 was fastest
// and 4 slower than one. A worker needs about 30 captured frames to pay back its start-up, and Chrome took about 1 GB
// per worker at 1080p and 2.2 GB with --scale 2.
const AUTO_WORKERS = { max: 4, cpusPerWorker: 2, capturesPerWorker: 30, baseGB: 0.6, gbPer1080p: 0.45 };
export function autoWorkers({ captures, width, height, scale }) {
  const cpus = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  const freeGB = os.freemem() / 2 ** 30;
  const perWorkerGB = AUTO_WORKERS.baseGB + AUTO_WORKERS.gbPer1080p * (width * height * scale * scale) / (1920 * 1080);
  const n = Math.max(1, Math.min(AUTO_WORKERS.max,
    Math.floor(cpus / AUTO_WORKERS.cpusPerWorker),
    Math.floor(captures / AUTO_WORKERS.capturesPerWorker),
    Math.floor(freeGB / perWorkerGB)));
  return { n, why: `${cpus} CPUs, ${captures} frames to capture, ${freeGB.toFixed(1)} GB free memory` };
}
