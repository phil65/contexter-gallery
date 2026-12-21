---
type: music
name: Dusty Study Window
kind: music-brief
tags:
  - music-brief
generator: contexter@0.99.4
prompt: >-
  I need a lo-fi hip-hop track for a study stream, as a Contexter music file (`.music.yaml`) in
  `/files/`.


  The brief:

  - 80 to 90 BPM, a minor key, swung drums (`swing`).

  - 60 to 90 seconds long, at least 4 tracks.

  - Form: sections named `intro`, `main` and `break`, arranged exactly `[intro, main, break, main]`.

  - A pad that is ducked: sidechained to the kick, or its gain automated.

  - Lo-fi character: dusty, warm, laid back. Jazzy seventh chords, a lazy groove, soft highs
  (lowpass cutoffs, a little drive), a melody that sits back.

  - A clean mix: nothing that trips the limiter, no silent stretches, every pattern a whole number
  of bars.


  Read `/skills/contexter-music/SKILL.md` first. Check your work with the workspace's render tool:
  the whole track, and at least once a bar range (for example the break into the second main).


  When done, briefly describe the track: key, tempo, the sections and what changes between them, how
  the pad is ducked, and what you fixed after rendering.
license: ""
added: 2026-12-21
source:
  experiment: music
  task: music-brief
  server: local
  variant: sonnet
  repeat: 2
  agent: claude-code sonnet
judge:
  score: 76
  rank: 2
  of: 14
  points: 67
checks:
  passed: 14
  total: 14
  failed: []
---

Generated during the `music/music-brief` evaluation run.
