// Captions (subtitles) drawn into the video: most social videos are watched without sound. No dependencies.
//   const captions = installCaptions(parseCaptions(await (await fetch('./captions.srt')).text()), { words: true });
//   function update(t) { ...; captions.update(t); }
// The text is HTML, so `render.mjs --qa` checks that it is inside the safe area and readable.

/** "00:01:02,500", "01:02.5" or "62.5" in seconds; NaN when it is no time. */
const seconds = (s) => (/^(?:\d+:){0,2}\d+(?:[.,]\d+)?$/.test(s) ? s.replace(',', '.').split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : NaN);

/**
 * Reads SRT or WebVTT text: [{ start, end, text }] in seconds, in order. Formatting tags are dropped, line breaks kept.
 * A cue that cannot be read stops with its text, instead of being missing from the video without a word.
 */
export function parseCaptions(source) {
  const cues = [];
  for (const block of String(source).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) {
      if (/^\d*$/.test(lines.join('')) || /^(WEBVTT|NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
      throw new Error(`parseCaptions: no time line ("00:00:01,000 --> 00:00:03,000") in: ${lines.join(' / ').slice(0, 80)}`);
    }
    const [from, to] = lines[at].split('-->').map((s) => seconds(s.trim().split(/\s+/)[0]));
    if (!(to > from)) throw new Error(`parseCaptions: cannot use the times in: ${lines[at]}`);
    const text = lines.slice(at + 1).join('\n').replace(/<\/?[a-z\d][^>]*>|\{\\[^}]*\}/gi, '').trim();
    if (text) cues.push({ start: from, end: to, text });
  }
  return cues.sort((a, b) => a.start - b.start);
}

/**
 * The caption at time t: { index, text, words, active }, or null between captions. Where two overlap, the later one shows.
 * `active` is the number of the word being said: longer words get more of the caption's time.
 */
export function captionAt(cues, t) {
  let index = -1;
  for (let i = 0; i < cues.length && cues[i].start <= t; i++) if (t < cues[i].end) index = i;
  if (index < 0) return null;
  const { start, end, text } = cues[index], words = text.split(/\s+/), weight = words.map((w) => w.length + 2);
  let left = ((t - start) / (end - start)) * weight.reduce((a, b) => a + b, 0), active = 0;
  while (active < words.length - 1 && left >= weight[active]) left -= weight[active++];
  return { index, text, words, active };
}

/**
 * Adds the caption box to the page and returns { element, update(t) }.
 *   words  highlight the word being said, as in short social clips   accent  its colour
 *   size   font size in vmin   bottom  distance from the lower edge in vh (default: above the safe area of phone apps)
 * Style `element` with CSS for anything else.
 */
export function installCaptions(cues, { words = false, accent = '#ffd24a', size = 4.6, bottom = innerHeight > innerWidth ? 20 : 9 } = {}) {
  const element = document.createElement('div'), box = document.createElement('span');
  element.style.cssText = `position:absolute;left:8vw;right:8vw;bottom:${bottom}vh;text-align:center;pointer-events:none;z-index:10`;
  box.style.cssText = `display:inline-block;max-width:100%;padding:.35em .7em;border-radius:.35em;background:rgba(8,9,14,.82);color:#fff;font:700 ${size}vmin/1.3 Inter,sans-serif;white-space:pre-line;overflow-wrap:break-word`;
  element.append(box);
  document.body.append(element);
  let drawn = -1;
  const update = (t) => {
    const now = captionAt(cues, t);
    element.style.display = now ? 'block' : 'none';
    if (!now) return;
    if (now.index !== drawn) {
      drawn = now.index;
      // Pieces of text and white space in turn, so line breaks stay; textContent, so a "<" in a caption is only a sign.
      box.replaceChildren(...now.text.split(/(\s+)/).map((part, i) => (i % 2 ? part : Object.assign(document.createElement('span'), { textContent: part }))));
    }
    if (words) [...box.children].forEach((el, i) => { el.style.color = i === now.active ? accent : ''; });
  };
  return { element, update };
}
