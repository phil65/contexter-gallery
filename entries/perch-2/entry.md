---
type: project
name: Perch
kind: launch-project
tags:
  - launch-project
generator: contexter@0.99.5
prompt: >-
  Invent a physical product and set up its complete Contexter project in `/files/`, the way a small
  team would leave it for the next person to pick up. The product is your choice: something that
  could be made and sold, as one CAD part or a small assembly.


  Work in this order: first write down several product ideas and choose one (and why), then build
  the parts.


  What the project has (the names are yours, the formats are fixed):


  1. `README.md` at the top: the landing page. Frontmatter with `title`, `icon` and `color`; what
  the product is; links or embeds of the key files (at least the CAD model, the pitch deck, the
  launch film and the music).

  2. `AGENTS.md` at the top: instructions for whoever continues: the brand rules and where things
  are.

  3. A brainstorm as a mind map (`.mindmap.md`): several product ideas and how one was chosen.

  4. At least one diagram (`.mmd`), for example how the product is used or built, or the launch
  timeline.

  5. A decision log and a plan: a table (`.collection`) and/or a to-do list (`.todo.md`), with what
  is done.

  6. A brand (`.brand.yml`) with the product's name as `meta.name`, its colors and fonts, and an SVG
  logo it names.

  7. The product as a CAD model (`.cad.json` or `.scad`) with real dimensions in mm.

  8. Sound: two music files (`.music.yaml`), a jingle of 15 to 30 seconds and a sonic logo of 2 to 4
  seconds. The sonic logo's melody is the first notes of the jingle's hook: the same notes in the
  same key (octave and rhythm may differ).

  9. A launch film (`.anim.html`, 1280×720, 15 to 30 seconds) that reveals the product, in the
  brand's colors, with the jingle as its soundtrack.

  10. A pitch deck (`.slides.md`, at least 5 slides) in the brand's theme, with a picture drawn from
  the CAD model and the product's overall size as the model measures it, written as `W × D × H mm`.


  Use the product's name wherever it belongs (README, deck, film).


  You may delegate parts of the work; it's up to you, not required.


  Read the skill of each format before writing it: `/skills/contexter-workspace/SKILL.md` first,
  then `contexter-cad`, `contexter-music`, `contexter-motion`, `contexter-slides`, `contexter-brand`
  and `contexter-diagrams` (each `/skills/<name>/SKILL.md`). Check every part with the `render` tool
  and fix what it reports.


  When done, reply with a short report: the product, the ideas you dropped and why, the files, and
  what you checked and fixed.
license: ""
added: 2026-12-21
source:
  experiment: launch
  task: launch-project
  server: local
  variant: sonnet
  repeat: 1
  agent: claude-code sonnet
judge:
  score: 32
  rank: 6
  of: 7
  points: 50
checks:
  passed: 37
  total: 39
---

Perch is a one-piece headphone stand for the desk: a weighted base, a slim post and a soft cradle. It measures 130 × 110 × 250 mm and is made as a single coral part. Tagline: Give them somewhere to land.

Generated during the `launch/launch-project` evaluation run.
