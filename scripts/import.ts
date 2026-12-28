/**
 * Importer for `contexter-gallery`:
 *   1. From `slopables` (CAD entries):
 *        bun run import --from-slopables ../slopables [--only slug1,slug2]
 *   2. From RepoDeck eval results (CAD, Animation or 3D film, Music, House or a whole Project):
 *        bun run import --from-eval <results-dir> --type anim|cad|music|house|project [--add-all] [--generator tool@ver]
 *   3. From a bare artifacts folder of a music render (no RepoDeck run around it):
 *        bun run import --from-artifacts <artifacts-dir> --type music [--name N] [--slug S] [--generator tool@ver]
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { hasStage } from "../src/lib/anim-parse.ts";
import { FILM_MEDIA, type FilmRecord, filmSummary, parseFilmJson } from "../src/lib/film-parse.ts";
import { type HouseRecord, houseSummary, parseHouseJson, picturePath } from "../src/lib/house-parse.ts";
import { type MusicTimeline, parseMusicJson } from "../src/lib/music-parse.ts";
import {
  classifyProjectFiles,
  PROJECT_JSON_FORMAT,
  parseBrand,
  parseReadme,
  type ProjectManifest,
  readmeSummary,
  sizeFromDetail,
} from "../src/lib/project-parse.ts";
import { FILM_JSON } from "./builders/anim.ts";
import { HOUSE_JSON, housePictures, isStillPicture } from "./builders/house.ts";
import { PROJECT_DEFAULT_FORMCAD, PROJECT_MANIFEST } from "./builders/project.ts";
import {
  type EntryMeta,
  type EntryType,
  ENTRY_TYPES,
  isEntryType,
  loadEntries,
  parseFrontmatter,
  serializeEntry,
  slugify,
} from "../src/lib/schema.ts";

function importFromSlopables(slopablesDir: string, entriesDir: string, only?: Set<string>, overwrite = false): number {
  const srcEntries = join(resolve(slopablesDir), "entries");
  if (!existsSync(srcEntries)) throw new Error(`No entries/ folder in ${slopablesDir}`);
  let added = 0;

  for (const dirent of readdirSync(srcEntries, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!dirent.isDirectory()) continue;
    const slug = dirent.name;
    if (only && !only.has(slug)) continue;

    const srcDir = join(srcEntries, slug);
    const mdPath = join(srcDir, "entry.md");
    const recipePath = join(srcDir, "recipe.json");
    if (!existsSync(mdPath) || !existsSync(recipePath)) continue;

    const destDir = join(entriesDir, slug);
    if (existsSync(destDir) && !overwrite) {
      console.log(`skip    ${slug} (exists)`);
      continue;
    }

    const { data, body } = parseFrontmatter(readFileSync(mdPath, "utf8"));
    const meta: EntryMeta = {
      type: "cad",
      name: String(data.name ?? slug),
      kind: String(data.kind ?? ""),
      tags: Array.isArray(data.tags) ? data.tags.map(String).filter(Boolean) : [],
      generator: String(data.generator ?? "formcad@0.34.2"),
      license: String(data.license ?? ""),
      added:
        data.added instanceof Date
          ? data.added.toISOString().slice(0, 10)
          : String(data.added ?? new Date().toISOString().slice(0, 10)),
      ...(data.group ? { group: String(data.group) } : {}),
      ...(data.featured === true ? { featured: true } : {}),
      ...(data.hidden === true ? { hidden: true } : {}),
      ...(typeof data.rating === "number" ? { rating: data.rating } : {}),
      ...(data.source ? { source: data.source as EntryMeta["source"] } : {}),
      ...(data.judge ? { judge: data.judge as EntryMeta["judge"] } : {}),
      ...(data.checks ? { checks: data.checks as EntryMeta["checks"] } : {}),
    };

    mkdirSync(join(destDir, "source"), { recursive: true });
    writeFileSync(join(destDir, "entry.md"), serializeEntry(meta, body));
    copyFileSync(recipePath, join(destDir, "source", `${slug}.cad.json`));
    console.log(`import  [cad] ${slug}`);
    added++;
  }
  return added;
}

/**
 * Why a music render's artifacts can't become an entry, or null when they can: the gallery
 * needs `music.json`, the song it was made from and the audio it names.
 */
export function musicArtifactsProblem(artifactsDir: string): string | null {
  const jsonPath = join(artifactsDir, "music.json");
  if (!existsSync(jsonPath)) return "no music.json";
  let timeline: MusicTimeline;
  try {
    timeline = parseMusicJson(readFileSync(jsonPath, "utf8"));
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
  if (!existsSync(join(artifactsDir, basename(timeline.source)))) return `no ${timeline.source}`;
  if (!timeline.audio) return "no audio (an invalid song, or the MP3 encode failed)";
  if (!existsSync(join(artifactsDir, basename(timeline.audio)))) return `no ${timeline.audio}`;
  return null;
}

/**
 * Copies a music render into an entry folder: the song to `source/<slug>.music.yaml` (byte for
 * byte: the timeline's offsets point into it), and `music.json`, the audio it names and
 * `overview.png` to `media/`. The WAV and `summary.md` stay behind.
 */
export function copyMusicArtifacts(artifactsDir: string, destDir: string, slug: string): MusicTimeline {
  const problem = musicArtifactsProblem(artifactsDir);
  if (problem) throw new Error(`${artifactsDir}: ${problem}`);
  const timeline = parseMusicJson(readFileSync(join(artifactsDir, "music.json"), "utf8"));
  mkdirSync(join(destDir, "source"), { recursive: true });
  mkdirSync(join(destDir, "media"), { recursive: true });
  copyFileSync(join(artifactsDir, basename(timeline.source)), join(destDir, "source", `${slug}.music.yaml`));
  const media = ["music.json", basename(timeline.audio!), "overview.png"];
  for (const file of media) {
    if (existsSync(join(artifactsDir, file))) copyFileSync(join(artifactsDir, file), join(destDir, "media", file));
  }
  return timeline;
}

function readMusicTitle(artifactsDir: string): string | undefined {
  try {
    return parseMusicJson(readFileSync(join(artifactsDir, "music.json"), "utf8")).title.trim() || undefined;
  } catch {
    return undefined;
  }
}

function uniqueSlug(name: string, taken: Set<string>): string {
  let slug = slugify(name);
  for (let n = 2; taken.has(slug); n++) slug = `${slugify(name)}-${n}`;
  taken.add(slug);
  return slug;
}

/** Creates a music entry from a bare artifacts folder (no digest, judge or prompt). */
export function importFromArtifacts(
  artifactsDir: string,
  entriesDir: string,
  options: { name?: string; slug?: string; generator?: string; prompt?: string; tags?: string[] } = {},
): string {
  const problem = musicArtifactsProblem(artifactsDir);
  if (problem) throw new Error(`${artifactsDir}: ${problem}`);
  const name = options.name ?? readMusicTitle(artifactsDir) ?? basename(resolve(artifactsDir, ".."));
  const taken = new Set(loadEntries(entriesDir).map((e) => e.slug));
  if (options.slug && taken.has(options.slug)) throw new Error(`entry ${options.slug} exists`);
  const slug = options.slug ?? uniqueSlug(name, taken);
  const destDir = join(entriesDir, slug);
  copyMusicArtifacts(artifactsDir, destDir, slug);
  const meta: EntryMeta = {
    type: "music",
    name,
    kind: "song",
    tags: options.tags ?? ["music"],
    generator: options.generator ?? "contexter@unknown",
    ...(options.prompt ? { prompt: options.prompt } : {}),
    license: "",
    added: new Date().toISOString().slice(0, 10),
  };
  writeFileSync(join(destDir, "entry.md"), serializeEntry(meta, `A song written as Contexter \`.music.yaml\`.`));
  return slug;
}

interface Digest {
  experiment_id: string;
  task_id: string;
  server_id: string;
  variant_id: string;
  repeat: number;
  status: string;
  checks?: { passed: number; total: number };
  server?: { name?: string; version?: string };
  agent?: { type?: string; model?: string };
}

interface Judgments {
  scores?: Record<string, { score: number; rank?: number; points?: { total?: number } }>;
}

const DEFAULT_TOOL: Record<EntryType, string> = {
  anim: "contexter-motion",
  cad: "formcad",
  house: "contexter",
  music: "contexter",
  project: "contexter",
};

const SKIP_DIRS = new Set(["work", "artifacts", "judgments", "node_modules"]);

function findRunDirs(paths: string[]): string[] {
  const found = new Set<string>();
  const walk = (dir: string, depth: number) => {
    if (existsSync(join(dir, "digest.json"))) {
      found.add(resolve(dir));
      return;
    }
    if (depth > 6) return;
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (d.isDirectory() && !SKIP_DIRS.has(d.name) && !d.name.startsWith(".") && !d.name.startsWith("_")) {
        walk(join(dir, d.name), depth + 1);
      }
    }
  };
  for (const p of paths) walk(p, 0);
  return [...found].sort();
}

function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return undefined;
  }
}

/** A project's files as the eval walks them: sorted, dot-files and dot-folders left out. */
export function listProjectFiles(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (d.name.startsWith(".") || d.name === "node_modules") continue;
    const full = join(dir, d.name);
    if (d.isDirectory()) out.push(...listProjectFiles(full, base));
    else if (d.isFile()) out.push(relative(base, full).replace(/\\/g, "/"));
  }
  return out.sort();
}

interface RunCheck {
  name: string;
  pass: boolean;
  detail?: string;
}

interface RunDelegate {
  id: string;
  label?: string;
  brief?: string;
  status?: string;
  duration_ms?: number;
  final_text?: string;
  tool_calls?: unknown[];
}

interface RunFile {
  turns?: { prompt?: string; answer?: string }[];
  checks?: RunCheck[];
  tool_calls?: unknown[];
  delegates?: RunDelegate[] | null;
  duration_ms?: number;
  cost_usd?: number;
}

/** Tool calls, minutes and cost of a run, rounded for reading. */
const runStats = (run: RunFile) => ({
  calls: run.tool_calls?.length ?? null,
  minutes: typeof run.duration_ms === "number" ? Math.round(run.duration_ms / 600) / 100 : null,
  costUsd: typeof run.cost_usd === "number" ? Math.round(run.cost_usd * 100) / 100 : null,
});

/** The agent's last message: its closing report. */
const closingReport = (run: RunFile): string | null =>
  [...(run.turns ?? [])]
    .reverse()
    .find((t) => t.answer?.trim())
    ?.answer?.trim() ?? null;

/** Reads the `house.json` of a house run, or says why the run can't become an entry. */
export function readHouseArtifacts(artifactsDir: string): { record: HouseRecord } | { problem: string } {
  const jsonPath = join(artifactsDir, HOUSE_JSON);
  if (!existsSync(jsonPath)) return { problem: `no ${HOUSE_JSON} (the post_run pictures)` };
  let record: HouseRecord;
  try {
    record = parseHouseJson(readFileSync(jsonPath, "utf8"));
  } catch (err) {
    return { problem: err instanceof Error ? err.message : String(err) };
  }
  const missing = [record.file, ...housePictures(record)].find((file) => !existsSync(join(artifactsDir, file)));
  if (missing) return { problem: `no ${missing}` };
  const active = housePictures(record).find((file) => !isStillPicture(join(artifactsDir, file)));
  if (active) return { problem: `${active} is more than a picture` };
  if (!record.pictures.front && !record.pictures.photo) return { problem: "no picture of the outside" };
  return { record };
}

/**
 * Copies a house run into an entry folder: the house, its film and the pictures it names (under
 * the names it knows them by) to `source/`, what the eval drew to `media/`, and `house.json` with
 * what only the run knows (calls, minutes, cost, the agent's report). The sheets made for the
 * judge and `summary.md` stay behind.
 */
export function copyHouseRun(runDir: string, destDir: string): HouseRecord {
  const artifactsDir = join(runDir, "artifacts");
  const found = readHouseArtifacts(artifactsDir);
  if ("problem" in found) throw new Error(`${runDir}: ${found.problem}`);
  const { record } = found;
  const copy = (from: string, folder: "source" | "media", to = from): boolean => {
    if (!existsSync(join(artifactsDir, from))) return false;
    const target = join(destDir, folder, to);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(artifactsDir, from), target);
    return true;
  };
  // A picture may be called like the house or its film: it gets another name then
  const taken: string[] = [];
  const isFree = (path: string) =>
    taken.every((other) => other !== path && !other.startsWith(`${path}/`) && !path.startsWith(`${other}/`));
  const take = (wanted: string): string => {
    let path = wanted;
    for (let n = 2; !isFree(path.toLowerCase()); n++) path = `pictures/${n}-${basename(wanted)}`;
    taken.push(path.toLowerCase());
    return path;
  };
  copy(record.file, "source", take(record.file));
  if (record.film) copy(record.film.file, "source", take(record.film.file));
  const files: Record<string, string> = {};
  for (const [name, file] of Object.entries(record.files)) {
    if (!existsSync(join(artifactsDir, file)) || !isStillPicture(join(artifactsDir, file))) continue;
    // Its own ending is kept: a picture called `wheel.html` would be served as a page
    const own = picturePath(name);
    const to = take(own && extname(own).toLowerCase() === extname(file).toLowerCase() ? own : file);
    if (copy(file, "source", to)) files[name] = to;
  }
  for (const file of housePictures(record)) copy(file, "media");
  if (record.film?.video) copy(record.film.video, "media");

  const run = readJson<RunFile>(join(runDir, "run.json")) ?? {};
  const raw = JSON.parse(readFileSync(join(artifactsDir, HOUSE_JSON), "utf8")) as Record<string, unknown>;
  const house = { ...raw, files, run: runStats(run), report: closingReport(run) };
  writeFileSync(join(destDir, "media", HOUSE_JSON), `${JSON.stringify(house, null, 2)}\n`);
  return record;
}

/** Reads the `film.json` of a film run, or says why the run can't become an entry. */
export function readFilmArtifacts(artifactsDir: string): { record: FilmRecord } | { problem: string } {
  let record: FilmRecord;
  try {
    record = parseFilmJson(readFileSync(join(artifactsDir, FILM_JSON), "utf8"));
  } catch (err) {
    return { problem: err instanceof Error ? err.message : String(err) };
  }
  const missing = [...Object.values(record.files), ...Object.values(FILM_MEDIA)].find(
    (file) => !existsSync(join(artifactsDir, file)),
  );
  if (missing) return { problem: `no ${missing}` };
  if (record.checks.some(({ name, pass }) => name === "own_work" && !pass)) {
    return { problem: "one of the skill's example films again" };
  }
  return { record };
}

/**
 * Copies a film run into an entry folder: the film and the files it names to `source/`, each at
 * its path in the project (it finds them by that), the MP4 and the pictures to `media/`, and
 * `film.json` with what only the run knows. The judge's sheet of movement and `summary.md` stay
 * behind.
 */
export function copyFilmRun(runDir: string, destDir: string): FilmRecord {
  const artifactsDir = join(runDir, "artifacts");
  const found = readFilmArtifacts(artifactsDir);
  if ("problem" in found) throw new Error(`${runDir}: ${found.problem}`);
  const copy = (from: string, to: string) => {
    const target = join(destDir, to);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(artifactsDir, from), target);
  };
  for (const [path, artifact] of Object.entries(found.record.files)) copy(artifact, join("source", path));
  for (const file of Object.values(FILM_MEDIA)) copy(file, join("media", file));

  const run = readJson<RunFile>(join(runDir, "run.json")) ?? {};
  const raw = JSON.parse(readFileSync(join(artifactsDir, FILM_JSON), "utf8")) as Record<string, unknown>;
  const film = { ...raw, run: runStats(run), report: closingReport(run) };
  writeFileSync(join(destDir, "media", FILM_JSON), `${JSON.stringify(film, null, 2)}\n`);
  return found.record;
}

/** Why a launch-project run can't become an entry, or null when it can. */
export function projectRunProblem(runDir: string): string | null {
  const workDir = join(runDir, "work");
  if (!existsSync(workDir)) return "no work/ folder (the project)";
  const files = listProjectFiles(workDir);
  if (!classifyProjectFiles(files).readme) return "no README.md at the top of the project";
  if (!existsSync(join(runDir, "artifacts"))) return "no artifacts/ (the post_run renders)";
  return null;
}

/** The product's name: the brand's `meta.name`, else the README's title. */
export function projectName(workDir: string, files: string[]): string | null {
  const parts = classifyProjectFiles(files);
  const fileSet = new Set(files);
  for (const b of parts.brands) {
    const name = parseBrand(readFileSync(join(workDir, b), "utf8"), b, fileSet).name;
    if (name) return name;
  }
  return parts.readme ? parseReadme(readFileSync(join(workDir, parts.readme), "utf8")).title : null;
}

/** The file a check's detail starts with (`file.ext: ...`), if the project has it. */
function checkedFile(checks: RunCheck[], name: string, files: Set<string>): string | null {
  const detail = checks.find((c) => c.name === name)?.detail ?? "";
  const file = /^([^:\s][^:]*?):\s/.exec(detail)?.[1];
  return file && files.has(file) ? file : null;
}

/** The project file with the same bytes as an artifact (the eval copies the songs it renders). */
function sameAs(artifact: string, workDir: string, candidates: string[]): string | null {
  if (!existsSync(artifact)) return null;
  const want = readFileSync(artifact);
  return candidates.find((c) => readFileSync(join(workDir, c)).equals(want)) ?? null;
}

/** Media of a project run the gallery keeps (the rest is derived or only for the judge). */
const PROJECT_MEDIA = ["preview.mp4", "contact-sheet.png", "deck.png", "logo.png", "cad.png"];

/**
 * Copies a launch-project run into an entry folder: the project (`work/`, without dot-folders)
 * to `source/`, the renders the viewer shows to `media/`, and `media/project.json` with what
 * only the run knows (checks, subagents, the agent's report, which files the eval picked).
 */
export function copyProjectRun(
  runDir: string,
  destDir: string,
  options: { product: string; formcad?: string },
): ProjectManifest {
  const problem = projectRunProblem(runDir);
  if (problem) throw new Error(`${runDir}: ${problem}`);
  const workDir = join(runDir, "work");
  const artifactsDir = join(runDir, "artifacts");
  const files = listProjectFiles(workDir);
  const fileSet = new Set(files);
  const parts = classifyProjectFiles(files);
  const run = readJson<RunFile>(join(runDir, "run.json")) ?? {};
  const checks = (run.checks ?? []).filter((c) => typeof c?.name === "string");

  for (const f of files) {
    const to = join(destDir, "source", f);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(workDir, f), to);
  }
  const mediaDir = join(destDir, "media");
  mkdirSync(mediaDir, { recursive: true });
  const copyArtifact = (name: string) => {
    if (!existsSync(join(artifactsDir, name))) return false;
    copyFileSync(join(artifactsDir, name), join(mediaDir, name));
    return true;
  };
  for (const name of PROJECT_MEDIA) copyArtifact(name);

  // Songs: the timeline and the MP3 it names (an invalid song has neither)
  for (const timelineName of ["music.json", "sonic-logo.json"]) {
    try {
      const t = parseMusicJson(readFileSync(join(artifactsDir, timelineName), "utf8"));
      copyArtifact(timelineName);
      if (t.audio) copyArtifact(basename(t.audio));
    } catch {
      // no valid timeline: nothing to copy
    }
  }

  // Diagrams: the eval renders the first three in sorted order as diagram.png, diagram-2.png, ...
  const diagrams: Record<string, string> = {};
  for (const [i, file] of parts.diagrams.slice(0, 3).entries()) {
    const image = i === 0 ? "diagram.png" : `diagram-${i + 1}.png`;
    if (copyArtifact(image)) diagrams[file] = image;
  }

  const cadFile = checkedFile(checks, "cad_builds", fileSet) ?? (parts.cads.length === 1 ? parts.cads[0]! : null);
  const cadDetail = checks.find((c) => c.name === "cad_builds")?.detail ?? "";
  const manifest: ProjectManifest = {
    format: PROJECT_JSON_FORMAT,
    product: options.product,
    jingle:
      checkedFile(checks, "jingle_valid", fileSet) ??
      sameAs(join(artifactsDir, "jingle.music.yaml"), workDir, parts.music),
    sonicLogo:
      checkedFile(checks, "logo_valid", fileSet) ??
      sameAs(join(artifactsDir, "sonic-logo.music.yaml"), workDir, parts.music),
    cad: cadFile ? { file: cadFile, size: sizeFromDetail(cadDetail) } : null,
    deck: checkedFile(checks, "deck_renders", fileSet) ?? (parts.decks.length === 1 ? parts.decks[0]! : null),
    film: checkedFile(checks, "film_valid", fileSet) ?? (parts.films.length === 1 ? parts.films[0]! : null),
    diagrams,
    formcad: options.formcad ?? PROJECT_DEFAULT_FORMCAD,
    checks: checks.map((c) => ({ name: c.name, pass: c.pass === true, detail: c.detail ?? "" })),
    delegates: (run.delegates ?? []).map((d) => ({
      id: d.id,
      label: d.label ?? null,
      brief: d.brief ?? "",
      status: d.status ?? "",
      calls: d.tool_calls?.length ?? 0,
      durationMs: d.duration_ms ?? null,
      result: d.final_text?.trim() || null,
    })),
    run: runStats(run),
    report: closingReport(run),
  };
  writeFileSync(join(mediaDir, PROJECT_MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

export function importFromEval(
  resultPaths: string[],
  type: EntryType,
  entriesDir: string,
  options: { addAll: boolean; generator?: string; formcad?: string; group?: string },
): number {
  const ext = ENTRY_TYPES[type].extension;
  const existing = loadEntries(entriesDir);
  const taken = new Set(existing.map((e) => e.slug));
  const knownRuns = new Set(
    existing
      .filter((e) => e.meta.source)
      .map((e) => {
        const s = e.meta.source!;
        return `${s.experiment}/${s.task}/${s.server ?? "?"}/${s.variant}/${s.repeat}`;
      }),
  );

  let added = 0;
  for (const runDir of findRunDirs(resultPaths)) {
    const digest = readJson<Digest>(join(runDir, "digest.json"));
    if (!digest) continue;
    const checks = digest.checks ?? { passed: 0, total: 0 };
    const isFilm = type === "anim" && existsSync(join(runDir, "artifacts", FILM_JSON));
    const showsFailedChecks = type === "project" || type === "house" || isFilm;
    if (showsFailedChecks) {
      // Judged as a whole: its failed checks are shown on the page, not a reason to leave it
      // out; a run that broke off (status error) is
      if (digest.status === "error" || checks.total === 0) {
        console.log(
          `skip    [${type}] ${runDir}: the run ${digest.status === "error" ? "broke off" : "has no checks"}`,
        );
        continue;
      }
    } else if (digest.status !== "passed" || checks.total === 0 || checks.passed !== checks.total) continue;

    const expDir = dirname(dirname(dirname(dirname(runDir))));
    const experiment = digest.experiment_id ?? basename(expDir);
    const sourceKey = `${experiment}/${digest.task_id}/${digest.server_id}/${digest.variant_id}/${digest.repeat}`;
    if (knownRuns.has(sourceKey)) continue;

    const artifactsDir = join(runDir, "artifacts");
    if (!existsSync(artifactsDir)) continue;
    const artifactFiles = readdirSync(artifactsDir);
    const primary =
      type === "project"
        ? "readme.md"
        : (artifactFiles.find((f) => f.toLowerCase().endsWith(ext)) ??
          (type === "cad" ? artifactFiles.find((f) => f === "recipe.json") : undefined));
    if (!primary) continue;
    if (type === "project") {
      const problem = projectRunProblem(runDir);
      if (problem) {
        console.log(`skip    [project] ${sourceKey}: ${problem}`);
        continue;
      }
    }
    const house = type === "house" ? readHouseArtifacts(artifactsDir) : null;
    if (house && "problem" in house) {
      console.log(`skip    [house] ${sourceKey}: ${house.problem}`);
      continue;
    }
    const film = isFilm ? readFilmArtifacts(artifactsDir) : null;
    if (film && "problem" in film) {
      console.log(`skip    [film] ${sourceKey}: ${film.problem}`);
      continue;
    }
    if (type === "anim" && !film && hasStage(readFileSync(join(artifactsDir, primary), "utf8"))) {
      console.log(`skip    [film] ${sourceKey}: a 3D stage, but no ${FILM_JSON} (the post_run film)`);
      continue;
    }
    if (type === "music") {
      const problem = musicArtifactsProblem(artifactsDir);
      if (problem) {
        console.log(`skip    [music] ${sourceKey}: ${problem}`);
        continue;
      }
    }

    const judgments = readJson<Judgments>(join(expDir, "judgments", `${digest.task_id}.json`));
    const runKey = `${digest.server_id}/${digest.variant_id}/${digest.repeat}`;
    const jScore = judgments?.scores?.[runKey];
    const judgeScore = jScore ? Math.round(100 / (1 + Math.exp(-jScore.score))) : undefined;

    const runJson = readJson<{ turns?: { prompt?: string; answer?: string }[] }>(join(runDir, "run.json"));
    const prompt = runJson?.turns?.[0]?.prompt?.trim();

    let displayName = `${digest.task_id} (${digest.variant_id} #${digest.repeat})`;
    if (type === "cad") {
      const parsed = readJson<{ name?: string }>(join(artifactsDir, primary));
      if (parsed?.name?.trim()) displayName = parsed.name.trim();
    } else if (type === "music") {
      displayName = readMusicTitle(artifactsDir) ?? displayName;
    } else if (house) {
      displayName = house.record.name;
    } else if (film) {
      displayName = film.record.title;
    } else if (type === "project") {
      const workDir = join(runDir, "work");
      displayName = projectName(workDir, listProjectFiles(workDir)) ?? displayName;
    }

    if (!options.addAll) {
      const extra = showsFailedChecks ? `  checks ${checks.passed}/${checks.total}` : "";
      console.log(`candidate [${type}] ${judgeScore ?? "-"}  ${displayName}${extra}  (${sourceKey})`);
      continue;
    }

    const slug = uniqueSlug(displayName, taken);
    const destDir = join(entriesDir, slug);
    let description = `Generated during the \`${experiment}/${digest.task_id}\` evaluation run.`;
    if (type === "music") {
      copyMusicArtifacts(artifactsDir, destDir, slug);
    } else if (house) {
      copyHouseRun(runDir, destDir);
      description = `${houseSummary(house.record)}\n\n${description}`;
    } else if (film) {
      copyFilmRun(runDir, destDir);
      description = `${filmSummary(film.record)}\n\n${description}`;
    } else if (type === "project") {
      copyProjectRun(runDir, destDir, { product: displayName, formcad: options.formcad });
      const readme = classifyProjectFiles(listProjectFiles(join(destDir, "source"))).readme!;
      const info = parseReadme(readFileSync(join(destDir, "source", readme), "utf8"));
      const summary = info.tagline ?? readmeSummary(info.body);
      if (summary) description = `${summary}\n\n${description}`;
    } else {
      mkdirSync(join(destDir, "source"), { recursive: true });
      const targetName = primary === "recipe.json" ? `${slug}.cad.json` : primary;
      copyFileSync(join(artifactsDir, primary), join(destDir, "source", targetName));
    }

    // Copy any companion SVGs for animations
    if (type === "anim" && !film) {
      for (const f of artifactFiles) {
        if (f.toLowerCase().endsWith(".svg")) {
          copyFileSync(join(artifactsDir, f), join(destDir, "source", f));
        }
      }
    }

    const meta: EntryMeta = {
      type,
      name: displayName,
      kind: digest.task_id,
      tags: [digest.task_id],
      generator:
        options.generator ??
        `${digest.server?.name ?? DEFAULT_TOOL[type]}@${digest.server?.version ?? digest.server_id}`,
      ...(prompt ? { prompt } : {}),
      license: "",
      added: new Date().toISOString().slice(0, 10),
      source: {
        experiment,
        task: digest.task_id,
        server: digest.server_id,
        variant: digest.variant_id,
        repeat: digest.repeat,
        agent: [digest.agent?.type, digest.agent?.model].filter(Boolean).join(" ") || undefined,
      },
      ...(judgeScore !== undefined
        ? {
            judge: {
              score: judgeScore,
              rank: jScore?.rank,
              of: Object.keys(judgments?.scores ?? {}).length,
              ...(typeof jScore?.points?.total === "number" ? { points: Math.round(jScore.points.total) } : {}),
            },
          }
        : {}),
      ...(options.group ? { group: options.group } : {}),
      checks: showsFailedChecks ? { passed: checks.passed, total: checks.total } : checks,
    };

    writeFileSync(join(destDir, "entry.md"), serializeEntry(meta, description));
    console.log(`added   [${type}] ${slug}`);
    added++;
  }
  return added;
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "from-slopables": { type: "string" },
      "from-eval": { type: "boolean", default: false },
      "from-artifacts": { type: "string" },
      name: { type: "string" },
      slug: { type: "string" },
      prompt: { type: "string" },
      type: { type: "string" },
      "add-all": { type: "boolean", default: false },
      only: { type: "string" },
      overwrite: { type: "boolean", default: false },
      generator: { type: "string" },
      formcad: { type: "string" },
      group: { type: "string" },
      entries: { type: "string", default: "entries" },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help || (!values["from-slopables"] && !values["from-eval"] && !values["from-artifacts"])) {
    console.log(`Usage:
  bun run import --from-slopables <dir> [--only a,b] [--overwrite]
  bun run import --from-eval --type cad|anim|music|house|project <results-dir>... [--add-all] [--group G] [--generator tool@ver] [--formcad ver]
  bun run import --from-artifacts <artifacts-dir> --type music [--name N] [--slug S] [--generator tool@ver] [--prompt P]`);
    process.exit(0);
  }

  const entriesDir = resolve(values.entries);
  if (values["from-slopables"]) {
    const only = values.only
      ? new Set(
          values.only
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        )
      : undefined;
    const count = importFromSlopables(values["from-slopables"], entriesDir, only, values.overwrite);
    console.log(`imported ${count} CAD entries from ${values["from-slopables"]}`);
  } else if (values["from-eval"]) {
    if (!isEntryType(values.type)) throw new Error("--type must be cad, anim, music, house or project");
    const count = importFromEval(positionals, values.type, entriesDir, {
      addAll: values["add-all"],
      generator: values.generator,
      formcad: values.formcad,
      group: values.group,
    });
    if (values["add-all"]) console.log(`added ${count} ${values.type} entries`);
  } else if (values["from-artifacts"]) {
    if (values.type !== "music") throw new Error("--from-artifacts supports --type music only");
    const slug = importFromArtifacts(values["from-artifacts"], entriesDir, {
      name: values.name,
      slug: values.slug,
      generator: values.generator,
      prompt: values.prompt,
    });
    console.log(`added   [music] ${slug}`);
  }
}
