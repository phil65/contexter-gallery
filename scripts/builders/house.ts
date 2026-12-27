/**
 * House entry builder. Drawing a house takes a graphics card, which the machine that builds the
 * gallery doesn't have: a house entry brings what Contexter's eval drew (`post_run` hook) in its
 * `media/`: the pictures, the measured plans, the film's MP4 and `house.json` with what was
 * counted in it. This copies them and makes the card's picture. The 3D view on the page draws the
 * `.house.json` in `source/` itself, in the visitor's browser.
 */
import { copyFileSync, existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  HOUSE_OUTPUTS,
  type HousePicture,
  type HouseRecord,
  isStillSvg,
  parseHouseJson,
} from "../../src/lib/house-parse.ts";
import type { FileAsset, HouseDetails } from "../../src/lib/schema.ts";
import { runCmd } from "./cad.ts";

export const HOUSE_HOMEPAGE = "https://contexter.net";

export const HOUSE_JSON = "house.json";

const THUMB_WIDTH = 640;
/** Where in the film its still is taken, as a share of its length. */
const FILM_STILL_AT = 0.45;

export function readHouseRecord(mediaDir: string | undefined, where: string): HouseRecord {
  const path = mediaDir ? join(mediaDir, HOUSE_JSON) : undefined;
  if (!path || !existsSync(path)) {
    throw new Error(
      `${where}: a house entry needs media/${HOUSE_JSON} and its pictures (\`bun run import --from-eval --type house\`); the gallery can't draw a house`,
    );
  }
  return parseHouseJson(readFileSync(path, "utf8"));
}

/** Every picture and plan `house.json` names, without the film. */
export function housePictures({ pictures, plans, film }: HouseRecord): string[] {
  const { photo, front, back, above, floors, rooms } = pictures;
  const named = [...floors, ...rooms, ...plans].map(({ file }) => file);
  return [photo, front, back, above, ...named, film?.sheet].filter((file): file is string => Boolean(file));
}

/** Whether a file may be served beside the gallery's pages: an SVG must be a picture only. */
export const isStillPicture = (path: string): boolean =>
  !/\.svg$/i.test(path) || isStillSvg(readFileSync(path, "utf8"));

export async function buildHouseArtifacts(options: {
  slug: string;
  sourceDir: string;
  mediaDir?: string;
  outDir: string;
}): Promise<HouseRecord> {
  const { slug, sourceDir, mediaDir, outDir } = options;
  const record = readHouseRecord(mediaDir, slug);
  const media = mediaDir!;
  for (const file of housePictures(record)) {
    if (!existsSync(join(media, file))) {
      throw new Error(`${slug}: house.json names "${file}", but media/ has none`);
    }
    if (!isStillPicture(join(media, file))) throw new Error(`${slug}: ${file} is more than a picture`);
    copyFileSync(join(media, file), join(outDir, file));
  }
  for (const file of Object.values(record.files)) {
    const path = join(sourceDir, file);
    if (existsSync(path) && !isStillPicture(path)) throw new Error(`${slug}: source/${file} is more than a picture`);
  }
  const video = record.film?.video;

  const hero = record.pictures.front ?? record.pictures.photo;
  if (!hero) throw new Error(`${slug}: house.json names no picture of the outside`);
  const webp = (args: string[], out: string, from = ["-i", join(media, hero)]) =>
    runCmd(["ffmpeg", "-v", "error", "-y", ...from, ...args, out], outDir, 120_000);
  await webp(
    ["-vf", `scale=${THUMB_WIDTH}:-2:flags=lanczos`, "-c:v", "libwebp", "-quality", "82"],
    HOUSE_OUTPUTS.thumb,
  );
  await webp(["-c:v", "libwebp", "-quality", "86"], HOUSE_OUTPUTS.still);
  if (video && existsSync(join(media, video))) {
    copyFileSync(join(media, video), join(outDir, HOUSE_OUTPUTS.film));
    // On its way through the rooms: from outside the house is on the page already
    const middle = ["-ss", String((record.film?.seconds ?? 0) * FILM_STILL_AT), "-i", join(media, video)];
    await webp(["-frames:v", "1", "-c:v", "libwebp", "-quality", "82"], HOUSE_OUTPUTS.filmStill, middle);
  }
  return record;
}

/** The house's facts for `index.json`, with its pictures as assets of the built site. */
export function houseDetails(options: {
  mediaDir?: string;
  destDir: string;
  relBase: string;
  slug: string;
}): HouseDetails {
  const { destDir, relBase, slug } = options;
  const { name: _, pictures, plans, film, ...facts } = readHouseRecord(options.mediaDir, slug);
  const asset = (file: string | null | undefined): FileAsset | undefined => {
    const full = file ? join(destDir, file) : null;
    return full && existsSync(full) ? { path: `${relBase}/${file}`, bytes: statSync(full).size } : undefined;
  };
  const shown = (list: HousePicture[]) =>
    list.flatMap(({ id, name, file }) => {
      const image = asset(file);
      return image ? [{ id, name, image }] : [];
    });
  const single = {
    photo: asset(pictures.photo),
    front: asset(pictures.front),
    back: asset(pictures.back),
    above: asset(pictures.above),
    filmStill: asset(HOUSE_OUTPUTS.filmStill),
    filmSheet: asset(film?.sheet),
  };
  return {
    ...facts,
    film: film && { file: film.file, seconds: film.seconds, shots: film.shots },
    pictures: {
      ...Object.fromEntries(Object.entries(single).filter(([, image]) => image)),
      floors: shown(pictures.floors).map(({ id, ...rest }) => ({ floor: id, ...rest })),
      rooms: shown(pictures.rooms).map(({ id, ...rest }) => ({ room: id, ...rest })),
    },
    plans: shown(plans).map(({ id, ...rest }) => ({ floor: id, ...rest })),
  };
}
