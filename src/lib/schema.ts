/**
 * Entry format and machine-readable gallery index contract (`public/index.json`).
 *
 * Each entry lives in `entries/<slug>/`:
 *   entry.md      YAML frontmatter + markdown description
 *   source/       Contexter-ready source file(s) with their real extensions
 *                 (e.g. `part.cad.json`, or `scene.anim.html` + companion `*.svg`)
 *   media/        Optional pre-rendered previews (e.g. from eval `post_run`); music entries
 *                 need theirs (`music.json`, `song.mp3`, `overview.png`): the gallery can't
 *                 synthesize audio; project entries keep the eval's renders and `project.json`;
 *                 houses their pictures, plans, film and `house.json`, animations on a 3D
 *                 stage their MP4, pictures and `film.json`: a builder has no graphics card to
 *                 draw them with
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import type { CheckInfo, RunInfo } from "./record.ts";

export const INDEX_FORMAT = 1;

export type EntryType = "cad" | "anim" | "music" | "house" | "project";

export interface EntryTypeSpec {
  type: EntryType;
  label: string;
  plural: string;
  extension: string;
  /** Short description shown in filters and READMEs. */
  tagline: string;
  /** Contexter VFS destination pattern for copying an entry into `/files/`. */
  contexterDir: string;
}

export const ENTRY_TYPES: Record<EntryType, EntryTypeSpec> = {
  anim: {
    type: "anim",
    label: "Animation",
    plural: "Animations",
    extension: ".anim.html",
    tagline: "HyperFrames HTML + anime.js motion compositions",
    contexterDir: "/files",
  },
  cad: {
    type: "cad",
    label: "CAD",
    plural: "CAD Parts",
    extension: ".cad.json",
    tagline: "Parametric B-Rep models with STEP, 3MF & GLB exports",
    contexterDir: "/files",
  },
  music: {
    type: "music",
    label: "Music",
    plural: "Songs",
    extension: ".music.yaml",
    tagline: "Multi-track songs as declarative YAML, synthesized to audio",
    contexterDir: "/files",
  },
  house: {
    type: "house",
    label: "House",
    plural: "Houses",
    extension: ".house.json",
    tagline: "Furnished houses as data, with plans, a 3D view and a filmed flight through them",
    contexterDir: "/files",
  },
  project: {
    type: "project",
    label: "Project",
    plural: "Projects",
    // The landing page: a project entry's primary file is its top-level README.md
    extension: "README.md",
    tagline: "Whole Contexter projects: brand, CAD model, music, launch film, pitch deck and plan",
    contexterDir: "/files",
  },
};

export const ENTRY_TYPE_ORDER: readonly EntryType[] = ["project", "house", "anim", "cad", "music"];

export function isEntryType(value: unknown): value is EntryType {
  return typeof value === "string" && Object.hasOwn(ENTRY_TYPES, value);
}

/** Where an entry came from: the eval run (or hand-curated origin) that produced it. */
export interface EntrySource {
  experiment: string;
  task: string;
  server?: string;
  variant: string;
  repeat: number;
  /** The agent and model that made it, e.g. `claude-code sonnet`. */
  agent?: string;
}

/** The eval judge's pairwise ranking and optional anchored points. */
export interface EntryJudge {
  /** `round(100 * sigmoid(logit))`, 0-100. */
  score: number;
  rank?: number;
  of?: number;
  points?: number;
}

export interface EntryMeta {
  type: EntryType;
  name: string;
  kind: string;
  tags: string[];
  /** `<tool>@<version>`, e.g. `formcad@0.34.2` or `contexter-motion@0.10.15`. */
  generator: string;
  /** The prompt given to the agent (optional, shown on the detail page). */
  prompt?: string;
  /** License of the artifact itself; empty until decided. */
  license: string;
  /** Date added, `YYYY-MM-DD`. */
  added: string;
  /** Near-duplicate group key (same kind of artifact). */
  group?: string;
  featured?: boolean;
  hidden?: boolean;
  /** Owner rating, 0-100. */
  rating?: number;
  source?: EntrySource;
  judge?: EntryJudge;
  checks?: { passed: number; total: number };
}

export interface Entry {
  slug: string;
  dir: string;
  sourceDir: string;
  mediaDir?: string;
  meta: EntryMeta;
  /** Markdown body from `entry.md`. */
  description: string;
}

export interface CadParam {
  name: string;
  default?: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  label?: string;
  group?: string;
}

export interface CadDetails {
  params: CadParam[];
  components: number;
  steps: number;
  hasMotion: boolean;
}

export interface AnimClipInfo {
  id: string;
  label: string;
  start: number;
  duration: number;
  track: number;
  beat?: string;
}

export interface AnimVariableInfo {
  id: string;
  type: string;
  label: string;
  default?: unknown;
}

export interface AnimDetails {
  width: number;
  height: number;
  duration: number;
  fps: number;
  clips: AnimClipInfo[];
  beats: { name: string; time: number }[];
  variables: AnimVariableInfo[];
  svgRefs: string[];
  /** A film on a 3D stage, from Contexter's film eval: played as the video the eval made of it. */
  film?: FilmDetails;
}

/** A film on a 3D stage: what `media/film.json` says of it, for what isn't in its HTML. */
export interface FilmDetails {
  /** Pictures of it in order, on one sheet. */
  sheet?: FileAsset;
  lines: number;
  /** What it puts on its stage from files or Contexter's library: `lamp.cad.json`, `creatures/fox`. */
  uses: string[];
  songs: { title: string | null; bpm: number | null }[];
  /** Sounds besides the music. */
  sounds: number;
  checks: CheckInfo[];
  run: RunInfo | null;
  /** The agent's closing report (Markdown). */
  report: string | null;
}

export interface MusicSectionInfo {
  name: string;
  /** 1-based, inclusive. */
  startBar: number;
  endBar: number;
  /** Seconds. */
  startTime: number;
  endTime: number;
}

export interface MusicTrackInfo {
  name: string;
  instrument: string;
  /** Notes and hits the track plays in the whole song. */
  notes: number;
}

export interface MusicDetails {
  title: string;
  bpm: number;
  /** E.g. `Am`; null when the song names none. */
  key: string | null;
  beatsPerBar: number;
  bars: number;
  /** The song in seconds (its bars); the audio is a short reverb tail longer. */
  duration: number;
  /** As arranged: a repeated section appears again. Empty without `sections:`. */
  sections: MusicSectionInfo[];
  tracks: MusicTrackInfo[];
  /** Notes and hits in the song. */
  events: number;
  /** Integrated loudness (BS.1770); null for silence or a song without audio. */
  lufs: number | null;
  /** dBFS after the limiter; null for silence or a song without audio. */
  peakDb: number | null;
  rmsDb: number | null;
  /** Shares of energy below 250 Hz, up to 4 kHz and above (sum 1); null without audio. */
  bands: { low: number; mid: number; high: number } | null;
}

export interface ProjectBrandInfo {
  file: string;
  name: string | null;
  colors: { name: string; value: string; roles: string[] }[];
  fonts: string[];
  /** Logo files (paths in the project) and where the brand uses them. */
  logos: { label: string; file: string; dark: boolean }[];
}

export interface ProjectSongInfo {
  /** Path in the project. */
  file: string;
  title: string;
  duration: number;
  bpm: number;
  key: string | null;
  /** Rendered MP3 and timeline (`music.json` format 1). */
  audio?: FileAsset;
  timeline?: FileAsset;
}

/** A whole Contexter project (type `project`): its parts by file, renders, and the eval run. */
export interface ProjectDetails {
  product: string;
  tagline: string | null;
  /** Iconify id from the README frontmatter (`mdi:cellphone-dock`). */
  icon: string | null;
  /** Hex colour from the README frontmatter. */
  color: string | null;
  readme: string;
  agents: string | null;
  /** Files in the project (all of them are in `sourceFiles`). */
  files: number;
  brand: ProjectBrandInfo | null;
  cad: { file: string; size: [number, number, number] | null } | null;
  deck: string | null;
  film: string | null;
  jingle: ProjectSongInfo | null;
  sonicLogo: ProjectSongInfo | null;
  diagrams: { file: string; image?: FileAsset }[];
  mindmaps: string[];
  collections: string[];
  todos: string[];
  notes: string[];
  checks: CheckInfo[];
  /** Subagents the agent started (RepoDeck delegation), empty when it worked alone. */
  delegates: {
    id: string;
    label: string | null;
    brief: string;
    status: string;
    calls: number;
    durationMs: number | null;
    result: string | null;
  }[];
  run: RunInfo | null;
  /** The agent's closing report (Markdown). */
  report: string | null;
  /** Renders and exports beside the generic `media` slots. */
  assets: {
    /** The README's icon as SVG (from Iconify, at build time). */
    icon?: FileAsset;
    /** Every source file in one ZIP. */
    zip?: FileAsset;
    logo?: FileAsset;
    deck?: FileAsset;
    filmSheet?: FileAsset;
    cadImage?: FileAsset;
    cadModel?: FileAsset;
    cadStill?: FileAsset;
    cadTurntable?: FileAsset;
    cadStep?: FileAsset;
    cad3mf?: FileAsset;
  };
}

export interface HouseFloorInfo {
  /** The floor's id in the house, which the 3D view shows it by. */
  id: string;
  name: string;
  /** m² of its rooms, without terraces, balconies and garages. */
  area: number;
}

export interface HouseRoomInfo {
  id: string;
  name: string;
  /** Id of its floor. */
  floor: string;
  /** m² */
  area: number;
  /** A terrace, balcony or the like. */
  open: boolean;
  /** Pieces of furniture and the like in it. */
  things: number;
}

/** Where the camera of a picture stood, so that the 3D view can go there: metres in three's axes. */
export interface HouseView {
  name: string;
  position: [number, number, number];
  target: [number, number, number];
  /** The lens from top to bottom, in degrees. */
  lens: number;
}

/** A house (type `house`): what was counted in it, its pictures, plans and film, and the eval run. */
export interface HouseDetails {
  /** `.house.json` in `source/`. */
  file: string;
  /** m² without terraces, balconies and garages. */
  livingArea: number;
  /** Floors above the ground. */
  storeys: number;
  floors: HouseFloorInfo[];
  rooms: HouseRoomInfo[];
  /** Metres along x and y over the outer walls. */
  footprint: [number, number] | null;
  /** Metres from the ground to the highest eaves. */
  eaves: number | null;
  things: { inside: number; outside: number };
  /** What stands in it and around it most often. */
  types: { name: string; count: number }[];
  /** The light it is shown in: `evening`, `autumn`. */
  scene: { time: string | null; season: string | null };
  film: { file: string; seconds: number; shots: number } | null;
  pictures: {
    /** Path traced; not every machine can. */
    photo?: FileAsset;
    front?: FileAsset;
    back?: FileAsset;
    above?: FileAsset;
    /** Each floor cut open, from above. */
    floors: { floor: string; name: string; image: FileAsset }[];
    rooms: { room: string; name: string; image: FileAsset }[];
    /** One from the middle of the film. */
    filmStill?: FileAsset;
    /** Stills of the film on one sheet. */
    filmSheet?: FileAsset;
  };
  views: { front?: HouseView; back?: HouseView };
  /** Measured plans as SVG. */
  plans: { floor: string; name: string; image: FileAsset }[];
  /** Pictures the house names (SVG), by that name: files in `source/`. */
  files: Record<string, string>;
  checks: CheckInfo[];
  /** What Contexter remarks on the house and the film. */
  warnings: string[];
  run: RunInfo | null;
  /** The agent's closing report (Markdown). */
  report: string | null;
}

export interface FileAsset {
  /** Path relative to the site root (no leading slash). */
  path: string;
  bytes: number;
}

export interface SourceFileAsset extends FileAsset {
  /** Relative path inside the entry's `source/` folder (e.g. `scene.anim.html`, `logo.svg`). */
  name: string;
  /** True for the main file of this entry type. */
  primary: boolean;
}

export interface DownloadAsset extends FileAsset {
  id: string;
  label: string;
  description: string;
}

export interface Selection {
  default: boolean;
  reason: string;
}

/** Complete machine-readable record for one built entry in `index.json`. */
export interface GalleryEntry {
  slug: string;
  type: EntryType;
  name: string;
  kind: string;
  tags: string[];
  summary: string;
  description: string;
  prompt: string | null;
  generator: string;
  generatorHomepage: string;
  license: string;
  added: string;
  default: boolean;
  selectionReason: string;
  score: number | null;
  group: string | null;
  featured: boolean;
  rating: number | null;
  model: { variant: string; agent: string | null } | null;
  source: EntrySource | null;
  judge: EntryJudge | null;
  checks: { passed: number; total: number } | null;
  page: string;
  /** Primary file extension in Contexter (`.cad.json`, `.anim.html`). */
  targetExt: string;
  /** Source files ready to copy into Contexter `/files/`. */
  sourceFiles: SourceFileAsset[];
  /** Media slots for cards and interactive viewers. */
  media: {
    thumbnail?: FileAsset;
    still?: FileAsset;
    /** Hover preview: animated WebP for CAD, MP4 for animations, houses and projects (their films). */
    hover?: FileAsset & { kind: "image" | "video" };
    /** Interactive viewer asset: GLB for CAD, standalone player HTML for animations. */
    viewer?: FileAsset & { kind: "glb" | "player" };
    /** The rendered video of an animation (a 3D film: with its sound), a house's flight or a project's film. */
    video?: FileAsset;
    /** Rendered song (MP3) for music; a project's jingle. */
    audio?: FileAsset;
    /**
     * Music timeline (`music.json`, format 1 of the Contexter evals): note events with
     * their offsets in the source, sections, tracks and the waveform bins the viewer plays.
     */
    timeline?: FileAsset;
  };
  downloads: DownloadAsset[];
  cad?: CadDetails;
  anim?: AnimDetails;
  music?: MusicDetails;
  house?: HouseDetails;
  project?: ProjectDetails;
}

export interface GalleryIndex {
  format: number;
  generated: string;
  count: number;
  types: Record<EntryType, { label: string; plural: string; extension: string; count: number }>;
  entries: GalleryEntry[];
}

const FENCE = "---";

export function parseFrontmatter(text: string): { data: Record<string, unknown>; body: string } {
  const normalized = text.replace(/\r\n/g, "\n");
  if (!normalized.startsWith(`${FENCE}\n`)) return { data: {}, body: normalized.trim() };
  const close = /^---[ \t]*$/m;
  const rest = normalized.slice(FENCE.length + 1);
  const match = close.exec(rest);
  if (!match) throw new Error("frontmatter has no closing ---");
  const yamlText = rest.slice(0, match.index);
  const data = (parseYaml(yamlText) ?? {}) as Record<string, unknown>;
  if (typeof data !== "object" || Array.isArray(data)) {
    throw new Error("frontmatter is not a YAML mapping");
  }
  const body = rest.slice(match.index + match[0].length).trim();
  return { data, body };
}

export function serializeEntry(meta: EntryMeta, description: string): string {
  const ordered: Record<string, unknown> = {
    type: meta.type,
    name: meta.name,
    kind: meta.kind,
    tags: meta.tags,
    generator: meta.generator,
    prompt: meta.prompt,
    license: meta.license,
    added: meta.added,
    group: meta.group,
    featured: meta.featured,
    hidden: meta.hidden,
    rating: meta.rating,
    source: meta.source,
    judge: meta.judge,
    checks: meta.checks,
  };
  for (const key of Object.keys(ordered)) {
    if (ordered[key] === undefined || ordered[key] === false) delete ordered[key];
  }
  const yamlText = stringifyYaml(ordered, { lineWidth: 100 }).trimEnd();
  return `${FENCE}\n${yamlText}\n${FENCE}\n\n${description.trim()}\n`;
}

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : v == null ? fallback : String(v));

export function toMeta(data: Record<string, unknown>, where: string): EntryMeta {
  if (!isEntryType(data.type)) {
    throw new Error(
      `${where}: frontmatter \`type\` must be one of ${ENTRY_TYPE_ORDER.join(", ")} (got "${String(data.type)}")`,
    );
  }
  for (const key of ["name", "generator"]) {
    if (typeof data[key] !== "string" || !data[key]) {
      throw new Error(`${where}: frontmatter needs \`${key}\``);
    }
  }
  const generator = str(data.generator);
  if (!/^[a-z0-9][\w.-]*@[\w.+-]+$/i.test(generator)) {
    throw new Error(`${where}: generator must be <tool>@<version> (got "${generator}")`);
  }
  const tags = Array.isArray(data.tags) ? data.tags.map((t) => str(t).trim()).filter(Boolean) : [];
  const added = data.added instanceof Date ? data.added.toISOString().slice(0, 10) : str(data.added);
  const rating = data.rating;
  if (rating !== undefined && rating !== null && (typeof rating !== "number" || rating < 0 || rating > 100)) {
    throw new Error(`${where}: rating must be a number from 0 to 100`);
  }
  const prompt = typeof data.prompt === "string" && data.prompt.trim() ? data.prompt.trim() : undefined;
  return {
    type: data.type,
    name: str(data.name),
    kind: str(data.kind),
    tags,
    generator,
    ...(prompt ? { prompt } : {}),
    license: str(data.license),
    added,
    ...(data.group ? { group: str(data.group) } : {}),
    ...(data.featured === true ? { featured: true } : {}),
    ...(data.hidden === true ? { hidden: true } : {}),
    ...(typeof rating === "number" ? { rating } : {}),
    source: data.source as EntrySource | undefined,
    judge: data.judge as EntryJudge | undefined,
    checks: data.checks as EntryMeta["checks"],
  };
}

export function splitGenerator(generator: string): { tool: string; version: string } {
  const at = generator.lastIndexOf("@");
  return { tool: generator.slice(0, at), version: generator.slice(at + 1) };
}

export function readEntry(entriesDir: string, slug: string): Entry {
  const dir = join(entriesDir, slug);
  const { data, body } = parseFrontmatter(readFileSync(join(dir, "entry.md"), "utf8"));
  const sourceDir = join(dir, "source");
  const mediaDir = join(dir, "media");
  return {
    slug,
    dir,
    sourceDir,
    mediaDir: existsSync(mediaDir) ? mediaDir : undefined,
    meta: toMeta(data, `${slug}/entry.md`),
    description: body,
  };
}

export function loadEntries(entriesDir: string): Entry[] {
  if (!existsSync(entriesDir)) return [];
  return readdirSync(entriesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(entriesDir, d.name, "entry.md")))
    .map((d) => d.name)
    .sort()
    .map((slug) => readEntry(entriesDir, slug));
}

export function slugify(text: string): string {
  let slug = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length > 60) {
    const cut = slug.lastIndexOf("-", 60);
    slug = cut > 0 ? slug.slice(0, cut) : slug.slice(0, 60);
  }
  return slug || "entry";
}
