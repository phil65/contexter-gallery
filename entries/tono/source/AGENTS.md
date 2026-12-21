# Tono Dock — Agent & Contributor Guide

Read this before modifying any file in this project.

## Product Summary

- **Brand:** `Tono`
- **Product:** **Tono Dock** — passive acoustic smartphone dock & desk valet
- **Measured CAD Envelope:** `136 × 88 × 76 mm` (`W × D × H`, centered in X/Y, resting on `z = 0`)
- **Assembly:** 9 watertight single-solid B-Rep bodies (`371.49 cm³` total):
  - Anodized Aluminum Body (`#272B33`)
  - Terracotta Silicone Liner Left & Right (`#B8431F`)
  - Brushed Brass Trim Left & Right (`#C89B54`)
  - Elastomer Desk Feet × 4 (`#181A1F`)

## Brand Rules (`tono.brand.yml`)

Always reference `tono.brand.yml` colors and fonts in slides, films, SVGs, and docs.

| Role | Name | Hex | Usage |
| --- | --- | --- | --- |
| Dark / ink on light | `obsidian` | `#181A1F` | Dark backgrounds, primary light-mode text |
| Elevated dark surface | `slate` | `#272B33` | Film cards, anodized body finish |
| Light background | `paper` | `#F5F3EE` | Slide light background, dark-mode text & CAD wireframes |
| Subtle surface | `mist` | `#E8E4DC` | Light-mode cards & dividers |
| Muted text (light) | `stone` | `#555963` | Secondary light-mode copy (>= 4.5:1 vs `paper`) |
| Muted text (dark) | `silver` | `#B8BCC4` | Secondary dark-mode copy |
| Primary accent (light) | `terracotta` | `#B8431F` | Links, buttons, silicone liner |
| Bright accent (dark) | `copper` | `#E06D44` | Accents & waves on `obsidian` backgrounds |
| Tertiary / success | `sage` | `#2E6F5E` | Secondary colorway & completed states |
| Metallic detail | `brass` | `#C89B54` | Front lip trim & technical callouts |

- **Typography (Bunny Fonts):** `Inter` (base & headings, bold tight tracking) and `JetBrains Mono` (dimensions, specs, labels).
- **Logos:**
  - Square mark: `brand/tono-mark.svg`
  - Light background: `brand/tono-logo.svg`
  - Dark background: `brand/tono-logo-dark.svg`
- **Voice:** Calm, precise, tactile, unhurried. Favor exact numbers (`136 × 88 × 76 mm`, `70°`, `0 W`) over hype.

## Directory Map

```text
/files/
├── README.md                              # Project landing page with live embeds
├── AGENTS.md                              # This guide
├── tono.brand.yml                         # Brand palette, fonts & logo paths
├── plan.todo.md                           # Kanban task board (Done / In Progress / Next)
├── brand/
│   ├── tono-mark.svg                      # 120×120 rounded square icon mark
│   ├── tono-logo.svg                      # Horizontal wordmark (light background)
│   └── tono-logo-dark.svg                 # Horizontal wordmark (dark background)
├── strategy/
│   ├── brainstorm.mindmap.md              # 6 ideas explored & why Tono Dock won
│   ├── product-decisions.collection       # Decision log (table + board views)
│   └── launch-timeline.mmd                # Gantt roadmap to Batch 1
├── design/
│   └── acoustic-flow.mmd                  # Acoustic, USB-C & stylus flow diagram
├── cad/
│   ├── tono-dock.cad.json                 # Parametric formcad recipe (source of truth)
│   ├── tono-dock-drawing.svg              # Dimensioned 4-view SVG sheet
│   ├── tono-dock-iso.svg                  # Dark-stroke iso vector (cleaned for fast embed)
│   ├── tono-dock-iso-light.svg            # Light-stroke iso vector for dark film
│   ├── tono-dock-front.svg                # Dark-stroke front elevation
│   ├── tono-dock-front-light.svg          # Light-stroke front elevation
│   ├── tono-dock-right.svg                # Dark-stroke side profile
│   └── tono-dock-right-light.svg          # Light-stroke side profile
├── audio/
│   ├── tono-jingle.music.yaml             # 20 s launch jingle (D major, 120 BPM, 10 bars)
│   └── tono-sonic-logo.music.yaml         # 3 s sonic logo (D major, 80 BPM, 1 bar)
├── film/
│   └── tono-launch.anim.html              # 20 s 1280×720 launch film (anime.js 5 + jingle)
└── pitch/
    └── tono-pitch.slides.md               # 9-slide Marp deck using `brand: tono`
```

## Sonic Identity Rule

Both music compositions share the exact same key (**D major**) and signature 4-note melody:

- **Motif:** `D5 – F#5 – A5 – B5`
- **Sonic logo** (`audio/tono-sonic-logo.music.yaml`): `80 BPM`, 1 bar = **`3.0 s`**, plays `D5 F#5 A5 B5` held on `Dmaj7`.
- **Launch jingle** (`audio/tono-jingle.music.yaml`): `120 BPM`, 10 bars = **`20.0 s`**, opens the `reveal`, `lift`, and `outro` hooks with `D5 F#5 A5 B5`.

If you change the melody or key in one file, update the other to match.

## Editing & Verification Rules

1. **CAD (`cad/tono-dock.cad.json`):** Keep `outputs` as single-solid parts and preserve all 8 `apart` clearance `checks`. Always call `render` after changes and confirm `Geometry: ok`. If you change dimensions, regenerate the SVGs via:
   ```bash
   convert /files/cad/tono-dock.cad.json --to svg --view front --hidden no -o /files/cad/tono-dock-front.svg
   convert /files/cad/tono-dock.cad.json --to svg --view right --hidden no -o /files/cad/tono-dock-right.svg
   convert /files/cad/tono-dock.cad.json --to svg --view iso --hidden no -o /files/cad/tono-dock-iso.svg
   convert /files/cad/tono-dock.cad.json --to svg --view drawing -o /files/cad/tono-dock-drawing.svg
   ```
   Remember to strip microscopic sub-`0.3 mm` polyline segments from `tono-dock-iso.svg` before updating `tono-dock-iso-light.svg` so HyperFrames inlining stays well under XML limits.
2. **Slides (`pitch/tono-pitch.slides.md`):** Keep `brand: tono` in frontmatter. Never override colors/fonts inline. Run `render` and resolve every overflow/clipping warning.
3. **Film (`film/tono-launch.anim.html`):** Keep `data-duration="20"` aligned to the 20 s jingle. All motion must be seek-safe on one paused `anime.createTimeline({ autoplay: false })`. No external URLs, timers, or `Math.random()`.
4. **Audio (`audio/*.music.yaml`):** Run `render` after edits; keep peak under `-3 dBFS` with zero `audio_hot` or `audio_silent_gap` warnings.
5. **Known open DFM items:** See `plan.todo.md` (`In Progress` / `Next`) and `strategy/product-decisions.collection` (`validating` rows) — verify CNC undercut tooling for the horizontal horn ducts and silicone liner press-fit tolerance before ordering EVT prototypes.
