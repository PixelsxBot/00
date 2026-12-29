const STATE_GIST_ID = process.env.STATE_GIST_ID!;
const STATE_GIST_PAT = process.env.STATE_GIST_PAT!;
const FILENAME = "state.json";

export type UploadRecord = {
  short_id: string;
  youtube_video_id: string;
  title: string;
  scheduled_publish_at: string;   // ISO
  uploaded_at: string;            // ISO
  part: number;
};

export type State = {
  streamer: string;
  seen: Record<string, string>;    // short_id -> first_seen_iso
  uploads: UploadRecord[];
  last_run_at: string | null;
};

export async function loadState(): Promise<State> {
  const res = await fetch(`https://api.github.com/gists/${STATE_GIST_ID}`, {
    headers: { Authorization: `Bearer ${STATE_GIST_PAT}`, Accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error(`State gist load HTTP ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const file = data.files?.[FILENAME];
  if (!file) return { streamer: "stompnworld", seen: {}, uploads: [], last_run_at: null };
  const content: string = file.truncated ? await (await fetch(file.raw_url)).text() : file.content;
  try {
    const parsed = JSON.parse(content) as State;
    parsed.seen ??= {};
    parsed.uploads ??= [];
    parsed.last_run_at ??= null;
    return parsed;
  } catch {
    return { streamer: "stompnworld", seen: {}, uploads: [], last_run_at: null };
  }
}

export async function saveState(state: State): Promise<void> {
  state.last_run_at = new Date().toISOString();
  const description =
    `state: ${Object.keys(state.seen).length} seen / ` +
    `${state.uploads.length} uploads / ` +
    `${new Set(state.uploads.map(u => u.short_id)).size} distinct shorts / ` +
    `last run ${state.last_run_at}`;
  const res = await fetch(`https://api.github.com/gists/${STATE_GIST_ID}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${STATE_GIST_PAT}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ description, files: { [FILENAME]: { content: JSON.stringify(state, null, 2) } } }),
  });
  if (!res.ok) throw new Error(`State gist save HTTP ${res.status}: ${await res.text()}`);
}
