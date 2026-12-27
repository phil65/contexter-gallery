/**
 * Reads `media/house.json` (format 1): what Contexter's house evals write beside the pictures
 * they draw of a house (`evals/README.md` there), with what the importer adds from the run
 * (`run`, `report`). The gallery counts nothing in the house itself: that takes formhouse, and
 * the numbers were made with the version the agent worked with.
 */
import type { HouseDetails, HouseFloorInfo, HouseRoomInfo, HouseView } from "./schema.ts";

export const HOUSE_JSON_FORMAT = 1;

/** A picture or plan: the file in `media/`, and what is on it. */
export interface HousePicture {
  /** Id of the floor or room. */
  id: string;
  name: string;
  file: string;
}

export interface HouseRecord extends Omit<HouseDetails, "pictures" | "plans" | "film"> {
  name: string;
  film: { file: string; seconds: number; shots: number; video: string | null; sheet: string | null } | null;
  pictures: {
    photo: string | null;
    front: string | null;
    back: string | null;
    above: string | null;
    floors: HousePicture[];
    rooms: HousePicture[];
  };
  plans: HousePicture[];
}

export class HouseParseError extends Error {
  override name = "HouseParseError";
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const count = (v: unknown): number => numOrNull(v) ?? 0;

/** A name of a file in the folder itself: `front.jpg`, never a path. */
const flat = (v: unknown): string | null => (typeof v === "string" && /^[\w][\w .-]*$/.test(v) ? v : null);

/** A path that stays in the folder it is relative to, or null. */
export function safePath(path: string): string | null {
  const parts = path.replace(/^\.\//, "").split("/");
  return parts.every((part) => /^[\w][\w .-]*$/.test(part)) ? parts.join("/") : null;
}

const picturesOf = (value: unknown, id: "floor" | "room"): HousePicture[] =>
  list(value).flatMap((one) => {
    const file = flat(one.file);
    return file ? [{ id: text(one[id]) ?? "", name: text(one.name) ?? file, file }] : [];
  });

const point = (v: unknown): [number, number, number] | null =>
  Array.isArray(v) && v.length === 3 && v.every((n) => numOrNull(n) !== null) ? (v as [number, number, number]) : null;

function viewOf(value: unknown): HouseView | undefined {
  if (!isObj(value)) return undefined;
  const [position, target, lens] = [point(value.position), point(value.target), numOrNull(value.lens)];
  if (!position || !target || !lens || lens <= 0 || lens >= 180) return undefined;
  return { name: text(value.name) ?? "", position, target, lens };
}

/** Parses and checks a `house.json` (text or already parsed); throws `HouseParseError`. */
export function parseHouseJson(input: string | unknown): HouseRecord {
  let data: unknown = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input);
    } catch (err) {
      throw new HouseParseError(`house.json: not JSON (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  if (!isObj(data)) throw new HouseParseError("house.json: must be an object");
  if (data.format !== HOUSE_JSON_FORMAT) {
    throw new HouseParseError(
      `house.json: format must be ${HOUSE_JSON_FORMAT} (got ${JSON.stringify(data.format) ?? "none"})`,
    );
  }
  const file = flat(data.source);
  if (!file) throw new HouseParseError("house.json: `source` must name the .house.json");
  if (!isObj(data.facts)) throw new HouseParseError("house.json: needs `facts`");
  const { facts } = data;
  const livingArea = numOrNull(facts.livingArea);
  if (livingArea === null) throw new HouseParseError("house.json: facts.livingArea must be a number");

  const scene = isObj(facts.scene) ? facts.scene : {};
  const things = isObj(facts.things) ? facts.things : {};
  const pictures = isObj(data.pictures) ? data.pictures : {};
  const views = isObj(data.views) ? data.views : {};
  const film = isObj(data.film) ? data.film : null;
  const filmFile = flat(film?.source);
  const [width, depth] = Array.isArray(facts.footprint) ? facts.footprint.map(numOrNull) : [];
  const files: Record<string, string> = {};
  for (const [name, path] of Object.entries(isObj(data.files) ? data.files : {})) {
    const safe = typeof path === "string" ? safePath(path) : null;
    if (safe) files[name] = safe;
  }

  return {
    file,
    name: text(facts.name) ?? file.replace(/\.house\.json$/i, ""),
    livingArea,
    storeys: count(facts.storeys),
    floors: list(facts.floors).map((floor): HouseFloorInfo => ({
      id: String(floor.id ?? ""),
      name: text(floor.name) ?? String(floor.id ?? ""),
      area: count(floor.area),
    })),
    rooms: list(facts.rooms).map((room): HouseRoomInfo => ({
      id: String(room.id ?? ""),
      name: text(room.name) ?? String(room.id ?? ""),
      floor: String(room.floor ?? ""),
      area: count(room.area),
      open: room.open === true,
      things: count(room.things),
    })),
    footprint: typeof width === "number" && typeof depth === "number" ? [width, depth] : null,
    eaves: numOrNull(facts.eaves),
    things: { inside: count(things.inside), outside: count(things.outside) },
    types: list(facts.types).map((type) => ({ name: String(type.name ?? ""), count: count(type.count) })),
    scene: { time: text(scene.time), season: text(scene.season) },
    film: filmFile
      ? {
          file: filmFile,
          seconds: count(film?.seconds),
          shots: count(film?.shots),
          video: flat(film?.video),
          sheet: flat(film?.sheet),
        }
      : null,
    pictures: {
      photo: flat(pictures.photo),
      front: flat(pictures.front),
      back: flat(pictures.back),
      above: flat(pictures.above),
      floors: picturesOf(pictures.floors, "floor"),
      rooms: picturesOf(pictures.rooms, "room"),
    },
    views: { front: viewOf(views.front), back: viewOf(views.back) },
    plans: picturesOf(data.plans, "floor"),
    files,
    checks: list(data.checks).map((check) => ({
      name: String(check.name ?? ""),
      pass: check.pass === true,
      detail: typeof check.detail === "string" ? check.detail : "",
    })),
    warnings: [...texts(data.warnings), ...texts(data.filmWarnings)],
    run: isObj(data.run)
      ? {
          calls: numOrNull(data.run.calls),
          minutes: numOrNull(data.run.minutes),
          costUsd: numOrNull(data.run.costUsd),
        }
      : null,
    report: text(data.report),
  };
}

/** `254.4` as `254 m²`: nobody needs the tenth of a square metre of a whole house. */
export const formatArea = (area: number): string => `${Math.round(area)} m²`;

/** The light a house is shown in: `Autumn evening`; empty when it names none. */
export function sceneLabel({ time, season }: HouseDetails["scene"]): string {
  const label = [season, time].filter(Boolean).join(" ");
  return label && label[0]!.toUpperCase() + label.slice(1);
}

/** The house in a sentence, for its card: only what was counted in it. */
export function houseSummary({
  livingArea,
  storeys,
  rooms,
  scene,
}: Pick<HouseRecord, "livingArea" | "storeys" | "rooms" | "scene">): string {
  const inside = rooms.filter((room) => !room.open).length;
  const on = storeys === 1 ? "one floor" : `${storeys} floors`;
  const light = sceneLabel(scene).toLowerCase();
  return `${formatArea(livingArea)} in ${inside} ${inside === 1 ? "room" : "rooms"} on ${on}${light ? `, shown on ${/^[aeiou]/.test(light) ? "an" : "a"} ${light}` : ""}.`;
}
