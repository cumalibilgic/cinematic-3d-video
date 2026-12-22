// Static file server for the scene folder (render and --serve).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

/** `preview` (from preview.mjs) answers its own addresses first and is told which files are served. */
export function startServer(root, port = 0, preview = null) {
  const types = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css',
    '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
    '.gif': 'image/gif', '.avif': 'image/avif', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
    '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
    '.obj': 'text/plain; charset=utf-8', '.mtl': 'text/plain; charset=utf-8', '.fbx': 'application/octet-stream',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.wasm': 'application/wasm',
    '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
    '.aac': 'audio/aac', '.flac': 'audio/flac',
    '.mp4': 'video/mp4', '.webm': 'video/webm',
    '.hdr': 'application/octet-stream', '.exr': 'application/octet-stream', '.ktx2': 'application/octet-stream',
  };
  const statOrNull = (p) => { try { return fs.statSync(p); } catch { return null; } };
  const base = path.resolve(root);
  const inside = base.endsWith(path.sep) ? base : base + path.sep; // a drive or file system root already ends in one
  // A file that exists but cannot be read (locked, no permission) fails only once it is opened, after the headers. Without
  // a listener that error would end the whole render, so the request is dropped and the page reports a failed load.
  const send = (stream, res) => stream.on('error', (e) => { console.error(`could not read ${stream.path}: ${e.code}`); res.destroy(); }).pipe(res);
  const server = http.createServer((req, res) => {
    try {
      let pathname;
      try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end('bad request'); }
      if (pathname.includes('\0')) { res.writeHead(400); return res.end('bad request'); }
      if (preview?.handle(req, res, pathname)) return;
      const file = path.resolve(path.join(base, pathname));
      if (file !== base && !file.startsWith(inside)) { res.writeHead(403); return res.end(); }
      let target = file;
      let st = statOrNull(target);
      if (st?.isDirectory()) { target = path.join(target, 'index.html'); st = statOrNull(target); }
      if (!st || st.isDirectory()) { res.writeHead(404); return res.end('not found'); }
      preview?.served(target);
      const size = st.size;
      const isHead = req.method === 'HEAD';
      const contentType = types[path.extname(target).toLowerCase()] || 'application/octet-stream';
      const range = req.headers.range;
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        if (!m || (!m[1] && !m[2]) || size === 0) {
          res.writeHead(416, { 'Content-Range': `bytes */${size}` });
          return res.end();
        }
        const start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]);
        const end = m[1] === '' ? size - 1 : (m[2] === '' ? size - 1 : Math.min(size - 1, Number(m[2])));
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
          res.writeHead(416, { 'Content-Range': `bytes */${size}` });
          return res.end();
        }
        res.writeHead(206, {
          'Content-Type': contentType,
          'Content-Length': end - start + 1,
          'Content-Range': `bytes ${start}-${end}/${size}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
        });
        if (isHead) return res.end();
        return send(fs.createReadStream(target, { start, end }), res);
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': size,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      });
      if (isHead) return res.end();
      send(fs.createReadStream(target), res);
    } catch { res.writeHead(500); res.end(); }
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}
