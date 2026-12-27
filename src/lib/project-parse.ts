/**
 * Reads a Contexter project (the files an agent left in `/files/`, as Contexter's
 * `launch-project` eval collects them): which file is which part, the README's frontmatter,
 * the brand (`.brand.yml`), decision tables (`.collection`), and the workspace links
 * (`[[name]]`, `![[name]]`) of its Markdown. Also the `project.json` manifest the importer
 * writes into an entry's `media/` (what only the eval run knows: checks, subagents, the
 * agent's report, which song is the jingle). Runtime-agnostic: no `Bun.*`, no file system.
 */
import { parse as parseYaml } from "yaml";
import type { ProjectBrandInfo } from "./schema.ts";

export const PROJECT_JSON_FORMAT = 1;

/** The project's files by part, each list sorted (JS default order, as the eval sorts them). */
export interface ProjectParts {
  readme?: string;
  agents?: string;
  mindmaps: string[];
  notes: string[];
  diagrams: string[];
  collections: string[];
  todos: string[];
  brands: string[];
  svgs: string[];
  cads: string[];
  music: string[];
  films: string[];
  decks: string[];
}

/** Sorts files into parts the way the eval's `classifyFiles` does (`evals/launch-eval.ts`). */
export function classifyProjectFiles(files: readonly string[]): ProjectParts {
  const parts: ProjectParts = {
    mindmaps: [],
    notes: [],
    diagrams: [],
    collections: [],
    todos: [],
    brands: [],
    svgs: [],
    cads: [],
    music: [],
    films: [],
    decks: [],
  };
  for (const name of [...files].sort()) {
    const lower = name.toLowerCase();
    if (lower === "readme.md") parts.readme = name;
    else if (lower === "agents.md") parts.agents = name;
    else if (lower.endsWith(".mindmap.md")) parts.mindmaps.push(name);
    else if (lower.endsWith(".slides.md")) parts.decks.push(name);
    else if (lower.endsWith(".todo.md")) parts.todos.push(name);
    else if (lower.endsWith(".task.md")) continue;
    else if (lower.endsWith(".md")) parts.notes.push(name);
    else if (lower.endsWith(".mmd")) parts.diagrams.push(name);
    else if (lower.endsWith(".collection")) parts.collections.push(name);
    else if (lower.endsWith(".brand.yml") || lower.endsWith(".brand.yaml")) parts.brands.push(name);
    else if (lower.endsWith(".svg")) parts.svgs.push(name);
    else if (lower.endsWith(".cad.json") || lower.endsWith(".scad")) parts.cads.push(name);
    else if (lower.endsWith(".music.yaml")) parts.music.push(name);
    else if (lower.endsWith(".anim.html")) parts.films.push(name);
  }
  return parts;
}

/** Splits YAML frontmatter off a Markdown file; bad YAML counts as none. */
export function splitFrontmatter(text: string): { data: Record<string, unknown>; body: string } {
  const normalized = text.replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(normalized);
  if (!match) return { data: {}, body: normalized };
  try {
    const data = parseYaml(match[1]!) as unknown;
    return {
      data: data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {},
      body: normalized.slice(match[0].length),
    };
  } catch {
    return { data: {}, body: normalized.slice(match[0].length) };
  }
}

export interface ReadmeInfo {
  title: string | null;
  icon: string | null;
  color: string | null;
  tagline: string | null;
  body: string;
}

const optStr = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** A CSS color the page may use as is: hex only (no `url(...)` or other surprises). */
export function safeColor(value: unknown): string | null {
  const s = optStr(value);
  return s && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s) ? s : null;
}

/** An Iconify id (`mdi:cellphone-dock`), or null. */
export function iconifyId(value: unknown): string | null {
  const s = optStr(value);
  return s && /^[a-z0-9-]+:[a-z0-9-]+$/.test(s) ? s : null;
}

/** The README's first paragraph of prose as plain text (links by their labels), or null. */
export function readmeSummary(body: string): string | null {
  const block = body
    .replace(/^```[\s\S]*?^```[ \t]*$/gm, "")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .find((b) => b && !/^(#|\||!\[|>|[-*+]\s|\d+[.)]\s|<)/.test(b));
  if (!block) return null;
  const plain = block
    .replace(
      /!?\[\[([^\]|]+?)(?:\|([^\]]*))?\]\]/g,
      (_a, target: string, alias?: string) => alias?.trim() || target.trim(),
    )
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain || null;
}

export function parseReadme(text: string): ReadmeInfo {
  const { data, body } = splitFrontmatter(text);
  const heading = /^#\s+(.+)$/m.exec(body)?.[1]?.trim() ?? null;
  return {
    title: optStr(data.title) ?? heading,
    icon: iconifyId(data.icon),
    color: safeColor(data.color),
    tagline: optStr(data.tagline) ?? optStr(data.description),
    body,
  };
}

// ── Brand ────────────────────────────────────────────────────────────────

export type BrandInfo = ProjectBrandInfo;
type BrandColor = BrandInfo["colors"][number];
type BrandLogo = BrandInfo["logos"][number];

const COLOR_ROLES = [
  "foreground",
  "background",
  "primary",
  "secondary",
  "tertiary",
  "success",
  "info",
  "warning",
  "danger",
  "light",
  "dark",
] as const;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function folderOf(path: string): string {
  const at = path.lastIndexOf("/");
  return at < 0 ? "" : path.slice(0, at);
}

/** Joins a relative path onto a folder (`..` and `.` resolved); null when it leaves the root. */
export function joinPath(folder: string, rel: string): string | null {
  const out = folder ? folder.split("/") : [];
  for (const part of rel.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join("/");
}

/**
 * The file a workspace reference names, if the project has it: an absolute `/files/...` path,
 * a path from the root, one relative to the referring file's folder, the same with `.md`
 * added (Contexter links may omit `.md`) or dropped (the app reads `[[x.anim.html]]` as a
 * document), or a unique base name.
 */
export function resolveProjectRef(target: string, from: string, files: ReadonlySet<string>): string | null {
  let t = target.trim();
  try {
    t = decodeURI(t);
  } catch {
    // not URI-encoded: keep it as written
  }
  t = t.replace(/[#?].*$/, "");
  if (!t) return null;
  const candidates: string[] = [];
  if (t.startsWith("/files/")) candidates.push(t.slice("/files/".length));
  else if (t.startsWith("/")) return null;
  else {
    candidates.push(joinPath("", t) ?? "");
    const rel = joinPath(folderOf(from), t);
    if (rel) candidates.push(rel);
  }
  for (const c of candidates) {
    if (c && files.has(c)) return c;
  }
  for (const c of candidates) {
    if (!c) continue;
    if (files.has(`${c}.md`)) return `${c}.md`;
    if (c.toLowerCase().endsWith(".md") && files.has(c.slice(0, -3))) return c.slice(0, -3);
  }
  if (!t.includes("/")) {
    const byBase = [...files].filter((f) => f === t || f.endsWith(`/${t}`));
    if (byBase.length === 1) return byBase[0]!;
    if (byBase.length === 0) {
      const tMd = `${t}.md`;
      const byBaseMd = [...files].filter((f) => f === tMd || f.endsWith(`/${tMd}`));
      if (byBaseMd.length === 1) return byBaseMd[0]!;
    }
  }
  return null;
}

/** Reads a `.brand.yml` (posit brand.yml): name, palette with roles, fonts, logo files. */
export function parseBrand(text: string, file: string, files: ReadonlySet<string>): BrandInfo {
  let doc: unknown;
  try {
    doc = parseYaml(text);
  } catch {
    doc = null;
  }
  const d = isRecord(doc) ? doc : {};
  const meta = isRecord(d.meta) ? d.meta : {};
  const name = optStr(meta.name) ?? (isRecord(meta.name) ? (optStr(meta.name.full) ?? optStr(meta.name.short)) : null);

  const color = isRecord(d.color) ? d.color : {};
  const palette = isRecord(color.palette) ? color.palette : {};
  const colors: BrandColor[] = [];
  for (const [key, value] of Object.entries(palette)) {
    const hex = safeColor(value);
    if (hex) colors.push({ name: key, value: hex, roles: [] });
  }
  for (const role of COLOR_ROLES) {
    const v = optStr(color[role]);
    if (!v) continue;
    const named = colors.find((c) => c.name === v);
    if (named) named.roles.push(role);
    else {
      const hex = safeColor(v);
      if (!hex) continue;
      const same = colors.find((c) => c.value.toLowerCase() === hex.toLowerCase());
      if (same) same.roles.push(role);
      else colors.push({ name: role, value: hex, roles: [role] });
    }
  }

  const typo = isRecord(d.typography) ? d.typography : {};
  const fonts = new Set<string>();
  if (Array.isArray(typo.fonts)) {
    for (const f of typo.fonts) {
      const family = isRecord(f) ? optStr(f.family) : optStr(f);
      if (family) fonts.add(family);
    }
  }
  for (const key of ["base", "headings", "monospace"]) {
    const v = typo[key];
    const family = isRecord(v) ? optStr(v.family) : optStr(v);
    if (family) fonts.add(family);
  }

  const logos: BrandLogo[] = [];
  const logo = d.logo;
  const images = isRecord(logo) && isRecord(logo.images) ? logo.images : {};
  const add = (label: string, value: unknown, dark: boolean) => {
    let path = isRecord(value) ? optStr(value.path) : optStr(value);
    if (!path) return;
    const image = images[path];
    if (image !== undefined) path = isRecord(image) ? optStr(image.path) : optStr(image);
    if (!path) return;
    const found = resolveProjectRef(path, file, files);
    if (found && !logos.some((l) => l.file === found)) logos.push({ label, file: found, dark });
  };
  if (isRecord(logo)) {
    for (const size of ["small", "medium", "large"]) {
      const v = logo[size];
      if (isRecord(v) && (v.light !== undefined || v.dark !== undefined)) {
        add(`${size} · light`, v.light, false);
        add(`${size} · dark`, v.dark, true);
      } else add(size, v, false);
    }
    for (const [key, v] of Object.entries(images)) add(key, v, /dark|white|inverse/i.test(key));
  } else add("logo", logo, false);

  return { file, name, colors, fonts: [...fonts], logos };
}

// ── Collections ──────────────────────────────────────────────────────────

export interface CollectionTable {
  columns: string[];
  rows: string[][];
}

/** A `.collection`'s rows as plain text cells (select options by their labels); null if not one. */
export function collectionTable(text: string): CollectionTable | null {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(doc) || !Array.isArray(doc.fields)) return null;
  const fields = doc.fields.filter(isRecord).map((f) => ({
    id: String(f.id ?? ""),
    name: String(f.name ?? f.id ?? ""),
    options: Array.isArray(f.options)
      ? f.options.filter(isRecord).map((o) => ({ id: String(o.id ?? ""), label: String(o.label ?? o.id ?? "") }))
      : [],
  }));
  const rows = Array.isArray(doc.rows) ? doc.rows.filter(isRecord) : [];
  const cell = (field: (typeof fields)[number], value: unknown): string => {
    if (value === undefined || value === null) return "";
    const label = (v: unknown): string => {
      if (typeof v === "boolean") return v ? "✓" : "";
      if (isRecord(v) || Array.isArray(v)) return JSON.stringify(v);
      return field.options.find((o) => o.id === v)?.label ?? String(v);
    };
    return Array.isArray(value) ? value.map(label).join(", ") : label(value);
  };
  return {
    columns: fields.map((f) => f.name),
    rows: rows.map((r) => fields.map((f) => cell(f, r[f.id]))),
  };
}

// ── Workspace links ──────────────────────────────────────────────────────

/** How a reference is shown: a link, an image, or plain text (an unknown file). */
export type RefView = { kind: "link"; href: string } | { kind: "image"; src: string; href?: string } | null;

const mdText = (s: string) => s.replace(/([\\[\]*_`<>])/g, "\\$1");
const mdUrl = (s: string) => encodeURI(s).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"));

function viewToMarkdown(view: RefView, label: string, fallback: string): string {
  if (!view) return mdText(fallback);
  if (view.kind === "link") return `[${mdText(label)}](${mdUrl(view.href)})`;
  const img = `![${mdText(label)}](${mdUrl(view.src)})`;
  return view.href ? `[${img}](${mdUrl(view.href)})` : img;
}

/**
 * Rewrites a Markdown file's workspace links (`[[name]]`, `[[name|label]]`, embeds `![[name]]`)
 * and its relative Markdown links and images to what `view` returns for the file they name.
 * A name that isn't in the project stays as plain text. Fenced and inline code are left alone.
 */
export function rewriteProjectLinks(
  markdown: string,
  from: string,
  files: ReadonlySet<string>,
  view: (file: string, embed: boolean) => RefView,
): string {
  const parts = markdown.split(/(^```[\s\S]*?^```[ \t]*$)/m);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part;
      // One pass, so inline code spans are preserved and a link written here is never read again
      return part.replace(
        /(?<!`)(`+)(?!`)[^\n]+?(?<!`)\1(?!`)|(!?)\[\[([^\]\n|]+?)(?:\|([^\]\n]*))?\]\]|(!?)\[([^\][\n]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"\n]*")?\s*\)/g,
        (
          all,
          codeFence: string | undefined,
          wikiBang: string | undefined,
          target: string | undefined,
          alias: string | undefined,
          bang: string | undefined,
          label: string | undefined,
          url: string | undefined,
        ) => {
          if (codeFence !== undefined) return all;
          if (target !== undefined) {
            const file = resolveProjectRef(target, from, files);
            const text = alias?.trim() || target.trim();
            return viewToMarkdown(file ? view(file, wikiBang === "!") : null, text, text);
          }
          if (!url || /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("#") || url.startsWith("//")) return all;
          const file = resolveProjectRef(url, from, files);
          const text = label?.trim() || url;
          if (!file) return mdText(text);
          return viewToMarkdown(view(file, bang === "!"), text, text);
        },
      );
    })
    .join("");
}

// ── Manifest (media/project.json) ────────────────────────────────────────

export interface ProjectCheckRecord {
  name: string;
  pass: boolean;
  detail: string;
}

export interface ProjectDelegateRecord {
  id: string;
  label: string | null;
  brief: string;
  status: string;
  /** Tool calls the subagent made. */
  calls: number;
  durationMs: number | null;
  /** Its final message, as the main agent got it. */
  result: string | null;
}

/** What the importer knows from the eval run and writes to `media/project.json`. */
export interface ProjectManifest {
  format: typeof PROJECT_JSON_FORMAT;
  product: string;
  /** The project's jingle and sonic logo (paths in `source/`), as the eval picked them. */
  jingle: string | null;
  sonicLogo: string | null;
  cad: { file: string; size: [number, number, number] | null } | null;
  /** The deck and film the eval rendered (`deck.png`, `preview.mp4`). */
  deck: string | null;
  film: string | null;
  /** Rendered diagram pictures in `media/`, by the diagram's path in `source/`. */
  diagrams: Record<string, string>;
  /** formcad version to build a `.cad.json` model with (Contexter's at the time of the run). */
  formcad: string | null;
  checks: ProjectCheckRecord[];
  delegates: ProjectDelegateRecord[];
  run: { calls: number | null; minutes: number | null; costUsd: number | null } | null;
  /** The agent's closing report (Markdown). */
  report: string | null;
}

export class ProjectParseError extends Error {
  override name = "ProjectParseError";
}

const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function parseProjectManifest(input: string | unknown): ProjectManifest {
  let data: unknown = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input);
    } catch (err) {
      throw new ProjectParseError(`project.json: not JSON (${err instanceof Error ? err.message : err})`);
    }
  }
  if (!isRecord(data)) throw new ProjectParseError("project.json: must be an object");
  if (data.format !== PROJECT_JSON_FORMAT) {
    throw new ProjectParseError(
      `project.json: format must be ${PROJECT_JSON_FORMAT} (got ${JSON.stringify(data.format)})`,
    );
  }
  const product = optStr(data.product);
  if (!product) throw new ProjectParseError("project.json: needs `product`");
  const cad = isRecord(data.cad) && optStr(data.cad.file) ? data.cad : null;
  const size =
    cad && Array.isArray(cad.size) && cad.size.length === 3 && cad.size.every((n) => typeof n === "number")
      ? (cad.size as [number, number, number])
      : null;
  const diagrams: Record<string, string> = {};
  if (isRecord(data.diagrams)) {
    for (const [k, v] of Object.entries(data.diagrams)) if (typeof v === "string") diagrams[k] = v;
  }
  const run = isRecord(data.run)
    ? { calls: numOrNull(data.run.calls), minutes: numOrNull(data.run.minutes), costUsd: numOrNull(data.run.costUsd) }
    : null;
  return {
    format: PROJECT_JSON_FORMAT,
    product,
    jingle: optStr(data.jingle),
    sonicLogo: optStr(data.sonicLogo),
    cad: cad ? { file: optStr(cad.file)!, size } : null,
    deck: optStr(data.deck),
    film: optStr(data.film),
    diagrams,
    formcad: optStr(data.formcad),
    checks: Array.isArray(data.checks)
      ? data.checks.filter(isRecord).map((c) => ({
          name: String(c.name ?? ""),
          pass: c.pass === true,
          detail: typeof c.detail === "string" ? c.detail : "",
        }))
      : [],
    delegates: Array.isArray(data.delegates)
      ? data.delegates.filter(isRecord).map((d) => ({
          id: String(d.id ?? ""),
          label: optStr(d.label),
          brief: typeof d.brief === "string" ? d.brief : "",
          status: String(d.status ?? ""),
          calls: numOrNull(d.calls) ?? 0,
          durationMs: numOrNull(d.durationMs),
          result: typeof d.result === "string" && d.result.trim() ? d.result : null,
        }))
      : [],
    run,
    report: typeof data.report === "string" && data.report.trim() ? data.report : null,
  };
}

/** The model's overall size from a `cad_builds` check detail (`x.cad.json: 80 × 90 × 90 mm, ...`). */
export function sizeFromDetail(detail: string): [number, number, number] | null {
  const m = /([\d.]+)\s*[×x]\s*([\d.]+)\s*[×x]\s*([\d.]+)\s*mm/.exec(detail);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function formatSize(size: readonly [number, number, number]): string {
  return `${size.map((n) => (Number.isInteger(n) ? n : Number(n.toFixed(1)))).join(" × ")} mm`;
}
