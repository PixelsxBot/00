import { loadConfig } from "./config";
import { loadState, saveState } from "./state";
import { discoverShorts } from "./youtube-discover";
import { downloadShort } from "./youtube-download";
import { addFrame } from "./frame";
import { uploadToYouTube } from "./upload-youtube";
import { ymdInChicago, buildTitleFromShort } from "./format";
import { writeFileSync, unlinkSync, existsSync } from "fs";
import os from "os";
import path from "path";

function nowIso() { return new Date().toISOString(); }

function computeNextSlots(
  slots: string[],         // ["06:00","12:00",...]
  timezone: string,
  count: number,
  alreadyScheduled: Set<string>,   // ISO timestamps already used
): string[] {
  const out: string[] = [];
  const now = new Date();
  // walk forward day by day, filling empty slots
  for (let dayOffset = 1; dayOffset <= 30 && out.length < count; dayOffset++) {
    for (const slot of slots) {
      if (out.length >= count) break;
      const [h, m] = slot.split(":").map(Number);
      // Build a candidate date in the target timezone. Simplified: use UTC math via Intl.
      const d = new Date(now);
      d.setUTCDate(d.getUTCDate() + dayOffset);
      // Use Intl to get the local date string, then re-parse into a proper UTC instant for that slot.
      // This is approximate but sufficient for scheduling — real offset from tz.
      const localDate = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
      }).format(d);
      const iso = `${localDate}T${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:00`;
      // Convert from "local" wall-clock to UTC via Date parsing in that TZ
      const guessUtc = new Date(iso + "Z");    // treat as if UTC
      // Find the offset of the target TZ at that instant
      const tzFmt = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false,
      });
      const localParts = tzFmt.formatToParts(guessUtc);
      const lh = parseInt(localParts.find(p => p.type === "hour")?.value ?? "0", 10);
      const lm = parseInt(localParts.find(p => p.type === "minute")?.value ?? "0", 10);
      const diffMin = (h * 60 + m) - (lh * 60 + lm);
      const realUtc = new Date(guessUtc.getTime() + diffMin * 60000);
      const candidateIso = realUtc.toISOString();
      if (!alreadyScheduled.has(candidateIso)) {
        out.push(candidateIso);
        alreadyScheduled.add(candidateIso);
      }
    }
  }
  return out;
}

async function main() {
  const dryRun = (process.env.DRY_RUN ?? "true") === "true";
  console.log(`🚀 shorts-pipeline  dryRun=${dryRun}`);

  const cfg = await loadConfig();
  console.log(`📋 Config loaded — mode=${cfg.run_mode} cap=${cfg.discovery_scan_cap} maxPerRun=${cfg.max_per_run}`);
  console.log(`   channel: ${cfg.source_channel_url}`);
  console.log(`   slots  : ${cfg.publish_slots_chicago.join(", ")} (${cfg.timezone})`);
  console.log(`   frame  : ${cfg.frame_width_px}px, color ${cfg.frame_color_hex}`);

  // Optional cookies
  let cookiesPath: string | null = null;
  if (process.env.COOKIES_TXT && process.env.COOKIES_TXT.trim().length > 0) {
    cookiesPath = path.join(os.tmpdir(), "yt-cookies.txt");
    writeFileSync(cookiesPath, process.env.COOKIES_TXT, { mode: 0o600 });
    console.log("🍪 cookies loaded from secret");
  }

  const state = await loadState();
  console.log(`📦 State — ${Object.keys(state.seen).length} seen / ${state.uploads.length} uploaded`);

  const shorts = await discoverShorts(cfg.source_channel_url, cfg.discovery_scan_cap, cookiesPath);
  console.log(`📺 Discovered ${shorts.length} shorts (cap ${cfg.discovery_scan_cap})`);

  // Update seen map
  let newSeen = 0;
  for (const s of shorts) {
    if (!state.seen[s.id]) {
      state.seen[s.id] = nowIso();
      newSeen++;
    }
  }
  console.log(`🆕 ${newSeen} newly seen`);

  // Uploaded short IDs
  const uploadedIds = new Set(state.uploads.map((u) => u.short_id));

  // Candidates: discovered, not already uploaded. Sort by discovery order (oldest first = newest short first? we want oldest of the backlog).
  // The discovery order is newest-first (YouTube /shorts tab is reverse-chronological). We want oldest-first so the oldest back-catalog gets scheduled first.
  const candidates = shorts.filter((s) => !uploadedIds.has(s.id)).reverse();

  // Daily target / quota cap for this run
  const today = nowIso().slice(0, 10);
  const todayUploads = state.uploads.filter((u) => u.uploaded_at.startsWith(today)).length;
  const remainingDaily = Math.max(0, cfg.daily_upload_target - todayUploads);
  const toUpload = Math.min(cfg.max_per_run, remainingDaily, candidates.length);

  console.log(`🎯 candidates=${candidates.length} todayUploads=${todayUploads} remainingDaily=${remainingDaily} willUpload=${toUpload}`);

  if (toUpload === 0) {
    console.log("Nothing to upload.");
    if (!dryRun) await saveState(state);
    return;
  }

  // Compute publish slots for the toUpload shorts
  const scheduledSet = new Set(
    state.uploads.map((u) => u.scheduled_publish_at).filter(Boolean),
  );
  const nextSlots = computeNextSlots(cfg.publish_slots_chicago, cfg.timezone, toUpload, scheduledSet);
  console.log(`📅 next slots: ${nextSlots.join(", ")}`);

  for (let i = 0; i < toUpload; i++) {
    const short = candidates[i];
    const title = buildTitleFromShort(short.title);
    const publishAt = nextSlots[i] ?? null;

    console.log(`\n═══ ${short.id} (${ymdInChicago(state.seen[short.id]!)}) ═══`);
    console.log(`  title       : ${title}`);
    console.log(`  publishAt   : ${publishAt}`);
    console.log(`  short url   : ${short.webpageUrl}`);

    if (dryRun) {
      console.log("  (dry run — skipping download/frame/upload)");
      continue;
    }

    console.log(`  ⬇️  downloading…`);
    const rawPath = await downloadShort(short.webpageUrl, cfg.preferred_quality, cookiesPath);

    const framedPath = rawPath.replace(/\.mp4$/i, ".framed.mp4");
    console.log(`  🎨 framing ${cfg.frame_width_px}px ${cfg.frame_color_hex}…`);
    await addFrame(rawPath, framedPath, cfg.frame_width_px, cfg.frame_color_hex);

    console.log(`  ⬆️  uploading…`);
    const { videoId, videoUrl } = await uploadToYouTube({
      filePath: framedPath,
      title,
      description: cfg.description,
      config: cfg,
      publishAtIso: publishAt,
    });

    state.uploads.push({
      short_id: short.id,
      youtube_video_id: videoId,
      title,
      scheduled_publish_at: publishAt ?? "",
      uploaded_at: nowIso(),
      part: 1,
    });
    console.log(`  ✅ ${videoUrl}  (publishAt=${publishAt})`);

    // Cleanup
    try { unlinkSync(rawPath); } catch {}
    try { unlinkSync(framedPath); } catch {}

    await saveState(state);
  }

  if (!dryRun) await saveState(state);
  console.log(`\n🏁 Done. Total uploads: ${state.uploads.length}`);
}

main().catch((err) => { console.error("💥", err); process.exit(1); });
