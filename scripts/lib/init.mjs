// --init: copies the starter scene, one of the looks (--look) or one of the examples (--example) into a new folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { die } from './util.mjs';

const STARTER = fileURLToPath(new URL('../../templates/starter', import.meta.url));
const EXAMPLES = fileURLToPath(new URL('../../examples', import.meta.url));

const LOOKS = fileURLToPath(new URL('../../templates/looks', import.meta.url));

const scenesIn = (dir) => { try { return fs.readdirSync(dir).filter((n) => fs.existsSync(path.join(dir, n, 'index.html'))).sort(); } catch { return []; } };
/** Names of the folders in examples/ that hold a scene. */
export const exampleNames = () => scenesIn(EXAMPLES);
/** Names of the ready-made looks in templates/looks/. */
export const lookNames = () => scenesIn(LOOKS);

/** The name given to --look or --example, or a stop with the names there are. */
function pick(option, name, names) {
  if (name === true || !names.includes(String(name))) die(`--${option} needs one of: ${names.join(', ')}${name === true ? '' : ` (got "${name}")`}`);
  return String(name);
}

/** An example's page as it must be in a folder of its own: the starter's files next to it, no notes about the repository. */
function exampleScene(name) {
  return fs.readFileSync(path.join(EXAMPLES, pick('example', name, exampleNames()), 'index.html'), 'utf8')
    .replace(/^\/\/ Rendered from the repository root so it can share[^\n]*\n\/\/ copy templates\/starter\/[^\n]*\n/m, '')
    .replace(/^\/\/ To use it elsewhere, copy templates\/starter\/[^\n]*\n\/\/ [^\n]*\n/m, '')
    .replace(/^\/\/ +node scripts\/render\.mjs examples\/[^\n]*\n/m, '')
    .replace(' Rendered from the repository root:', '')
    .replaceAll('../../templates/starter/', './');
}

/** What the commands for this example or look need: its --size, when it was made for another one, moments worth a look, and its sounds. */
export function sceneHints({ example, look }) {
  const dir = look === undefined ? path.join(EXAMPLES, example) : path.join(LOOKS, look);
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  // const DURATION = 7;  or the sum of  const SHOTS = [['beat', 2], ['logo', 3.5]];
  const shots = /const SHOTS = (.*)/.exec(html)?.[1].matchAll(/', ([\d.]+)\]/g) ?? [];
  const seconds = Number(/\bDURATION = ([\d.]+)/.exec(html)?.[1]) || [...shots].reduce((sum, [, s]) => sum + Number(s), 0) || 8;
  return { size: /render\.mjs examples\/[^\n]*(--size \S+)/.exec(html)?.[1] ?? '', stills: [0.2, 0.45, 0.7, 0.95].map((k) => +(k * seconds).toFixed(1)).join(','),
    sfx: fs.existsSync(path.join(dir, 'cues.json')) ? 'cues.json' : '' };
}

/** Copies templates/starter to dir (created if needed), with the page of an example or a look if one is named, and returns the path of its index.html. Never overwrites. */
export function initProject(dir, { example, look } = {}) {
  if (dir === undefined || dir === true || !String(dir).trim()) die('--init needs a folder name, e.g. --init my-video');
  if (example !== undefined && look !== undefined) die('--init takes --look or --example, not both');
  const to = path.resolve(String(dir)), page = example === undefined ? null : exampleScene(example);
  const lookDir = look === undefined ? null : path.join(LOOKS, pick('look', look, lookNames()));
  if (fs.existsSync(to)) {
    if (!fs.statSync(to).isDirectory()) die(`--init: ${to} is a file; pass the name of a new folder`);
    if (fs.readdirSync(to).length) die(`--init: ${to} is not empty, so nothing was copied; pass the name of a new folder`);
  }
  if (!fs.existsSync(path.join(STARTER, 'index.html'))) die(`--init: the starter scene is missing (${STARTER}); install the skill again`);
  if (!path.relative(STARTER, to).startsWith('..') && !path.isAbsolute(path.relative(STARTER, to))) die('--init: pick a folder outside templates/starter');
  fs.cpSync(STARTER, to, { recursive: true });
  if (page) {
    // The example's own pictures and captions come along; its preview for the README does not.
    fs.cpSync(path.join(EXAMPLES, example), to, { recursive: true, filter: (f) => path.basename(f) !== 'preview.webp' });
    fs.writeFileSync(path.join(to, 'index.html'), page);
  }
  if (lookDir) fs.cpSync(lookDir, to, { recursive: true });
  return path.join(to, 'index.html');
}

/** The commands to run next, as they can be pasted into the same terminal. */
export function nextSteps(scene, script = process.argv[1], { size = '', stills = '0,3,5.6,7.5', sfx = '' } = {}) {
  const short = (p) => { const rel = path.relative(process.cwd(), p); return rel.length < p.length ? rel : p; };
  // Windows paths are quoted too: without quotes Git Bash drops the backslashes.
  const quote = (p) => (/[^\w./:~-]/.test(p) ? `"${p}"` : p);
  const run = `node ${quote(short(script))} ${quote(short(scene))}${size && ` ${size}`}`, at = (f) => quote(short(path.join(path.dirname(scene), f)));
  return [`Created ${path.dirname(scene)} (edit index.html)`, '',
    'Live preview in a browser:', `  ${run} --serve`,
    'Look at a few frames:', `  ${run} --stills ${stills} --sheet --out ${at('stills')}`,
    'Render the video:', `  ${run} --out ${at('video.mp4')}${sfx && ` --sfx ${at(sfx)}`}`].join('\n');
}
