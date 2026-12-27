import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildEntries } from "../scripts/build-entries.ts";
import { importFromArtifacts, importFromEval, musicArtifactsProblem } from "../scripts/import.ts";
import { checkSourceOffsets, MusicParseError, musicDetails, parseMusicJson } from "../src/lib/music-parse.ts";
import { ActiveNotes, formatClock, segmentSource, shouldIgnoreMusicShortcut } from "../src/lib/music-player.ts";
import { parseFrontmatter, toMeta } from "../src/lib/schema.ts";

const SONG = `title: Tiny
bpm: 120
key: Am
tracks:
  kick:
    pattern: "x . x ."
  bass:
    pattern: "A2 - C3 ."
`;
const at = (token: string, from = 0) => {
  const i = SONG.indexOf(token, from);
  return [i, i + token.length] as const;
};
const [k1f, k1t] = at("x");
const [k2f, k2t] = at("x", k1t);
const [b1f, b1t] = at("A2 -");
const [b2f, b2t] = at("C3");

function musicJson(overrides: Record<string, unknown> = {}) {
  return {
    format: 1,
    source: "song.music.yaml",
    audio: "song.mp3",
    title: "Tiny",
    bpm: 120,
    key: "Am",
    beatsPerBar: 4,
    bars: 1,
    duration: 2,
    sections: [{ name: "a", startBar: 1, endBar: 1, startTime: 0, endTime: 2 }],
    tracks: [
      { name: "kick", instrument: "kick" },
      { name: "bass", instrument: "bass" },
    ],
    eventFields: ["track", "time", "duration", "midi", "velocity", "from", "to"],
    events: [
      [0, 0, 0.5, 36, 0.8, k1f, k1t],
      [1, 0, 1, 45, 0.8, b1f, b1t],
      [0, 1, 0.5, 36, 0.8, k2f, k2t],
      [1, 1, 0.5, 48, 0.7, b2f, b2t],
    ],
    analysis: {
      peakDb: -1.2,
      rmsDb: -14.3,
      lufs: -11.8,
      bands: { low: 0.5, mid: 0.35, high: 0.15 },
      bins: [
        [0.41, 0.12],
        [0.2, 0.05],
      ],
    },
    ...overrides,
  };
}

describe("music.json parser", () => {
  test("reads a valid timeline", () => {
    const t = parseMusicJson(JSON.stringify(musicJson()));
    expect(t.title).toBe("Tiny");
    expect(t.events).toHaveLength(4);
    expect(t.events[1]).toEqual({ track: 1, time: 0, duration: 1, midi: 45, velocity: 0.8, from: b1f, to: b1t });
    expect(t.analysis?.bins[0]).toEqual([0.41, 0.12]);
    expect(checkSourceOffsets(t, SONG)).toBeNull();
    const d = musicDetails(t);
    expect(d.tracks).toEqual([
      { name: "kick", instrument: "kick", notes: 2 },
      { name: "bass", instrument: "bass", notes: 2 },
    ]);
    expect(d.lufs).toBe(-11.8);
    expect(d.events).toBe(4);
  });

  test("tolerates the documented nulls (invalid song, silence, no key)", () => {
    const invalid = parseMusicJson(musicJson({ audio: null, analysis: null, key: null, sections: [] }));
    expect(invalid.audio).toBeNull();
    expect(invalid.analysis).toBeNull();
    expect(musicDetails(invalid)).toMatchObject({ key: null, lufs: null, peakDb: null, bands: null });

    const silent = parseMusicJson(
      musicJson({ analysis: { peakDb: null, rmsDb: null, lufs: null, bands: { low: 0, mid: 0, high: 0 }, bins: [] } }),
    );
    expect(silent.analysis?.lufs).toBeNull();
    expect(silent.analysis?.peakDb).toBeNull();
  });

  test("maps a reordered eventFields and sorts events by time", () => {
    const fields = ["time", "track", "duration", "midi", "velocity", "from", "to"];
    const t = parseMusicJson(
      musicJson({
        eventFields: fields,
        events: [
          [1, 0, 0.5, 36, 0.8, k2f, k2t],
          [0, 1, 1, 45, 0.8, b1f, b1t],
        ],
      }),
    );
    expect(t.events.map((e) => [e.track, e.time])).toEqual([
      [1, 0],
      [0, 1],
    ]);
  });

  test("rejects malformed files with the path of the problem", () => {
    expect(() => parseMusicJson("{not json")).toThrow(MusicParseError);
    expect(() => parseMusicJson(musicJson({ format: 2 }))).toThrow(/format/);
    expect(() => parseMusicJson(musicJson({ bpm: "fast" }))).toThrow(/bpm/);
    expect(() => parseMusicJson(musicJson({ eventFields: ["track", "time"] }))).toThrow(/eventFields/);
    expect(() => parseMusicJson(musicJson({ events: [[5, 0, 1, 40, 0.8, 0, 1]] }))).toThrow(/events\[0\]\.track/);
    expect(() => parseMusicJson(musicJson({ events: [[0, 0, 1, 40, 0.8, 9, 3]] }))).toThrow(/before it starts/);
    expect(() => parseMusicJson(musicJson({ analysis: { bins: [] } }))).toThrow(/bands/);
    expect(() => parseMusicJson(musicJson({ tracks: [{ name: "x" }] }))).toThrow(/instrument/);
  });

  test("offsets past the source mean another version of the song", () => {
    const t = parseMusicJson(musicJson());
    expect(checkSourceOffsets(t, SONG.slice(0, 20))).toMatch(/past the source's end/);
  });
});

describe("music player helpers", () => {
  test("finds sounding notes per track, short hits held for the minimum", () => {
    const active = new ActiveNotes([
      { track: 0, time: 0, duration: 0.02 },
      { track: 1, time: 0, duration: 4 },
      { track: 0, time: 1, duration: 0.5 },
      { track: 1, time: 2, duration: 0.5 },
    ]);
    expect(active.at(0)).toEqual([0, 1]);
    expect(active.at(0.05)).toEqual([0, 1]);
    expect(active.at(0.2)).toEqual([1]);
    expect(active.at(1.2)).toEqual([1, 2]);
    expect(active.at(2.1)).toEqual([1, 3]);
    expect(active.at(5)).toEqual([]);
    expect(active.at(-1)).toEqual([]);
  });

  test("segments the source so overlapping tokens are whole span runs, escaped", () => {
    const text = 'a <b> "x y"';
    const seg = segmentSource(
      text,
      [
        [3, 4],
        [2, 5],
        [7, 8],
      ],
      [0, 1, 2],
    );
    expect(seg.html).toBe(
      'a <span class="tk c1" data-s="0">&lt;</span><span class="tk c0" data-s="1">b</span><span class="tk c1" data-s="2">&gt;</span> "<span class="tk c2" data-s="3">x</span> y"',
    );
    expect(seg.tokenSpans).toEqual([
      [1, 1],
      [0, 2],
      [3, 3],
    ]);
    // Plain text survives untouched when stripped of the spans
    expect(
      seg.html
        .replace(/<[^>]+>/g, "")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">"),
    ).toBe(text);
  });

  test("formats clock times", () => {
    expect(formatClock(0)).toBe("0:00.0");
    expect(formatClock(82.759)).toBe("1:22.7");
    expect(formatClock(7.5, false)).toBe("0:07");
  });

  test("ignores document shortcuts when media, 3D viewer, or form controls have focus", () => {
    for (const tagName of ["VIDEO", "AUDIO", "MODEL-VIEWER", "INPUT", "TEXTAREA", "SELECT", "video", "audio"]) {
      expect(shouldIgnoreMusicShortcut({ tagName })).toBe(true);
    }
    expect(shouldIgnoreMusicShortcut({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(shouldIgnoreMusicShortcut({ tagName: "DIV" })).toBe(false);
    expect(shouldIgnoreMusicShortcut({ tagName: "BODY" })).toBe(false);
    expect(shouldIgnoreMusicShortcut(null)).toBe(false);
  });
});

function hasFfmpeg(): boolean {
  return spawnSync("ffmpeg", ["-version"]).status === 0;
}

/** An eval run's artifacts folder as Contexter's post_run hook writes it. */
function writeArtifacts(dir: string, overrides: Record<string, unknown> = {}): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "song.music.yaml"), SONG);
  writeFileSync(join(dir, "music.json"), JSON.stringify(musicJson(overrides)));
  writeFileSync(join(dir, "song.mp3"), Buffer.from("ID3fake-mp3"));
  writeFileSync(join(dir, "song.wav"), Buffer.from("RIFFfake"));
  writeFileSync(join(dir, "summary.md"), "# Song summary\n");
  if (hasFfmpeg()) {
    spawnSync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=0x0f172a:s=120x48",
      "-frames:v",
      "1",
      join(dir, "overview.png"),
    ]);
  }
}

describe("music import and build", () => {
  let root: string;
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "cg-music-"));
  });
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  test("imports a passed eval run: source, media, judge and provenance", () => {
    const results = join(root, "results", "music");
    const runDir = join(results, "music-brief", "local", "sonnet", "1");
    writeArtifacts(join(runDir, "artifacts"));
    writeFileSync(
      join(runDir, "digest.json"),
      JSON.stringify({
        experiment_id: "music",
        task_id: "music-brief",
        server_id: "local",
        variant_id: "sonnet",
        repeat: 1,
        status: "passed",
        checks: { passed: 14, total: 14 },
        server: { name: "contexter", version: "0.99.4" },
        agent: { type: "claude-code", model: "sonnet" },
      }),
    );
    writeFileSync(join(runDir, "run.json"), JSON.stringify({ turns: [{ prompt: "  Write a lo-fi track.  " }] }));
    // A second run without audio (an invalid song) is skipped
    const badRun = join(results, "music-brief", "local", "haiku", "1");
    writeArtifacts(join(badRun, "artifacts"), { audio: null, analysis: null });
    rmSync(join(badRun, "artifacts", "song.mp3"));
    writeFileSync(
      join(badRun, "digest.json"),
      JSON.stringify({
        experiment_id: "music",
        task_id: "music-brief",
        server_id: "local",
        variant_id: "haiku",
        repeat: 1,
        status: "passed",
        checks: { passed: 1, total: 1 },
      }),
    );
    mkdirSync(join(results, "judgments"), { recursive: true });
    writeFileSync(
      join(results, "judgments", "music-brief.json"),
      JSON.stringify({
        scores: {
          "local/sonnet/1": { score: 1, rank: 1, points: { total: 11.6 } },
          "local/haiku/1": { score: -1, rank: 2 },
        },
      }),
    );

    const entriesDir = join(root, "entries");
    mkdirSync(entriesDir, { recursive: true });
    expect(importFromEval([join(root, "results")], "music", entriesDir, { addAll: true })).toBe(1);

    const dir = join(entriesDir, "tiny");
    expect(readFileSync(join(dir, "source", "tiny.music.yaml"), "utf8")).toBe(SONG);
    expect(existsSync(join(dir, "media", "music.json"))).toBe(true);
    expect(existsSync(join(dir, "media", "song.mp3"))).toBe(true);
    expect(existsSync(join(dir, "media", "song.wav"))).toBe(false);
    expect(existsSync(join(dir, "media", "summary.md"))).toBe(false);
    const { data } = parseFrontmatter(readFileSync(join(dir, "entry.md"), "utf8"));
    const meta = toMeta(data, "tiny");
    expect(meta).toMatchObject({
      type: "music",
      name: "Tiny",
      kind: "music-brief",
      generator: "contexter@0.99.4",
      prompt: "Write a lo-fi track.",
      source: {
        experiment: "music",
        task: "music-brief",
        server: "local",
        variant: "sonnet",
        repeat: 1,
        agent: "claude-code sonnet",
      },
      judge: { score: 73, rank: 1, of: 2, points: 12 },
      checks: { passed: 14, total: 14 },
    });

    // Importing again finds the run known
    expect(importFromEval([join(root, "results")], "music", entriesDir, { addAll: true })).toBe(0);
  });

  test("imports a bare artifacts folder and rejects one without audio", () => {
    const entriesDir = join(root, "entries-bare");
    mkdirSync(entriesDir, { recursive: true });
    const artifacts = join(root, "bare", "artifacts");
    writeArtifacts(artifacts);
    expect(importFromArtifacts(artifacts, entriesDir, { generator: "contexter@1.0.0" })).toBe("tiny");
    expect(importFromArtifacts(artifacts, entriesDir)).toBe("tiny-2");

    const silent = join(root, "silent", "artifacts");
    writeArtifacts(silent, { audio: null });
    expect(musicArtifactsProblem(silent)).toMatch(/no audio/);
    expect(() => importFromArtifacts(silent, entriesDir)).toThrow(/no audio/);
  });

  test.skipIf(!hasFfmpeg())("builds a music entry into public/built and index.json", async () => {
    const entriesDir = join(root, "entries-build");
    mkdirSync(entriesDir, { recursive: true });
    const artifacts = join(root, "build", "artifacts");
    writeArtifacts(artifacts);
    importFromArtifacts(artifacts, entriesDir, { generator: "contexter@1.0.0", name: "Tiny Song" });

    const outDir = join(root, "public", "built");
    const indexPath = join(root, "public", "index.json");
    const index = await buildEntries({
      entriesDir,
      outDir,
      indexPath,
      cacheDir: join(root, "cache"),
      toolsDir: join(root, "tools"),
      vendorDir: join(root, "vendor"),
      log: () => {},
    });

    for (const f of ["music.json", "song.mp3", "thumb.webp", "still.webp", "source/tiny-song.music.yaml"]) {
      expect(existsSync(join(outDir, "tiny-song", f))).toBe(true);
    }
    expect(index.types.music.count).toBe(1);
    const entry = JSON.parse(readFileSync(indexPath, "utf8")).entries[0];
    expect(entry).toMatchObject({
      slug: "tiny-song",
      type: "music",
      targetExt: ".music.yaml",
      generatorHomepage: "https://contexter.net",
      media: {
        thumbnail: { path: "built/tiny-song/thumb.webp" },
        still: { path: "built/tiny-song/still.webp" },
        audio: { path: "built/tiny-song/song.mp3" },
        timeline: { path: "built/tiny-song/music.json" },
      },
      music: {
        title: "Tiny",
        bpm: 120,
        key: "Am",
        bars: 1,
        duration: 2,
        events: 4,
        lufs: -11.8,
        tracks: [
          { name: "kick", instrument: "kick", notes: 2 },
          { name: "bass", instrument: "bass", notes: 2 },
        ],
        sections: [{ name: "a", startBar: 1, endBar: 1, startTime: 0, endTime: 2 }],
      },
    });
    expect(entry.downloads.map((d: { id: string }) => d.id)).toEqual(["mp3", "source"]);
    expect(entry.music.events).toBe(4);
    expect(entry).not.toHaveProperty("music.bins");
  });

  test("a music entry without media/music.json fails the build", async () => {
    const entriesDir = join(root, "entries-broken");
    mkdirSync(join(entriesDir, "x", "source"), { recursive: true });
    writeFileSync(join(entriesDir, "x", "source", "x.music.yaml"), SONG);
    writeFileSync(join(entriesDir, "x", "entry.md"), "---\ntype: music\nname: X\ngenerator: contexter@1\n---\n\nX\n");
    await expect(
      buildEntries({
        entriesDir,
        outDir: join(root, "pb", "built"),
        indexPath: join(root, "pb", "index.json"),
        cacheDir: join(root, "cache-broken"),
        toolsDir: join(root, "tools"),
        vendorDir: join(root, "vendor"),
        log: () => {},
      }),
    ).rejects.toThrow(/media\/music\.json/);
  });
});
