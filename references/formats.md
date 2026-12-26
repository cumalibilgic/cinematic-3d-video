# Several scenes, audio, other formats

- **Several shots:** keep them in one scene and cut with `shotAt()`, see "Several shots: cuts" in `references/cinematography.md`.
- **Separate scene files** (different worlds that share nothing): render each scene to its own MP4 with identical size, fps and encoder settings, then join
  without re-encoding: write a `list.txt` with `file 'a.mp4'` lines and run
  `ffmpeg -f concat -safe 0 -i list.txt -c copy out.mp4`. Put crossfades inside a scene's own timeline (the last second
  of one scene and first second of the next both fade through black/colour) rather than blending finished files,
  which would encode everything twice.
- **Audio:** `--audio track.mp3` muxes it in and trims a longer track to the video (aligned with `--start` too); a
  shorter track just ends early. To change only the sound later (`apad` pads a short track with silence, so
  `-shortest` never cuts the video):
  `ffmpeg -i video.mp4 -i new.mp3 -map 0:v -map 1:a -c:v copy -af apad -shortest out.mp4`.
  `--audio-start 30` starts the track at its 30th second (the drop or the chorus), and `audio(t)` follows it.
  Add `--audio-fade 1.5` so music that runs past the video fades out over its last 1.5 s instead of stopping dead.
- **Sound effects:** `--sfx cues.json` mixes short sounds in at scene times, over the `--audio` track or over silence:
  ```json
  [{ "file": "sfx/whoosh.wav", "at": 0.4 }, { "file": "sfx/hit.wav", "at": 2.95, "db": -3 }]
  ```
  **No sound files?** Use the built-in ones: `{ "sound": "whoosh", "at": 0.4 }`. They are made by code, so there is no licence
  to check:

  | `sound` | Length | Use it for |
  |---|---|---|
  | `whoosh` | 0.8 s, loudest in the middle | a cut, a fast camera move, a title sliding in |
  | `riser` | 2 s, loudest at the end | the build-up before a reveal: `at` = reveal time - 2 |
  | `hit` | 1.4 s | a logo landing, the reveal itself |
  | `boom` | 2.2 s, deeper and longer than `hit` | a heavy impact, a cut to black, the last title |
  | `glitch` | 0.28 s | a digital stutter: an error, a hard cut, distorted text |
  | `click`, `pop` | 0.06 s, 0.16 s | UI: a button, a card or badge that appears |
  | `ping` | 0.45 s | a notification, a tick, a counter that arrives |
  | `chime` | 2.4 s | a success moment, the end card |
  | `drone` | 10 s, set `dur` | a quiet bed under the whole video: `{ "sound": "drone", "at": 0, "dur": 12, "db": -6 }` |

  `dur` sets another length in seconds. Five well-placed sounds are plenty for 10 s. They are effects, not music: when the
  brief needs a melody or a beat, ask the user for a track. You cannot hear the result, so tell the user to listen once.
  `file` is relative to the JSON file, `at` is in scene seconds (like `t` in `update(t)`, so it follows `--start`),
  `db` is the gain (default 0). `audio(t)` sees the mix. With `--audio-fade` the music fades where it ends (the end of
  the video, or of a shorter track) and the cues keep their level; without `--audio` there is no music, so it fades the
  cues out at the end of the video. A limiter holds overlapping sounds near -3 dBFS:
  that reduces clipping, but AAC encoding can raise sharp peaks again, so use `--loudnorm` for an exact level. Keep
  the cue times next to the moments in the scene they belong to (a cut, an impact, a logo landing), e.g. as constants
  the scene and the JSON both use.
- **Captions** (most social videos are watched without sound): put an SRT or WebVTT file next to `index.html` and draw it with
  `lib/captions.js` of the starter:
  ```js
  import { installCaptions, parseCaptions } from './lib/captions.js';
  const captions = installCaptions(parseCaptions(await (await fetch('./captions.srt')).text()), { words: true });
  // in update(t):
  captions.update(t);
  ```
  `words: true` highlights the word being said (its time is estimated from the length of the words). Without a file, pass
  `[{ start: 0.5, end: 2.2, text: 'Meet AURORA' }]` instead of `parseCaptions(...)`. `accent`, `size` and `bottom` change the
  look. They sit inside the safe area of phone apps, and `--qa` checks them like any text. Keep the title out of their place.
- **Loudness:** `--loudnorm` normalises the finished sound to -14 LUFS with peaks at most -1.5 dBTP (the level most
  video platforms play at; `--loudnorm -16` for another target). Without it the level is whatever the files have,
  and a mix of music and effects can reach 0 dBFS.
- **Cover image:** `--poster 4` also writes `video.poster.png`, the frame at 4 s captured from the page at the output
  size (no value: the middle of the video). Use it as the thumbnail for YouTube, Reels or a web `<video poster>`.
- **Music-reactive scenes:** with `--audio`, the loudness is analysed up front and exposed to the page, so a scene can
  stay a pure function of `t`: `import { audio } from './lib/stage.js'; const { low, mid, high, rms } = audio(t);`
  (each 0..1; `low` is the bass). Use it for scale pulses, light intensity, bloom strength. Without `--audio` it returns zeros,
  and so does the `--serve` preview, which never reads the track. Check the reaction with `--audio` on `--stills` (one
  time on a beat, one between beats, `--sheet`) or on a short `--start`/`--end` clip at a small size of the same shape, with the same `--audio-start`. Levels are scaled
  to the loudest moment up to the last still or the clip end, so judge timing there, or add a still near the video end.
- **Transparent video:** `--alpha --out clip.webm` (or `.mov`, ProRes 4444). The scene must have a transparent background
  (no `scene.background`, a transparent clear colour, `body { background: transparent }`); check one still first.
  The page can read `--query alpha` from `location.search` to switch its background off.
- **WebM:** `--out clip.webm` renders VP9 WebM directly (opaque, or transparent with `--alpha`).
- **PNG sequence for an editor** (After Effects, Premiere, DaVinci Resolve, Nuke): `--out frames/frame_%05d.png`
  writes `frame_00000.png`, `frame_00001.png`, ... (frame 0 is the first), lossless RGB, or RGBA with `--alpha`.
  Import it as an image sequence at the render's fps. It has no sound (`--audio` is refused); `--qa`, `--gif` and
  `--poster` work and are named after it (`frames/frame.qa.json`). In a Windows `.bat` file write `%%05d`.
- **GIF / WebM / smaller copy:** re-encode the finished MP4 with ffmpeg; never re-render for a format change.
  `--gif` on the render writes `video.gif` with the recipe below (15 fps, long side 640 px); run it yourself for
  other sizes, or on a video that is already rendered.
  For a GIF, build a palette from the clip itself (`palettegen`) and map the frames with it (`paletteuse`) in one pass;
  without them ffmpeg uses a generic 256-colour palette and gradients band and crawl:
  ```bash
  ffmpeg -i video.mp4 -vf "fps=15,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" -loop 0 clip.gif
  ```
  Lower `fps` and the width for smaller files; `-loop 0` loops forever. Keep GIFs short (a few seconds).
- **A copy under a size limit** (Discord, WhatsApp, mail): `--share 10` on the render also writes `video.share.mp4` of at most
  10 MB, encoded in two passes; a long video gets a smaller picture instead of blocks. The full video stays as it is.
- **Changing one scene** means re-rendering that scene's file (and the next one only if a crossfade lives in it).
