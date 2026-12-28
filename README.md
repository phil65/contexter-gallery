# Contexter Gallery

A presentation-focused static gallery and machine-readable index (`index.json`) for AI-generated [Contexter](https://contexter.net) documents — starting with **Animations** (`.anim.html`), **Parametric CAD** (`.cad.json`), **Music** (`.music.yaml`), **Houses** (`.house.json`) and whole **Projects** (a Contexter project folder: README, brand, CAD model, music, launch film, pitch deck, plan), designed to expand cleanly to additional Contexter formats (slides, Typst, wiring harnesses, diagrams, maps, SVGs).

## What is in the repo

Only sources live in git. Per entry, one folder under `entries/<slug>/`:

```
entries/<slug>/
  entry.md       YAML frontmatter (`type`, `name`, `kind`, `tags`, `generator`, `prompt`, `source`, `judge`, ...) + description
  source/        Contexter-ready source file(s) with real extensions (`*.anim.html`, `*.svg`, `*.cad.json`, `*.music.yaml`, ...)
  media/         Optional pre-rendered previews (e.g. from an eval `post_run` hook)
```

A music entry needs its `media/`: the gallery can't synthesize audio, so it keeps what Contexter's
music evals render (`render-music-artifacts.ts`): `music.json` (format 1: the song's facts, sections,
tracks, every note with the offsets of its token in the source, and the waveform bins), the MP3 it
names (`song.mp3`) and `overview.png` (thumbnail and still). The source in `source/` must be the
very file `music.json` was made from (its offsets point into it; the build checks that they fit).

A house entry needs its `media/` too: drawing a house takes a graphics card, which the machine that
builds the gallery doesn't have. It keeps what Contexter's house evals draw
(`render-house-artifacts.ts`): pictures of the outside (`front.jpg`, `back.jpg`, `above.jpg`, and
`photo.jpg`, path traced, when the machine could), every floor cut open (`floor-1.jpg`, ...), a few
rooms (`room-1.jpg`, ...), the measured plans (`plan-1.svg`, ...), the film (`film.mp4`,
`contact-sheet.jpg`) and `house.json` (format 1): the facts counted in the house (area, floors,
rooms, things, light), which picture shows what, where the camera of the outside pictures stood, the
checks and remarks; the importer adds the run's calls, minutes, cost and the agent's closing report.
About 4 MB a house, most of it the film. `source/` has the house, its `.film.yaml` and the SVG
pictures it names. The page shows the pictures first; the 3D view
([formhouse](https://github.com/phil65/formhouse)'s `HouseView` and three.js, about 1 MB) is loaded
when the visitor asks for it, and draws the `.house.json` itself.

An animation on a 3D stage (a film from Contexter's film eval, `render-film-artifacts.ts`) needs its
`media/` as well: `film.mp4` (1080p with its sound, 5 to 15 MB), `preview.mp4` (small and silent, for
the card), `still.jpg`, `thumb.webp`, `contact-sheet.jpg` and `film.json` (format 1): the title, every
file of the film by its path, what was counted in it (songs, sounds, lines of code, what is on the
stage) and the checks; the importer adds the run's calls, minutes, cost and the agent's closing
report. `source/` has the film and the files it names, in their folders. The page plays the MP4:
running the stage itself would take Contexter's stage library and creatures, its CAD and board
builds and its sound synthesis, which the gallery's player doesn't have. Every other animation is
played live.

A project entry is a whole Contexter project: `source/` is the project folder as the agent left it
in `/files/` (its top-level `README.md` is the primary file and the landing page), `media/` holds
what Contexter's `launch-project` eval rendered of it (`render-launch-artifacts.ts`): the film
(`preview.mp4` with the jingle, `contact-sheet.png`), the deck (`deck.png`), `logo.png`, `cad.png`,
the diagrams (`diagram.png`, `diagram-2.png`, ...), the jingle (`music.json` + its MP3) and the sonic
logo (`sonic-logo.json` + its MP3), plus `project.json` (format 1, written by the importer): the
product name, which files the eval picked as jingle, sonic logo, CAD model (with its measured
size), deck and film, which picture shows which diagram, the run's checks (name, pass, detail), its
subagents (label, brief, status, calls, time, result), tool calls, time, cost and the agent's
closing report. The build copies the renders, makes the card pictures from the film's last second,
builds a `.cad.json` model with formcad (`formcad` in `project.json`; GLB for the 3D viewer, STEP,
3MF; a failed build keeps `cad.png`), fetches the README's icon from Iconify and zips the project.
The page shows the README with its workspace links (`[[name]]`, `![[name]]`) resolved to the parts
on the page or to the file in the source explorer (`#src:<path>`), then brand, deck, film, jingle
(the music viewer) and sonic logo, CAD model, diagrams, brainstorm, decision table and plan,
`AGENTS.md`, subagents, the agent's report and the checks.

Everything served by the site (thumbnails, stills, turntables, MP4 previews, standalone live players, GLB/STEP/3MF exports, `index.json`, and HTML pages) is built incrementally by `bun run build`.

## Commands

```bash
bun install
bun run prepare:entries          # entries/ -> public/built/ + public/index.json (cached in .cache/build/)
bun run dev                      # local Astro dev server
bun run build                    # prepare:entries + astro build -> dist/
bun run typecheck                # astro sync + bun check (.astro files too)
bun run lint                     # bun lint (own .ts files; .astro is not supported yet)
bun run fmt                      # bun fmt, never on entries/ (fmt:check only checks)
bun test                         # unit tests

# Importers
bun run import --from-slopables ../slopables
bun run import --from-eval --type anim ../contexter/evals/results/motion --add-all
bun run import --from-eval --type anim ../contexter/evals/results/film --add-all   # 3D films
bun run import --from-eval --type cad ../formcad/evals/results/freestyle --add-all
bun run import --from-eval --type music ../contexter/evals/results/music --add-all
bun run import --from-eval --type house ../contexter/evals/results/house --add-all [--group G]
bun run import --from-eval --type project ../contexter/evals/results/launch --add-all [--formcad 0.36.0]
bun run import --from-artifacts <run>/artifacts --type music [--name N] [--generator contexter@x.y.z]
```

`--from-eval` walks RepoDeck results (`<results>/<experiment>/<task>/<server>/<variant>/<repeat>/`
with `digest.json`, `run.json` for the prompt, `artifacts/`, and
`<results>/<experiment>/judgments/<task>.json` for the judge) and takes runs that passed every check.
Without `--add-all` it lists the candidates. Music runs also need `music.json` and the MP3 in
`artifacts/` (an invalid song has neither and is skipped); the song is copied to
`source/<slug>.music.yaml`, `music.json`, `song.mp3` and `overview.png` to `media/` (not the WAV or
`summary.md`). House runs need `house.json` and the pictures it names in `artifacts/`; like
projects, those with failed checks are taken too, and the page lists the failures. The sheets for the
judge (`outside.jpg`, `inside.jpg`) and `summary.md` stay behind. `--group` puts the entries of one
import into a group: of many rebuilds of the same building, only the best shows until "Show all". Project runs (`launch-project`) are judged as a whole, so a run with failed checks
is still a candidate (the page lists the failures); only a run that broke off (`status: error`) or
left no top-level `README.md` or no `artifacts/` is skipped. The project (`work/`, without
dot-folders such as `.contexter-eval/`) goes to `source/`, the renders and `project.json` to
`media/`; the slug comes from the product name (the brand's `meta.name`, else the README title). `--from-artifacts` makes a music entry from a bare artifacts folder (no digest:
no prompt, judge or checks).

## Machine index (`index.json`)

Every non-hidden entry is published in `index.json` (format `1`) with:

- `slug`, `type` (`"anim" | "cad" | "music" | "house" | "project"`), `name`, `kind`, `tags`, `summary`, `description`, `prompt`
- `default`, `selectionReason`, `featured`, `group`, `score`, `rating`, `model`, `source`, `judge`, `checks`
- `targetExt` (`.anim.html`, `.cad.json`, `.music.yaml`, `.house.json`; `README.md` for projects), `sourceFiles[]` (supporting multi-file entries such as an animation + companion SVGs, or every file of a project)
- `media` (`thumbnail`, `still`, `hover`, `viewer`, `video`; music: `audio` (MP3) and `timeline` (`music.json`, format 1, with the note events and waveform bins); houses: the film as `video`/`hover`; 3D films: the MP4 with its sound as `video`, a small silent one as `hover`; projects: the film as `video`/`hover`, the jingle as `audio`/`timeline`, the CAD model's GLB as `viewer`) and `downloads[]`
- Type-specific metadata (`cad`: params/components/steps/hasMotion; `anim`: width/height/duration/fps/clips/beats/variables/svgRefs, and for a 3D film `film` (lines, uses (what is on its stage), songs, sounds, sheet, checks, run, report); `music`: title/bpm/key/beatsPerBar/bars/duration/sections/tracks (name, instrument, notes)/events (count)/lufs/peakDb/rmsDb/bands; `house`: file/livingArea/storeys/floors/rooms/footprint/eaves/things/types/scene/film, `pictures` (photo, front, back, above, floors, rooms, filmStill, filmSheet), `views`, `plans`, `files` (pictures the house names), checks, warnings, run, report; `project`: product/tagline/icon/color, the parts by file (readme, agents, brand with colors, fonts and logos, cad with its size, deck, film, jingle and sonicLogo with their audio and timeline, diagrams with their pictures, mindmaps, collections, todos, notes), checks, delegates, run, report, and `assets` (icon, zip, logo, deck, filmSheet, cadImage, cadModel, cadStill, cadTurntable, cadStep, cad3mf))

Contexter can consume `index.json` either as a read-only VFS mount or to power an in-app Examples browser.

## Adding a new Contexter document type

1. Add the type metadata and detail interface in `src/lib/schema.ts`.
2. Add a parser in `src/lib/<type>-parse.ts` and a builder in `scripts/builders/<type>.ts`, wired into `scripts/build-entries.ts`.
3. Add a detail viewer component in `src/components/viewers/` and wire it into `src/pages/entries/[slug].astro`.
