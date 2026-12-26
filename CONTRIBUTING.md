# Contributing

## Setup

You need Node.js 22+, git, ffmpeg and Chrome or Edge (see Quick start in [README.md](README.md)). There are no npm
dependencies to install.

```bash
node scripts/render.mjs --doctor   # checks Node, ffmpeg, ffprobe, encoders, drawtext and Chrome/Edge; exits non-zero if a required one is missing
node scripts/selftest.mjs          # end-to-end tests, about 5 minutes, no network needed
```

`npm run doctor` and `npm test` do the same. `package.json` has no dependencies and must not get any; it also lets `npx` run the
renderer straight from GitHub.

The self-test renders real videos and checks frame counts, motion blur, parallel workers, the transparent WebM, sound, the
contact sheet, the `--qa` checks, the offline cache and the error messages. CI also renders the starter scene and attaches
its stills to the run, so you can see the look.

Run both before opening a pull request; CI runs the same commands on Linux. On Windows and macOS it runs the
tests that depend on the system (`SELFTEST_FILES=cli,frames,lib,output,render,unit`): without a GPU, software WebGL is too slow
there for the rest. On a slow machine `SELFTEST_TIMEOUT=600` gives each render 600 s instead of 180 s.

With Blender installed and `blender` on PATH, the self-test also renders one frame with the Blender template
(`scripts/selftest/blender.test.mjs`, a few seconds on the CPU); without it that test is skipped, as on CI. The
Windows installer does not add Blender to PATH: for one shell, run
`$env:Path = "C:\Program Files\Blender Foundation\Blender 5.3;$env:Path"` (PowerShell) first; `--doctor` prints this
line with the folder of your install.
`SELFTEST_FILES=blender node scripts/selftest.mjs` runs that test alone.

## How the renderer is organised

`scripts/render.mjs` holds the options help, `VERSION` and the render itself; the parts it uses are in `scripts/lib/`:

| Module | What it does |
|---|---|
| `cli.mjs` | Known options, parsing, sizes, still names |
| `init.mjs` | `--init`: copies the starter into a new folder |
| `hello.mjs` | `--hello`: renders `templates/hello` with the user's name |
| `server.mjs` | Static server for the scene folder |
| `preview.mjs`, `preview.html` | `--serve`: the player in the browser |
| `tools.mjs` | Finds Chrome, ffmpeg and Blender; `--doctor` |
| `chrome.mjs` | Starts and stops Chrome, DevTools client, page sessions, `--workers auto` |
| `cache.mjs` | Disk cache for remote files |
| `audio.mjs` | Loudness envelope, sound cues, premix |
| `sounds.mjs` | The built-in sounds for `--sfx` |
| `encode.mjs` | Codecs, colour tags and the GIF copy |
| `frames.mjs` | `--from-frames`: a video from PNG frames |
| `fonts.mjs` | The font check |
| `qa-limits.mjs`, `qa-picture.mjs`, `qa-text.mjs`, `qa-report.mjs` | `--qa`: its limits, the picture checks, the text checks, the report |
| `util.mjs` | `die()` and `withTimeout()` |

They use Node's built-in modules only; no npm packages. A new option goes in `KNOWN_FLAGS` (`cli.mjs`) and in the help at
the top of `render.mjs`.

## Pull requests

- One topic per pull request. Keep unrelated fixes in their own branch.
- Use [Conventional Commits](https://www.conventionalcommits.org): `fix:`, `feat:`, `docs:`, `ci:`, with an optional
  scope such as `docs(contract):`. Short, imperative, in English.
- If you change behaviour (renderer flags, output, error messages, math helpers), add or update a test in
  `scripts/selftest/` that would fail without your change. The tests are split by area (`blender`, `cli`, `frames`, `output`, `render`, `media`,
  `qa`, `unit`, and `lib` for the modules in `scripts/lib/`, mostly without Chrome and in about ten seconds), share `helpers.mjs`, and `scripts/selftest.mjs` runs the files in parallel; pass
  `--test-name-pattern="..."` to run some of them, or `SELFTEST_CONCURRENCY=1` for one file at a time.
- When a user-visible option changes, update `docs/guide.md`, `docs/guide.tr.md` and `references/`. Keep both READMEs short:
  they are the front page, details go in the guide.
- A change meant to make the skill cheaper, faster or better (`SKILL.md`, `references/`, the starter) should come
  with numbers: run `evals/run.mjs` on the main branch and on yours with the same model (see
  [evals/README.md](evals/README.md); it costs money, so start with `--dry-run`).
- A release moves the `[Unreleased]` CHANGELOG entries under the new version and bumps `VERSION` in
  `scripts/render.mjs` and `version` in `.claude-plugin/plugin.json` to match (the self-test checks that all three agree).
  Installed plugins update only when the version in `plugin.json` changes. After the tag, `.github/workflows/release.yml`
  writes a draft release with the CHANGELOG notes and the skill zip for the web and desktop apps; read it and publish it.
  The zip leaves out the evals and the preview images, which the skill does not need. By hand it is:

  ```bash
  git archive --format=zip --prefix=cinematic-3d-video/ -o cinematic-3d-video.zip vX.Y.Z -- . ':(exclude)evals' ':(exclude,glob)examples/*/preview.webp' ':(exclude,glob)docs/*.webp' ':(exclude)templates/blender/preview.gif'
  ```

- Do not add `export-ignore` (or other attributes that change files) to a `.gitattributes`: the Claude plugin directory
  refuses a repository that has them.
