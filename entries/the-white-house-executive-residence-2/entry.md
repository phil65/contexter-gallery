---
type: house
name: The White House (Executive Residence)
kind: house-landmark
tags:
  - house-landmark
generator: contexter@0.103.0
prompt: >-
  Rebuild the White House in Washington in `/files/` as a Contexter house file (`.house.json`), and
  make a short film that shows it (`.film.yaml`). Build the Executive Residence, the main building,
  without the West Wing and the East Wing. Work from what you know about it.


  The house:

  - In its real size and proportions, recognized at first sight from the north and from the south:
  both porticos with their columns, the curved south front, the rhythm of the windows, the roof with
  its balustrade. North in the file is north in Washington.

  - All its storeys above the ground, from outside. Inside, the State Floor is complete: East Room,
  Green Room, Blue Room, Red Room, State Dining Room, Entrance Hall and Cross Hall, each where it
  really is and in its real shape, joined by doors, with the colors and furniture it is known for.
  Name the rooms so. The other floors may stay plain.

  - The grounds near it: lawns, the drive, trees, a fountain.

  - Where no ready-made thing fits, design your own from parts.


  The film: 15 to 30 seconds, a flight around the house and through the State Floor that shows its
  best sides. The camera goes through doors, not through walls.


  Read the skills first: `/skills/contexter-house/SKILL.md` and `/skills/contexter-film/SKILL.md`,
  with the references they name. Look at what you built with the `render` tool, from outside, the
  State Floor and the film's stills, and improve it until someone who knows the building would nod.
  Settle the warnings that are real mistakes.


  When done, briefly describe what you built, which measures you went by, and what differs from the
  real building.
license: ""
added: 2026-12-27
group: white-house
source:
  experiment: house
  task: house-landmark
  server: local
  variant: gemini-hydrogen
  repeat: 1
  agent: acp gemini-4-hydrogen
judge:
  score: 24
  rank: 12
  of: 14
  points: 50
checks:
  passed: 18
  total: 18
---

4757 m² in 15 rooms on 4 floors, shown on a summer day.

Generated during the `house/house-landmark` evaluation run.
