# Security

## Report a problem

Please do not open a public issue for a security problem. Use
[Report a vulnerability](https://github.com/cumalibilgic/cinematic-3d-video/security/advisories/new) instead; only the
maintainers see it. Say what you did, what happened, and your system and version (`node scripts/render.mjs --version`).

Fixes go into the newest [release](https://github.com/cumalibilgic/cinematic-3d-video/releases). Older versions do not get fixes of their own.

## What to know before you render

- **A scene is a program.** Rendering a page runs its JavaScript in a headless Chrome with a new, empty profile, without your
  logins, cookies or extensions. The page can still use the network, so read a scene from someone else before you render it.
- **The page can read the folder it is in.** The renderer serves the scene's folder, or the one given with `--root`, to the page.
  Do not point `--root` at a folder with private files when you render a scene you did not write.
- **Only your computer can connect.** The server listens on `127.0.0.1`, during a render and with `--serve`.
- **Remote files are kept.** What a scene downloads is stored in `~/.cache/cinematic-3d-video` and used again; `--no-cache` turns
  that off. The starter and the examples download nothing.
- **No npm packages** are installed. Three.js is in the repository, in `templates/starter/vendor/three`.
