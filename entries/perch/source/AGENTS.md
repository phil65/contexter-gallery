# Agent instructions: Perch

Perch is a desk headphone hook, designed as one parametric CAD part. Read
[README.md](README.md) for the product and the file list.

## Brand rules

Source of truth: [perch.brand.yml](perch.brand.yml). Use its names, never
other values.

- Colours: ink `#1B1F2A` for text and dark grounds, cream `#F6F1E9` for light
  grounds, coral `#E8674A` for the single accent (one word, the end button,
  the product). Clay `#B43F24` is for text and links on cream (it passes 4.5:1;
  coral does not). Moss `#3E6B5C` is secondary.
- Fonts: Inter (bold for headings, -2% tracking on display type) and
  JetBrains Mono for spec lines and labels.
- Logo: `logos/perch.svg` (on cream or light ground), `logos/perch-light.svg`
  (on ink), `logos/perch-icon.svg` (small). Never redraw the logo.
- Product name: always "Perch", capital P, in the deck, the film, the README.
- The sound: the jingle (`perch-jingle.music.yaml`, 20 s, 96 bpm, C) opens on
  the hook C5 E5 G5 C6. The sonic logo (`perch-sonic-logo.music.yaml`, 2.4 s)
  uses those same four notes in the same key. If the hook changes, change
  the sonic logo with it.

## Where things are

| Thing | File | Notes |
| --- | --- | --- |
| CAD model | `perch.cad.json` | Parameters are sliders: W, D, T, R, H, hw (mm). Size is 60 × 40 × 44 mm at the defaults. |
| Product drawing | `perch-iso.svg`, `perch-drawing.svg` | Generated from the model: `convert perch.cad.json --to svg --view iso`. Regenerate after any model change. |
| Deck | `perch-pitch.slides.md` | Brand `perch`. The product slide's picture is `perch-iso.svg` capped by a scoped style (keep it, or the slide overflows). |
| Film | `perch-launch.anim.html` | 20 s, 1280 × 720. Spec comment at the top of the file, then the scene list. |
| Brainstorm | `perch-ideas.mindmap.md` | The ideas dropped and why. |
| Decisions | `perch-decisions.collection` | Add rows with `collection add`, never by hand. |
| Plan | `perch-plan.todo.md` | Board view. Tick items as they finish. |
| Diagrams | `perch-use.mmd`, `perch-timeline.mmd` | Embedded in the README and the deck. |

## Checks before you hand off

- `render` the model, the film, both music files, the deck and every diagram.
  All must come back without errors or warnings.
- After a change to the CAD model, regenerate the SVG drawings and check the
  size on the deck's product slide against the model's size.
- The jingle is 15–30 s, the sonic logo 2–4 s. The film is 20 s, the same
  length as the jingle it plays over.
- Keep the deck to one idea per slide. Put detail in the decision log, which
  the deck embeds, rather than in bullets.
