---
marp: true
theme: default
brand: kalo-dial
paginate: true
footer: "Kalo Dial"
transition: fade
---

<!-- _class: lead invert -->

# Kalo Dial

### Turn to focus. Nothing else.

Screen-free CNC aluminum desktop focus timer

<!--
Welcome everyone. This is Kalo Dial — a screen-free, machined aluminum desktop focus timer designed around a single promise: Turn to focus. Nothing else.
-->

---

## The Problem

Software timers pull you into the exact distractions they promise to block.

- **Phone traps:** Unlocking a timer exposes messages, feeds, and red badges.
- **Tab fatigue:** Browser countdowns compete directly with active work windows.
- **Clock-watching:** Ticking numerals spark anxiety instead of sustained deep flow.
- **Plastic clutter:** Disposable desk gadgets add glare, cables, and visual noise.

<!--
Every focus app fails at the first touchpoint: reaching for a phone or opening a browser tab immediately triggers context switching. Knowledge workers and design studios want time boundaries without screens.
-->

---

## The Solution — Kalo Dial

One physical gesture replaces every screen timer.

| Step | Physical Gesture | Tactile & Visual Feedback |
| :--- | :--- | :--- |
| **1. Twist** | Rotate 36-flute crown | Crisp magnetic Hall-effect detents set **5–60 min** |
| **2. Press** | Tap crown to lock | Instant silent start — zero apps, zero blue light |
| **3. Focus** | Read peripherally | Smooth **360° amber light arc** ends with a gentle LRA pulse |

> *Turn to focus. Nothing else.*

<!--
Kalo Dial reduces time-boxing to muscle memory. Twist the 36-flute crown to pick 5 to 60 minutes, press once to start, and work while a warm 360-degree amber light arc gently recedes in your peripheral vision.
-->

---

## Industrial Design & CAD Model

<style scoped>
h2 { margin-bottom: 0.25em; }
p img, p svg, div img, div svg, figure img, figure svg { max-height: 365px; max-width: 100%; width: auto; height: auto; display: block; margin: 0 auto; }
p { font-size: 0.68em; line-height: 1.3; margin: 0.25em 0 0; }
</style>

![[media/kalo-dial-cad-view.svg]]

Measured CAD envelope: **84.0 × 82.0 × 36.0 mm** (`86.43 cm³` watertight 3-color assembly) — `16.0 mm` CNC 6061-T6 obsidian base, `4.0 mm` frosted amber PC diffuser, `0.3 mm` clearance, `15.7 mm` satin 36-flute crown with `Ø 54.0 mm` thumb dish, 12-o'clock amber inlay, and flush rear USB-C landing.

<!--
This orthographic and isometric elevation is driven directly from our parametric OpenSCAD assembly. Every dimension is verified watertight at 84.0 by 82.0 by 36.0 mm, with a subtle rear flat machined into the base so a standard USB-C plug seats flush.
-->

---

## Hardware & Craft Architecture

<style scoped>
table { font-size: 0.76em; width: 100%; }
th, td { padding: 0.38em 0.6em; }
</style>

| Subsystem | Kalo Dial Specification |
| :--- | :--- |
| **CNC Enclosure** | 6061-T6 obsidian base (`16.0 mm`) & satin 36-flute crown (`15.7 mm`) |
| **Optics** | Frosted warm-amber PC collar (`4.0 mm`) · `24-LED` 360° light ring |
| **Sensing & Haptics** | Contactless Hall-effect encoder (`0.3 mm` gap) · LRA completion motor |
| **Power & I/O** | Flush rear USB-C landing facet · **30-day** rechargeable battery |
| **Measured CAD** | **84.0 × 82.0 × 36.0 mm** · `86.43 cm³` · `Ø 54.0 mm` dish & amber inlay |

<!--
By choosing CNC 6061-T6 aluminum and a contactless Hall-effect rotary encoder, Kalo Dial delivers heirloom desk weight with zero mechanical switch wear and a 30-day battery cycle between flush USB-C charges.
-->

---

## Unit Economics & DFM

<style scoped>
p { font-size: 0.8em; margin: 0 0 0.5em; }
table { font-size: 0.76em; width: 100%; }
th, td { padding: 0.36em 0.6em; }
</style>

1,000-unit pilot run · Single universal SKU · Direct-to-studio launch.

| Cost Driver (Pilot 1k) | Unit Cost | DFM Advantage |
| :--- | ---: | :--- |
| CNC 6061-T6 base & 36-flute crown | $13.50 | Zero aluminum mold CapEx; tight concentric fit |
| Frosted PC diffuser (amortized tool) | $2.50 | Single optical mold funded by pre-orders |
| PCBA, Hall, 24 LEDs, LRA & battery | $11.50 | Off-the-shelf electronics; no OLED screen |
| Rigid box, molded pulp & USB-C cable | $3.50 | Plastic-free packaging, 3PL ship-ready |
| **Landed COGS → $129 MSRP** | **~$31.00** | **~76% gross margin** · single universal SKU |

<!--
Avoiding a screen and metal injection molds keeps pilot CapEx lean. At roughly $31 landed COGS against a $129 direct-to-studio MSRP, Kalo Dial generates ~76% gross margin while funding polycarbonate diffuser tooling from pre-order demand.
-->

---

## Production & Launch Roadmap

<style scoped>
h2 { margin-bottom: 0.25em; }
p img, p svg, div img, div svg, figure img, figure svg { max-height: 390px; max-width: 100%; width: auto; height: auto; display: block; margin: 0 auto; }
p { font-size: 0.7em; line-height: 1.3; margin: 0.25em 0 0; }
</style>

![[diagrams/launch-timeline.mmd]]

Oct 2026 concept through May 2027 Batch 1 delivery — direct-to-studio pre-orders fund PC diffuser tooling ahead of mass production.

<!--
Design freeze is complete. We are currently executing CNC EVT prototypes, Hall-effect firmware, and packaging specs, leading into PC diffuser tooling, DVT/PVT verification, direct-to-studio pre-orders, and May 2027 Batch 1 delivery.
-->

---

<!-- _class: lead invert -->

# Kalo Dial

### Turn to focus. Nothing else.

EVT Prototypes & Direct-to-Studio Pre-Order

**84.0 × 82.0 × 36.0 mm** · CNC 6061-T6 Aluminum · Ready for production handoff

<!--
Kalo Dial is frozen in CAD at 84.0 by 82.0 by 36.0 mm, backed by a complete brand and sonic identity, and ready for EVT validation and direct-to-studio pre-orders. Thank you — let's discuss next steps.
-->
