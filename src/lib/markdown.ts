/** Safe Markdown-to-HTML rendering and plain-text summarization for entry descriptions. */
import { marked } from "marked";

const SAFE_SCHEMES = new Set(["http", "https", "mailto"]);

function decodeCodePoint(cp: number): string {
  return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "\ufffd";
}

export function isSafeUrl(url: string): boolean {
  const decoded = url
    .replace(/&#x([0-9a-f]+);?/gi, (_, h: string) => decodeCodePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d: string) => decodeCodePoint(Number(d)))
    .replace(
      /&(amp|quot|lt|gt|apos|colon|tab|newline);/gi,
      (_, n: string) =>
        ({ amp: "&", quot: '"', lt: "<", gt: ">", apos: "'", colon: ":", tab: "", newline: "" })[n.toLowerCase()] ?? "",
    )
    // eslint-disable-next-line no-control-regex -- control characters can hide a scheme
    .replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(decoded);
  return !scheme || SAFE_SCHEMES.has(scheme[1]!.toLowerCase());
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const renderer = new marked.Renderer();
renderer.html = ({ text }) => escapeHtml(text);

export function renderMarkdown(text: string): string {
  const raw = marked.parse(text, { renderer, async: false, gfm: true, breaks: false }) as string;
  return raw.replace(/\b(href|src)="([^"]*)"/g, (all, attr: string, url: string) =>
    isSafeUrl(url) ? all : `${attr}="#"`,
  );
}

export function summarizeMarkdown(description: string, max = 180): string {
  const plain = description
    .split(/\n\s*\n/)[0]!
    .replace(/[*_`#>]/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length <= max ? plain : `${plain.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
