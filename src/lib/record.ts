/** Reading the JSON the evals write beside a run's pictures: nothing in it is taken for granted. */

export type Obj = Record<string, unknown>;

export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
export const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
export const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
export const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
export const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const count = (v: unknown): number => numOrNull(v) ?? 0;

/** A check of the eval and how it went. */
export interface CheckInfo {
  name: string;
  pass: boolean;
  detail: string;
}

/** What only the run knows; the importer writes it down. */
export interface RunInfo {
  calls: number | null;
  minutes: number | null;
  costUsd: number | null;
}

export const checksOf = (v: unknown): CheckInfo[] =>
  list(v).map((check) => ({
    name: String(check.name ?? ""),
    pass: check.pass === true,
    detail: typeof check.detail === "string" ? check.detail : "",
  }));

export const runOf = (v: unknown): RunInfo | null =>
  isObj(v) ? { calls: numOrNull(v.calls), minutes: numOrNull(v.minutes), costUsd: numOrNull(v.costUsd) } : null;

/** `50 tool calls · 13.2 min · $2.06`; empty when nothing is known. */
export const runLabel = ({ calls, minutes, costUsd }: RunInfo): string =>
  [
    calls !== null ? `${calls} tool calls` : null,
    minutes !== null ? `${minutes.toFixed(1)} min` : null,
    costUsd !== null ? `$${costUsd.toFixed(2)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** A path that stays in the folder it is relative to, or null. */
export function safePath(path: string): string | null {
  const parts = path.replace(/^\.\//, "").split("/");
  return parts.every((part) => /^[\w][\w .-]*$/.test(part)) ? parts.join("/") : null;
}
