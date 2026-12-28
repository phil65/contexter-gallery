import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildEntries } from "../scripts/build-entries.ts";
import { copyHouseRun, importFromEval, readHouseArtifacts } from "../scripts/import.ts";
import {
  formatArea,
  HouseParseError,
  houseSummary,
  isStillSvg,
  parseHouseJson,
  sceneLabel,
} from "../src/lib/house-parse.ts";
import { safePath } from "../src/lib/record.ts";
import { parseFrontmatter, toMeta } from "../src/lib/schema.ts";

const HOUSE = `{"version": 1, "name": "Mill"}\n`;

const RECORD = {
  format: 1,
  task: "freestyle",
  source: "mill.house.json",
  files: { "art/wheel.svg": "wheel.svg" },
  facts: {
    name: "The Old Mill",
    livingArea: 251.6,
    storeys: 2,
    floors: [
      { id: "ground", name: "Ground floor", area: 130 },
      { id: "upper", name: "Upper floor", area: 121.6 },
    ],
    rooms: [
      { id: "hall", name: "Hall", floor: "ground", area: 40, open: false, things: 9 },
      { id: "deck", name: "Deck", floor: "ground", area: 20, open: true, things: 2 },
    ],
    footprint: [15.8, 9],
    eaves: 5.6,
    things: { inside: 9, outside: 12, parts: 3 },
    types: [{ name: "Chair", count: 4 }],
    scene: { time: "evening", season: "autumn" },
  },
  film: { source: "mill.film.yaml", seconds: 1, shots: 6, video: "film.mp4", sheet: "contact-sheet.jpg" },
  pictures: {
    front: "front.jpg",
    above: "above.jpg",
    floors: [{ floor: "ground", name: "Ground floor", file: "floor-1.jpg" }],
    rooms: [{ room: "hall", name: "Hall", floor: "ground", file: "room-1.jpg" }],
  },
  views: { front: { name: "Outside", position: [10, 5, 20], target: [0, 2, 0], lens: 32 } },
  plans: [{ floor: "ground", name: "Ground floor", file: "plan-1.svg" }],
  checks: [
    { name: "house_valid", pass: true, detail: "no errors" },
    { name: "garden", pass: false, detail: "2 things around the house (at least 5)" },
  ],
  warnings: ['chair "c1" stands in the wall'],
  filmWarnings: ["shot 3 goes through a wall"],
};

const PICTURES = ["front.jpg", "above.jpg", "floor-1.jpg", "room-1.jpg", "contact-sheet.jpg"];
const hasFfmpeg = () => spawnSync("ffmpeg", ["-version"]).status === 0;

let root = "";
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "cg-house-"));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

function writeArtifacts(dir: string, record: Record<string, unknown> = RECORD): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "house.json"), JSON.stringify(record));
  writeFileSync(join(dir, "mill.house.json"), HOUSE);
  writeFileSync(join(dir, "mill.film.yaml"), "version: 1\n");
  writeFileSync(join(dir, "wheel.svg"), "<svg/>");
  writeFileSync(join(dir, "plan-1.svg"), "<svg/>");
  for (const file of [...PICTURES, "film.mp4", "outside.jpg", "inside.jpg", "summary.md"]) {
    writeFileSync(join(dir, file), file);
  }
}

function writeRun(results: string, variant: string, digest: Record<string, unknown> = {}): string {
  const run = join(results, "house", "house-freestyle", "local", variant, "1");
  mkdirSync(run, { recursive: true });
  writeFileSync(
    join(run, "digest.json"),
    JSON.stringify({
      experiment_id: "house",
      task_id: "house-freestyle",
      server_id: "local",
      variant_id: variant,
      repeat: 1,
      status: "failed",
      checks: { passed: 1, total: 2 },
      server: { name: "contexter", version: "0.102.0" },
      agent: { type: "claude-code", model: variant },
      ...digest,
    }),
  );
  writeFileSync(
    join(run, "run.json"),
    JSON.stringify({
      turns: [{ prompt: "Design a house.", answer: "A mill by the water." }],
      tool_calls: [{}, {}, {}],
      duration_ms: 366_000,
      cost_usd: 0.2419,
    }),
  );
  return run;
}

describe("house.json", () => {
  test("reads what the eval counted and drew", () => {
    const house = parseHouseJson(JSON.stringify(RECORD));
    expect(house).toMatchObject({
      file: "mill.house.json",
      name: "The Old Mill",
      livingArea: 251.6,
      storeys: 2,
      footprint: [15.8, 9],
      scene: { time: "evening", season: "autumn" },
      film: { file: "mill.film.yaml", seconds: 1, shots: 6, video: "film.mp4", sheet: "contact-sheet.jpg" },
      warnings: ['chair "c1" stands in the wall', "shot 3 goes through a wall"],
      run: null,
      report: null,
    });
    expect(house.pictures.photo).toBeNull();
    expect(house.pictures.rooms).toEqual([{ id: "hall", name: "Hall", file: "room-1.jpg" }]);
    expect(house.views.front?.lens).toBe(32);
    expect(house.views.back).toBeUndefined();
  });

  test("says what is wrong with one it can't use", () => {
    expect(() => parseHouseJson("{")).toThrow(HouseParseError);
    expect(() => parseHouseJson({ ...RECORD, format: 2 })).toThrow(/format must be 1/);
    expect(() => parseHouseJson({ ...RECORD, source: "../mill.house.json" })).toThrow(/source/);
    expect(() => parseHouseJson({ ...RECORD, facts: undefined })).toThrow(/facts/);
    expect(() => parseHouseJson({ ...RECORD, facts: {} })).toThrow(/livingArea/);
  });

  test("takes no file from outside its folder", () => {
    const pictures = { front: "../front.jpg", rooms: [{ room: "x", name: "X", file: "/etc/passwd" }] };
    const house = parseHouseJson({ ...RECORD, pictures, files: { a: "../a.svg", b: "art/b.svg" } });
    expect(house.pictures.front).toBeNull();
    expect(house.pictures.rooms).toEqual([]);
    expect(house.files).toEqual({ b: "art/b.svg" });
    expect(safePath("./art/wheel.svg")).toBe("art/wheel.svg");
    expect(safePath("/files/wheel.svg")).toBeNull();
    expect(safePath("a/../../wheel.svg")).toBeNull();
  });

  test("takes only files that are pictures, under names the builder doesn't need", () => {
    const { pictures, plans, files, film } = parseHouseJson({
      ...RECORD,
      files: { "art/wheel.svg": "wheel.html", "b.svg": "b.svg" },
      film: { ...RECORD.film, video: "film.html", sheet: "sheet.svg" },
      pictures: {
        photo: "photo.html",
        front: "Still.webp",
        back: "_back.jpg",
        above: "build.json",
        floors: [{ floor: "ground", file: "floor.svg" }],
        rooms: [
          { room: "hall", file: "thumb.webp" },
          { room: "deck", file: "deck.PNG" },
        ],
      },
      plans: [{ floor: "ground", file: "plan.jpg" }],
    });
    expect(pictures).toMatchObject({ photo: null, front: null, back: null, above: null, floors: [] });
    expect(pictures.rooms.map(({ file }) => file)).toEqual(["deck.PNG"]);
    expect(plans).toEqual([]);
    expect(files).toEqual({ "b.svg": "b.svg" });
    expect(film).toMatchObject({ video: null, sheet: null });
    expect(() => parseHouseJson({ ...RECORD, source: "index.html" })).toThrow(HouseParseError);
  });

  test("tells an SVG that is a picture from one that does something", () => {
    const svg = (inside: string) => `<svg xmlns="http://www.w3.org/2000/svg">${inside}</svg>`;
    for (const fine of [
      `<?xml version="1.0"?>\n<!-- a wheel -->\n${svg('<path d="M0 0L9 9Z" fill="#fff"/><text x="1">3 &gt; 2 > 1</text>')}`,
      svg(`<defs><g id="a"/></defs><use href="#a" /><image xlink:href='data:image/png;base64,AA=='/>`),
      svg("<style>path { fill: red }</style>"),
    ]) {
      expect(isStillSvg(fine)).toBe(true);
    }
    for (const active of [
      "",
      "<html/>",
      svg("<script>alert(1)</script>"),
      svg('<x:script xmlns:x="http://www.w3.org/1999/xhtml">alert(1)</x:script>'),
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
      `<svg\nonload\n=\n'alert(1)'/>`,
      svg('<path d="M0 0"/onclick="alert(1)"/>'),
      svg('<a href="javascript:alert(1)"><text>x</text></a>'),
      svg('<use href="&#106;avascript:alert(1)"/>'),
      svg('<image href="data:image/svg+xml;base64,AA=="/>'),
      svg("<foreignObject><p>x</p></foreignObject>"),
      svg('<path><set attributeName="href" to="javascript:alert(1)"/></path>'),
      `<!DOCTYPE svg [<!ENTITY x "<script>alert(1)</script>">]>${svg("&x;")}`,
      `<?xml-stylesheet type="text/xsl" href="#x"?>${svg("")}`,
      svg('<![CDATA[<script>]]><path title="<script>"/>'),
    ]) {
      expect([active, isStillSvg(active)]).toEqual([active, false]);
    }
  });

  test("words the facts", () => {
    expect(formatArea(251.6)).toBe("252 m²");
    expect(sceneLabel({ time: "evening", season: "autumn" })).toBe("Autumn evening");
    expect(sceneLabel({ time: null, season: null })).toBe("");
    expect(houseSummary(parseHouseJson(RECORD))).toBe("252 m² in 1 room on 2 floors, shown on an autumn evening.");
  });
});

describe("house runs", () => {
  test("imports a run with a failed check, not one without pictures or one that broke off", () => {
    const results = join(root, "results");
    writeArtifacts(join(writeRun(results, "sonnet"), "artifacts"));
    mkdirSync(join(writeRun(results, "haiku"), "artifacts"));
    writeArtifacts(join(writeRun(results, "opus", { status: "error" }), "artifacts"));
    const entries = join(root, "entries");
    mkdirSync(entries, { recursive: true });
    expect(importFromEval([results], "house", entries, { addAll: true, group: "mills" })).toBe(1);

    const dir = join(entries, "the-old-mill");
    expect(readFileSync(join(dir, "source", "mill.house.json"), "utf8")).toBe(HOUSE);
    expect(existsSync(join(dir, "source", "mill.film.yaml"))).toBe(true);
    // Under the name the house knows it by
    expect(existsSync(join(dir, "source", "art", "wheel.svg"))).toBe(true);
    for (const file of [...PICTURES, "plan-1.svg", "film.mp4"]) {
      expect(existsSync(join(dir, "media", file))).toBe(true);
    }
    for (const file of ["outside.jpg", "inside.jpg", "summary.md"]) {
      expect(existsSync(join(dir, "media", file))).toBe(false);
    }
    const record = parseHouseJson(readFileSync(join(dir, "media", "house.json"), "utf8"));
    expect(record.files).toEqual({ "art/wheel.svg": "art/wheel.svg" });
    expect(record.run).toEqual({ calls: 3, minutes: 6.1, costUsd: 0.24 });
    expect(record.report).toBe("A mill by the water.");

    const { data, body } = parseFrontmatter(readFileSync(join(dir, "entry.md"), "utf8"));
    expect(body).toStartWith("252 m² in 1 room on 2 floors");
    expect(toMeta(data, "the-old-mill")).toMatchObject({
      type: "house",
      name: "The Old Mill",
      kind: "house-freestyle",
      group: "mills",
      generator: "contexter@0.102.0",
      prompt: "Design a house.",
      checks: { passed: 1, total: 2 },
    });
    expect(importFromEval([results], "house", entries, { addAll: true })).toBe(0);
  });

  test("keeps pictures apart that would lie on the house, its film or each other", () => {
    const run = join(root, "names");
    const artifacts = join(run, "artifacts");
    const files = {
      "mill.house.json": "a.svg",
      "Art/x.svg": "b.svg",
      "art/x.svg": "c.svg",
      "art/x.svg/y.svg": "d.svg",
      "page.html": "e.svg",
      "bad.svg": "bad.svg",
      "gone.svg": "gone.svg",
    };
    writeArtifacts(artifacts, { ...RECORD, files });
    for (const name of "abcde") writeFileSync(join(artifacts, `${name}.svg`), `<svg><title>${name}</title></svg>`);
    writeFileSync(join(artifacts, "bad.svg"), "<svg><script/></svg>");
    const dir = join(root, "names-entry");
    copyHouseRun(run, dir);
    expect(readFileSync(join(dir, "source", "mill.house.json"), "utf8")).toBe(HOUSE);
    const copied = JSON.parse(readFileSync(join(dir, "media", "house.json"), "utf8")).files as Record<string, string>;
    expect(copied).toEqual({
      "mill.house.json": "a.svg",
      "Art/x.svg": "Art/x.svg",
      "art/x.svg": "pictures/2-x.svg",
      "art/x.svg/y.svg": "pictures/2-y.svg",
      "page.html": "e.svg",
    });
    for (const [name, letter] of Object.entries({ "Art/x.svg": "b", "art/x.svg": "c", "art/x.svg/y.svg": "d" })) {
      expect(readFileSync(join(dir, "source", copied[name]!), "utf8")).toContain(`<title>${letter}</title>`);
    }
    expect(existsSync(join(dir, "source", "bad.svg"))).toBe(false);
  });

  test("doesn't take plans that are more than pictures", () => {
    const dir = join(root, "active");
    writeArtifacts(dir);
    writeFileSync(join(dir, "plan-1.svg"), '<svg onload="alert(1)"/>');
    expect(readHouseArtifacts(dir)).toEqual({ problem: "plan-1.svg is more than a picture" });
  });

  test("names what is missing", () => {
    const dir = join(root, "missing");
    writeArtifacts(dir);
    rmSync(join(dir, "room-1.jpg"));
    expect(readHouseArtifacts(dir)).toEqual({ problem: "no room-1.jpg" });
    writeArtifacts(dir, { ...RECORD, pictures: {} });
    expect(readHouseArtifacts(dir)).toEqual({ problem: "no picture of the outside" });
  });

  test.skipIf(!hasFfmpeg())(
    "builds a house entry into public/built and index.json",
    async () => {
      const results = join(root, "build", "results");
      const artifacts = join(writeRun(results, "sonnet"), "artifacts");
      writeArtifacts(artifacts);
      const draw = (args: string[]) => spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", ...args]);
      draw(["color=red:size=320x180", "-frames:v", "1", join(artifacts, "front.jpg")]);
      draw(["color=blue:size=320x180:rate=10:duration=1", "-pix_fmt", "yuv420p", join(artifacts, "film.mp4")]);
      const entries = join(root, "build", "entries");
      mkdirSync(entries, { recursive: true });
      importFromEval([results], "house", entries, { addAll: true });

      const at = (name: string) => join(root, "build", name);
      const index = await buildEntries({
        entriesDir: entries,
        outDir: at("out"),
        indexPath: at("index.json"),
        cacheDir: at("cache"),
        toolsDir: at("tools"),
        vendorDir: at("vendor"),
        log: () => {},
      });
      const [entry] = index.entries;
      expect(index.types.house.count).toBe(1);
      expect(entry?.media.thumbnail?.path).toBe("built/the-old-mill/thumb.webp");
      expect(entry?.media.hover).toMatchObject({ kind: "video", path: "built/the-old-mill/preview.mp4" });
      expect(entry?.downloads.map(({ id }) => id)).toEqual(["mp4", "plan-ground", "source"]);
      expect(entry?.house).toMatchObject({
        file: "mill.house.json",
        files: { "art/wheel.svg": "art/wheel.svg" },
        pictures: {
          front: { path: "built/the-old-mill/front.jpg" },
          filmStill: { path: "built/the-old-mill/film-still.webp" },
          rooms: [{ room: "hall", name: "Hall", image: { path: "built/the-old-mill/room-1.jpg" } }],
        },
        plans: [{ floor: "ground", image: { path: "built/the-old-mill/plan-1.svg" } }],
      });
      expect(entry?.house?.pictures.photo).toBeUndefined();
      expect(existsSync(join(at("out"), "the-old-mill", "source", "art", "wheel.svg"))).toBe(true);
    },
    60_000,
  );
});
