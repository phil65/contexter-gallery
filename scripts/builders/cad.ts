/**
 * CAD entry builder: runs the pinned `formcad@<version>` CLI to produce GLB, STEP, 3MF,
 * still, and turntable outputs, then optimizes media for the web via ffmpeg + deflate.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { recompressZip } from "./zip.ts";

export const CAD_HOMEPAGE = "https://phil65.github.io/formcad/";

export async function runCmd(cmd: string[], cwd: string, timeoutMs = 300_000): Promise<string> {
  const proc = Bun.spawn(cmd, {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    timeout: timeoutMs,
    killSignal: "SIGKILL",
  });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code !== 0) {
    const tail = `${out}\n${err}`.trim().split("\n").slice(-25).join("\n");
    const why = proc.signalCode ? `killed (${proc.signalCode})` : `exit ${code}`;
    throw new Error(`${cmd.slice(0, 4).join(" ")} failed (${why}):\n${tail}`);
  }
  return out;
}

const RAW_OUTPUTS = ["model.glb", "model.step", "model.3mf", "still.png", "turntable.apng"];
const UNFRAME = "crop=iw-2:ih-2:1:1";
const THUMB_WIDTH = 480;

export async function ensureFormcad(version: string, toolsDir: string): Promise<string> {
  const dir = resolve(toolsDir, `formcad@${version}`);
  const pkg = join(dir, "node_modules", "formcad", "package.json");
  if (!existsSync(pkg)) {
    const tmp = `${dir}.tmp`;
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    writeFileSync(join(tmp, "package.json"), JSON.stringify({ name: "formcad-tool", private: true }) + "\n");
    await runCmd(["bun", "add", "--cwd", tmp, `formcad@${version}`], tmp);
    rmSync(dir, { recursive: true, force: true });
    renameSync(tmp, dir);
  }
  const bin = (JSON.parse(readFileSync(pkg, "utf8")) as { bin?: Record<string, string> }).bin?.formcad;
  if (!bin) throw new Error(`formcad@${version} has no formcad bin`);
  return join(dir, "node_modules", "formcad", bin);
}

export async function buildCadArtifacts(options: {
  sourcePath: string;
  mediaDir?: string;
  outDir: string;
  version: string;
  toolsDir: string;
}): Promise<void> {
  const { sourcePath, mediaDir, outDir, version, toolsDir } = options;

  // Allow pre-built outputs in `media/` (e.g. seeded or eval-exported)
  if (mediaDir && existsSync(join(mediaDir, "thumb.webp")) && existsSync(join(mediaDir, "model.glb"))) {
    for (const file of ["thumb.webp", "still.webp", "turntable.webp", "model.glb", "model.step", "model.3mf"]) {
      const from = join(mediaDir, file);
      if (existsSync(from)) copyFileSync(from, join(outDir, file));
    }
    return;
  }

  const cli = await ensureFormcad(version, toolsDir);
  const outputs = RAW_OUTPUTS.flatMap((name) => ["-o", join(outDir, name)]);
  await runCmd(
    [
      "bun",
      cli,
      "build",
      resolve(sourcePath),
      "--no-param-check",
      "--no-trace",
      ...outputs,
      "--view",
      "iso",
      "--layout",
      "single",
    ],
    outDir,
  );

  const ffmpeg = (args: string[]) => runCmd(["ffmpeg", "-v", "error", "-y", ...args], outDir, 120_000);
  if (!existsSync(join(outDir, "still.png"))) {
    throw new Error(`formcad wrote no still.png for ${sourcePath}`);
  }
  await ffmpeg([
    "-i",
    "still.png",
    "-vf",
    `${UNFRAME},scale=${THUMB_WIDTH}:-2`,
    "-c:v",
    "libwebp",
    "-quality",
    "82",
    "thumb.webp",
  ]);
  await ffmpeg(["-i", "still.png", "-vf", UNFRAME, "-c:v", "libwebp", "-quality", "86", "still.webp"]);
  if (existsSync(join(outDir, "turntable.apng"))) {
    await ffmpeg([
      "-i",
      "turntable.apng",
      "-vf",
      UNFRAME,
      "-c:v",
      "libwebp_anim",
      "-quality",
      "72",
      "-loop",
      "0",
      "turntable.webp",
    ]);
  }
  rmSync(join(outDir, "still.png"), { force: true });
  rmSync(join(outDir, "turntable.apng"), { force: true });

  const threeMf = join(outDir, "model.3mf");
  if (existsSync(threeMf)) {
    writeFileSync(threeMf, recompressZip(readFileSync(threeMf)));
  }
}
