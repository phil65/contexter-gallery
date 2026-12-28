# AGENTS.md

A presentation-focused static Astro gallery and machine-readable index (`index.json`) for Contexter documents (`anim`, `cad`, `music`, `house` and whole `project`s). Read `README.md` for entry layout and commands.

## Commands

```bash
bun install
bun test
bun run typecheck          # astro sync + bun check (.astro files too)
bun run lint               # bun lint, warnings fail
bun run fmt                # bun fmt on src/, scripts/, test/ only: entries/ and public/vendor/ stay as they are
bun run prepare:entries    # entries/ -> public/built/ + public/index.json (needs bun, ffmpeg, playwright chromium)
bun run build              # prepare:entries + astro build -> dist/
bun run dev                # Astro dev server (run prepare:entries first)
```

## Layout

- `src/lib/schema.ts`: entry types (`cad`, `anim`, `music`, `house`, `project`), frontmatter parse/serialize, `index.json` contract (`INDEX_FORMAT = 1`).
- `src/lib/select.ts`: per-type curated default selection (featured + best per group up to `DEFAULT_PER_TYPE`).
- `src/lib/anim-parse.ts`: parses `.anim.html` metadata (dimensions, duration, clips, beats, variables, `<svg data-src>`), generates standalone live `player.html`.
- `src/lib/film-parse.ts`: reads `media/film.json` (format 1, written by Contexter's film eval, `run` and `report` added by the importer) of an animation on a 3D stage (`hasStage`). Such an entry has no `player.html`: `scripts/builders/anim.ts` copies its MP4 (`media.video`, with sound) and the small preview (`media.hover`), and `FilmPanels` shows the rest. `src/lib/record.ts`: what the readers of the evals' JSON share.
- `src/lib/cad-parse.ts`: parses formcad `.cad.json` parameters and structure.
- `src/lib/music-parse.ts`: reads `music.json` (format 1, written by Contexter's music evals), never the YAML; `src/lib/music-player.ts`: source segmentation and the sounding-notes search for `MusicViewer`.
- `src/lib/house-parse.ts`: reads `media/house.json` (format 1, written by Contexter's house evals, `run` and `report` added by the importer), never the `.house.json`; `scripts/builders/house.ts` copies the pictures, plans and film. It may name only pictures, an MP4 and the two sources; an SVG must be a picture and nothing else (`isStillSvg`), since visitors can open it at the gallery's address. Only `HouseViewer`'s client script imports `formhouse` and `three`, dynamically, on a click: nothing else may, they are about 1 MB.
- `src/lib/project-parse.ts`: a Contexter project's parts (as the `launch-project` eval classifies them), README frontmatter, `.brand.yml`, `.collection` tables, workspace links (`[[name]]`, `![[name]]`) and `media/project.json` (format 1, written by the importer); `scripts/builders/project.ts` builds a project entry (renders, card pictures from the film, formcad model, Iconify icon, ZIP) and its `project` details for `index.json`.
- `src/lib/markdown.ts`: safe Markdown rendering (raw HTML escaped, URL schemes checked).
- `src/lib/gallery.ts`: build-time loader for Astro pages.
- `scripts/build-entries.ts` + `scripts/builders/`: incremental build pipeline cached in `.cache/build/`, producing `public/built/` and `public/index.json`.
- `scripts/import.ts`: imports entries from `slopables`, RepoDeck eval result folders (projects: `--type project` on `launch-project` runs, failed checks allowed; houses and 3D films likewise, but no copy of an example film), or a bare music artifacts folder.
- `src/pages/index.astro`, `src/pages/entries/[slug].astro`, `src/components/`: Astro gallery UI and interactive viewers (`CadViewer`, `AnimViewer`, `MusicViewer`, `HouseViewer`, `ProjectViewer` (reuses `MusicViewer` for the jingle and `CadViewer` for the model), `SourceExplorer` (opens a file for `#src:<path>` links)).

## Rules

- Keep only sources in git (`entries/<slug>/entry.md` + `source/`, plus `media/` where the gallery can't render itself: music entries keep `music.json`, `song.mp3` and `overview.png` there; house entries the eval's pictures, plans, film and `house.json`, about 4 MB; 3D films their MP4, pictures and `film.json`, about 9 MB; project entries the eval's renders and `project.json`, about 1.5 MB). Generated artifacts in `public/built/`, `public/index.json`, `dist/`, and `.cache/` are git-ignored and rebuilt by `bun run build`.
- `public/index.json` is a machine contract for Contexter (VFS mount / Examples UI): update `README.md` when changing it and bump `INDEX_FORMAT` in `src/lib/schema.ts` for breaking changes.
- Bump `BUILD_VERSION` in `scripts/build-entries.ts` whenever build outputs for unchanged sources change.
- Keep `src/lib/*` runtime-agnostic (works under both Bun scripts/tests and Astro's Node build — avoid `Bun.*` APIs inside `src/lib/`).
