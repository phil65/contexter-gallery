/**
 * Project entry builder. A project entry is a whole Contexter project (`source/`, the files the
 * agent left in `/files/`) plus what Contexter's `launch-project` eval rendered of it (`media/`:
 * the film's MP4 with the jingle, its stills and contact sheet, the deck's contact sheet, the
 * logo, CAD and diagram pictures, the jingle's and sonic logo's `music.json` + MP3) and
 * `media/project.json` (the importer's manifest: checks, subagents, the agent's report).
 *
 * This copies the renders, checks each song's timeline against its source, makes the card
 * stills from the film's still, builds the CAD model with formcad when it is a `.cad.json`
 * (GLB for the 3D viewer, STEP, 3MF; else the eval's `cad.png` stays the picture), fetches the
 * README's icon from Iconify, and zips the project.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { checkSourceOffsets, type MusicTimeline, parseMusicJson } from "../../src/lib/music-parse.ts";
import {
  type BrandInfo,
  classifyProjectFiles,
  parseBrand,
  parseProjectManifest,
  parseReadme,
  type ProjectManifest,
  splitFrontmatter,
} from "../../src/lib/project-parse.ts";
import type { FileAsset, ProjectDetails, ProjectSongInfo } from "../../src/lib/schema.ts";
import { buildCadArtifacts, runCmd } from "./cad.ts";
import { MUSIC_OUTPUTS } from "./music.ts";
import { createZip } from "./zip.ts";

export const PROJECT_HOMEPAGE = "https://contexter.net";

/** formcad for a `.cad.json` when the manifest names none: Contexter's at the first project runs. */
export const PROJECT_DEFAULT_FORMCAD = "0.36.0";

export const PROJECT_MANIFEST = "project.json";

/** Files the builder writes (besides `music.json` / `song.mp3` for the jingle, see MUSIC_OUTPUTS). */
export const PROJECT_OUTPUTS = {
  zip: "project.zip",
  icon: "icon.svg",
  logo: "logo.png",
  deck: "deck.png",
  film: "preview.mp4",
  filmSheet: "film-sheet.png",
  thumb: "thumb.webp",
  still: "still.webp",
  cadImage: "cad.png",
  cadModel: "cad-model.glb",
  cadStill: "cad-still.webp",
  cadTurntable: "cad-turntable.webp",
  cadStep: "cad-model.step",
  cad3mf: "cad-model.3mf",
  sonicTimeline: "sonic-logo.json",
  sonicAudio: "sonic-logo.mp3",
} as const;

const THUMB_WIDTH = 560;

export function readProjectManifest(mediaDir: string | undefined, where: string): ProjectManifest {
  const path = mediaDir ? join(mediaDir, PROJECT_MANIFEST) : undefined;
  if (!path || !existsSync(path)) {
    throw new Error(
      `${where}: a project entry needs media/${PROJECT_MANIFEST} (written by \`bun run import --from-eval --type project\`)`,
    );
  }
  return parseProjectManifest(readFileSync(path, "utf8"));
}

/** Copies a song's timeline and MP3 after checking the timeline against the song's source. */
function copySong(options: {
  mediaDir: string;
  timelineName: string;
  sourcePath: string | null;
  outDir: string;
  timelineOut: string;
  audioOut: string;
  where: string;
}): void {
  const { mediaDir, timelineName, sourcePath, outDir, where } = options;
  const timelinePath = join(mediaDir, timelineName);
  if (!existsSync(timelinePath)) return;
  const timeline: MusicTimeline = parseMusicJson(readFileSync(timelinePath, "utf8"));
  if (sourcePath && existsSync(sourcePath)) {
    const problem = checkSourceOffsets(timeline, readFileSync(sourcePath, "utf8"));
    if (problem) throw new Error(`${where}: ${timelineName}: ${problem}`);
  }
  copyFileSync(timelinePath, join(outDir, options.timelineOut));
  if (timeline.audio && existsSync(join(mediaDir, basename(timeline.audio)))) {
    copyFileSync(join(mediaDir, basename(timeline.audio)), join(outDir, options.audioOut));
  }
}

async function fetchIcon(id: string, color: string | null): Promise<string> {
  const [prefix, name] = id.split(":");
  const url = `https://api.iconify.design/${prefix}/${name}.svg${color ? `?color=${encodeURIComponent(color)}` : ""}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const svg = (await res.text()).trim();
  if (!svg.startsWith("<svg") || svg.length >= 50_000 || /<script|on[a-z]+=/i.test(svg)) {
    throw new Error("unexpected icon SVG response");
  }
  return svg;
}

export async function buildProjectArtifacts(options: {
  slug: string;
  sourceDir: string;
  sourceFiles: string[];
  mediaDir?: string;
  outDir: string;
  toolsDir: string;
  log?: (line: string) => void;
}): Promise<{ incomplete: boolean }> {
  const { slug, sourceDir, sourceFiles, mediaDir, outDir, toolsDir } = options;
  const log = options.log ?? console.warn;
  let incomplete = false;
  const manifest = readProjectManifest(mediaDir, slug);
  const media = mediaDir!;
  const has = (file: string) => existsSync(join(media, file));
  const copy = (from: string, to = from) => {
    if (has(from)) copyFileSync(join(media, from), join(outDir, to));
  };
  const src = (file: string | null) => (file && sourceFiles.includes(file) ? join(sourceDir, file) : null);

  // Sound: the jingle in the music slots (so the music viewer plays it), the sonic logo beside it
  copySong({
    mediaDir: media,
    timelineName: "music.json",
    sourcePath: src(manifest.jingle),
    outDir,
    timelineOut: MUSIC_OUTPUTS.timeline,
    audioOut: MUSIC_OUTPUTS.audio,
    where: slug,
  });
  copySong({
    mediaDir: media,
    timelineName: "sonic-logo.json",
    sourcePath: src(manifest.sonicLogo),
    outDir,
    timelineOut: PROJECT_OUTPUTS.sonicTimeline,
    audioOut: PROJECT_OUTPUTS.sonicAudio,
    where: slug,
  });

  // Film, deck, logo, diagrams: the eval's renders as they are
  copy("preview.mp4", PROJECT_OUTPUTS.film);
  copy("contact-sheet.png", PROJECT_OUTPUTS.filmSheet);
  copy("deck.png", PROJECT_OUTPUTS.deck);
  copy("logo.png", PROJECT_OUTPUTS.logo);
  copy("cad.png", PROJECT_OUTPUTS.cadImage);
  for (const image of new Set(Object.values(manifest.diagrams))) {
    if (/^[\w.-]+\.png$/.test(image)) copy(image);
  }

  // Card pictures: the film's last second (its end card: the product, name and logo; the
  // eval's still is the reveal beat, which can be a still-empty frame), else the logo
  const ffmpeg = (args: string[]) => runCmd(["ffmpeg", "-v", "error", "-y", ...args], outDir, 120_000);
  let frame: string | null = null;
  if (has("preview.mp4")) {
    frame = join(outDir, "_frame.png");
    await ffmpeg(["-sseof", "-1", "-i", join(media, "preview.mp4"), "-frames:v", "1", frame]);
  } else if (has("logo.png")) frame = join(media, "logo.png");
  if (frame) {
    await ffmpeg([
      "-i",
      frame,
      "-vf",
      `scale=${THUMB_WIDTH}:-2:flags=lanczos`,
      "-c:v",
      "libwebp",
      "-quality",
      "84",
      PROJECT_OUTPUTS.thumb,
    ]);
    await ffmpeg(["-i", frame, "-c:v", "libwebp", "-quality", "90", PROJECT_OUTPUTS.still]);
    if (frame.startsWith(outDir)) rmSync(frame, { force: true });
  }

  // CAD: a formcad recipe gets the 3D viewer and exports; a failed build keeps the picture only
  const cadSource = src(manifest.cad?.file ?? null);
  if (cadSource && cadSource.toLowerCase().endsWith(".cad.json")) {
    const cadDir = join(outDir, "_cad");
    mkdirSync(cadDir, { recursive: true });
    try {
      await buildCadArtifacts({
        sourcePath: cadSource,
        outDir: cadDir,
        version: manifest.formcad ?? PROJECT_DEFAULT_FORMCAD,
        toolsDir,
      });
      const moves: [string, string][] = [
        ["model.glb", PROJECT_OUTPUTS.cadModel],
        ["still.webp", PROJECT_OUTPUTS.cadStill],
        ["turntable.webp", PROJECT_OUTPUTS.cadTurntable],
        ["model.step", PROJECT_OUTPUTS.cadStep],
        ["model.3mf", PROJECT_OUTPUTS.cad3mf],
      ];
      for (const [from, to] of moves) {
        if (existsSync(join(cadDir, from))) renameSync(join(cadDir, from), join(outDir, to));
      }
    } catch (err) {
      incomplete = true;
      log(
        `warn    [project] ${slug}: CAD model didn't build, showing cad.png only: ${err instanceof Error ? err.message.split("\n")[0] : err}`,
      );
    } finally {
      rmSync(cadDir, { recursive: true, force: true });
    }
  }

  // The README's icon, coloured like the README says (a failed fetch: no icon)
  const parts = classifyProjectFiles(sourceFiles);
  if (parts.readme) {
    const readme = parseReadme(readFileSync(join(sourceDir, parts.readme), "utf8"));
    if (readme.icon) {
      try {
        const svg = await fetchIcon(readme.icon, readme.color);
        writeFileSync(join(outDir, PROJECT_OUTPUTS.icon), svg);
      } catch (err) {
        incomplete = true;
        log(`warn    [project] ${slug}: icon ${readme.icon} not fetched: ${err instanceof Error ? err.message : err}`);
      }
    }
  }

  writeFileSync(
    join(outDir, PROJECT_OUTPUTS.zip),
    createZip(
      sourceFiles.map((name) => ({
        name: `${slug}/${name}`,
        data: new Uint8Array(readFileSync(join(sourceDir, name))),
      })),
    ),
  );
  return { incomplete };
}

/** The brand the README names (`brand:` = the file's stem or `meta.name`), else the first. */
function pickBrand(brands: BrandInfo[], readmeBrand: unknown): BrandInfo | null {
  if (typeof readmeBrand === "string" && readmeBrand.trim()) {
    const want = readmeBrand.trim().toLowerCase();
    const match = brands.find(
      (b) =>
        basename(b.file)
          .toLowerCase()
          .replace(/\.brand\.ya?ml$/, "") === want || b.name?.toLowerCase() === want,
    );
    if (match) return match;
  }
  return brands[0] ?? null;
}

/** The project's facts for `index.json`, from its sources, the manifest and the built files. */
export function projectDetails(options: {
  sourceDir: string;
  sourceFiles: string[];
  mediaDir?: string;
  destDir: string;
  relBase: string;
  slug: string;
}): ProjectDetails {
  const { sourceDir, sourceFiles, destDir, relBase, slug } = options;
  const manifest = readProjectManifest(options.mediaDir, slug);
  const parts = classifyProjectFiles(sourceFiles);
  const fileSet = new Set(sourceFiles);
  const read = (f: string) => readFileSync(join(sourceDir, f), "utf8");
  const asset = (file: string): FileAsset | undefined => {
    const full = join(destDir, file);
    return existsSync(full) ? { path: `${relBase}/${file}`, bytes: statSync(full).size } : undefined;
  };

  const readmeText = parts.readme ? read(parts.readme) : "";
  const readme = parseReadme(readmeText);
  const brand = pickBrand(
    parts.brands.map((b) => parseBrand(read(b), b, fileSet)),
    splitFrontmatter(readmeText).data.brand,
  );

  const song = (file: string | null, timelineFile: string, audioFile: string): ProjectSongInfo | null => {
    const timeline = asset(timelineFile);
    if (!file && !timeline) return null;
    let facts: Pick<ProjectSongInfo, "title" | "duration" | "bpm" | "key"> = {
      title: file ? basename(file).replace(/\.music\.yaml$/i, "") : "",
      duration: 0,
      bpm: 0,
      key: null,
    };
    if (timeline) {
      const t = parseMusicJson(readFileSync(join(destDir, timelineFile), "utf8"));
      facts = { title: t.title, duration: t.duration, bpm: t.bpm, key: t.key };
    }
    const audio = asset(audioFile);
    return {
      file: file ?? "",
      ...facts,
      ...(audio ? { audio } : {}),
      ...(timeline ? { timeline } : {}),
    };
  };

  const assets: ProjectDetails["assets"] = {};
  const slots: [keyof ProjectDetails["assets"], string][] = [
    ["icon", PROJECT_OUTPUTS.icon],
    ["zip", PROJECT_OUTPUTS.zip],
    ["logo", PROJECT_OUTPUTS.logo],
    ["deck", PROJECT_OUTPUTS.deck],
    ["filmSheet", PROJECT_OUTPUTS.filmSheet],
    ["cadImage", PROJECT_OUTPUTS.cadImage],
    ["cadModel", PROJECT_OUTPUTS.cadModel],
    ["cadStill", PROJECT_OUTPUTS.cadStill],
    ["cadTurntable", PROJECT_OUTPUTS.cadTurntable],
    ["cadStep", PROJECT_OUTPUTS.cadStep],
    ["cad3mf", PROJECT_OUTPUTS.cad3mf],
  ];
  for (const [key, file] of slots) {
    const a = asset(file);
    if (a) assets[key] = a;
  }

  return {
    product: manifest.product,
    tagline: readme.tagline,
    icon: readme.icon,
    color: readme.color,
    readme: parts.readme ?? "",
    agents: parts.agents ?? null,
    files: sourceFiles.length,
    brand,
    cad: manifest.cad ?? (parts.cads[0] ? { file: parts.cads[0], size: null } : null),
    deck: manifest.deck ?? parts.decks[0] ?? null,
    film: manifest.film ?? parts.films[0] ?? null,
    jingle: song(manifest.jingle, MUSIC_OUTPUTS.timeline, MUSIC_OUTPUTS.audio),
    sonicLogo: song(manifest.sonicLogo, PROJECT_OUTPUTS.sonicTimeline, PROJECT_OUTPUTS.sonicAudio),
    diagrams: parts.diagrams.map((file) => {
      const image = manifest.diagrams[file] ? asset(manifest.diagrams[file]!) : undefined;
      return { file, ...(image ? { image } : {}) };
    }),
    mindmaps: parts.mindmaps,
    collections: parts.collections,
    todos: parts.todos,
    notes: parts.notes,
    checks: manifest.checks,
    delegates: manifest.delegates,
    run: manifest.run,
    report: manifest.report,
    assets,
  };
}
