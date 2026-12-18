// --hello "NAME": a ready-made five-second video with the name in it, so the first video takes one command.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { die } from './util.mjs';

const TEMPLATES = fileURLToPath(new URL('../../templates', import.meta.url));
const MAX_LENGTH = 40; // longer texts are too small to read

/** The options of a normal render of templates/hello with this name. Options the user gave (--size, --out, ...) stay. */
export function helloOptions(o) {
  if (o._.length) die(`--hello takes one text (got "${o._[0]}" as well); put a name with spaces in quotes, e.g. --hello "Ada Lovelace"`);
  const taken = ['init', 'root', 'query', 'from-frames', 'serve', 'alpha'].filter((k) => o[k] !== undefined);
  if (taken.length) die(`--${taken[0]} cannot be used with --hello, which has its own scene; start a scene of your own with --init my-video`);
  const name = o.hello === true ? '' : String(o.hello).trim();
  if (!name) die('--hello needs the name to show, e.g. --hello "Ada"');
  if (name.length > MAX_LENGTH) die(`--hello: the text has ${name.length} characters; at most ${MAX_LENGTH} fit`);
  const video = o.stills === undefined && !o.check;
  const silent = !video || /\.png$/i.test(String(o.out)); // stills and PNG sequences have no sound track
  return {
    ...o,
    _: [path.join(TEMPLATES, 'hello', 'index.html')],
    root: TEMPLATES, // the scene uses the starter's lib, fonts and Three.js next to it
    query: `name=${encodeURIComponent(name)}`,
    ...(video && (o.out === undefined || o.out === true) ? { out: 'hello.mp4' } : {}),
    ...(o.sfx === undefined && !silent ? { sfx: path.join(TEMPLATES, 'hello', 'cues.json') } : {}),
  };
}

/** What to say after the video is written. */
export const helloDone = (out) => `\nYour video: ${path.resolve(out)}\nNow ask Claude for one of your own, for example: "Make an 8-second logo reveal for my studio NOVA."`;
