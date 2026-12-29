import { spawn } from "child_process";
import { mkdirSync } from "fs";
import os from "os";
import path from "path";

const TMP_DIR = path.join(os.tmpdir(), "shorts-pipeline");

export async function downloadShort(
  url: string,
  quality: string,
  cookiesPath: string | null,
): Promise<string> {
  mkdirSync(TMP_DIR, { recursive: true });
  const height = parseInt(quality.replace("p", ""), 10);
  const outTemplate = path.join(TMP_DIR, "%(id)s.raw.%(ext)s");

  const args: string[] = [
    "-f", `bestvideo[height<=${height}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${height}][ext=mp4]/best[height<=${height}]`,
    "--merge-output-format", "mp4",
    "-o", outTemplate,
    "--print", "after_move:filepath",
    url,
  ];
  if (cookiesPath) args.push("--cookies", cookiesPath);

  return new Promise((resolve, reject) => {
    const proc = spawn("yt-dlp", args);
    let out = "", err = "";
    proc.stdout.on("data", (d) => (out += d.toString()));
    proc.stderr.on("data", (d) => (err += d.toString()));
    proc.on("close", (code) => {
      if (code !== 0) {
        return reject(new Error(`yt-dlp download failed (code ${code}):\n${err.slice(-1500)}`));
      }
      const lines = out.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length === 0) return reject(new Error("yt-dlp did not print final file path"));
      resolve(lines[lines.length - 1]);
    });
  });
}
