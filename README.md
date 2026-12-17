# Contexter Gallery

A presentation-focused static gallery and machine-readable index (`index.json`) for AI-generated [Contexter](https://contexter.net) documents — starting with **Animations** (`.anim.html`) and **Parametric CAD** (`.cad.json`), designed to expand cleanly to additional Contexter formats (slides, Typst, wiring harnesses, diagrams, maps, SVGs).

## What is in the repo

Only sources live in git. Per entry, one folder under `entries/<slug>/`:

```
entries/<slug>/
  entry.md       YAML frontmatter (`type`, `name`, `kind`, `tags`, `generator`, `prompt`, `source`, `judge`, ...) + description
  source/        Contexter-ready source file(s) with real extensions (`*.anim.html`, `*.svg`, `*.cad.json`, ...)
  media/         Optional pre-rendered previews (e.g. from an eval `post_run` hook)
```

Everything served by the site (thumbnails, stills, turntables, MP4 previews, standalone live players, GLB/STEP/3MF exports, `index.json`, and HTML pages) is built incrementally by `bun run build`.

## Commands

```bash
bun install
bun run prepare:entries          # entries/ -> public/built/ + public/index.json (cached in .cache/build/)
bun run dev                      # local Astro dev server
bun run build                    # prepare:entries + astro build -> dist/
bun run typecheck                # astro check + tsc --noEmit
bun test                         # unit tests

# Importers
bun run import --from-slopables ../slopables
bun run import --from-eval --type anim ../contexter/evals/results/motion --add-all
bun run import --from-eval --type cad ../formcad/evals/results/freestyle --add-all
```

## Machine index (`index.json`)

Every non-hidden entry is published in `index.json` (format `1`) with:

- `slug`, `type` (`"anim" | "cad"`), `name`, `kind`, `tags`, `summary`, `description`, `prompt`
- `default`, `selectionReason`, `featured`, `group`, `score`, `rating`, `model`, `source`, `judge`, `checks`
- `targetExt` (`.anim.html`, `.cad.json`), `sourceFiles[]` (supporting multi-file entries such as an animation + companion SVGs)
- `media` (`thumbnail`, `still`, `hover`, `viewer`, `video`) and `downloads[]`
- Type-specific metadata (`cad`: params/components/steps/hasMotion; `anim`: width/height/duration/fps/clips/beats/variables/svgRefs)

Contexter can consume `index.json` either as a read-only VFS mount or to power an in-app Examples browser.

## Adding a new Contexter document type

1. Add the type metadata and detail interface in `src/lib/schema.ts`.
2. Add a parser in `src/lib/<type>-parse.ts` and a builder in `scripts/builders/<type>.ts`, wired into `scripts/build-entries.ts`.
3. Add a detail viewer component in `src/components/viewers/` and wire it into `src/pages/entries/[slug].astro`.
