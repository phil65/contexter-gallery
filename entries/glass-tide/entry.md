---
type: music
name: Glass Tide
kind: music-freestyle
tags:
  - music-freestyle
generator: contexter@0.99.4
prompt: >-
  Write an original song in `/files/` as a Contexter music file (`.music.yaml`). The genre is your
  choice: pick one you can make convincing.


  Requirements:

  - Read `/skills/contexter-music/SKILL.md` first, so you use the format, its time model and its
  mixing advice.

  - 45 to 120 seconds long, at least 4 tracks, and a song form: named `sections:` ordered by an
  `arrangement:`, with at least 3 different sections.

  - Write it like a producer: a real chord progression and a melody that develops, variation between
  sections, and an arc across the song (build-up and release, not one loop repeated).

  - Keep the mix clean: balanced levels, nothing that trips the limiter, no silent stretches, every
  pattern a whole number of bars.

  - Check your work with the workspace's render tool: the whole song, and at least once a bar range
  of the part you changed (for example the drop). Fix what it reports.


  When done, briefly describe the song: genre, form, the sections and what changes between them, and
  what you fixed after rendering.
license: ""
added: 2026-12-20
source:
  experiment: music
  task: music-freestyle
  server: local
  variant: sonnet
  repeat: 1
  agent: claude-code sonnet
judge:
  score: 78
  rank: 1
  of: 4
  points: 71
checks:
  passed: 9
  total: 9
  failed: []
---

Generated during the `music/music-freestyle` evaluation run.
