# Kalo Dial — Contributor & Agent Handoff Guide

## 1. Product Overview & Source of Truth

**Kalo Dial** (*"Turn to focus. Nothing else."*) is a screen-free, CNC-machined 6061-T6 anodized-aluminum desktop focus timer built as a **single universal SKU** with no device-specific adapters or regional display variants.

- **Mechanical Source of Truth**: [[cad/kalo-dial.scad]] (`84.0 × 82.0 × 36.0 mm`, `86.43 cm³` watertight 3-part assembly, `0.3 mm` axial running clearance).
- **Visual Source of Truth**: [[kalo-dial.brand.yml]] and the SVG lockups in `/files/brand/`.
- **Strategic Source of Truth**: [[strategy/decisions.collection]] for locked architecture decisions and [[strategy/roadmap.todo.md]] for active milestones.

Every external-facing deliverable (landing page, pitch deck, launch film, technical sheet, and audio tracks) must stay strictly synchronized with these sources of truth.

---

## 2. Where Everything Lives

| Path | Role |
| --- | --- |
| [[README.md]] | Executive landing page, quick specs, live embeds, and project index |
| [[AGENTS.md]] | Project-wide contributor and AI agent operating manual (this file) |
| [[kalo-dial.brand.yml]] | Canonical brand system (metadata, logos, palette, typography) |
| [[brand/icon.svg]] | Standalone concentric geometric mark (favicons, avatars, badges) |
| [[brand/logo.svg]] | Primary horizontal lockup for light surfaces (`chalk #F7F5F0`) |
| [[brand/logo-dark.svg]] | Inverted horizontal lockup for dark surfaces (`obsidian #181A1F`) |
| [[cad/kalo-dial.scad]] | Parametric OpenSCAD + BOSL2 3-part CAD assembly in real millimeters |
| [[media/kalo-dial-cad-view.svg]] | Orthographic & isometric technical elevation sheet derived from CAD |
| [[media/kalo-dial-launch.anim.html]] | 20-second `1280×720` HyperFrames launch film synced to the jingle |
| [[pitch/kalo-dial-pitch.slides.md]] | Investor & direct-to-studio launch pitch deck (Marp) |
| [[audio/kalo-dial-jingle.music.yaml]] | 20.0 s launch jingle (120 BPM, D major, 10 bars) |
| [[audio/kalo-dial-sonic-logo.music.yaml]] | 3.0 s sonic logo (160 BPM, D major, 2 bars) |
| [[diagrams/user-flow.mmd]] | Hardware & interaction loop flowchart |
| [[diagrams/launch-timeline.mmd]] | Concept-to-PVT Gantt production schedule |
| [[strategy/brainstorm.mindmap.md]] | Initial hardware concept evaluation & Kalo Dial selection |
| [[strategy/decisions.collection]] | Structured product, engineering, brand, and GTM decision log |
| [[strategy/roadmap.todo.md]] | Kanban roadmap board (`Done`, `In Progress`, `Next Up`) |

---

## 3. Brand Rules

All visual assets follow [[kalo-dial.brand.yml]].

### Color Palette

Always maintain **≥ 4.5:1** text contrast (WCAG AA). Use `amber` on light backgrounds and `glow` on dark backgrounds.

| Token | Hex | Usage |
| --- | --- | --- |
| `obsidian` | `#181A1F` | Primary dark surface, body foreground on light |
| `slate` | `#2B303A` | Secondary structural dark / anodized metal tone |
| `chalk` | `#F7F5F0` | Primary light background surface |
| `stone` | `#E6E1D6` | Subtle light cards, dividers, table rules |
| `muted` | `#5A606B` | Secondary captions and technical labels on light |
| `amber` | `#C84B11` | Primary brand accent & links on **light** surfaces |
| `glow` | `#F28C38` | Warm amber light-arc highlight & accent on **dark** surfaces |
| `sage` | `#2D7A56` | Success / verified states |
| `steel` | `#3A6EA5` | Informational callouts |
| `ochre` | `#B87414` | Warnings / EVT validation status |
| `crimson` | `#B83232` | Errors / critical alerts |

### Typography

- **Headings & UI**: `Inter` (bold headings in `obsidian`, `1.5` base line-height).
- **Dimensions, Specs & Codes**: `JetBrains Mono` (`0.9em` inline) — always use monospace for millimeter dimensions (`84.0 × 82.0 × 36.0 mm`), volumes (`86.43 cm³`), clearances (`0.3 mm`), and part codes.

### Logo & Asset Usage

- `brand/icon.svg` — standalone mark for compact placements.
- `brand/logo.svg` — horizontal lockup for light (`chalk`) backgrounds.
- `brand/logo-dark.svg` — horizontal lockup for dark (`obsidian`) backgrounds.
- **Slide decks**: MUST declare `brand: kalo-dial` in frontmatter and rely on the brand theme — do **not** override brand colors or font families with inline styles.
- **Animations**: MUST reference `../brand/logo-dark.svg` via `data-src` (never duplicate or hand-retype raw logo markup inside `.anim.html`).

### Voice & Tone

- Calm, tactile, precise, Dieter Rams-inspired minimalism.
- Lead with physical facts (dimensions, materials, gestures, light behavior). Avoid hype jargon, exclamation-heavy marketing fluff, and vague productivity clichés.

---

## 4. Sonic Identity Rules

Both audio assets — [[audio/kalo-dial-jingle.music.yaml]] and [[audio/kalo-dial-sonic-logo.music.yaml]] — share one unified musical identity:

- **Key**: **D major** (`key: D`).
- **Core 5-Note Signature Motif**: **`A4 → D5 → E5 → F#5 → A5`** — shared identically between the 20.0 s launch jingle hook and the 3.0 s sonic logo.
- **Timbre & Feel**: Tactile, warm, acoustic-electronic restraint (reminiscent of a precision rotary detent resolving into a soft warm harmonic bloom — never piercing piezo alarms).
- Any future UI cues, firmware sound tests, or video cuts must preserve D major and the `A4 → D5 → E5 → F#5 → A5` interval sequence.

---

## 5. CAD & Engineering Rules

- **Source File**: `/files/cad/kalo-dial.scad` (parametric OpenSCAD + BOSL2).
- **Coordinate & Geometry Standards**:
  - Assembly rests cleanly on `Z = 0` and is centered in X/Y (with the `2.0 mm` rear USB-C flat cut at `+Y`).
  - Must compile as a **watertight manifold** with clean tolerances between all three parts (base housing, frosted PC diffuser, 36-flute crown).
- **Current Verified Dimensions**:
  - Overall envelope: **`84.0 × 82.0 × 36.0 mm`**
  - Solid volume: **`86.43 cm³`**
  - Axial crown running clearance: **`0.3 mm`**
  - Crown geometry: `36` vertical flutes, `Ø 54.0 mm` concave thumb dish, 12-o'clock amber inlay, flush rear USB-C landing.
- **Mandatory Dimension Sync Protocol**: Whenever any CAD dimension changes in [[cad/kalo-dial.scad]]:
  1. Re-render `/files/cad/kalo-dial.scad` with `render` and verify watertight geometry and measured bounding box / volume.
  2. Update [[media/kalo-dial-cad-view.svg]] so every orthographic and isometric callout matches the new CAD numbers, then re-render it.
  3. Synchronize the exact `W × D × H mm` envelope figure across:
     - [[README.md]]
     - [[AGENTS.md]]
     - [[pitch/kalo-dial-pitch.slides.md]]
     - [[media/kalo-dial-launch.anim.html]]

---

## 6. Maintenance & Verification Workflow

1. **Always Render After Editing**: After modifying any visual, audio, diagram, slide, animation, or CAD file (`.svg`, `.mmd`, `.slides.md`, `.scad`, `.anim.html`, `.music.yaml`), run the `render` tool to visually or acoustically inspect the output and resolve **every** error and warning before marking work complete.
2. **Record Material Decisions**: Log any non-trivial product, mechanical, optical, firmware, brand, or go-to-market change in [[strategy/decisions.collection]] using `collection add /files/strategy/decisions.collection '{...}'` so rationale and alternatives remain traceable.
3. **Keep the Roadmap Current**: Move tasks across `Done`, `In Progress`, and `Next Up` in [[strategy/roadmap.todo.md]] whenever milestones finish or shift.
4. **Preserve Cross-File Integrity**: Use workspace wiki-links and live file embeds instead of copy-pasting source specs, and verify that all workspace links, brand logo paths, audio `data-src` references, and CAD dimensions stay consistent across `/files/`.
