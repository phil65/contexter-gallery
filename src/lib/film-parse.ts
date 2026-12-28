/**
 * Reads `media/film.json` (format 1): what Contexter's film eval writes beside the MP4 of a film
 * on a 3D stage (`evals/README.md` there), with what the importer adds from the run (`run`,
 * `report`). Size, length and clips come from the `.anim.html` itself (`anim-parse.ts`).
 */
import { checksOf, count, isObj, list, numOrNull, type Obj, runOf, safePath, text, texts } from "./record.ts";
import type { FilmDetails } from "./schema.ts";

export const FILM_JSON_FORMAT = 1;

/** The pictures and films of `media/`, by the names the builder and the importer know them by. */
export const FILM_MEDIA = {
  video: "film.mp4",
  preview: "preview.mp4",
  still: "still.jpg",
  thumbnail: "thumb.webp",
  sheet: "contact-sheet.jpg",
} as const;

export interface FilmRecord extends Omit<FilmDetails, "sheet"> {
  title: string;
  seconds: number;
  /** The `.anim.html`, as its folder is in `source/`. */
  source: string;
  /** Every file the film consists of, itself included: its path in `source/` and the artifact's name. */
  files: Record<string, string>;
}

export class FilmParseError extends Error {
  override name = "FilmParseError";
}

/** Parses and checks a `film.json` (text or already parsed); throws `FilmParseError`. */
export function parseFilmJson(input: string | unknown): FilmRecord {
  let data: unknown = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input);
    } catch (err) {
      throw new FilmParseError(`film.json: not JSON (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  if (!isObj(data)) throw new FilmParseError("film.json: must be an object");
  if (data.format !== FILM_JSON_FORMAT) {
    throw new FilmParseError(
      `film.json: format must be ${FILM_JSON_FORMAT} (got ${JSON.stringify(data.format) ?? "none"})`,
    );
  }
  for (const [key, file] of Object.entries(FILM_MEDIA)) {
    if (data[key] !== file) throw new FilmParseError(`film.json: \`${key}\` must be "${file}"`);
  }
  const files: Record<string, string> = {};
  for (const [name, artifact] of Object.entries(isObj(data.files) ? data.files : {})) {
    const path = safePath(name);
    if (path !== name || typeof artifact !== "string" || artifact.includes("/") || !safePath(artifact)) {
      throw new FilmParseError(`film.json: \`files\` has a path that isn't one inside the project: ${name}`);
    }
    files[path] = artifact;
  }
  const source = text(data.source);
  if (!source || !/\.anim\.html$/i.test(source) || !files[source]) {
    throw new FilmParseError("film.json: `source` must be the .anim.html, one of `files`");
  }
  const facts: Obj = isObj(data.facts) ? data.facts : {};
  const seconds = numOrNull(facts.seconds);
  if (seconds === null) throw new FilmParseError("film.json: facts.seconds must be a number");

  // A stage reads the music for its beats: that is no thing on it
  const uses = list(facts.stages)
    .flatMap((stage) => texts(stage.uses))
    .filter((name) => !/\.music\.ya?ml$/i.test(name));

  return {
    title: text(data.title) ?? source.replace(/^.*\/|\.anim\.html$/gi, ""),
    source,
    files,
    seconds,
    lines: count(facts.lines),
    uses: [...new Set(uses)],
    songs: list(facts.songs).map((song) => ({ title: text(song.title), bpm: numOrNull(song.bpm) })),
    sounds: count(facts.sounds),
    checks: checksOf(data.checks),
    run: runOf(data.run),
    report: text(data.report),
  };
}

/** The film in a sentence, for its card: only what was counted in it. */
export function filmSummary({ seconds, songs, lines }: Pick<FilmRecord, "seconds" | "songs" | "lines">): string {
  const song = songs.find(({ title }) => title)?.title;
  const music = song ? ` with its own music, “${song}”` : songs.length ? " with its own music" : "";
  return `A 3D film of ${Math.round(seconds)} seconds${music}, written as ${lines} lines of code.`;
}
