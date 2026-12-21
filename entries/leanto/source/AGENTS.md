# Working on Leanto

Leanto is a single-part phone stand milled from aluminium. Read `README.md` first, then this.

## Where things are

| Folder | What |
|---|---|
| `cad/` | `leanto-stand.cad.json`: the formcad recipe (source of truth for every dimension) plus exported SVG views (`-iso`, `-right`, `-drawing`) |
| `brand/` | `leanto.brand.yml`, logo `leanto-logo.svg` (light backgrounds), `leanto-logo-dark.svg` (dark), mark `leanto-mark.svg` |
| `sound/` | `leanto-jingle.music.yaml` (20 s) and `leanto-sonic-logo.music.yaml` (3 s) |
| `film/` | `leanto-launch.anim.html`: 1280×720, 20 s, with the jingle as soundtrack |
| `pitch/` | `leanto-pitch.slides.md`: the deck (`brand: leanto`) |
| `plan/` | brainstorm mind map, `decisions.collection` (decision log), `plan.todo.md` (board), `how-it-works.mmd`, `launch-timeline.mmd` |

## Brand rules

- Name: **Leanto**, capital L in text; the wordmark in the logo is lowercase `leanto`. Never "Lean-to" or "LeanTo".
- Tagline: "Lean back. Cable hidden."
- Colors (from `brand/leanto.brand.yml`, change them there only):
  graphite `#1E2226` (text, dark backgrounds) · ember `#C4441A` (primary accent; on sand it passes 4.5:1) · flame `#F26A3D` (accent on graphite only) · sand `#F4EFE7` (light background) · alu `#B8BEC4` (product, lines) · sage `#5F7A6A` (secondary, sparingly).
- Fonts: Space Grotesk 700 for headings, Inter for body, JetBrains Mono for numbers in tables if needed.
- The logo mark is the leaning slab on its base: never rotate it, recolor the slab only in ember (or flame on graphite).
- Units: millimetres, written `76 × 90 × 111.5 mm` (W × D × H, with the × sign). The lean is 68°.

## Rules for changes

- **Dimensions come from the CAD model.** After changing `cad/leanto-stand.cad.json`, `render` it, then re-export the views (`convert cad/leanto-stand.cad.json --to svg --view iso|right|drawing`) and update the size wherever it appears: README, deck slide "Size, as the CAD model measures it", the film's end card, the decision log.
- **Sonic logo = first notes of the jingle's hook** (E5 G5 A5 C6, C major, hook starts bar 3). If you change the hook, change the logo too.
- The film's soundtrack is the jingle; keep both 20 s.
- Log every decision as a row in `plan/decisions.collection` (use `collection add`), and tick tasks in `plan/plan.todo.md`.
- Check every file with `render` after editing it.
