import { spawn } from "child_process";

export type ShortEntry = {
  id: string;
  title: string;
  webpageUrl: string;
};

function runYtDlp(args: string[], cookiesPath: string | null): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const fullArgs = [...args];
    if (cookiesPath) fullArgs.push("--cookies", cookiesPath);
    const proc = spawn("yt-dlp", fullArgs);
    let out = "", err = "";
    proc.stdout.on("data", (d) => (out += d.toString()));
    proc.stderr.on("data", (d) => (err += d.toString()));
    proc.on("close", (code) => resolve({ stdout: out, stderr: err, code: code ?? 1 }));
  });
}

export async function discoverShorts(
  channelUrl: string,
  cap: number,
  cookiesPath: string | null,
): Promise<ShortEntry[]> {
  const shortsUrl = channelUrl.replace(/\/+$/, "") + "/shorts";
  const { stdout, stderr, code } = await runYtDlp(
    [
      "--flat-playlist",
      "--print", "%(id)s\t%(title)s\t%(webpage_url)s",
      "--playlist-end", String(cap),
      shortsUrl,
    ],
    cookiesPath,
  );
  if (code !== 0) {
    throw new Error(`yt-dlp discovery failed (code ${code}):\n${stderr.slice(-1500)}`);
  }
  const rows: ShortEntry[] = [];
  for (const line of stdout.split("\n")) {
    const parts = line.split("\t");
    if (parts.length < 3) continue;
    const [id, title, url] = parts;
    if (!url.includes("/shorts/")) continue;
    rows.push({ id, title, webpageUrl: url });
  }
  return rows;
}
