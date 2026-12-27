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

/** Files the builder writes under a name of their own; the pictures and plans keep theirs. */
export const HOUSE_OUTPUTS = {
  film: "preview.mp4",
  filmStill: "film-still.webp",
  thumb: "thumb.webp",
  still: "still.webp",
} as const;

/**
 * The kinds of files a `house.json` may name. They are served from the gallery's own address, so
 * nothing a browser would run as a page belongs here; for SVG see `isStillSvg`.
 */
const PHOTO = /\.(jpe?g|png|webp)$/i;
const SVG = /\.svg$/i;
const PICTURE = /\.(svg|jpe?g|png|webp)$/i;
const RESERVED = new Set<string>(Object.values(HOUSE_OUTPUTS));

/**
 * A name of a file of this kind in the folder itself: `front.jpg`, never a path, and none the
 * builder needs for its own files.
 */
const flat = (v: unknown, kind: RegExp): string | null =>
  typeof v === "string" && /^[a-z0-9][\w .-]*$/i.test(v) && kind.test(v) && !RESERVED.has(v.toLowerCase()) ? v : null;

const SVG_ELEMENTS = new Set(
  (
    "svg g defs symbol use title desc path rect circle ellipse line polyline polygon text tspan textPath " +
    "linearGradient radialGradient stop pattern clipPath mask marker image style filter " +
    "feBlend feColorMatrix feComposite feDropShadow feFlood feGaussianBlur feMerge feMergeNode feMorphology " +
    "feOffset feTurbulence feDisplacementMap"
  ).split(" "),
);
/** What stands between two tags, a comment, or a tag with its attributes. */
const SVG_TOKEN =
  /[^<]+|<!--[\s\S]*?-->|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*\/?>/y;

/**
 * Whether an SVG is a picture and nothing else. A visitor can open it by its address, where a
 * script in it would run as one of the gallery's own. So it may have only elements that draw, no
 * event handlers, and links only to its own parts or to a picture inside it.
 */
export function isStillSvg(svg: string): boolean {
  const text = svg.replace(/^\uFEFF?\s*(<\?xml\s[^>]*\?>)?/, "");
  let at = 0;
  let elements = 0;
  while (at < text.length) {
    SVG_TOKEN.lastIndex = at;
    const token = SVG_TOKEN.exec(text);
    if (!token) return false;
    at = SVG_TOKEN.lastIndex;
    const name = token[1] ?? token[2];
    if (name === undefined) continue;
    if (!SVG_ELEMENTS.has(name) || (elements++ === 0 && name !== "svg")) return false;
    for (const [, attribute, quoted] of (token[3] ?? "").matchAll(/([\w:.-]+)\s*=\s*("[^"]*"|'[^']*')/g)) {
      if (/^on/i.test(attribute!)) return false;
      if (/(^|:)href$/i.test(attribute!) && !/^(#|data:image\/(png|jpeg|webp);)/.test(quoted!.slice(1, -1)))
        return false;
    }
  }
  return elements > 0;
}

/** A path that stays in the folder it is relative to, or null. */
export function safePath(path: string): string | null {
  const parts = path.replace(/^\.\//, "").split("/");
  return parts.every((part) => /^[\w][\w .-]*$/.test(part)) ? parts.join("/") : null;
}

/** Where a picture the house names lies in `source/`: as `safePath`, and only if it is a picture. */
export function picturePath(path: string): string | null {
  const safe = safePath(path);
  return safe && PICTURE.test(safe) ? safe : null;
}

const picturesOf = (value: unknown, id: "floor" | "room", kind: RegExp): HousePicture[] =>
  list(value).flatMap((one) => {
    const file = flat(one.file, kind);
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
  const file = flat(data.source, /\.house\.json$/i);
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
  const filmFile = flat(film?.source, /\.film\.yaml$/i);
  const [width, depth] = Array.isArray(facts.footprint) ? facts.footprint.map(numOrNull) : [];
  const files: Record<string, string> = {};
  for (const [name, path] of Object.entries(isObj(data.files) ? data.files : {})) {
    const safe = typeof path === "string" ? picturePath(path) : null;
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
          video: flat(film?.video, /\.mp4$/i),
          sheet: flat(film?.sheet, PHOTO),
        }
      : null,
    pictures: {
      photo: flat(pictures.photo, PHOTO),
      front: flat(pictures.front, PHOTO),
      back: flat(pictures.back, PHOTO),
      above: flat(pictures.above, PHOTO),
      floors: picturesOf(pictures.floors, "floor", PHOTO),
      rooms: picturesOf(pictures.rooms, "room", PHOTO),
    },
    views: { front: viewOf(views.front), back: viewOf(views.back) },
    plans: picturesOf(data.plans, "floor", SVG),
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
