import { spawn } from "child_process";
import { google } from "googleapis";
import { createReadStream, statSync } from "fs";

export type UploadArgs = {
  filePath: string;
  title: string;
  description: string;
  config: {
    tags: string[];
    category_id: string;
    default_language: string;
    default_audio_language: string;
    privacy_status: "private" | "unlisted" | "public";
    self_declared_made_for_kids: boolean;
    embeddable: boolean;
    license: "youtube" | "creativeCommon";
    public_stats_viewable: boolean;
  };
  publishAtIso: string | null;    // future ISO — only used when privacy_status = "private"
};

export async function uploadToYouTube(args: UploadArgs): Promise<{ videoId: string; videoUrl: string }> {
  const auth = new google.auth.OAuth2(
    process.env.YOUTUBE_CLIENT_ID,
    process.env.YOUTUBE_CLIENT_SECRET,
  );
  auth.setCredentials({ refresh_token: process.env.YOUTUBE_REFRESH_TOKEN });
  await auth.getAccessToken();

  const youtube = google.youtube({ version: "v3", auth });

  const status: any = {
    privacyStatus: args.config.privacy_status,
    selfDeclaredMadeForKids: args.config.self_declared_made_for_kids,
    embeddable: args.config.embeddable,
    license: args.config.license,
    publicStatsViewable: args.config.public_stats_viewable,
  };
  if (args.publishAtIso && args.config.privacy_status === "private") {
    status.publishAt = args.publishAtIso;
  }

  const body = {
    snippet: {
      title: args.title,
      description: args.description,
      tags: args.config.tags,
      categoryId: args.config.category_id,
      defaultLanguage: args.config.default_language,
      defaultAudioLanguage: args.config.default_audio_language,
    },
    status,
  };

  const size = statSync(args.filePath).size;
  const res = await youtube.videos.insert(
    { part: ["snippet", "status"], requestBody: body, media: { body: createReadStream(args.filePath) } },
    { onUploadProgress: (ev) => {
      const pct = ev.bytesRead && size ? ((ev.bytesRead / size) * 100).toFixed(1) : "?";
      if (ev.bytesRead && Math.floor((ev.bytesRead / size) * 100) % 10 === 0) {
        console.log(`   ⬆️  ${pct}%  (${(ev.bytesRead / 1048576).toFixed(1)} MB)`);
      }
    } },
  );

  const videoId = res.data.id!;
  return { videoId, videoUrl: `https://www.youtube.com/watch?v=${videoId}` };
}
