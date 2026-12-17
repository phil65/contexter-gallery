import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPlayerHtml, parseAnimDetails } from "../src/lib/anim-parse.ts";
import { parseCadDetails } from "../src/lib/cad-parse.ts";
import { isSafeUrl, renderMarkdown, summarizeMarkdown } from "../src/lib/markdown.ts";
import { parseFrontmatter, serializeEntry, slugify, toMeta } from "../src/lib/schema.ts";
import { selectDefaults } from "../src/lib/select.ts";

describe("schema frontmatter", () => {
  test("round-trips entry frontmatter and body", () => {
    const serialized = serializeEntry(
      {
        type: "anim",
        name: "Geneva Explainer",
        kind: "explainer",
        tags: ["mechanism", "svg"],
        generator: "contexter-motion@0.10.15",
        prompt: "Animate a Geneva drive",
        license: "MIT",
        added: "2026-12-17",
        featured: true,
        judge: { score: 84, rank: 1, of: 4 },
      },
      "A clear explainer.",
    );
    const { data, body } = parseFrontmatter(serialized);
    const meta = toMeta(data, "test");
    expect(meta.type).toBe("anim");
    expect(meta.name).toBe("Geneva Explainer");
    expect(meta.featured).toBe(true);
    expect(meta.prompt).toBe("Animate a Geneva drive");
    expect(meta.judge?.score).toBe(84);
    expect(body).toBe("A clear explainer.");
  });

  test("rejects unknown entry types", () => {
    expect(() => toMeta({ type: "unknown", name: "X", generator: "a@1.0" }, "test")).toThrow(/type/);
  });

  test("slugify clamps cleanly", () => {
    expect(slugify("4-Slot Geneva Drive!")).toBe("4-slot-geneva-drive");
  });
});

describe("per-type selection", () => {
  test("keeps each type represented independently and puts variants out of default", () => {
    const sel = selectDefaults(
      [
        { slug: "cad-1", type: "cad", group: "g1", score: 80 },
        { slug: "cad-2", type: "cad", group: "g1", score: 60 },
        { slug: "cad-3", type: "cad", group: "g2", score: 70 },
        { slug: "anim-1", type: "anim", featured: true },
      ],
      2,
    );
    expect(sel.get("cad-1")?.default).toBe(true);
    expect(sel.get("cad-2")?.default).toBe(false);
    expect(sel.get("cad-2")?.reason).toContain("variant of cad-1");
    expect(sel.get("cad-3")?.default).toBe(true);
    expect(sel.get("anim-1")?.default).toBe(true);
  });
});

describe("anim parser & player html", () => {
  test("extracts dimensions, clips with relative starts, beats, variables, and inlines local SVGs", () => {
    const dir = mkdtempSync(join(tmpdir(), "cg-anim-"));
    try {
      writeFileSync(join(dir, "icon.svg"), `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/></svg>`);
      const html = `<!doctype html>
<html data-composition-variables='[{"id":"title","type":"string","label":"Title","default":"Hi"}]'>
<head><script src="vendor/anime.min.js"></script></head>
<body>
  <div id="root" data-composition-id="main" data-no-timeline data-duration="5" data-width="1280" data-height="720" data-fps="30">
    <div id="a" class="clip" data-start="0" data-duration="2" data-track-index="1" data-beat="intro"></div>
    <div id="b" class="clip" data-start="a - 0.5" data-duration="3.5" data-track-index="2">
      <svg id="ic" data-src="icon.svg"></svg>
    </div>
  </div>
</body></html>`;
      const details = parseAnimDetails(html);
      expect(details.width).toBe(1280);
      expect(details.duration).toBe(5);
      expect(details.clips.map((c) => [c.id, c.start, c.duration])).toEqual([
        ["a", 0, 2],
        ["b", 1.5, 3.5],
      ]);
      expect(details.beats).toEqual([{ name: "intro", time: 0 }]);
      expect(details.variables[0]?.id).toBe("title");
      expect(details.svgRefs).toEqual(["icon.svg"]);

      const player = buildPlayerHtml(html, dir, "../../vendor/animation/");
      expect(player).toContain("../../vendor/animation/hyperframe.runtime.iife.js");
      expect(player).toContain("../../vendor/animation/anime.umd.min.js");
      expect(player).toContain('<circle cx="50" cy="50" r="40"/>');
      expect(player).not.toContain("data-src");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("cad parser", () => {
  test("extracts params, ranges, motion flag, and counts", () => {
    const details = parseCadDetails(
      JSON.stringify({
        params: { motion: 0, width: 40 },
        paramMeta: {
          motion: { min: 0, max: 360, label: "Crank angle" },
          width: { min: 20, max: 80, step: 5 },
        },
        components: { arm: {}, frame: {} },
        steps: [{ op: "box" }, { op: "fillet" }],
      }),
    );
    expect(details.hasMotion).toBe(true);
    expect(details.components).toBe(2);
    expect(details.steps).toBe(2);
    expect(details.params).toHaveLength(2);
    expect(details.params[0]?.label).toBe("Crank angle");
  });
});

describe("markdown safety", () => {
  test("escapes raw html and blocks javascript urls", () => {
    expect(isSafeUrl("https://contexter.net")).toBe(true);
    expect(isSafeUrl("javascript:alert(1)")).toBe(false);
    const out = renderMarkdown(`<script>alert(1)</script>\n\n[click](javascript:alert(1))`);
    expect(out).not.toContain("<script>");
    expect(out).not.toContain('href="javascript:');
    expect(out).toContain('href="#"');
    expect(summarizeMarkdown("**Bold** intro paragraph.\n\nSecond paragraph.")).toBe("Bold intro paragraph.");
  });
});
