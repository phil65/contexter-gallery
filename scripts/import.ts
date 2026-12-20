/**
 * Importer for `contexter-gallery`:
 *   1. From `slopables` (CAD entries):
 *        bun run import --from-slopables ../slopables [--only slug1,slug2]
 *   2. From RepoDeck eval results (CAD, Animation or Music):
 *        bun run import --from-eval <results-dir> --type anim|cad|music [--add-all] [--generator tool@ver]
 *   3. From a bare artifacts folder of a music render (no RepoDeck run around it):
 *        bun run import --from-artifacts <artifacts-dir> --type music [--name N] [--slug S] [--generator tool@ver]
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type MusicTimeline, parseMusicJson } from "../src/lib/music-parse.ts";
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
  music: "contexter",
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

export function importFromEval(
  resultPaths: string[],
  type: EntryType,
  entriesDir: string,
  options: { addAll: boolean; generator?: string },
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
    if (!digest || digest.status !== "passed") continue;
    const checks = digest.checks ?? { passed: 0, total: 0 };
    if (checks.total === 0 || checks.passed !== checks.total) continue;

    const expDir = dirname(dirname(dirname(dirname(runDir))));
    const experiment = digest.experiment_id ?? basename(expDir);
    const sourceKey = `${experiment}/${digest.task_id}/${digest.server_id}/${digest.variant_id}/${digest.repeat}`;
    if (knownRuns.has(sourceKey)) continue;

    const artifactsDir = join(runDir, "artifacts");
    if (!existsSync(artifactsDir)) continue;
    const artifactFiles = readdirSync(artifactsDir);
    const primary =
      artifactFiles.find((f) => f.toLowerCase().endsWith(ext)) ??
      (type === "cad" ? artifactFiles.find((f) => f === "recipe.json") : undefined);
    if (!primary) continue;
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
    }

    if (!options.addAll) {
      console.log(`candidate [${type}] ${judgeScore ?? "-"}  ${displayName}  (${sourceKey})`);
      continue;
    }

    const slug = uniqueSlug(displayName, taken);
    const destDir = join(entriesDir, slug);
    if (type === "music") {
      copyMusicArtifacts(artifactsDir, destDir, slug);
    } else {
      mkdirSync(join(destDir, "source"), { recursive: true });
      const targetName = primary === "recipe.json" ? `${slug}.cad.json` : primary;
      copyFileSync(join(artifactsDir, primary), join(destDir, "source", targetName));
    }

    // Copy any companion SVGs for animations
    if (type === "anim") {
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
      checks,
    };

    const desc = `Generated during the \`${experiment}/${digest.task_id}\` evaluation run.`;
    writeFileSync(join(destDir, "entry.md"), serializeEntry(meta, desc));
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
      entries: { type: "string", default: "entries" },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help || (!values["from-slopables"] && !values["from-eval"] && !values["from-artifacts"])) {
    console.log(`Usage:
  bun run import --from-slopables <dir> [--only a,b] [--overwrite]
  bun run import --from-eval --type cad|anim|music <results-dir>... [--add-all] [--generator tool@ver]
  bun run import --from-artifacts <artifacts-dir> --type music [--name N] [--slug S] [--generator tool@ver] [--prompt P]`);
    process.exit(0);
  }

  const entriesDir = resolve(values.entries);
  if (values["from-slopables"]) {
    const only = values.only ? new Set(values.only.split(",").map((s) => s.trim()).filter(Boolean)) : undefined;
    const count = importFromSlopables(values["from-slopables"], entriesDir, only, values.overwrite);
    console.log(`imported ${count} CAD entries from ${values["from-slopables"]}`);
  } else if (values["from-eval"]) {
    if (!isEntryType(values.type)) throw new Error("--type must be cad, anim or music");
    const count = importFromEval(positionals, values.type, entriesDir, {
      addAll: values["add-all"],
      generator: values.generator,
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
