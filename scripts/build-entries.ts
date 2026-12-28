/**
 * Incremental entry builder:
 *   entries/<slug>/  -->  .cache/build/<slug>/  -->  public/built/<slug>/ + public/index.json
 *
 * Run with:
 *   bun run scripts/build-entries.ts [--entries entries] [--out public/built] [--index public/index.json]
 */
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseAnimDetails } from "../src/lib/anim-parse.ts";
import { parseCadDetails } from "../src/lib/cad-parse.ts";
import { FILM_MEDIA } from "../src/lib/film-parse.ts";
import { musicDetails, parseMusicJson } from "../src/lib/music-parse.ts";
import { summarizeMarkdown } from "../src/lib/markdown.ts";
import {
  type DownloadAsset,
  type Entry,
  ENTRY_TYPE_ORDER,
  ENTRY_TYPES,
  type EntryType,
  type FileAsset,
  type GalleryEntry,
  type GalleryIndex,
  INDEX_FORMAT,
  loadEntries,
  type SourceFileAsset,
  splitGenerator,
} from "../src/lib/schema.ts";
import { selectDefaults } from "../src/lib/select.ts";
import { ANIM_HOMEPAGE, buildAnimArtifacts, filmDetails } from "./builders/anim.ts";
import { buildCadArtifacts, CAD_HOMEPAGE, ensureFormcad } from "./builders/cad.ts";
import { buildHouseArtifacts, HOUSE_HOMEPAGE, houseDetails } from "./builders/house.ts";
import { buildMusicArtifacts, MUSIC_HOMEPAGE, MUSIC_OUTPUTS } from "./builders/music.ts";
import {
  buildProjectArtifacts,
  PROJECT_DEFAULT_FORMCAD,
  PROJECT_HOMEPAGE,
  projectDetails,
  readProjectManifest,
} from "./builders/project.ts";

const HOMEPAGES: Record<EntryType, string> = {
  anim: ANIM_HOMEPAGE,
  cad: CAD_HOMEPAGE,
  house: HOUSE_HOMEPAGE,
  music: MUSIC_HOMEPAGE,
  project: PROJECT_HOMEPAGE,
};

const SOURCE_DESCRIPTIONS: Record<EntryType, string> = {
  anim: "HyperFrames HTML source (Contexter .anim.html)",
  cad: "Parametric formcad recipe (Contexter .cad.json)",
  house: "The house as data (Contexter .house.json)",
  music: "Declarative multi-track song (Contexter .music.yaml)",
  project: "The project's landing page (Contexter README.md)",
};

/** Bump whenever build output format/quality changes so cached entries rebuild. */
export const BUILD_VERSION = 2;

const STAMP = "build.json";

interface BuildStamp {
  hash: string;
  type: EntryType;
  generator: string;
  ms: number;
  files: string[];
  /** Set when an optional step (e.g. icon download or CAD build) failed so the next build retries. */
  incomplete?: boolean;
}

function listFilesRecursive(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const d of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, d.name);
    if (d.isDirectory()) out.push(...listFilesRecursive(full, base));
    else if (d.isFile()) out.push(relative(base, full).replace(/\\/g, "/"));
  }
  return out;
}

function findPrimarySource(entry: Entry): { relPath: string; fullPath: string; allFiles: string[] } {
  const ext = ENTRY_TYPES[entry.meta.type].extension;
  const files = listFilesRecursive(entry.sourceDir);
  // A project's primary file is its top-level README.md, not any README in a subfolder
  const primary =
    entry.meta.type === "project"
      ? files.find((f) => f.toLowerCase() === ext.toLowerCase())
      : files.find((f) => f.toLowerCase().endsWith(ext));
  if (!primary) {
    throw new Error(`${entry.slug}: no ${ext} file found in source/ (found: ${files.join(", ") || "none"})`);
  }
  return { relPath: primary, fullPath: join(entry.sourceDir, primary), allFiles: files };
}

function hashEntry(entry: Entry, sourceFiles: string[]): string {
  const h = createHash("sha256");
  h.update(`${entry.meta.type}\0${entry.meta.generator}\0${BUILD_VERSION}\0`);
  for (const rel of sourceFiles) {
    h.update(`s:${rel}\0`);
    h.update(readFileSync(join(entry.sourceDir, rel)));
  }
  if (entry.mediaDir) {
    for (const rel of listFilesRecursive(entry.mediaDir)) {
      h.update(`m:${rel}\0`);
      h.update(readFileSync(join(entry.mediaDir, rel)));
    }
  }
  return h.digest("hex").slice(0, 16);
}

function isCacheFresh(cacheEntryDir: string, hash: string): boolean {
  try {
    const stamp = JSON.parse(readFileSync(join(cacheEntryDir, STAMP), "utf8")) as Partial<BuildStamp>;
    return (
      stamp.hash === hash &&
      stamp.incomplete !== true &&
      Array.isArray(stamp.files) &&
      stamp.files.length > 0 &&
      stamp.files.every((f) => typeof f === "string" && existsSync(join(cacheEntryDir, f)))
    );
  } catch {
    return false;
  }
}

async function pool<T, R>(items: T[], jobs: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, items.length) }, worker));
  return results;
}

function copyTree(srcDir: string, dstDir: string, files: string[]): void {
  for (const rel of files) {
    const dst = join(dstDir, rel);
    mkdirSync(join(dst, ".."), { recursive: true });
    copyFileSync(join(srcDir, rel), dst);
  }
}

function fileAsset(outDir: string, relBase: string, file: string): FileAsset | undefined {
  const full = join(outDir, file);
  if (!existsSync(full)) return undefined;
  return { path: `${relBase}/${file}`, bytes: statSync(full).size };
}

export async function buildEntries(options: {
  entriesDir: string;
  outDir: string;
  indexPath: string;
  cacheDir: string;
  toolsDir: string;
  vendorDir: string;
  jobs?: number;
  log?: (line: string) => void;
}): Promise<GalleryIndex> {
  const { entriesDir, outDir, indexPath, cacheDir, toolsDir, vendorDir } = options;
  const jobs = options.jobs ?? Math.max(1, Math.min(3, availableParallelism()));
  const log = options.log ?? console.log;

  const entries = loadEntries(entriesDir).filter((e) => !e.meta.hidden);
  mkdirSync(cacheDir, { recursive: true });

  const planned = entries.map((entry) => {
    const src = findPrimarySource(entry);
    const hash = hashEntry(entry, src.allFiles);
    const cacheEntryDir = join(cacheDir, entry.slug);
    return {
      entry,
      ...src,
      hash,
      cacheEntryDir,
      fresh: isCacheFresh(cacheEntryDir, hash),
    };
  });

  // Drop stale cache directories for removed entries
  const validSlugs = new Set(entries.map((e) => e.slug));
  for (const name of readdirSync(cacheDir)) {
    if (!validSlugs.has(name)) rmSync(join(cacheDir, name), { recursive: true, force: true });
  }

  // Pre-install formcad versions serially so parallel builds never race on npm install
  const formcadVersions = new Set<string>();
  for (const p of planned) {
    if (p.fresh) continue;
    if (p.entry.meta.type === "project") {
      const manifest = readProjectManifest(p.entry.mediaDir, p.entry.slug);
      if (manifest.cad?.file.toLowerCase().endsWith(".cad.json")) {
        formcadVersions.add(manifest.formcad ?? PROJECT_DEFAULT_FORMCAD);
      }
      continue;
    }
    if (p.entry.meta.type !== "cad") continue;
    if (p.entry.mediaDir && existsSync(join(p.entry.mediaDir, "model.glb"))) continue;
    const { tool, version } = splitGenerator(p.entry.meta.generator);
    if (tool === "formcad") formcadVersions.add(version);
  }
  for (const v of formcadVersions) await ensureFormcad(v, toolsDir);

  await pool(planned, jobs, async (p) => {
    const slug = p.entry.slug;
    if (p.fresh) {
      log(`cached  [${p.entry.meta.type}] ${slug}`);
      return;
    }
    const tmp = `${p.cacheEntryDir}.tmp`;
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    const started = performance.now();
    let incomplete = false;
    try {
      if (p.entry.meta.type === "cad") {
        const { version } = splitGenerator(p.entry.meta.generator);
        await buildCadArtifacts({
          sourcePath: p.fullPath,
          mediaDir: p.entry.mediaDir,
          outDir: tmp,
          version,
          toolsDir,
        });
      } else if (p.entry.meta.type === "anim") {
        await buildAnimArtifacts({
          slug,
          sourcePath: p.fullPath,
          sourceDir: p.entry.sourceDir,
          mediaDir: p.entry.mediaDir,
          vendorDir,
          outDir: tmp,
        });
      } else if (p.entry.meta.type === "music") {
        await buildMusicArtifacts({
          sourcePath: p.fullPath,
          mediaDir: p.entry.mediaDir,
          outDir: tmp,
        });
      } else if (p.entry.meta.type === "house") {
        await buildHouseArtifacts({ slug, sourceDir: p.entry.sourceDir, mediaDir: p.entry.mediaDir, outDir: tmp });
      } else if (p.entry.meta.type === "project") {
        ({ incomplete } = await buildProjectArtifacts({
          slug,
          sourceDir: p.entry.sourceDir,
          sourceFiles: p.allFiles,
          mediaDir: p.entry.mediaDir,
          outDir: tmp,
          toolsDir,
          log,
        }));
      }
      const produced = readdirSync(tmp)
        .filter((f) => f !== STAMP && !f.startsWith("_"))
        .sort();
      const ms = Math.round(performance.now() - started);
      const stamp: BuildStamp = {
        hash: p.hash,
        type: p.entry.meta.type,
        generator: p.entry.meta.generator,
        ms,
        files: produced,
        ...(incomplete ? { incomplete: true } : {}),
      };
      writeFileSync(join(tmp, STAMP), `${JSON.stringify(stamp, null, 2)}\n`);
      rmSync(p.cacheEntryDir, { recursive: true, force: true });
      renameSync(tmp, p.cacheEntryDir);
      log(`built   [${p.entry.meta.type}] ${slug} in ${(ms / 1000).toFixed(1)} s`);
    } catch (err) {
      rmSync(tmp, { recursive: true, force: true });
      throw err;
    }
  });

  // Publish all built artifacts + sources cleanly into `public/built/<slug>/`
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const selections = selectDefaults(
    entries.map((e) => ({
      slug: e.slug,
      type: e.meta.type,
      group: e.meta.group,
      featured: e.meta.featured,
      score: e.meta.judge?.score,
    })),
  );

  const builtEntries: GalleryEntry[] = planned.map((p) => {
    const { entry } = p;
    const relBase = `built/${entry.slug}`;
    const destDir = join(outDir, entry.slug);
    mkdirSync(destDir, { recursive: true });

    // Copy built media/exports
    const stamp = JSON.parse(readFileSync(join(p.cacheEntryDir, STAMP), "utf8")) as BuildStamp;
    for (const file of stamp.files) {
      copyFileSync(join(p.cacheEntryDir, file), join(destDir, file));
    }

    // Copy Contexter source files into `built/<slug>/source/`
    const srcDest = join(destDir, "source");
    copyTree(entry.sourceDir, srcDest, p.allFiles);

    const sourceFiles: SourceFileAsset[] = p.allFiles.map((name) => ({
      name,
      primary: name === p.relPath,
      path: `${relBase}/source/${name}`,
      bytes: statSync(join(entry.sourceDir, name)).size,
    }));

    const thumb = fileAsset(destDir, relBase, "thumb.webp");
    const still = fileAsset(destDir, relBase, "still.webp");
    const turntable = fileAsset(destDir, relBase, "turntable.webp");
    const glb = fileAsset(destDir, relBase, "model.glb");
    const step = fileAsset(destDir, relBase, "model.step");
    const threeMf = fileAsset(destDir, relBase, "model.3mf");
    const player = fileAsset(destDir, relBase, "player.html");
    const preview = fileAsset(destDir, relBase, "preview.mp4");
    const film = entry.meta.type === "anim" ? filmDetails({ mediaDir: entry.mediaDir, destDir, relBase }) : null;
    // The preview of a 3D film is small and silent, for its card: the page plays the film
    const video = (film && fileAsset(destDir, relBase, FILM_MEDIA.video)) ?? preview;
    const audio = fileAsset(destDir, relBase, MUSIC_OUTPUTS.audio);
    const timeline = fileAsset(destDir, relBase, MUSIC_OUTPUTS.timeline);
    const project =
      entry.meta.type === "project"
        ? projectDetails({
            sourceDir: entry.sourceDir,
            sourceFiles: p.allFiles,
            mediaDir: entry.mediaDir,
            destDir,
            relBase,
            slug: entry.slug,
          })
        : undefined;

    const house =
      entry.meta.type === "house"
        ? houseDetails({ mediaDir: entry.mediaDir, destDir, relBase, slug: entry.slug })
        : undefined;

    const downloads: DownloadAsset[] = [];
    if (entry.meta.type === "cad") {
      if (step) downloads.push({ id: "step", label: "STEP", description: "Exact B-Rep for CAD apps", ...step });
      if (threeMf)
        downloads.push({ id: "3mf", label: "3MF", description: "Ready for 3D printing slicers", ...threeMf });
      if (glb) downloads.push({ id: "glb", label: "GLB", description: "3D mesh for viewers and the web", ...glb });
    } else if (entry.meta.type === "anim") {
      if (video)
        downloads.push({
          id: "mp4",
          label: film ? "Film (MP4)" : "MP4 Video",
          description: film ? "The whole film with its sound" : "Rendered H.264 preview clip",
          ...video,
        });
    } else if (entry.meta.type === "music") {
      if (audio) downloads.push({ id: "mp3", label: "MP3", description: "Rendered song, 48 kHz stereo", ...audio });
    } else if (house) {
      if (video)
        downloads.push({ id: "mp4", label: "Flight (MP4)", description: "Through and around the house", ...video });
      for (const plan of house.plans)
        downloads.push({
          id: `plan-${plan.floor}`,
          label: `Plan: ${plan.name}`,
          description: "Measured, as SVG",
          ...plan.image,
        });
    } else if (project) {
      const a = project.assets;
      if (a.zip)
        downloads.push({
          id: "zip",
          label: "Project (ZIP)",
          description: `All ${project.files} project files`,
          ...a.zip,
        });
      if (video)
        downloads.push({
          id: "mp4",
          label: "Launch film (MP4)",
          description: "With the jingle as its soundtrack",
          ...video,
        });
      if (audio)
        downloads.push({
          id: "mp3",
          label: "Jingle (MP3)",
          description: project.jingle?.title ?? "The jingle",
          ...audio,
        });
      const sonic = project.sonicLogo?.audio;
      if (sonic)
        downloads.push({
          id: "sonic-mp3",
          label: "Sonic logo (MP3)",
          description: project.sonicLogo?.title ?? "The sonic logo",
          ...sonic,
        });
      if (a.cadStep)
        downloads.push({ id: "step", label: "CAD (STEP)", description: "Exact B-Rep for CAD apps", ...a.cadStep });
      if (a.cad3mf)
        downloads.push({ id: "3mf", label: "CAD (3MF)", description: "Ready for 3D printing slicers", ...a.cad3mf });
    }
    const primarySource = sourceFiles.find((f) => f.primary)!;
    downloads.push({
      id: "source",
      label: primarySource.name,
      description: SOURCE_DESCRIPTIONS[entry.meta.type],
      path: primarySource.path,
      bytes: primarySource.bytes,
    });

    const primaryText = readFileSync(p.fullPath, "utf8");
    const cad = entry.meta.type === "cad" ? parseCadDetails(primaryText) : undefined;
    const anim = entry.meta.type === "anim" ? parseAnimDetails(primaryText) : undefined;
    const music =
      entry.meta.type === "music" && timeline
        ? musicDetails(parseMusicJson(readFileSync(join(destDir, MUSIC_OUTPUTS.timeline), "utf8")))
        : undefined;
    const sel = selections.get(entry.slug)!;

    return {
      slug: entry.slug,
      type: entry.meta.type,
      name: entry.meta.name,
      kind: entry.meta.kind,
      tags: entry.meta.tags,
      summary: summarizeMarkdown(entry.description),
      description: entry.description,
      prompt: entry.meta.prompt ?? null,
      generator: entry.meta.generator,
      generatorHomepage: HOMEPAGES[entry.meta.type],
      license: entry.meta.license,
      added: entry.meta.added,
      default: sel.default,
      selectionReason: sel.reason,
      score: entry.meta.judge?.score ?? null,
      group: entry.meta.group ?? null,
      featured: entry.meta.featured ?? false,
      rating: entry.meta.rating ?? null,
      model: entry.meta.source ? { variant: entry.meta.source.variant, agent: entry.meta.source.agent ?? null } : null,
      source: entry.meta.source ?? null,
      judge: entry.meta.judge ?? null,
      checks: entry.meta.checks ?? null,
      page: `entries/${entry.slug}/`,
      targetExt: ENTRY_TYPES[entry.meta.type].extension,
      sourceFiles,
      media: {
        ...(thumb ? { thumbnail: thumb } : {}),
        ...(still ? { still } : {}),
        ...(turntable
          ? { hover: { ...turntable, kind: "image" as const } }
          : preview
            ? { hover: { ...preview, kind: "video" as const } }
            : {}),
        ...(project?.assets.cadModel
          ? { viewer: { ...project.assets.cadModel, kind: "glb" as const } }
          : glb
            ? { viewer: { ...glb, kind: "glb" as const } }
            : player
              ? { viewer: { ...player, kind: "player" as const } }
              : {}),
        ...(video ? { video } : {}),
        ...(audio ? { audio } : {}),
        ...(timeline ? { timeline } : {}),
      },
      downloads,
      ...(cad ? { cad } : {}),
      ...(anim ? { anim: { ...anim, ...(film ? { film } : {}) } } : {}),
      ...(music ? { music } : {}),
      ...(house ? { house } : {}),
      ...(project ? { project } : {}),
    };
  });

  // Sort deterministically: featured first, then judge score, then name
  builtEntries.sort(
    (a, b) =>
      Number(b.featured) - Number(a.featured) || (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name),
  );

  const typesSummary = Object.fromEntries(
    ENTRY_TYPE_ORDER.map((t) => [
      t,
      {
        label: ENTRY_TYPES[t].label,
        plural: ENTRY_TYPES[t].plural,
        extension: ENTRY_TYPES[t].extension,
        count: builtEntries.filter((e) => e.type === t).length,
      },
    ]),
  ) as GalleryIndex["types"];

  const index: GalleryIndex = {
    format: INDEX_FORMAT,
    generated: new Date().toISOString(),
    count: builtEntries.length,
    types: typesSummary,
    entries: builtEntries,
  };

  mkdirSync(join(indexPath, ".."), { recursive: true });
  writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
  log(
    `wrote ${indexPath} (${index.count} entries: ${ENTRY_TYPE_ORDER.map((t) => `${typesSummary[t].count} ${t}`).join(", ")})`,
  );
  return index;
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      entries: { type: "string", default: "entries" },
      out: { type: "string", default: "public/built" },
      index: { type: "string", default: "public/index.json" },
      cache: { type: "string", default: ".cache/build" },
      tools: { type: "string", default: ".cache/tools" },
      vendor: { type: "string", default: "public/vendor/animation" },
      jobs: { type: "string", default: String(Math.max(1, Math.min(3, availableParallelism()))) },
    },
  });

  const started = performance.now();
  try {
    await buildEntries({
      entriesDir: resolve(values.entries),
      outDir: resolve(values.out),
      indexPath: resolve(values.index),
      cacheDir: resolve(values.cache),
      toolsDir: resolve(values.tools),
      vendorDir: resolve(values.vendor),
      jobs: Number(values.jobs),
    });
    console.log(`done in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
