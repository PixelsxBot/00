import { spawn } from "child_process";

export async function addFrame(
  srcPath: string,
  dstPath: string,
  widthPx: number,
  colorHex: string,   // "0xRRGGBB"
): Promise<void> {
  const w = widthPx;
  const vf = `scale=iw-${2 * w}:ih-${2 * w},pad=iw+${2 * w}:ih+${2 * w}:${w}:${w}:color=${colorHex}`;

  const args = [
    "-y", "-hide_banner", "-loglevel", "error",
    "-i", srcPath,
    "-vf", vf,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-c:a", "copy",
    "-movflags", "+faststart",
    dstPath,
  ];

  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", args);
    let err = "";
    proc.stderr.on("data", (d) => (err += d.toString()));
    proc.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg failed (code ${code}):\n${err.slice(-1500)}`));
      resolve();
    });
  });
}
