// --serve: a player around the scene in a normal browser tab (play, pause, scrub, step, safe area), which loads the
// scene again when one of its files is saved. It uses only the page contract, so it works with any scene.
import fs from 'node:fs';

const PAGE = new URL('./preview.html', import.meta.url);
export const PREVIEW_PATH = '/__preview';

/**
 * Answers the player's own addresses. `handle(req, res, pathname)` returns true when it did; `served(file)` is told
 * every file the scene loads, and those are the ones watched: a render that writes stills into the same folder does not
 * reload the page. Files are polled, because fs.watch differs between systems and editors save in different ways.
 */
export function createPreview({ sceneUrl, width, height, fps, pollMs = 300 }) {
  const files = new Map(); // file -> { stamp: last known state, pending: a new state seen once }
  const clients = new Set();
  const stamp = (file) => { try { const s = fs.statSync(file); return `${s.mtimeMs}:${s.size}`; } catch { return null; } };
  const poll = () => {
    let changed = false;
    for (const [file, f] of files) {
      const now = stamp(file);
      if (now === null || now === f.stamp) { f.pending = null; continue; } // null: an editor is replacing the file
      if (now === f.pending) { f.stamp = now; f.pending = null; changed = true; } else f.pending = now; // twice the same: saved completely
    }
    if (changed) for (const res of clients) res.write('data: reload\n\n');
  };
  let timer = null;
  const served = (file) => { if (!files.has(file)) files.set(file, { stamp: stamp(file), pending: null }); };
  const handle = (req, res, pathname) => {
    if (pathname === PREVIEW_PATH) {
      const config = JSON.stringify({ sceneUrl, width, height, fps }).replace(/</g, '\\u003c');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(fs.readFileSync(PAGE, 'utf8').replace('/*CONFIG*/null', () => config));
      return true;
    }
    if (pathname === `${PREVIEW_PATH}/changes`) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write(': connected\n\n');
      clients.add(res);
      timer ??= setInterval(poll, pollMs);
      res.on('close', () => { clients.delete(res); if (!clients.size) { clearInterval(timer); timer = null; } });
      return true;
    }
    return false;
  };
  return { handle, served };
}
