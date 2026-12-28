import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildEntries } from "../scripts/build-entries.ts";
import { importFromEval, readFilmArtifacts } from "../scripts/import.ts";
import { hasStage } from "../src/lib/anim-parse.ts";
import { FILM_MEDIA, FilmParseError, filmSummary, parseFilmJson } from "../src/lib/film-parse.ts";
import { parseFrontmatter } from "../src/lib/schema.ts";

const FILM = `<!doctype html><title>Moth</title>
<div data-composition-id="moth" data-width="1920" data-height="1080" data-duration="22" data-fps="30">
<div id="world" class="clip" data-stage data-start="0" data-duration="22"><script type="module">x</script></div></div>`;

const RECORD = {
  format: 1,
  task: "freestyle",
  title: "Moth",
  source: "moth/moth.anim.html",
  files: { "moth/moth.anim.html": "moth.anim.html", "moth/art/lamp.cad.json": "lamp.cad.json" },
  facts: {
    seconds: 22,
    fps: 30,
    size: [1920, 1080],
    stages: [
      { id: "world", start: 0, duration: 12, uses: ["art/lamp.cad.json", "moth.music.yaml"] },
      { id: "end", start: 12, duration: 10, uses: ["art/lamp.cad.json", "creatures/fox"] },
    ],
    songs: [{ file: "moth.music.yaml", title: "The Last Lamp", bpm: 120 }],
    sounds: 12,
    lines: 281,
  },
  ...FILM_MEDIA,
  checks: [
    { name: "film_exists", pass: true, detail: "moth/moth.anim.html" },
    { name: "film_length", pass: false, detail: "26 s (asked for 15 to 25 s)" },
    { name: "own_work", pass: true, detail: "" },
  ],
};

let root = "";
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "cg-film-"));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

function writeRun(
  results: string,
  variant: string,
  record: Record<string, unknown> | null = RECORD,
  digest: Record<string, unknown> = {},
): string {
  const run = join(results, "film", "film-freestyle", "local", variant, "1");
  const artifacts = join(run, "artifacts");
  mkdirSync(artifacts, { recursive: true });
  writeFileSync(
    join(run, "digest.json"),
    JSON.stringify({
      ...{ experiment_id: "film", task_id: "film-freestyle", server_id: "local", variant_id: variant, repeat: 1 },
      ...{ status: "failed", checks: { passed: 2, total: 3 }, server: { name: "contexter", version: "0.110.0" } },
      ...digest,
    }),
  );
  writeFileSync(
    join(run, "run.json"),
    JSON.stringify({
      turns: [{ prompt: "Make me a film.", answer: "A moth finds others." }],
      ...{ tool_calls: [{}, {}], duration_ms: 344_000, cost_usd: 0.995 },
    }),
  );
  writeFileSync(join(artifacts, "moth.anim.html"), FILM);
  writeFileSync(join(artifacts, "lamp.cad.json"), "{}");
  for (const file of [...Object.values(FILM_MEDIA), "movement.jpg", "summary.md"]) {
    writeFileSync(join(artifacts, file), file);
  }
  if (record) writeFileSync(join(artifacts, "film.json"), JSON.stringify(record));
  return run;
}

describe("film.json", () => {
  test("reads what the eval counted", () => {
    const film = parseFilmJson(JSON.stringify(RECORD));
    expect(film).toMatchObject({
      ...{ title: "Moth", source: "moth/moth.anim.html", seconds: 22, lines: 281, sounds: 12 },
      uses: ["art/lamp.cad.json", "creatures/fox"],
      songs: [{ title: "The Last Lamp", bpm: 120 }],
      ...{ run: null, report: null },
    });
    expect(filmSummary(film)).toBe(
      "A 3D film of 22 seconds with its own music, “The Last Lamp”, written as 281 lines of code.",
    );
  });

  test("takes no file from outside the run and none from another format", () => {
    const refused = (change: Record<string, unknown>) => () => parseFilmJson({ ...RECORD, ...change });
    expect(refused({ format: 2 })).toThrow(FilmParseError);
    expect(refused({ video: "../film.mp4" })).toThrow(/video/);
    expect(refused({ source: "other.anim.html" })).toThrow(/source/);
    for (const files of [
      { ...RECORD.files, "../x.svg": "x.svg" },
      { ...RECORD.files, "/etc/x.svg": "x.svg" },
      { ...RECORD.files, "x.svg": "../x.svg" },
      { ...RECORD.files, "x.svg": "work/x.svg" },
    ]) {
      expect(refused({ files })).toThrow(/files/);
    }
  });
});

test("knows a 3D stage", () => {
  expect(hasStage(FILM)).toBe(true);
  expect(hasStage(`<div data-composition-id="a"><p>data-stage</p></div>`)).toBe(false);
});

describe("film runs", () => {
  test("imports a film with its folders and a failed check, not a copy or one that wasn't drawn", () => {
    const results = join(root, "results");
    writeRun(results, "sonnet");
    writeRun(results, "haiku", null, { status: "passed", checks: { passed: 3, total: 3 } });
    const copied = { ...RECORD, checks: [{ name: "own_work", pass: false, detail: "" }] };
    writeRun(results, "opus", copied);
    const broken = join(writeRun(results, "helium"), "artifacts");
    rmSync(join(broken, "film.mp4"));
    expect(readFilmArtifacts(broken)).toEqual({ problem: "no film.mp4" });

    const entries = join(root, "entries");
    mkdirSync(entries, { recursive: true });
    expect(importFromEval([results], "anim", entries, { addAll: true })).toBe(1);
    const dir = join(entries, "moth");
    expect(readFileSync(join(dir, "source", "moth", "moth.anim.html"), "utf8")).toBe(FILM);
    expect(existsSync(join(dir, "source", "moth", "art", "lamp.cad.json"))).toBe(true);
    expect(existsSync(join(dir, "media", "movement.jpg"))).toBe(false);
    const film = parseFilmJson(readFileSync(join(dir, "media", "film.json"), "utf8"));
    expect(film.run).toEqual({ calls: 2, minutes: 5.73, costUsd: 1 });
    expect(film.report).toBe("A moth finds others.");
    expect(parseFrontmatter(readFileSync(join(dir, "entry.md"), "utf8")).data).toMatchObject({
      ...{ type: "anim", name: "Moth", checks: { passed: 2, total: 3 } },
    });
  });

  test.skipIf(spawnSync("ffmpeg", ["-version"]).status !== 0)(
    "builds it as a video with its sound, without a live player",
    async () => {
      const at = (name: string) => join(root, "build", name);
      const artifacts = join(writeRun(at("results"), "sonnet"), "artifacts");
      spawnSync(
        "ffmpeg",
        ["-v", "error", "-y", "-f", "lavfi", "-i", "color=red:size=320x180"].concat([
          "-frames:v",
          "1",
          join(artifacts, "still.jpg"),
        ]),
      );
      const entries = at("entries");
      mkdirSync(entries, { recursive: true });
      importFromEval([at("results")], "anim", entries, { addAll: true });
      const build = () =>
        buildEntries({
          ...{ entriesDir: entries, outDir: at("out"), indexPath: at("index.json"), cacheDir: at("cache") },
          ...{ toolsDir: at("tools"), vendorDir: at("vendor"), log: () => {} },
        });
      const [entry] = (await build()).entries;
      expect(entry?.media.video?.path).toBe("built/moth/film.mp4");
      expect(entry?.media.hover).toMatchObject({ kind: "video", path: "built/moth/preview.mp4" });
      expect(entry?.media.viewer).toBeUndefined();
      expect(entry?.media.still?.path).toBe("built/moth/still.webp");
      expect(entry?.anim).toMatchObject({ width: 1920, duration: 22, film: { lines: 281, sounds: 12 } });
      expect(entry?.anim?.film?.sheet?.path).toBe("built/moth/contact-sheet.jpg");
      expect(entry?.downloads.map(({ id }) => id)).toEqual(["mp4", "source"]);

      rmSync(join(entries, "moth", "media"), { recursive: true });
      await expect(build()).rejects.toThrow(/moth: a film on a 3D stage needs media\/film.json/);
    },
  );
});
