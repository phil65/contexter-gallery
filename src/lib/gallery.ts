/** Runtime loader used by Astro pages at build time to read `public/index.json` and source texts. */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type MusicTimeline, parseMusicJson } from "./music-parse.ts";
import type { FileAsset, GalleryEntry, GalleryIndex } from "./schema.ts";

const ROOT = process.cwd();

export function loadGalleryIndex(): GalleryIndex {
  const indexPath = resolve(ROOT, "public/index.json");
  if (!existsSync(indexPath)) {
    throw new Error(`Missing ${indexPath}. Run \`bun run prepare:entries\` before building or developing the site.`);
  }
  return JSON.parse(readFileSync(indexPath, "utf8")) as GalleryIndex;
}

export interface SourceSnippet {
  name: string;
  primary: boolean;
  bytes: number;
  language: string;
  content: string;
  lines: number;
}

function languageFor(name: string): string {
  if (name.endsWith(".json")) return "json";
  if (name.endsWith(".html")) return "html";
  if (name.endsWith(".svg")) return "xml";
  if (name.endsWith(".yaml") || name.endsWith(".yml")) return "yaml";
  if (name.endsWith(".md")) return "markdown";
  if (name.endsWith(".collection")) return "json";
  if (name.endsWith(".mmd")) return "mermaid";
  return "text";
}

export function loadEntrySources(entry: GalleryEntry): SourceSnippet[] {
  return entry.sourceFiles.map((f) => {
    const full = resolve(ROOT, "public", f.path);
    const raw = existsSync(full) ? readFileSync(full, "utf8") : "";
    // A project may hold a binary file: name it, don't print it
    const content = raw.includes("\u0000") ? "(binary file)" : raw;
    return {
      name: f.name,
      primary: f.primary,
      bytes: f.bytes,
      language: languageFor(f.name),
      content,
      lines: content ? content.split("\n").length : 0,
    };
  });
}

/** The built `music.json` of a music entry (a project's jingle), or null when it has none. */
export function loadMusicTimeline(entry: GalleryEntry): MusicTimeline | null {
  return entry.media.timeline ? loadTimelineAsset(entry.media.timeline) : null;
}

/** A built timeline (`music.json` format 1) by its asset, or null when it isn't there. */
export function loadTimelineAsset(asset: FileAsset): MusicTimeline | null {
  const full = resolve(ROOT, "public", asset.path);
  return existsSync(full) ? parseMusicJson(readFileSync(full, "utf8")) : null;
}

/** Joins an asset path (relative to site root) with Astro's configured `BASE_URL`. */
export function assetUrl(baseUrl: string, relPath: string): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return `${base}${relPath.replace(/^\/+/, "")}`;
}

export function entryUrl(baseUrl: string, slug: string): string {
  return assetUrl(baseUrl, `entries/${slug}/`);
}

export function shortModelLabel(entry: GalleryEntry): string | null {
  if (!entry.model) return null;
  const raw = entry.model.agent || entry.model.variant;
  if (!raw) return null;
  // "acp gpt-6.3-astra" is the protocol and the model: "GPT 6.3 Astra"
  return raw
    .replace(/^claude-code\s+/i, "Claude ")
    .replace(/^acp\s+(.*)$/i, (_, model: string) => model.replaceAll("-", " "))
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\bGpt\b/g, "GPT");
}

export function formatDuration(seconds: number): string {
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`;
}
