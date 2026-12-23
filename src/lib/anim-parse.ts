/**
 * Extracts structured metadata from a Contexter HyperFrames `.anim.html` file
 * and rewrites it into a standalone player document pointing at vendored assets
 * (`/vendor/animation/*`), inlining any companion `<svg data-src="...">` files.
 */
import { existsSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { type DefaultTreeAdapterTypes, parse } from "parse5";
import type { AnimClipInfo, AnimDetails, AnimVariableInfo } from "./schema.ts";

type Element = DefaultTreeAdapterTypes.Element;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;

const ANIME_SCRIPT = "vendor/anime.min.js";

const FONTS = [
  { family: "Inter", weight: 400, file: "fonts/inter-latin-400-normal.woff2" },
  { family: "Inter", weight: 700, file: "fonts/inter-latin-700-normal.woff2" },
  { family: "Inter", weight: 900, file: "fonts/inter-latin-900-normal.woff2" },
  { family: "JetBrains Mono", weight: 400, file: "fonts/jetbrains-mono-latin-400-normal.woff2" },
  { family: "JetBrains Mono", weight: 700, file: "fonts/jetbrains-mono-latin-700-normal.woff2" },
] as const;

function attr(el: Element, name: string): string | undefined {
  return el.attrs.find((a) => a.name === name)?.value;
}

function numAttr(el: Element, name: string): number | undefined {
  const raw = attr(el, name);
  if (raw === undefined) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/** Parses `data-start` relative to previously seen clip end times (`id`, `id + 0.5`, `id - 0.7`, or seconds). */
function resolveStart(raw: string | undefined, clipEnds: Map<string, number>): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric)) return Math.max(0, numeric);
  const expr = /^([A-Za-z0-9_-]+)(?:\s*([+-])\s*(\d+(?:\.\d+)?))?$/.exec(trimmed);
  if (!expr) return 0;
  const base = clipEnds.get(expr[1]!) ?? 0;
  const delta = expr[3] ? Number(expr[3]) * (expr[2] === "-" ? -1 : 1) : 0;
  return Math.max(0, Number((base + delta).toFixed(3)));
}

export function parseAnimDetails(html: string): AnimDetails {
  const doc = parse(html);
  let width = 1280;
  let height = 720;
  let duration = 0;
  let fps = 30;
  const variables: AnimVariableInfo[] = [];
  const rawClips: {
    el: Element;
    id: string;
    label: string;
    startRaw?: string;
    duration: number;
    track: number;
    beat?: string;
  }[] = [];
  const svgRefs: string[] = [];

  const visit = (node: ParentNode) => {
    for (const child of node.childNodes) {
      if (!("tagName" in child)) continue;
      const el = child as Element;

      const varsAttr = attr(el, "data-composition-variables");
      if (varsAttr && variables.length === 0) {
        try {
          const parsed = JSON.parse(varsAttr) as unknown;
          if (Array.isArray(parsed)) {
            for (const item of parsed) {
              if (item && typeof item === "object" && "id" in item) {
                const v = item as Record<string, unknown>;
                variables.push({
                  id: String(v.id),
                  type: String(v.type ?? "string"),
                  label: String(v.label ?? v.id),
                  default: v.default,
                });
              }
            }
          }
        } catch {
          // ignore malformed variable JSON
        }
      }

      if (attr(el, "data-composition-id") !== undefined) {
        width = numAttr(el, "data-width") ?? width;
        height = numAttr(el, "data-height") ?? height;
        duration = numAttr(el, "data-duration") ?? duration;
        fps = numAttr(el, "data-fps") ?? fps;
      } else if (attr(el, "data-start") !== undefined || attr(el, "data-track-index") !== undefined) {
        const id = attr(el, "id") ?? `clip-${rawClips.length + 1}`;
        const label = attr(el, "data-timeline-label") ?? id;
        const clipDur = numAttr(el, "data-duration") ?? 0;
        const track = numAttr(el, "data-track-index") ?? 0;
        const beatRaw = attr(el, "data-beat");
        rawClips.push({
          el,
          id,
          label,
          startRaw: attr(el, "data-start"),
          duration: clipDur,
          track,
          beat: beatRaw !== undefined ? beatRaw || id : undefined,
        });
      }

      if (el.tagName === "svg") {
        const dataSrc = attr(el, "data-src");
        if (dataSrc) svgRefs.push(dataSrc);
      }

      visit(el);
    }
  };
  visit(doc);

  const clipEnds = new Map<string, number>();
  const clips: AnimClipInfo[] = [];
  const beats: { name: string; time: number }[] = [];
  let maxEnd = 0;

  for (const c of rawClips) {
    const start = resolveStart(c.startRaw, clipEnds);
    const end = Number((start + c.duration).toFixed(3));
    clipEnds.set(c.id, end);
    if (end > maxEnd) maxEnd = end;
    clips.push({
      id: c.id,
      label: c.label,
      start,
      duration: c.duration,
      track: c.track,
      ...(c.beat ? { beat: c.beat } : {}),
    });
    if (c.beat) beats.push({ name: c.beat, time: start });
  }

  return {
    width,
    height,
    duration: duration || maxEnd || 6,
    fps,
    clips,
    beats,
    variables,
    svgRefs,
  };
}

/**
 * Resolves `<svg ... data-src="foo.svg"></svg>` tags against `sourceDir`, inlining
 * the SVG root's attributes and children so the composition plays self-contained.
 */
export function inlineLocalSvgs(html: string, sourceDir: string): string {
  const doc = parse(html, { sourceCodeLocationInfo: true });
  const edits: { at: number; end: number; text: string }[] = [];

  const visit = (node: ParentNode) => {
    for (const child of node.childNodes) {
      if (!("tagName" in child)) continue;
      const el = child as Element;
      if (el.tagName === "svg") {
        const dataSrc = attr(el, "data-src")?.trim();
        if (dataSrc && el.sourceCodeLocation) {
          const candidate = resolve(sourceDir, basename(dataSrc));
          if (candidate.startsWith(resolve(sourceDir)) && existsSync(candidate)) {
            const svgText = readFileSync(candidate, "utf8");
            const innerMatch = /<svg\b([^>]*)>([\s\S]*?)<\/svg>/i.exec(svgText);
            if (innerMatch) {
              const wrapperAttrs = el.attrs
                .filter((a) => a.name !== "data-src")
                .map((a) => `${a.name}="${a.value.replace(/"/g, "&quot;")}"`)
                .join(" ");
              const srcAttrs = innerMatch[1] ?? "";
              const viewBox = /\bviewBox="([^"]+)"/i.exec(srcAttrs)?.[1];
              const extraVb =
                viewBox && !el.attrs.some((a) => a.name.toLowerCase() === "viewbox") ? ` viewBox="${viewBox}"` : "";
              const merged = `<svg ${wrapperAttrs}${extraVb}>${innerMatch[2] ?? ""}</svg>`;
              edits.push({
                at: el.sourceCodeLocation.startOffset,
                end: el.sourceCodeLocation.endOffset,
                text: merged,
              });
              continue;
            }
          }
        }
      }
      visit(el);
    }
  };
  visit(doc);

  let out = html;
  for (const edit of edits.sort((a, b) => b.at - a.at)) {
    out = out.slice(0, edit.at) + edit.text + out.slice(edit.end);
  }
  return out;
}

/**
 * Turns a Contexter `.anim.html` file into a standalone player HTML document that loads
 * HyperFrames' runtime, anime.js 5, and bundled fonts from `vendorBase` (e.g. `../../../vendor/animation/`).
 */
export function buildPlayerHtml(html: string, sourceDir: string, vendorBase: string): string {
  const base = vendorBase.endsWith("/") ? vendorBase : `${vendorBase}/`;
  const resolved = inlineLocalSvgs(html, sourceDir);

  const fontCss = FONTS.map(
    (f) =>
      `@font-face{font-family:"${f.family}";src:url("${base}${f.file}") format("woff2");font-weight:${f.weight};font-style:normal;font-display:block}`,
  ).join("");
  const headInject = `<style data-contexter-gallery>${fontCss}html,body,*{text-rendering:geometricPrecision}html,body{margin:0;padding:0;overflow:hidden}</style><script src="${base}hyperframe.runtime.iife.js"></script>`;

  const doc = parse(resolved, { sourceCodeLocationInfo: true });
  const edits: { at: number; end: number; text: string }[] = [];
  let hasHead = false;

  const visit = (node: ParentNode) => {
    for (const child of node.childNodes) {
      if (!("tagName" in child)) continue;
      const el = child as Element;
      if (el.tagName === "head" && el.sourceCodeLocation?.startTag) {
        hasHead = true;
        const at = el.sourceCodeLocation.startTag.endOffset;
        edits.push({ at, end: at, text: headInject });
      }
      if (el.tagName === "script") {
        const srcLoc = el.sourceCodeLocation?.attrs?.src;
        const val = attr(el, "src")?.trim();
        if (srcLoc && val === ANIME_SCRIPT) {
          edits.push({
            at: srcLoc.startOffset,
            end: srcLoc.endOffset,
            text: `src="${base}anime.umd.min.js"`,
          });
        }
      }
      visit(el);
    }
  };
  visit(doc);

  if (!hasHead) {
    const doctype = /^\s*<!doctype[^>]*>/i.exec(resolved);
    const at = doctype ? doctype[0].length : 0;
    edits.push({ at, end: at, text: headInject });
  }

  let out = resolved;
  for (const edit of edits.sort((a, b) => b.at - a.at)) {
    out = out.slice(0, edit.at) + edit.text + out.slice(edit.end);
  }
  return out;
}
