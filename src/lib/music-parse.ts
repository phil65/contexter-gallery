/**
 * Reads `music.json` (format 1), the timeline Contexter's music evals write beside a song
 * (`evals/README.md` there): the song's facts, sections, tracks, every note with the offsets of
 * its token in the `.music.yaml` source, and the analysis of the rendered audio. The gallery
 * can't synthesize audio, so it works from this file and the MP3, never from the YAML itself.
 */
import type { MusicDetails, MusicSectionInfo } from "./schema.ts";

export const MUSIC_JSON_FORMAT = 1;

/** The fields of one event, in the order format 1 writes them. */
export const MUSIC_EVENT_FIELDS = ["track", "time", "duration", "midi", "velocity", "from", "to"] as const;

export interface MusicEvent {
  /** Index into `tracks`. */
  track: number;
  /** Seconds. */
  time: number;
  duration: number;
  /** 0-127; drums as General MIDI. */
  midi: number;
  velocity: number;
  /** Offsets (UTF-16 code units, `to` exclusive) of the note's token in the source. */
  from: number;
  to: number;
}

export interface MusicAnalysis {
  peakDb: number | null;
  rmsDb: number | null;
  lufs: number | null;
  bands: { low: number; mid: number; high: number };
  /** Waveform bins over the song as `[peak, rms]`, 0..1. */
  bins: [number, number][];
}

export interface MusicTimeline {
  format: typeof MUSIC_JSON_FORMAT;
  /** File name of the source the offsets point into (`song.music.yaml`). */
  source: string;
  /** File name of the rendered audio; null when the song is invalid or the encode failed. */
  audio: string | null;
  title: string;
  bpm: number;
  key: string | null;
  beatsPerBar: number;
  bars: number;
  duration: number;
  sections: MusicSectionInfo[];
  tracks: { name: string; instrument: string }[];
  /** Sorted by time. */
  events: MusicEvent[];
  analysis: MusicAnalysis | null;
}

export class MusicParseError extends Error {
  override name = "MusicParseError";
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function fail(path: string, what: string): never {
  throw new MusicParseError(`music.json: ${path} ${what}`);
}

function num(v: unknown, path: string, opts: { min?: number; max?: number; integer?: boolean } = {}): number {
  if (typeof v !== "number" || !Number.isFinite(v)) fail(path, `must be a number (got ${JSON.stringify(v)})`);
  if (opts.integer && !Number.isInteger(v)) fail(path, `must be an integer (got ${v})`);
  if (opts.min !== undefined && v < opts.min) fail(path, `must be at least ${opts.min} (got ${v})`);
  if (opts.max !== undefined && v > opts.max) fail(path, `must be at most ${opts.max} (got ${v})`);
  return v;
}

const numOrNull = (v: unknown, path: string): number | null => (v === null ? null : num(v, path));

function str(v: unknown, path: string): string {
  if (typeof v !== "string") fail(path, `must be a string (got ${JSON.stringify(v)})`);
  return v;
}

function arr(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) fail(path, "must be an array");
  return v;
}

/** Parses and checks a `music.json` (text or already parsed); throws `MusicParseError`. */
export function parseMusicJson(input: string | unknown): MusicTimeline {
  let data: unknown = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input);
    } catch (err) {
      throw new MusicParseError(`music.json: not JSON (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  if (!isObj(data)) fail("(root)", "must be an object");
  if (data.format !== MUSIC_JSON_FORMAT) {
    fail("format", `must be ${MUSIC_JSON_FORMAT} (got ${JSON.stringify(data.format)})`);
  }

  const duration = num(data.duration, "duration", { min: 0 });
  const tracks = arr(data.tracks, "tracks").map((t, i) => {
    if (!isObj(t)) fail(`tracks[${i}]`, "must be an object");
    return { name: str(t.name, `tracks[${i}].name`), instrument: str(t.instrument, `tracks[${i}].instrument`) };
  });

  const sections = arr(data.sections, "sections").map((s, i): MusicSectionInfo => {
    if (!isObj(s)) fail(`sections[${i}]`, "must be an object");
    const at = `sections[${i}]`;
    return {
      name: str(s.name, `${at}.name`),
      startBar: num(s.startBar, `${at}.startBar`, { min: 1, integer: true }),
      endBar: num(s.endBar, `${at}.endBar`, { min: 1, integer: true }),
      startTime: num(s.startTime, `${at}.startTime`, { min: 0 }),
      endTime: num(s.endTime, `${at}.endTime`, { min: 0 }),
    };
  });

  // Map the declared field order, so a reordered (but complete) `eventFields` still reads
  const fields = arr(data.eventFields, "eventFields").map((f, i) => str(f, `eventFields[${i}]`));
  const col = Object.fromEntries(
    MUSIC_EVENT_FIELDS.map((name) => {
      const idx = fields.indexOf(name);
      if (idx < 0) fail("eventFields", `lacks "${name}"`);
      return [name, idx];
    }),
  ) as Record<(typeof MUSIC_EVENT_FIELDS)[number], number>;

  const events = arr(data.events, "events").map((e, i): MusicEvent => {
    const at = `events[${i}]`;
    const row = arr(e, at);
    if (row.length < fields.length) fail(at, `has ${row.length} values, eventFields names ${fields.length}`);
    const ev: MusicEvent = {
      track: num(row[col.track], `${at}.track`, { min: 0, max: tracks.length - 1, integer: true }),
      time: num(row[col.time], `${at}.time`, { min: 0 }),
      duration: num(row[col.duration], `${at}.duration`, { min: 0 }),
      midi: num(row[col.midi], `${at}.midi`, { min: 0, max: 127 }),
      velocity: num(row[col.velocity], `${at}.velocity`, { min: 0 }),
      from: num(row[col.from], `${at}.from`, { min: 0, integer: true }),
      to: num(row[col.to], `${at}.to`, { min: 0, integer: true }),
    };
    if (ev.to < ev.from) fail(at, `ends (to ${ev.to}) before it starts (from ${ev.from})`);
    return ev;
  });
  // The contract sorts them; sort anyway (stable) so the player's binary search holds
  events.sort((a, b) => a.time - b.time || a.track - b.track);

  let analysis: MusicAnalysis | null = null;
  if (data.analysis !== null && data.analysis !== undefined) {
    const a = data.analysis;
    if (!isObj(a)) fail("analysis", "must be an object or null");
    if (!isObj(a.bands)) fail("analysis.bands", "must be an object");
    const bins = arr(a.bins, "analysis.bins").map((b, i): [number, number] => {
      const pair = arr(b, `analysis.bins[${i}]`);
      return [num(pair[0], `analysis.bins[${i}][0]`, { min: 0 }), num(pair[1], `analysis.bins[${i}][1]`, { min: 0 })];
    });
    analysis = {
      peakDb: numOrNull(a.peakDb, "analysis.peakDb"),
      rmsDb: numOrNull(a.rmsDb, "analysis.rmsDb"),
      lufs: numOrNull(a.lufs, "analysis.lufs"),
      bands: {
        low: num(a.bands.low, "analysis.bands.low", { min: 0 }),
        mid: num(a.bands.mid, "analysis.bands.mid", { min: 0 }),
        high: num(a.bands.high, "analysis.bands.high", { min: 0 }),
      },
      bins,
    };
  }

  const audio = data.audio === null || data.audio === undefined ? null : str(data.audio, "audio");
  return {
    format: MUSIC_JSON_FORMAT,
    source: typeof data.source === "string" ? data.source : "song.music.yaml",
    audio,
    title: str(data.title, "title"),
    bpm: num(data.bpm, "bpm", { min: 1 }),
    key: data.key === null || data.key === undefined ? null : str(data.key, "key"),
    beatsPerBar: num(data.beatsPerBar, "beatsPerBar", { min: 1, integer: true }),
    bars: num(data.bars, "bars", { min: 1, integer: true }),
    duration,
    sections,
    tracks,
    events,
    analysis,
  };
}

/** The song's facts for `index.json` (without the events and bins, which stay in `music.json`). */
export function musicDetails(t: MusicTimeline): MusicDetails {
  const notes = new Array<number>(t.tracks.length).fill(0);
  for (const ev of t.events) notes[ev.track]! += 1;
  return {
    title: t.title,
    bpm: t.bpm,
    key: t.key,
    beatsPerBar: t.beatsPerBar,
    bars: t.bars,
    duration: t.duration,
    sections: t.sections,
    tracks: t.tracks.map((tr, i) => ({ ...tr, notes: notes[i]! })),
    events: t.events.length,
    lufs: t.analysis?.lufs ?? null,
    peakDb: t.analysis?.peakDb ?? null,
    rmsDb: t.analysis?.rmsDb ?? null,
    bands: t.analysis?.bands ?? null,
  };
}

/**
 * Checks that every note's offsets fall inside the source text; the offsets only mean
 * something against the very file the timeline was made from. Returns the problem, or null.
 */
export function checkSourceOffsets(t: MusicTimeline, sourceText: string): string | null {
  const bad = t.events.find((ev) => ev.to > sourceText.length);
  if (!bad) return null;
  return `a note's token ends at offset ${bad.to}, past the source's end (${sourceText.length}): music.json belongs to another version of the song`;
}
