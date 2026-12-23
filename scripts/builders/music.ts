/**
 * Music entry builder. The gallery can't synthesize audio: a music entry brings what Contexter
 * rendered (an eval's `post_run` hook) in its `media/`: `music.json` (format 1, the timeline),
 * the MP3 it names and `overview.png` (waveform + track lanes). This checks the timeline against
 * the source, copies `music.json` and the MP3, and makes `thumb.webp` / `still.webp` from the
 * overview with ffmpeg (or takes ready ones from `media/`).
 */
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { checkSourceOffsets, type MusicTimeline, parseMusicJson } from "../../src/lib/music-parse.ts";
import { runCmd } from "./cad.ts";

export const MUSIC_HOMEPAGE = "https://contexter.net";

/** Files the builder writes (besides the copied sources). */
export const MUSIC_OUTPUTS = {
  timeline: "music.json",
  audio: "song.mp3",
  thumb: "thumb.webp",
  still: "still.webp",
} as const;

const THUMB_WIDTH = 560;

export async function buildMusicArtifacts(options: {
  sourcePath: string;
  mediaDir?: string;
  outDir: string;
}): Promise<MusicTimeline> {
  const { sourcePath, mediaDir, outDir } = options;
  const where = basename(sourcePath);
  const timelinePath = mediaDir ? join(mediaDir, MUSIC_OUTPUTS.timeline) : undefined;
  if (!mediaDir || !timelinePath || !existsSync(timelinePath)) {
    throw new Error(
      `${where}: a music entry needs media/music.json (and the MP3 it names) from Contexter's music render; the gallery can't synthesize audio`,
    );
  }

  const timeline = parseMusicJson(readFileSync(timelinePath, "utf8"));
  const problem = checkSourceOffsets(timeline, readFileSync(sourcePath, "utf8"));
  if (problem) throw new Error(`${where}: ${problem}`);
  copyFileSync(timelinePath, join(outDir, MUSIC_OUTPUTS.timeline));

  if (timeline.audio) {
    const audioPath = join(mediaDir, basename(timeline.audio));
    if (!existsSync(audioPath)) {
      throw new Error(
        `${where}: music.json names audio "${timeline.audio}", but media/ has no ${basename(timeline.audio)}`,
      );
    }
    copyFileSync(audioPath, join(outDir, MUSIC_OUTPUTS.audio));
  }

  if (existsSync(join(mediaDir, MUSIC_OUTPUTS.thumb))) {
    for (const file of [MUSIC_OUTPUTS.thumb, MUSIC_OUTPUTS.still]) {
      const from = join(mediaDir, file);
      if (existsSync(from)) copyFileSync(from, join(outDir, file));
    }
  } else if (existsSync(join(mediaDir, "overview.png"))) {
    const overview = join(mediaDir, "overview.png");
    const ffmpeg = (args: string[]) => runCmd(["ffmpeg", "-v", "error", "-y", ...args], outDir, 120_000);
    await ffmpeg([
      "-i",
      overview,
      "-vf",
      `scale=${THUMB_WIDTH}:-2:flags=lanczos`,
      "-c:v",
      "libwebp",
      "-quality",
      "84",
      MUSIC_OUTPUTS.thumb,
    ]);
    await ffmpeg(["-i", overview, "-c:v", "libwebp", "-quality", "90", MUSIC_OUTPUTS.still]);
  }
  return timeline;
}
