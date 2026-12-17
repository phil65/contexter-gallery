/**
 * Importer for `contexter-gallery`:
 *   1. From `slopables` (CAD entries):
 *        bun run import --from-slopables ../slopables [--only slug1,slug2]
 *   2. From RepoDeck eval results (CAD or Animation):
 *        bun run import --from-eval <results-dir> --type anim|cad [--add-all] [--generator tool@ver]
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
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

function importFromEval(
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
    }

    if (!options.addAll) {
      console.log(`candidate [${type}] ${judgeScore ?? "-"}  ${displayName}  (${sourceKey})`);
      continue;
    }

    let slug = slugify(displayName);
    for (let n = 2; taken.has(slug); n++) slug = `${slugify(displayName)}-${n}`;
    taken.add(slug);

    const destDir = join(entriesDir, slug);
    mkdirSync(join(destDir, "source"), { recursive: true });
    const targetName = primary === "recipe.json" ? `${slug}.cad.json` : primary;
    copyFileSync(join(artifactsDir, primary), join(destDir, "source", targetName));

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
        `${digest.server?.name ?? (type === "cad" ? "formcad" : "contexter-motion")}@${digest.server?.version ?? digest.server_id}`,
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
      type: { type: "string" },
      "add-all": { type: "boolean", default: false },
      only: { type: "string" },
      overwrite: { type: "boolean", default: false },
      generator: { type: "string" },
      entries: { type: "string", default: "entries" },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help || (!values["from-slopables"] && !values["from-eval"])) {
    console.log(`Usage:
  bun run import --from-slopables <dir> [--only a,b] [--overwrite]
  bun run import --from-eval --type cad|anim <results-dir>... [--add-all] [--generator tool@ver]`);
    process.exit(0);
  }

  const entriesDir = resolve(values.entries);
  if (values["from-slopables"]) {
    const only = values.only ? new Set(values.only.split(",").map((s) => s.trim()).filter(Boolean)) : undefined;
    const count = importFromSlopables(values["from-slopables"], entriesDir, only, values.overwrite);
    console.log(`imported ${count} CAD entries from ${values["from-slopables"]}`);
  } else if (values["from-eval"]) {
    if (!isEntryType(values.type)) throw new Error("--type must be cad or anim");
    const count = importFromEval(positionals, values.type, entriesDir, {
      addAll: values["add-all"],
      generator: values.generator,
    });
    if (values["add-all"]) console.log(`added ${count} ${values.type} entries`);
  }
}
