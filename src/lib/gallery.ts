/** Runtime loader used by Astro pages at build time to read `public/index.json` and source texts. */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type MusicTimeline, parseMusicJson } from "./music-parse.ts";
import type { GalleryEntry, GalleryIndex } from "./schema.ts";

const ROOT = process.cwd();

export function loadGalleryIndex(): GalleryIndex {
  const indexPath = resolve(ROOT, "public/index.json");
  if (!existsSync(indexPath)) {
    throw new Error(
      `Missing ${indexPath}. Run \`bun run prepare:entries\` before building or developing the site.`,
    );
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
  return "text";
}

export function loadEntrySources(entry: GalleryEntry): SourceSnippet[] {
  return entry.sourceFiles.map((f) => {
    const full = resolve(ROOT, "public", f.path);
    const content = existsSync(full) ? readFileSync(full, "utf8") : "";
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

/** The built `music.json` of a music entry, or null when it has none. */
export function loadMusicTimeline(entry: GalleryEntry): MusicTimeline | null {
  if (!entry.media.timeline) return null;
  const full = resolve(ROOT, "public", entry.media.timeline.path);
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
  return raw.replace(/^claude-code\s+/i, "Claude ").replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export function formatDuration(seconds: number): string {
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`;
}
