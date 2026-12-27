import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { buildEntries } from "../scripts/build-entries.ts";
import { createZip } from "../scripts/builders/zip.ts";
import {
  classifyProjectFiles,
  collectionTable,
  parseBrand,
  parseProjectManifest,
  parseReadme,
  readmeSummary,
  resolveProjectRef,
  rewriteProjectLinks,
  sizeFromDetail,
} from "../src/lib/project-parse.ts";

const FILES = [
  "README.md",
  "AGENTS.md",
  "nook.brand.yml",
  "nook-pitch.slides.md",
  "brand/nook-logo.svg",
  "brand/nook-logo-white.svg",
  "cad/nook.cad.json",
  "film/nook-launch.anim.html",
  "audio/nook-jingle.music.yaml",
  "plan/brainstorm.mindmap.md",
  "plan/decisions.collection",
  "plan/plan.todo.md",
  "plan/b.mmd",
  "plan/a.mmd",
];
const fileSet = new Set(FILES);

describe("project files", () => {
  test("sorts files into parts like the eval", () => {
    const parts = classifyProjectFiles(FILES);
    expect(parts.readme).toBe("README.md");
    expect(parts.agents).toBe("AGENTS.md");
    expect(parts.diagrams).toEqual(["plan/a.mmd", "plan/b.mmd"]);
    expect(parts.decks).toEqual(["nook-pitch.slides.md"]);
    expect(parts.mindmaps).toEqual(["plan/brainstorm.mindmap.md"]);
    expect(parts.todos).toEqual(["plan/plan.todo.md"]);
    expect(parts.cads).toEqual(["cad/nook.cad.json"]);
    expect(parts.notes).toEqual([]);
  });

  test("resolves workspace references from the root, the folder, by base name", () => {
    expect(resolveProjectRef("cad/nook.cad.json", "README.md", fileSet)).toBe("cad/nook.cad.json");
    expect(resolveProjectRef("/files/cad/nook.cad.json", "x.md", fileSet)).toBe("cad/nook.cad.json");
    expect(resolveProjectRef("decisions.collection", "plan/plan.todo.md", fileSet)).toBe("plan/decisions.collection");
    expect(resolveProjectRef("nook-launch.anim.html", "README.md", fileSet)).toBe("film/nook-launch.anim.html");
    expect(resolveProjectRef("film/nook-launch.anim.html.md", "README.md", fileSet)).toBe("film/nook-launch.anim.html");
    expect(resolveProjectRef("../outside.md", "README.md", fileSet)).toBeNull();
    expect(resolveProjectRef("AGENTS", "README.md", fileSet)).toBe("AGENTS.md");
    expect(resolveProjectRef("plan/brainstorm.mindmap", "README.md", fileSet)).toBe("plan/brainstorm.mindmap.md");
    expect(resolveProjectRef("brainstorm.mindmap", "README.md", fileSet)).toBe("plan/brainstorm.mindmap.md");
    expect(resolveProjectRef("no-such-file", "README.md", fileSet)).toBeNull();
  });

  test("rewrites wiki links, embeds and relative links; unknown names stay plain", () => {
    const md = [
      "See [[cad/nook.cad.json]] and [[plan/plan.todo.md|the plan]].",
      "![[brand/nook-logo.svg]]",
      "[deck](nook-pitch.slides.md) and [web](https://example.com) and [[AGENTS]] and [[missing]]",
      "```",
      "[[cad/nook.cad.json]]",
      "```",
    ].join("\n");
    const out = rewriteProjectLinks(md, "README.md", fileSet, (file, embed) =>
      embed && file.endsWith(".svg")
        ? { kind: "image", src: `/src/${file}`, href: "#p-brand" }
        : { kind: "link", href: `#f:${file}` },
    );
    expect(out).toContain("[cad/nook.cad.json](#f:cad/nook.cad.json)");
    expect(out).toContain("[the plan](#f:plan/plan.todo.md)");
    expect(out).toContain("[![brand/nook-logo.svg](/src/brand/nook-logo.svg)](#p-brand)");
    expect(out).toContain("[deck](#f:nook-pitch.slides.md)");
    expect(out).toContain("[web](https://example.com)");
    expect(out).toContain("and [AGENTS](#f:AGENTS.md) and missing");
    // Fenced code is left alone
    expect(out).toContain("```\n[[cad/nook.cad.json]]\n```");
  });

  test("leaves wiki links, embeds, and Markdown links inside inline code spans untouched", () => {
    const md = [
      "Used `![[brand/nook-logo.svg]]` and `[[...]]` and `[deck](nook-pitch.slides.md)` in prose.",
      "Double backticks: `` `[[cad/nook.cad.json]]` `` still next to [[AGENTS]].",
      "Unmatched ` backtick does not block [[cad/nook.cad.json]].",
      "Code in label: [`deck`](nook-pitch.slides.md) rewrites.",
    ].join("\n");
    const out = rewriteProjectLinks(md, "README.md", fileSet, (file, embed) =>
      embed && file.endsWith(".svg")
        ? { kind: "image", src: `/src/${file}`, href: "#p-brand" }
        : { kind: "link", href: `#f:${file}` },
    );
    expect(out).toContain("`![[brand/nook-logo.svg]]`");
    expect(out).toContain("`[[...]]`");
    expect(out).toContain("`[deck](nook-pitch.slides.md)`");
    expect(out).toContain("`` `[[cad/nook.cad.json]]` `` still next to [AGENTS](#f:AGENTS.md).");
    expect(out).toContain("Unmatched ` backtick does not block [cad/nook.cad.json](#f:cad/nook.cad.json).");
    expect(out).toContain("Code in label: [\\`deck\\`](#f:nook-pitch.slides.md) rewrites.");
  });

  test("reads the README frontmatter and its first paragraph", () => {
    const readme = parseReadme(
      '---\ntitle: Nook\nicon: mdi:cellphone-dock\ncolor: "#B5441F"\ntagline: A quiet place\n---\n# Nook\n\n**Nook** is a [[cad/nook.cad.json|dock]].\n',
    );
    expect(readme.title).toBe("Nook");
    expect(readme.icon).toBe("mdi:cellphone-dock");
    expect(readme.color).toBe("#B5441F");
    expect(readme.tagline).toBe("A quiet place");
    expect(readmeSummary(readme.body)).toBe("Nook is a dock.");
    expect(parseReadme("---\ncolor: red; background: url(x)\nicon: <x>\n---\n").color).toBeNull();
    expect(parseReadme("---\nicon: <x>\n---\n").icon).toBeNull();
  });
});

describe("brand and collections", () => {
  test("reads palette roles, fonts and logo variants relative to the brand file", () => {
    const brand = parseBrand(
      [
        "meta:",
        "  name: Nook",
        "logo:",
        "  small: brand/nook-logo.svg",
        "  medium:",
        "    light: brand/nook-logo.svg",
        "    dark: brand/nook-logo-white.svg",
        "color:",
        "  palette:",
        '    ink: "#1E2A32"',
        '    clay: "#B5441F"',
        "  foreground: ink",
        "  primary: clay",
        '  background: "#ffffff"',
        "typography:",
        "  fonts:",
        "    - family: Inter",
        "  monospace: JetBrains Mono",
      ].join("\n"),
      "nook.brand.yml",
      fileSet,
    );
    expect(brand.name).toBe("Nook");
    expect(brand.colors).toEqual([
      { name: "ink", value: "#1E2A32", roles: ["foreground"] },
      { name: "clay", value: "#B5441F", roles: ["primary"] },
      { name: "background", value: "#ffffff", roles: ["background"] },
    ]);
    expect(brand.fonts).toEqual(["Inter", "JetBrains Mono"]);
    expect(brand.logos).toEqual([
      { label: "small", file: "brand/nook-logo.svg", dark: false },
      { label: "medium · dark", file: "brand/nook-logo-white.svg", dark: true },
    ]);
  });

  test("turns a collection into rows with option labels", () => {
    const table = collectionTable(
      JSON.stringify({
        type: "collection",
        fields: [
          { id: "d", name: "Decision", type: "text" },
          { id: "s", name: "Status", type: "select", options: [{ id: "done", label: "Done" }] },
        ],
        rows: [{ id: "r1", d: "Name: Nook", s: "done" }],
      }),
    );
    expect(table).toEqual({ columns: ["Decision", "Status"], rows: [["Name: Nook", "Done"]] });
    expect(collectionTable("not json")).toBeNull();
  });
});

describe("project manifest", () => {
  test("parses and defaults the importer's manifest", () => {
    const m = parseProjectManifest({
      format: 1,
      product: "Nook",
      jingle: "audio/nook-jingle.music.yaml",
      cad: { file: "cad/nook.cad.json", size: [84, 80, 72] },
      checks: [{ name: "cad_builds", pass: true, detail: "ok" }],
      delegates: [{ id: "d1", brief: "Write the jingle", status: "done", calls: 11 }],
    });
    expect(m.cad).toEqual({ file: "cad/nook.cad.json", size: [84, 80, 72] });
    expect(m.sonicLogo).toBeNull();
    expect(m.diagrams).toEqual({});
    expect(m.delegates[0]).toEqual({
      id: "d1",
      label: null,
      brief: "Write the jingle",
      status: "done",
      calls: 11,
      durationMs: null,
      result: null,
    });
    expect(() => parseProjectManifest({ format: 2, product: "x" })).toThrow(/format/);
    expect(() => parseProjectManifest({ format: 1 })).toThrow(/product/);
  });

  test("reads the model's size from a check detail", () => {
    expect(sizeFromDetail("cad/nook.cad.json: 84 × 80 × 72 mm, 1 body(ies)")).toEqual([84, 80, 72]);
    expect(sizeFromDetail("x.cad.json: 89.9 × 78 × 100 mm")).toEqual([89.9, 78, 100]);
    expect(sizeFromDetail("doesn't build")).toBeNull();
  });
});

describe("zip", () => {
  test("writes entries that read back", () => {
    const text = "hello ".repeat(50);
    const zip = createZip([
      { name: "p/a.txt", data: new TextEncoder().encode(text) },
      { name: "p/b.bin", data: new Uint8Array([1, 2, 3]) },
    ]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(zip.length - 22 + 10, true)).toBe(2);
    // First entry: deflated, name, data
    expect(view.getUint16(8, true)).toBe(8);
    const nameLen = view.getUint16(26, true);
    const compSize = view.getUint32(18, true);
    expect(new TextDecoder().decode(zip.subarray(30, 30 + nameLen))).toBe("p/a.txt");
    const data = inflateRawSync(zip.subarray(30 + nameLen, 30 + nameLen + compSize));
    expect(data.toString()).toBe(text);
  });
});

describe("project build caching", () => {
  test("logs HTTP error and retries icon fetch on the next build instead of caching a missing icon", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cg-icon-"));
    const origFetch = globalThis.fetch;
    try {
      const entryDir = join(dir, "entries", "demo");
      mkdirSync(join(entryDir, "source"), { recursive: true });
      mkdirSync(join(entryDir, "media"), { recursive: true });
      writeFileSync(
        join(entryDir, "entry.md"),
        "---\ntype: project\nname: Demo\ngenerator: contexter@1.0.0\n---\n\nDemo project.\n",
      );
      writeFileSync(
        join(entryDir, "source", "README.md"),
        '---\ntitle: Demo\nicon: lucide:timer\ncolor: "#C84B11"\n---\n# Demo\n',
      );
      writeFileSync(join(entryDir, "media", "project.json"), JSON.stringify({ format: 1, product: "Demo" }));

      let up = false;
      let requests = 0;
      globalThis.fetch = (async () => {
        requests++;
        return up
          ? new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"></svg>')
          : new Response("busy", { status: 503 });
      }) as unknown as typeof fetch;

      const build = async () => {
        const logs: string[] = [];
        await buildEntries({
          entriesDir: join(dir, "entries"),
          outDir: join(dir, "out"),
          indexPath: join(dir, "index.json"),
          cacheDir: join(dir, "cache"),
          toolsDir: join(dir, "tools"),
          vendorDir: join(dir, "vendor"),
          log: (line) => logs.push(line),
        });
        return logs;
      };

      const firstLogs = await build();
      expect(existsSync(join(dir, "out", "demo", "icon.svg"))).toBe(false);
      expect(requests).toBe(1);
      expect(firstLogs.some((l) => l.includes("HTTP 503"))).toBe(true);

      up = true;
      const secondLogs = await build();
      expect(existsSync(join(dir, "out", "demo", "icon.svg"))).toBe(true);
      expect(requests).toBe(2);
      expect(secondLogs.some((l) => l.includes("built"))).toBe(true);

      const thirdLogs = await build();
      expect(existsSync(join(dir, "out", "demo", "icon.svg"))).toBe(true);
      expect(requests).toBe(2);
      expect(thirdLogs.some((l) => l.includes("cached"))).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
