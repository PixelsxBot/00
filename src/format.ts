const TZ = "America/Chicago";

export function ymdInChicago(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(iso));
}

export function stripTrailingEmojis(title: string): string {
  return title.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{1F000}-\u{1F02F}]+/gu, "").trim();
}

export function buildTitleFromShort(shortTitle: string): string {
  const cleaned = stripTrailingEmojis(shortTitle);
  return cleaned.length > 100 ? cleaned.slice(0, 100) : cleaned;
}
