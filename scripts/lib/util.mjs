// Small helpers shared by the renderer's modules.
import fs from 'node:fs';
import path from 'node:path';

// Throw instead of exiting immediately so `finally` blocks can close Chrome,
// the DevTools socket, the local server, and any temporary render files.
export const die = (msg) => { throw new Error(msg); };
export const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms).unref())]);

/**
 * Moves a finished video to its name and returns the path it got. Windows refuses to replace a file that a player or an
 * editor has open, and a render can take an hour: then the video goes next to it (video.new.mp4) instead of being lost.
 */
export async function placeVideo(from, to, { tries = 5, waitMs = 200 } = {}) {
  let first = null;
  for (let i = 0; i < tries; i++) { // a virus scanner holds a file for a moment only
    if (i) await new Promise((r) => setTimeout(r, waitMs));
    try { fs.renameSync(from, to); return to; } catch (e) { first ??= e; }
  }
  const { dir, name, ext } = path.parse(to);
  for (let n = 1; n < 100; n++) {
    const other = path.join(dir, `${name}.new${n > 1 ? `-${n}` : ''}${ext}`);
    if (fs.existsSync(other)) continue; // an earlier rescue, maybe open as well
    try { fs.renameSync(from, other); return other; } catch { break; }
  }
  throw first;
}
/** The error for a video that placeVideo() had to give another name: whoever asked for `to` must not take the old file for the new one. */
export const placedElsewhere = (to, saved) => `could not replace ${to} (is it open in a player or an editor?). The new video is complete and was saved as ${saved}`;
