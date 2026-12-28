/**
 * Animation entry builder:
 * 1. Emits `player.html` with HyperFrames runtime, anime.js 5, bundled fonts, and
 *    inlined local `<svg data-src="...">` files so the gallery plays it live in a sandboxed iframe.
 * 2. Renders a hero poster (`still.webp` + `thumb.webp`) and a smooth H.264 `preview.mp4`
 *    via Playwright Chromium + ffmpeg (or reuses pre-rendered files from `media/` if present).
 * A film on a 3D stage (`data-stage`) is shown as the MP4 its eval made instead: the player here
 * has no stage library, no creatures, no CAD models and no sound, and the machine that builds
 * the gallery no graphics card.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { buildPlayerHtml, hasStage, parseAnimDetails } from "../../src/lib/anim-parse.ts";
import { FILM_MEDIA, type FilmRecord, parseFilmJson } from "../../src/lib/film-parse.ts";
import type { FilmDetails } from "../../src/lib/schema.ts";
import { runCmd } from "./cad.ts";

export const ANIM_HOMEPAGE = "https://contexter.net";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};

/** Picks a visually interesting hero timestamp (avoids empty fade-in at t = 0). */
function heroTimestamp(duration: number, beats: { time: number }[]): number {
  const firstMidBeat = beats.find((b) => b.time > 0.3 && b.time < duration - 0.5);
  if (firstMidBeat) return Math.min(duration - 0.15, Number((firstMidBeat.time + 0.55).toFixed(2)));
  return Number((duration * 0.38).toFixed(2));
}

async function renderWithPlaywright(options: {
  playerHtml: string;
  vendorDir: string;
  outDir: string;
  width: number;
  height: number;
  duration: number;
  heroTime: number;
}): Promise<void> {
  const { chromium } = await import("playwright-core");
  const { playerHtml, vendorDir, outDir, width, height, duration, heroTime } = options;

  // Serve player.html + vendor assets over a short-lived local loopback server
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/built/entry/player.html") {
        return new Response(playerHtml, { headers: { "content-type": "text/html; charset=utf-8" } });
      }
      if (url.pathname.startsWith("/vendor/animation/")) {
        const rel = url.pathname.slice("/vendor/animation/".length);
        const full = resolve(vendorDir, rel);
        if (full.startsWith(resolve(vendorDir)) && existsSync(full)) {
          return new Response(readFileSync(full), {
            headers: { "content-type": MIME[extname(full)] ?? "application/octet-stream" },
          });
        }
      }
      return new Response("Not found", { status: 404 });
    },
  });

  const framesDir = join(outDir, "_frames");
  mkdirSync(framesDir, { recursive: true });

  const browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-gpu-sandbox",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--font-render-hinting=none",
      "--disable-lcd-text",
      "--force-color-profile=srgb",
    ],
  });

  try {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.port}/built/entry/player.html`, { waitUntil: "load" });
    await page.waitForFunction(() => Boolean((window as unknown as { __renderReady?: boolean }).__renderReady), {
      timeout: 15_000,
    });
    await page.evaluate(() => document.fonts.ready);

    const seek = async (t: number) => {
      await page.evaluate(async (time) => {
        const w = window as unknown as {
          __player?: {
            renderSeek?: (sec: number, opts?: { exact?: boolean }) => Promise<void> | void;
            seek?: (sec: number) => void;
          };
        };
        if (w.__player?.renderSeek) {
          await w.__player.renderSeek(time, { exact: true });
        } else if (w.__player?.seek) {
          w.__player.seek(time);
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, t);
    };

    // 1. Capture crisp hero frame
    await seek(heroTime);
    const heroPng = join(outDir, "still.png");
    await page.screenshot({ path: heroPng, type: "png" });

    // 2. Capture smooth preview video at 20 fps (capped at 12 s so gallery clips stay crisp and lightweight)
    const videoFps = 20;
    const clipDuration = Math.min(duration, 12);
    const frameCount = Math.max(2, Math.round(clipDuration * videoFps));
    for (let i = 0; i < frameCount; i++) {
      const t = Math.min(duration - 0.02, i / videoFps);
      await seek(t);
      const name = `f-${String(i).padStart(5, "0")}.jpg`;
      await page.screenshot({ path: join(framesDir, name), type: "jpeg", quality: 90 });
    }

    await context.close();

    const ffmpeg = (args: string[]) => runCmd(["ffmpeg", "-v", "error", "-y", ...args], outDir, 120_000);
    await ffmpeg(["-i", "still.png", "-vf", "scale=560:-2", "-c:v", "libwebp", "-quality", "84", "thumb.webp"]);
    await ffmpeg(["-i", "still.png", "-c:v", "libwebp", "-quality", "88", "still.webp"]);
    await ffmpeg([
      "-framerate",
      String(videoFps),
      "-i",
      join(framesDir, "f-%05d.jpg"),
      "-vf",
      "scale=min(960\\,iw):-2:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "21",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "preview.mp4",
    ]);

    rmSync(heroPng, { force: true });
  } finally {
    rmSync(framesDir, { recursive: true, force: true });
    await browser.close();
    server.stop(true);
  }
}

export const FILM_JSON = "film.json";

/** The `film.json` of an entry, or null for an animation without a 3D stage. */
export function readFilmRecord(mediaDir: string | undefined): FilmRecord | null {
  const path = mediaDir && join(mediaDir, FILM_JSON);
  return path && existsSync(path) ? parseFilmJson(readFileSync(path, "utf8")) : null;
}

async function buildFilm(mediaDir: string, outDir: string): Promise<void> {
  const { video, preview, thumbnail, sheet, still } = FILM_MEDIA;
  for (const file of [video, preview, thumbnail, sheet]) copyFileSync(join(mediaDir, file), join(outDir, file));
  const from = ["-i", join(mediaDir, still)];
  await runCmd(
    ["ffmpeg", "-v", "error", "-y", ...from, "-c:v", "libwebp", "-quality", "86", "still.webp"],
    outDir,
    120_000,
  );
}

/** What isn't in the film's HTML, for `index.json`. */
export function filmDetails(options: {
  mediaDir: string | undefined;
  destDir: string;
  relBase: string;
}): FilmDetails | null {
  const record = readFilmRecord(options.mediaDir);
  if (!record) return null;
  const { lines, uses, songs, sounds, checks, run, report } = record;
  const sheet = join(options.destDir, FILM_MEDIA.sheet);
  return {
    ...(existsSync(sheet)
      ? { sheet: { path: `${options.relBase}/${FILM_MEDIA.sheet}`, bytes: statSync(sheet).size } }
      : {}),
    ...{ lines, uses, songs, sounds, checks, run, report },
  };
}

export async function buildAnimArtifacts(options: {
  slug: string;
  sourcePath: string;
  sourceDir: string;
  mediaDir?: string;
  vendorDir: string;
  outDir: string;
}): Promise<void> {
  const { slug, sourcePath, sourceDir, mediaDir, vendorDir, outDir } = options;
  const html = readFileSync(sourcePath, "utf8");
  if (hasStage(html)) {
    if (!mediaDir || !readFilmRecord(mediaDir)) {
      throw new Error(
        `${slug}: a film on a 3D stage needs media/${FILM_JSON} and its MP4 (\`bun run import --from-eval --type anim\`); the gallery can't draw one`,
      );
    }
    return buildFilm(mediaDir, outDir);
  }
  const details = parseAnimDetails(html);

  // Relative path from `public/built/<slug>/player.html` to `public/vendor/animation/`
  const playerHtml = buildPlayerHtml(html, sourceDir, "../../vendor/animation/", dirname(sourcePath));
  writeFileSync(join(outDir, "player.html"), playerHtml);

  // Reuse pre-rendered media from `entries/<slug>/media/` when provided
  if (mediaDir && existsSync(join(mediaDir, "thumb.webp"))) {
    for (const file of ["thumb.webp", "still.webp", "preview.mp4"]) {
      const from = join(mediaDir, file);
      if (existsSync(from)) copyFileSync(from, join(outDir, file));
    }
    return;
  }

  await renderWithPlaywright({
    playerHtml,
    vendorDir,
    outDir,
    width: details.width,
    height: details.height,
    duration: details.duration,
    heroTime: heroTimestamp(details.duration, details.beats),
  });
}
