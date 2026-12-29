const CONFIG_GIST_ID = process.env.CONFIG_GIST_ID!;
const CONFIG_GIST_PAT = process.env.CONFIG_GIST_PAT!;

export type Config = {
  source_channel_url: string;
  description: string;
  tags: string[];
  category_id: string;
  default_language: string;
  default_audio_language: string;
  privacy_status: "private" | "unlisted" | "public";
  self_declared_made_for_kids: boolean;
  embeddable: boolean;
  license: "youtube" | "creativeCommon";
  public_stats_viewable: boolean;
  publish_slots_chicago: string[];   // "HH:MM"
  daily_upload_target: number;       // max per day
  max_per_run: number;
  discovery_scan_cap: number;
  frame_width_px: number;
  frame_color_hex: string;           // "0xRRGGBB"
  timezone: string;                  // "America/Chicago"
  preferred_quality: "1080p" | "720p" | "480p" | "360p";
  run_mode: "test" | "prod";
};

const TEST_PRESET = { discovery_scan_cap: 5, max_per_run: 1 };

async function loadGistFile(gistId: string, pat: string, filename: string): Promise<string> {
  const res = await fetch(`https://api.github.com/gists/${gistId}`, {
    headers: { Authorization: `Bearer ${pat}`, Accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error(`Config gist load HTTP ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const file = data.files?.[filename];
  if (!file) throw new Error(`Config gist missing ${filename}`);
  return file.truncated ? await (await fetch(file.raw_url)).text() : file.content;
}

export async function loadConfig(): Promise<Config> {
  const raw = await loadGistFile(CONFIG_GIST_ID, CONFIG_GIST_PAT, "config.json");
  const cfg = JSON.parse(raw) as Config;

  // Apply test-mode preset overrides
  if (cfg.run_mode === "test") {
    cfg.discovery_scan_cap = TEST_PRESET.discovery_scan_cap;
    cfg.max_per_run = TEST_PRESET.max_per_run;
  }

  // Validate required fields
  if (!cfg.source_channel_url) throw new Error("config: source_channel_url missing");
  if (!Array.isArray(cfg.publish_slots_chicago) || cfg.publish_slots_chicago.length === 0)
    throw new Error("config: publish_slots_chicago must be a non-empty array");
  if (!cfg.frame_width_px || !cfg.frame_color_hex)
    throw new Error("config: frame_width_px / frame_color_hex required");

  return cfg;
}
