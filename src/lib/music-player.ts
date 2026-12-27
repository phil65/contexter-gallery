/**
 * Runtime-agnostic helpers for the music viewer: splitting the source into highlightable
 * segments (at build time), and finding the notes that sound at a time (in the browser,
 * every animation frame while the audio plays).
 */

/** The overview's track palette (Contexter's `renderMusicWaveformSvg`), by track index. */
export const TRACK_COLORS = [
  "#38bdf8",
  "#a78bfa",
  "#34d399",
  "#fbbf24",
  "#f472b6",
  "#fb923c",
  "#2dd4bf",
  "#818cf8",
] as const;

export const trackColor = (index: number): string => TRACK_COLORS[index % TRACK_COLORS.length]!;

/** Shortest time a hit stays highlighted, so a 20 ms hat still flashes visibly. */
export const MIN_HIGHLIGHT_SECONDS = 0.09;

export interface TimedEvent {
  track: number;
  time: number;
  duration: number;
}

/**
 * Finds the events sounding at a time. Per track, the events are sorted by start; a binary
 * search finds the last one started, and the scan back stops once a start lies further back
 * than the track's longest note, so a frame costs a few comparisons, not a pass over the song.
 */
export class ActiveNotes {
  private readonly byTrack: { starts: number[]; ends: number[]; ids: number[]; maxLen: number }[] = [];

  constructor(events: readonly TimedEvent[], minLength = MIN_HIGHLIGHT_SECONDS) {
    events.forEach((ev, id) => {
      const lane = (this.byTrack[ev.track] ??= { starts: [], ends: [], ids: [], maxLen: 0 });
      const len = Math.max(ev.duration, minLength);
      lane.starts.push(ev.time);
      lane.ends.push(ev.time + len);
      lane.ids.push(id);
      lane.maxLen = Math.max(lane.maxLen, len);
    });
    for (const lane of this.byTrack) {
      if (!lane) continue;
      // Events come sorted by time; keep that true per track even if they did not
      const order = lane.ids.map((_, i) => i).sort((a, b) => lane.starts[a]! - lane.starts[b]! || a - b);
      lane.starts = order.map((i) => lane.starts[i]!);
      lane.ends = order.map((i) => lane.ends[i]!);
      lane.ids = order.map((i) => lane.ids[i]!);
    }
  }

  /** Ids (indexes into the events given) sounding at `t`, ascending. */
  at(t: number): number[] {
    const out: number[] = [];
    for (const lane of this.byTrack) {
      if (!lane || lane.starts.length === 0) continue;
      // Last start <= t
      let lo = 0;
      let hi = lane.starts.length - 1;
      let last = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (lane.starts[mid]! <= t) {
          last = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      for (let i = last; i >= 0 && lane.starts[i]! > t - lane.maxLen; i--) {
        if (t < lane.ends[i]!) out.push(lane.ids[i]!);
      }
    }
    return out.sort((a, b) => a - b);
  }
}

export interface SourceSegments {
  /** The source as HTML: covered text wrapped in `<span class="tk c{track}" data-s="{n}">`. */
  html: string;
  /** Per token (as given): the first and last span number it covers, inclusive. */
  tokenSpans: [number, number][];
}

const escapeHtml = (s: string): string => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/**
 * Splits `text` at every token boundary so each token (`[from, to)`, possibly overlapping or
 * nested) is a run of whole spans: highlighting a token toggles a class on its spans, without
 * touching the rest of the text. `tokenTracks[i]` colours the spans token `i` covers first.
 */
export function segmentSource(
  text: string,
  tokens: readonly (readonly [number, number])[],
  tokenTracks: readonly number[] = [],
): SourceSegments {
  const cuts = new Set<number>([0, text.length]);
  for (const [from, to] of tokens) {
    cuts.add(Math.max(0, Math.min(text.length, from)));
    cuts.add(Math.max(0, Math.min(text.length, to)));
  }
  const bounds = [...cuts].sort((a, b) => a - b);

  // Which token first covers each piece between two cuts
  const owner = new Array<number>(bounds.length - 1).fill(-1);
  const pieceAt = new Map(bounds.map((b, i) => [b, i]));
  tokens.forEach(([from, to], tok) => {
    const a = pieceAt.get(Math.max(0, Math.min(text.length, from)))!;
    const b = pieceAt.get(Math.max(0, Math.min(text.length, to)))!;
    for (let p = a; p < b; p++) if (owner[p] === -1) owner[p] = tok;
  });

  const spanOfPiece = new Array<number>(owner.length).fill(-1);
  let html = "";
  let spans = 0;
  for (let p = 0; p < owner.length; p++) {
    const piece = escapeHtml(text.slice(bounds[p], bounds[p + 1]));
    const tok = owner[p]!;
    if (tok < 0) {
      html += piece;
      continue;
    }
    spanOfPiece[p] = spans;
    html += `<span class="tk c${tokenTracks[tok] ?? 0}" data-s="${spans}">${piece}</span>`;
    spans++;
  }

  const tokenSpans = tokens.map(([from, to]): [number, number] => {
    const a = pieceAt.get(Math.max(0, Math.min(text.length, from)))!;
    const b = pieceAt.get(Math.max(0, Math.min(text.length, to)))!;
    // An empty token (from == to) has no piece: point at the next span, if any
    if (a >= b) {
      const next = spanOfPiece.slice(a).find((s) => s >= 0) ?? Math.max(0, spans - 1);
      return [next, next - 1];
    }
    return [spanOfPiece[a]!, spanOfPiece[b - 1]!];
  });
  return { html, tokenSpans };
}

/** `m:ss.s` (`1:22.8`), or `m:ss` with `tenths: false`. */
export function formatClock(seconds: number, tenths = true): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  const sec = tenths ? (Math.floor(rest * 10) / 10).toFixed(1) : String(Math.floor(rest));
  return `${m}:${sec.padStart(tenths ? 4 : 2, "0")}`;
}

/** Bar ruler step: label every bar of a short song, every 4th or 8th of a long one. */
export function barLabelStep(bars: number): number {
  if (bars <= 8) return 1;
  if (bars <= 16) return 2;
  if (bars <= 48) return 4;
  return 8;
}

const SHORTCUT_IGNORED_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "VIDEO", "AUDIO", "MODEL-VIEWER"]);

/** Whether a document-level `keydown` target owns Space/Arrow keys and should skip MusicViewer shortcuts. */
export function shouldIgnoreMusicShortcut(target: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  if (!target) return false;
  return Boolean(
    target.isContentEditable || (target.tagName && SHORTCUT_IGNORED_TAGS.has(target.tagName.toUpperCase())),
  );
}
