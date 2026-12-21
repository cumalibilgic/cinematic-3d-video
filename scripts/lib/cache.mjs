// Disk cache for remote files (CDN scripts, fonts, models).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Everything the page loads from another origin (Three.js on a CDN, fonts, models) is stored on disk the
// first time and served from there afterwards, so a scene keeps rendering offline and loads faster.
export function readCacheEntry(key) {
  const jsonFile = key + '.json', binFile = key + '.bin';
  if (!fs.existsSync(jsonFile) || !fs.existsSync(binFile)) return null;
  try {
    const meta = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
    if (!meta || !Array.isArray(meta.headers)) throw new Error('invalid cache metadata');
    const body = fs.readFileSync(binFile).toString('base64');
    return { meta, body };
  } catch {
    try { fs.rmSync(jsonFile, { force: true }); } catch { /* ignore */ }
    try { fs.rmSync(binFile, { force: true }); } catch { /* ignore */ }
    return null;
  }
}

export function writeCacheEntry(key, body, meta) {
  const stamp = `${process.pid}.${crypto.randomUUID()}`;
  const tmpBin = `${key}.${stamp}.bin.tmp`;
  const tmpJson = `${key}.${stamp}.json.tmp`;
  try {
    fs.writeFileSync(tmpBin, body);
    fs.writeFileSync(tmpJson, JSON.stringify(meta));
    // Commit .bin before .json so readers never see metadata pointing at a missing or partial body.
    fs.renameSync(tmpBin, key + '.bin');
    fs.renameSync(tmpJson, key + '.json');
  } catch (err) {
    if (!(fs.existsSync(key + '.json') && fs.existsSync(key + '.bin'))) throw err;
  } finally {
    fs.rmSync(tmpBin, { force: true });
    fs.rmSync(tmpJson, { force: true });
  }
}

/** The server says its answer changes (live data, an API, a dev server): a kept copy would be wrong in the next render. */
const changes = (headers) => (headers || []).some((h) => h.name.toLowerCase() === 'cache-control' && /\b(no-store|no-cache|max-age=0)\b/i.test(h.value));

export async function enableCache(cdp, S, sessionId, { dir, origin }) {
  fs.mkdirSync(dir, { recursive: true });
  const drop = new Set(['content-encoding', 'content-length', 'transfer-encoding', 'connection']);
  await S('Fetch.enable', { patterns: [{ urlPattern: 'http*', requestStage: 'Request' }, { urlPattern: 'http*', requestStage: 'Response' }] });
  cdp.on(async (m) => {
    if (m.sessionId !== sessionId || m.method !== 'Fetch.requestPaused') return;
    const { requestId, request, responseStatusCode, responseHeaders } = m.params;
    const proceed = () => (responseStatusCode === undefined
      ? S('Fetch.continueRequest', { requestId })
      : S('Fetch.continueResponse', { requestId }).catch(() => S('Fetch.continueRequest', { requestId })));
    try {
      const remote = request.method === 'GET' && /^https?:/.test(request.url) && !request.url.startsWith(origin);
      if (!remote) return await proceed();
      const key = path.join(dir, crypto.createHash('sha1').update(request.url).digest('hex'));
      if (responseStatusCode === undefined) {
        const entry = readCacheEntry(key);
        if (entry) {
          return await S('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: entry.meta.headers, body: entry.body });
        }
        return await proceed();
      }
      if (responseStatusCode === 200 && !changes(responseHeaders) && (!fs.existsSync(key + '.json') || !fs.existsSync(key + '.bin'))) {
        const r = await S('Fetch.getResponseBody', { requestId });
        const body = Buffer.from(r.body, r.base64Encoded ? 'base64' : 'utf8');
        const headers = (responseHeaders || []).filter((h) => !drop.has(h.name.toLowerCase()));
        if (!headers.some((h) => h.name.toLowerCase() === 'access-control-allow-origin')) headers.push({ name: 'Access-Control-Allow-Origin', value: '*' });
        writeCacheEntry(key, body, { url: request.url, headers });
      }
      await proceed();
    } catch { try { await proceed(); } catch { /* request already finished */ } }
  });
}
