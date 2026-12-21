# Perch — instructions for whoever continues

Perch is a one-piece headphone stand: 130 × 110 × 250 mm. Read [[README]] first.

## Brand rules
- Name: **Perch** (capital P, never "PERCH" or "The Perch").
- Brand file: [[perch.brand.yml]]. Colours: ink `#1F2430`, sand `#F6EFE3`, coral `#C4401B` (text/links) and bright coral `#E4572E` (product, logo mark, large shapes), sage `#6F8F72`.
- Font: Inter for text, JetBrains Mono for numbers and dimensions. Logo: `logo.svg` (light backgrounds), `logo-white.svg` (dark).
- Voice: short, warm, concrete. Tagline: "Give them somewhere to land."
- Write dimensions as `W × D × H mm`.
- Sound: the sonic logo is the first four notes of the jingle hook (A4 C5 E5 A5, A minor). Keep that if you change either file.

## Where things are
- CAD model: [[perch.cad.json]] (change sizes via params; overall size must stay what the deck says)
- Deck: [[perch-pitch.slides.md]] (picture [[perch-iso.svg]] comes from the CAD: regenerate with `convert perch.cad.json --to svg --view iso`)
- Film: [[perch-launch.anim.html]] (22 s, uses the jingle)
- Music: [[perch-jingle.music.yaml]], [[perch-sonic-logo.music.yaml]]
- Ideas: [[brainstorm.mindmap]]; diagrams: [[how-perch-is-made.mmd]], [[launch-timeline.mmd]]
- Decisions: [[decisions.collection]]; plan: [[plan.todo.md]]

## Rules
- Log each decision in the collection; tick the plan.
- After editing a file, `render` it. If the CAD size changes, update the deck and the film's dimension text.
