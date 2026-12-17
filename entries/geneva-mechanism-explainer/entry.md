---
type: anim
name: Geneva Drive Kinematics
kind: mechanism explainer
tags: [explainer, mechanism, geneva, svg, multi-file]
generator: contexter-motion@0.10.15
prompt: Create an 8-second technical explainer animation showing how a 4-slot Geneva drive converts continuous rotation into intermittent 90-degree indexing, referencing a separate SVG diagram.
license: MIT
added: 2026-12-17
featured: true
---

An 8-second mechanism explainer demonstrating Contexter's **multi-file animation workflow**: the Geneva wheel and drive crank live in a standalone `geneva-diagram.svg` file referenced via `<svg data-src="geneva-diagram.svg"></svg>`, while `geneva-explainer.anim.html` animates its parts on a paused `anime.js` 5 timeline.

The composition highlights the two distinct kinematic phases — **Engage** (90° crank arc indexes the Maltese cross wheel by 90°) and **Dwell** (the locking disc holds the wheel stationary for the remaining 270°).
