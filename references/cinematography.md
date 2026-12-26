# Making it look like 3D animation, not a web demo

Most of the "expensive" look comes from a few decisions. Work through them in this order; each one is cheap.

## Composition and camera

- **One hero, one idea per scene.** Dark, uncluttered background; the hero takes about a third to half of the frame
  height. Leave a clear area (usually the lower-left or lower-third) for the title.
- **Every object belongs to the subject.** Wireframe spheres, torus knots and orbit rings are what demos are made of; show
  the product, its parts or its data instead.
- **The detail that identifies an object must read at the size it is shown:** the crease of a coffee bean, the crown of a
  watch. Crop a still around it; if it does not read, exaggerate it or move closer.
- **Place secondary objects, do not scatter them:** a few, on a clear path or in foreground, middle and background layers.
- **Always move the camera, slowly.** A static camera reads as a screenshot. Good default: a slow push-in plus a
  gentle orbit (about 60-120 degrees over the whole clip) using `keys()` with `ease.inOutSine`.
- **A touch of handheld** makes a CG camera feel filmed: add `shake(t, { amount: 0.03 })` (an `[x, y, z]` offset from
  `lib/stage.js`) to the camera position. Keep it under about 0.05 units for products; more reads as an action shot.
  `noise(x, seed)` is the same smooth drift for one value: a flickering light, a floating object.
- **Vary distance across the clip:** wide establishing shot, closer hero shot, then a gentle pull-out or a drift to a
  new angle for the end card. Three or four keyframes are enough.
- **Field of view:** 30-40 degrees looks cinematic and flatters products; 60+ exaggerates depth and feels like a game.
- **Frame the horizon low** (camera slightly above the floor) for a heroic look; look down from above for abstract/data scenes.
- Check the safe area: social UIs cover the bottom ~15% and top ~10% of vertical video.

## Pacing and easing

- Pick one easing family per clip. `inOutSine`/`inOutCubic` for camera, `outExpo`/`outCubic` for things appearing,
  `outBack` for a pop (use on scale only, once or twice per clip), `linear` only for continuous rotation.
- Stagger: elements that appear one after another (0.15-0.3 s apart) look designed; elements that appear together look
  accidental. `stagger(t, i, start, gap, dur)` gives item `i` its own eased 0..1.
- `spring(t, start)` lands something with weight: it overshoots about 30%, wobbles and settles at 1 (`damping` 0..1,
  `freq` wobbles per second). Use it on scale or position for a pop that feels physical.
- The first 0.5 s should already show motion or a fade-in; the last 0.7 s should settle (fade out, or hold on the title).
- 6-10 s is plenty for a logo/title reveal; 10-20 s for a product showcase; each shot should last at least 2 s.
- Never hold a completely static frame for more than about a second; keep a slow drift going (particles, light sweep, camera creep).

## Several shots: cuts

"Multi-shot", "launch film", "trailer" or "ad" means cuts, not one long camera move. Write the shot list first; each
shot has one thing to say and its own framing:

| Shot | Seconds | Framing | Says |
|---|---|---|---|
| wide | 3 | whole product, slow push-in | what it is |
| detail | 2.5 | close on one part, drifting sideways | why it is good |
| logo | 3.5 | front, centred, almost still | the name |

All shots live in one scene and one timeline. `shotAt()` from `lib/stage.js` says which one is playing and gives its own
clock, so a shot can be made longer without touching the others:

```js
const SHOTS = [['wide', 3], ['detail', 2.5], ['logo', 3.5]];
const DURATION = SHOTS.reduce((sum, [, s]) => sum + s, 0);
const CAMERA = {                                     // from, to, look at, field of view
  wide:   { from: [0, 1.6, 9],     to: [0, 1.3, 7.5],    look: [0, 0.6, 0],   fov: 35 },
  detail: { from: [1.6, 1.1, 2.4], to: [0.9, 1.0, 2.5],  look: [0.2, 0.8, 0], fov: 28 },
  logo:   { from: [0, 1.0, 6.5],   to: [0, 1.0, 6.2],    look: [-1.2, 0.8, 0], fov: 35 },  // product right, title left
};
const ANGLE = { wide: -0.4, detail: -0.1, logo: -0.5 };   // the product's best side for each shot

function update(t) {
  const shot = shotAt(SHOTS, t), cam = CAMERA[shot.name];
  camera.position.set(...cam.from.map((a, i) => lerp(a, cam.to[i], shot.p)));   // linear: already moving at the cut
  camera.fov = cam.fov;
  camera.updateProjectionMatrix();                   // a new fov has no effect without this
  camera.lookAt(...cam.look);
  product.rotation.y = ANGLE[shot.name] + shot.t * 0.12;   // slow enough to keep the detail in frame
  titleEl.style.opacity = shot.name === 'logo' ? seg(shot.t, 0.2, 0.5) : 0;   // set it in every frame, also to 0
}
```

- **Change the framing clearly at a cut:** at least double or halve the size of the subject, or move 30 degrees or more around it.
  A small change looks like a mistake.
- **Be in motion on both sides.** Start and end a shot mid-move (linear camera); ease only the last shot to rest. A move
  that eases out before every cut feels like a slide show.
- **Match cut:** keep one shape at the same place and size on screen and change everything else, e.g. a round cup seen from
  above becomes the round logo. Something of height `h` fills the share `f` of the frame at the distance
  `h / (2 * f * Math.tan(THREE.MathUtils.degToRad(fov) / 2))`; give both shots the same `f`.
- **Cut on action or on the beat:** as something lands, flashes or passes the lens. With music at 120 bpm a beat is 0.5 s.
- **Rhythm:** 2-3 s for a shot with something to read, 1-1.5 s for a pure detail, the longest for the end card.
- **Make shot lengths whole frames** (at 30 fps 2.5 s, not 2.52), or `--blur` can mix both shots in one frame. For the
  same reason cut with `shotAt()`, not with your own `t >= 3`: it puts the cut just outside the shutter.
- **The end card still needs life:** keep the product, dust or a light sweep moving behind the title.
- **Light each shot:** a rim light that flatters the wide shot may sit in the frame of the close-up. Move lights per shot
  like the camera.
- Use a fade to black only to say "time passes". A cut is the default; crossfades between 3D shots look dated.

Check both sides of every cut in the stills, e.g. `--stills 2.9,3,5.4,5.5,8 --sheet`: each must work as a picture, and the
two sides must look clearly different.

## Lighting

- **Three sources.** One key light with a shadow (`DirectionalLight`, intensity ~2), two coloured rim lights from behind
  and the sides (`PointLight` intensity ~60-120 at 4-6 units, complementary colours such as magenta + cyan or orange + teal),
  and the image-based environment (`scene.environmentIntensity` 0.3-0.8) for reflections.
- Rim lights should **orbit slowly** (`position` from `cos/sin(t)`), which makes highlights slide across the metal.
- If everything looks flat: lower the environment, raise the rim lights, darken the background.
- If everything is blown out: lower `toneMappingExposure` (0.7-0.9) before touching individual lights.

## Materials

- Metal: `MeshPhysicalMaterial({ metalness: 1, roughness: 0.15-0.3, clearcoat: 1 })`. Metals need something to reflect,
  which is why the environment matters more than the lights.
- Glass-like: `transmission: 1, thickness: 0.5-2, roughness: 0.05, ior: 1.45` (slower to render; keep geometry simple).
- Matte plastic: `roughness: 0.6-0.8, metalness: 0`.
- Floor: dark and glossy (`color` ~0x080a12, `roughness` 0.2-0.35, `metalness` 0.8) gives a subtle reflection and grounds the hero.
- Emissive glow: `MeshBasicMaterial` with an HDR colour (`new THREE.Color(hex).multiplyScalar(4)`); bloom does the rest.
- Smooth surfaces need segments: `TorusKnotGeometry(1, .34, 320, 56)`, not 64x8, or facets show in reflections.

## Colour

- Choose a palette of three: a near-black base (blue-tinted black looks richer than pure black), one dominant accent, one
  contrasting accent. Keep brand colours for the hero or the title, not for everything.
- Fog (`FogExp2`, density 0.03-0.06) in the background colour adds depth for free.
- Bloom: `strength` 0.6-1.0, `radius` 0.5-0.8, `threshold` 0.8-0.9. Above ~1.2 strength everything turns into haze.

## Detail layers (add after the basics work)

- **Particles / dust:** 500-2000 `Points`, additive blending, size 0.02-0.05, seeded with `rng()`, rotating very slowly.
- **Light sweep:** animate a light or an emissive stripe across the hero once, around the title reveal.
- **Depth of field:** `createStage({ dof: { focus } })`; in `update(t)` call
  `stage.setFocus(camera.position.distanceTo(hero.position))` (a no-op when there is no depth of field). Subtle beats
  strong: the defaults (`aperture` 0.001, `maxblur` 0.006) are a good start; more blur bleeds around sharp edges. Slower:
  the scene is drawn twice. Glow planes, glass and particles count as solid in the depth; perspective cameras only.
- **Film touches:** `createStage({ vignette: 0.35, grain: 0.05 })` unifies the image (grain is the same for the same `t`,
  so renders repeat, but it makes the file several times bigger; `--qa` then cannot spot a still shot, and `--blur`
  weakens it). Skip them for a clean or corporate look. None of the
  three apply to transparent video.
- **Reveal effects:** scale from 0 with `outBack`; or animate `material.clippingPlanes` for a wipe; or scatter instances and
  lerp them to their targets with `seg()`.

## Text

- HTML overlay (see the starter): font size in `vh` so it scales with any resolution; uppercase with wide letter-spacing for
  titles; a soft `text-shadow` in the accent colour ties it to the scene.
- Fade in 0.5-1 s after the hero lands, hold at least 2 s, fade out before the clip ends. Keep text to 6 words or fewer per card.
- Use the bundled fonts (`Inter` for titles and captions, `JetBrains Mono` for code, data and HUDs; `fonts/fonts.css`
  in the starter) or put your own `.woff2` next to them with an `@font-face` rule. "Web-safe" system fonts are not the
  same everywhere: a Linux render machine usually has no Segoe UI, Arial Black or Consolas. Google Fonts via `<link>`
  works only when the render machine is online.

## Seamless loops

For a video that plays on repeat (social backgrounds, product loops), every animated value must be periodic in the
duration `D`: `Math.sin(TAU * t / D)`, `rotation = TAU * k * t / D` with a whole number `k`, particles placed at
`phase + TAU * k * t / D` (`cycle(t, D, k)` returns that angle). For drift and handheld motion use
`shake(t, { loop: D })` or `noise(t * n / D, seed, n)` with a whole number `n`; plain `noise` and `shake` do not repeat.
The renderer draws `t = 0` up to `D - 1/fps`, so `seek(D)` (never rendered) equals
`seek(0)` and the last frame flows into the first. No fade in or out, no title that appears once, no keys that do
not end where they start. Check with `--qa --qa-loop`; `--gif` writes a looping preview to watch.

## Quality checklist before the final render

- [ ] Stills at the busiest frame and the title frame look right at full size
- [ ] No flickering shadows or edges at `--scale 2` (if shadows crawl, enlarge `shadow.camera` bounds or lower `mapSize` noise via `shadow.bias`)
- [ ] Title readable on its own, not hidden behind the hero at any point
- [ ] Duration and fps correct (`ffprobe`), file plays from the start without a black first frame
