# AGENTS.md

A presentation-focused static Astro gallery and machine-readable index (`index.json`) for Contexter documents (`anim`, `cad` and `music`). Read `README.md` for entry layout and commands.

## Commands

```bash
bun install
bun test
bun run typecheck
bun run prepare:entries    # entries/ -> public/built/ + public/index.json (needs bun, ffmpeg, playwright chromium)
bun run build              # prepare:entries + astro build -> dist/
bun run dev                # Astro dev server (run prepare:entries first)
```

## Layout

- `src/lib/schema.ts`: entry types (`cad`, `anim`, `music`), frontmatter parse/serialize, `index.json` contract (`INDEX_FORMAT = 1`).
- `src/lib/select.ts`: per-type curated default selection (featured + best per group up to `DEFAULT_PER_TYPE`).
- `src/lib/anim-parse.ts`: parses `.anim.html` metadata (dimensions, duration, clips, beats, variables, `<svg data-src>`), generates standalone live `player.html`.
- `src/lib/cad-parse.ts`: parses formcad `.cad.json` parameters and structure.
- `src/lib/music-parse.ts`: reads `music.json` (format 1, written by Contexter's music evals), never the YAML; `src/lib/music-player.ts`: source segmentation and the sounding-notes search for `MusicViewer`.
- `src/lib/markdown.ts`: safe Markdown rendering (raw HTML escaped, URL schemes checked).
- `src/lib/gallery.ts`: build-time loader for Astro pages.
- `scripts/build-entries.ts` + `scripts/builders/`: incremental build pipeline cached in `.cache/build/`, producing `public/built/` and `public/index.json`.
- `scripts/import.ts`: imports entries from `slopables`, RepoDeck eval result folders, or a bare music artifacts folder.
- `src/pages/index.astro`, `src/pages/entries/[slug].astro`, `src/components/`: Astro gallery UI and interactive viewers (`CadViewer`, `AnimViewer`, `MusicViewer`, `SourceExplorer`).

## Rules

- Keep only sources in git (`entries/<slug>/entry.md` + `source/`, plus `media/` where the gallery can't render itself: music entries keep `music.json`, `song.mp3` and `overview.png` there). Generated artifacts in `public/built/`, `public/index.json`, `dist/`, and `.cache/` are git-ignored and rebuilt by `bun run build`.
- `public/index.json` is a machine contract for Contexter (VFS mount / Examples UI): update `README.md` when changing it and bump `INDEX_FORMAT` in `src/lib/schema.ts` for breaking changes.
- Bump `BUILD_VERSION` in `scripts/build-entries.ts` whenever build outputs for unchanged sources change.
- Keep `src/lib/*` runtime-agnostic (works under both Bun scripts/tests and Astro's Node build — avoid `Bun.*` APIs inside `src/lib/`).
