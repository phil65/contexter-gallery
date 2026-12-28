/**
 * Extracts structured metadata from a Contexter HyperFrames `.anim.html` file
 * and rewrites it into a standalone player document pointing at vendored assets
 * (`/vendor/animation/*`), inlining any companion `<svg data-src="...">` files.
 */
import { existsSync, readFileSync } from "node:fs";
import { basename, isAbsolute, relative, resolve } from "node:path";
import { type DefaultTreeAdapterTypes, parse, parseFragment } from "parse5";
import type { AnimClipInfo, AnimDetails, AnimVariableInfo } from "./schema.ts";

type Node = DefaultTreeAdapterTypes.Node;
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

const attrName = (a: { name: string; prefix?: string }): string => (a.prefix ? `${a.prefix}:${a.name}` : a.name);

function attr(el: Element, name: string): string | undefined {
  return el.attrs.find((a) => attrName(a) === name)?.value;
}

const isElement = (node: Node): node is Element => "tagName" in node;

function* elementsOf(node: ParentNode): Generator<Element> {
  const children =
    isElement(node) && node.tagName === "template"
      ? ((node as DefaultTreeAdapterTypes.Template).content?.childNodes ?? [])
      : node.childNodes;
  for (const child of children) {
    if (!isElement(child)) continue;
    yield child;
    yield* elementsOf(child);
  }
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

/** Whether an animation has a 3D stage: a film the gallery shows as a video. */
export function hasStage(html: string): boolean {
  const within = (node: ParentNode): boolean =>
    node.childNodes.some(
      (child) => "tagName" in child && (attr(child as Element, "data-stage") !== undefined || within(child as Element)),
    );
  return within(parse(html));
}

const escapeAttr = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const cleanId = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, "-");

const URL_REF = /url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/g;

function renameUrls(value: string, rename: Map<string, string>): string {
  if (!rename.size || !value.includes("url(")) return value;
  return value.replace(URL_REF, (match, quote: string, id: string) =>
    rename.has(id) ? `url(${quote}#${rename.get(id)}${quote})` : match,
  );
}

function renameAttr(name: string, value: string, rename: Map<string, string>): string {
  if ((name === "href" || name === "xlink:href") && value.startsWith("#")) {
    const id = value.slice(1);
    return rename.has(id) ? `#${rename.get(id)}` : value;
  }
  return renameUrls(value, rename);
}

/** Renames `#id` in CSS selectors (outside `{...}`) and `url(#id)` everywhere. */
function renameCss(css: string, rename: Map<string, string>): string {
  if (!rename.size) return css;
  let depth = 0;
  let out = "";
  let selector = "";
  const flush = () => {
    out += selector.replace(/#((?:[\w-]|\\.)+)/g, (match, id: string) => {
      const plain = id.replace(/\\(.)/g, "$1");
      return rename.has(plain) ? `#${rename.get(plain)}` : match;
    });
    selector = "";
  };
  for (let i = 0; i < css.length; i++) {
    const ch = css[i]!;
    if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      const comment = end < 0 ? css.slice(i) : css.slice(i, end + 2);
      if (depth === 0) flush();
      out += comment;
      i = end < 0 ? css.length - 1 : end + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== ch) {
        if (css[j] === "\\") j++;
        j++;
      }
      const lit = css.slice(i, j + 1);
      if (depth === 0) selector += lit;
      else out += lit;
      i = j;
      continue;
    }
    if (depth === 0 && ch !== "{") {
      selector += ch;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) flush();
      depth++;
    } else if (ch === "}") {
      depth = Math.max(0, depth - 1);
    }
    out += ch;
  }
  flush();
  return renameUrls(out, rename);
}

function resolveSvgCandidate(dataSrc: string, rootDir: string, animDir: string): string | null {
  const trimmed = dataSrc.trim();
  if (!trimmed || trimmed.includes("\0") || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith("//")) {
    return null;
  }
  let candidate: string;
  if (trimmed.startsWith("/files/")) {
    candidate = resolve(rootDir, trimmed.slice("/files/".length));
  } else if (trimmed.startsWith("/")) {
    return null;
  } else {
    candidate = resolve(animDir, trimmed);
  }
  const rel = relative(rootDir, candidate);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
  return /\.svg$/i.test(candidate) && existsSync(candidate) ? candidate : null;
}

function inlineSvgElement(svgText: string, wrapper: Element, prefix: string): string | null {
  const fragment = parseFragment(svgText, { sourceCodeLocationInfo: true });
  let root: Element | undefined;
  for (const el of elementsOf(fragment)) {
    if (el.tagName === "svg") {
      root = el;
      break;
    }
  }
  const location = root?.sourceCodeLocation;
  if (!root || !location?.startTag) return null;

  const inside = [...elementsOf(root)];
  const rename = new Map<string, string>();
  for (const el of inside) {
    const id = attr(el, "id");
    if (id) rename.set(id, `${prefix}--${id}`);
  }
  const rootId = attr(root, "id");
  if (rootId && !rename.has(rootId)) rename.set(rootId, prefix);

  const innerStart = location.startTag.endOffset;
  const innerEnd = location.endTag?.startOffset ?? location.endOffset;
  const edits: { start: number; end: number; text: string }[] = [];
  for (const el of inside) {
    for (const a of el.attrs) {
      const name = attrName(a);
      const at = el.sourceCodeLocation?.attrs?.[name.toLowerCase()] ?? el.sourceCodeLocation?.attrs?.[name];
      if (!at) continue;
      const value =
        name === "id" && rename.has(a.value)
          ? rename.get(a.value)!
          : name === "style"
            ? renameUrls(a.value, rename)
            : renameAttr(name, a.value, rename);
      if (value !== a.value) {
        edits.push({
          start: at.startOffset,
          end: at.endOffset,
          text: `${name}="${escapeAttr(value)}"`,
        });
      }
    }
    if (el.tagName === "style") {
      for (const child of el.childNodes) {
        if (child.nodeName !== "#text" || !child.sourceCodeLocation) continue;
        const text = (child as DefaultTreeAdapterTypes.TextNode).value;
        const renamed = renameCss(text, rename);
        if (renamed !== text) {
          edits.push({
            start: child.sourceCodeLocation.startOffset,
            end: child.sourceCodeLocation.endOffset,
            text: renamed,
          });
        }
      }
    }
  }
  let inner = svgText.slice(innerStart, innerEnd);
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    if (edit.start < innerStart || edit.end > innerEnd) continue;
    inner = inner.slice(0, edit.start - innerStart) + edit.text + inner.slice(edit.end - innerStart);
  }

  // File's root attributes, with wrapper's layered on top (excluding `data-src`)
  const attributes = new Map<string, [string, string]>();
  for (const a of root.attrs) {
    const name = attrName(a);
    if (name !== "id") {
      attributes.set(name.toLowerCase(), [name, renameAttr(name, a.value, rename)]);
    }
  }
  for (const a of wrapper.attrs) {
    const name = attrName(a);
    if (name !== "data-src") {
      attributes.set(name.toLowerCase(), [name, a.value]);
    }
  }
  if (!attributes.get("id")?.[1]) attributes.set("id", ["id", prefix]);
  const open = [...attributes.values()]
    .map(([name, value]) => (value === "" ? name : `${name}="${escapeAttr(value)}"`))
    .join(" ");
  return `<svg ${open}>${inner}</svg>`;
}

/**
 * Resolves `<svg ... data-src="foo.svg"></svg>` tags against `sourceDir`, inlining
 * the SVG root's attributes and children (with Contexter-compatible id prefixing) so
 * the composition plays self-contained.
 */
export function inlineLocalSvgs(html: string, sourceDir: string, animDir = sourceDir): string {
  const doc = parse(html, { sourceCodeLocationInfo: true });
  const rootDir = resolve(sourceDir);
  const baseDir = resolve(animDir);
  const refs: { el: Element; dataSrc: string }[] = [];

  const visit = (node: ParentNode) => {
    for (const child of node.childNodes) {
      if (!isElement(child)) continue;
      if (child.tagName === "svg") {
        const dataSrc = attr(child, "data-src")?.trim();
        if (dataSrc && child.sourceCodeLocation) {
          refs.push({ el: child, dataSrc });
          continue;
        }
      }
      visit(child);
    }
  };
  visit(doc);

  const usedPrefixes = new Set(refs.map((r) => attr(r.el, "id")).filter((id): id is string => Boolean(id)));
  const edits: { at: number; end: number; text: string }[] = [];

  for (const { el, dataSrc } of refs) {
    const candidate = resolveSvgCandidate(dataSrc, rootDir, baseDir);
    if (!candidate) continue;
    const own = attr(el, "id");
    const basePrefix = cleanId(basename(candidate).replace(/\.svg$/i, "")) || "svg";
    let prefix = own || basePrefix;
    if (!own) {
      for (let n = 2; usedPrefixes.has(prefix); n++) {
        prefix = `${basePrefix}-${n}`;
      }
    }
    usedPrefixes.add(prefix);

    const inlined = inlineSvgElement(readFileSync(candidate, "utf8"), el, prefix);
    if (inlined && el.sourceCodeLocation) {
      edits.push({
        at: el.sourceCodeLocation.startOffset,
        end: el.sourceCodeLocation.endOffset,
        text: inlined,
      });
    }
  }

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
export function buildPlayerHtml(html: string, sourceDir: string, vendorBase: string, animDir = sourceDir): string {
  const base = vendorBase.endsWith("/") ? vendorBase : `${vendorBase}/`;
  const resolved = inlineLocalSvgs(html, sourceDir, animDir);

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
