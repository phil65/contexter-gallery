# Koto R1 — Project Instructions & Handoff Guide

You are picking up the **Koto R1** (CNC-machined rotary studio dial) hardware and launch workspace. Follow these rules so every physical, visual, and sonic artifact stays consistent.

## Brand Rules (`koto.brand.yml`)

- **Product Name:** Always write **Koto R1** (never `KOTO-1` or `Koto Dial`).
- **Palette:**
  - Bone Paper (light background): `#F6F4EF`
  - Machined Graphite (foreground / dark ground): `#16191D`
  - Slate Surface (dark card / Base Chassis): `#232830`
  - Brushed Titanium (secondary / Rotary Crown): `#7E8794`
  - Signal Vermilion (primary accent on light, >= 4.5:1 contrast): `#C43B1B`
  - Ember Vermilion (primary accent on dark): `#EE5A36`
- **Typography:** `Inter` for UI/headings/body and `JetBrains Mono` for exact dimensions, specs, and code. Both render identically in slides and HyperFrames (`launch.anim.html`).
- **Logos:** Use `brand/koto-logo.svg` on light surfaces, `brand/koto-logo-dark.svg` on dark surfaces, and `brand/koto-icon.svg` for square marks.
- **Slide Decks:** Set `brand: koto` in YAML frontmatter instead of hardcoding CSS colors or fonts.

## CAD & Dimension Sync (`koto-r1.cad.json`)

- **Single source of truth:** `koto-r1.cad.json` (`84 × 84 × 34 mm` overall; Base Chassis `84 × 84 × 18 mm`, Rotary Crown `55 × 55 × 18.5 mm`, Index Inlay `4.9 × 4.9 × 1.2 mm`).
- Always run `render /files/koto-r1.cad.json` and `cad inspect /files/koto-r1.cad.json --machinability` after any CAD edit. Keep all recipe `checks` passing (0.5 mm axial gap, >= 2.0 mm walls) and maintain >= R1.5 mm endmill clearance on flutes.
- After changing CAD geometry, regenerate the exported views so the pitch deck and launch film stay synchronized:
  - `convert /files/koto-r1.cad.json --to svg --view iso -o /files/koto-r1-iso.svg`
  - `convert /files/koto-r1.cad.json --to svg --view drawing -o /files/koto-r1-drawing.svg`

## Audio & Motion Rules

- **Shared Melodic Hook:** Both `jingle.music.yaml` (24.0 s, 120 BPM, key `Dm`) and `sonic-logo.music.yaml` (3.0 s, 160 BPM, key `Dm`) share the exact 5-note hook **`D5 A5 G5 F5 D5`**. Keep pitch classes and key (`Dm`) identical if editing either track.
- **Launch Film (`launch.anim.html`):** 1280×720 @ 30 fps, 24.0 s locked to `jingle.music.yaml` bar boundaries (`0, 4, 8, 14, 20 s`). Re-render `jingle.music.yaml` before re-rendering `launch.anim.html`.

## Workspace File Map

| File | Purpose |
| --- | --- |
| `/files/README.md` | Project landing page, product overview, live embeds |
| `/files/AGENTS.md` | These handoff and brand rules |
| `/files/brainstorm.mindmap.md` | Product brainstorm (4 candidates & selection rationale) |
| `/files/decisions.collection` | Structured engineering, brand, audio, and launch decision log |
| `/files/plan.todo.md` | Project board (completed deliverables & next EVT/launch steps) |
| `/files/koto.brand.yml` | Official `brand.yml` palette, typography, and SVG logo bindings |
| `/files/brand/koto-icon.svg`, `koto-logo.svg`, `koto-logo-dark.svg` | Brand SVG marks |
| `/files/koto-r1.cad.json` | Parametric formcad B-Rep assembly recipe (mm) |
| `/files/koto-r1-iso.svg`, `koto-r1-drawing.svg` | CAD-derived isometric & 4-view dimensioned SVG drawings |
| `/files/assembly-flow.mmd`, `launch-timeline.mmd` | Mermaid build/workflow flowchart and Gantt launch schedule |
| `/files/jingle.music.yaml`, `sonic-logo.music.yaml` | 24 s launch soundtrack and 3 s matching sonic logo |
| `/files/launch.anim.html` | 1280×720 24 s HyperFrames launch film |
| `/files/pitch.slides.md` | 8-slide Marp investor & manufacturing pitch deck |
