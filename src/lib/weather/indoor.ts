export type CourtEnvironment = "indoor" | "outdoor" | "unknown";

const INDOOR_KEYWORDS = ["실내", "인도어", "indoor", "에어돔", "울주실내"];
const OUTDOOR_KEYWORDS = ["실외", "야외", "outdoor", "문수", "두왕", "남산"];

function hasAnyKeyword(text: string, keywords: string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

function classifyText(raw: string): CourtEnvironment {
  const lower = raw.trim().toLowerCase();
  if (!lower) return "unknown";
  const hasIndoor = hasAnyKeyword(lower, INDOOR_KEYWORDS) || /(^|\s|\()돔(\s|\)|$)/.test(lower);
  const hasOutdoor = hasAnyKeyword(lower, OUTDOOR_KEYWORDS);
  if (hasIndoor && !hasOutdoor) return "indoor";
  if (hasOutdoor && !hasIndoor) return "outdoor";
  if (hasIndoor && hasOutdoor) return "unknown";
  return "unknown";
}

/**
 * Determines whether a court session is indoor, outdoor, or unknown.
 * Checks `courtInfo` first (since a venue like "야음테니스장" has both indoor and outdoor courts).
 */
export function detectCourtEnvironment(input: {
  location?: string;
  courtInfo?: string;
  title?: string;
}): CourtEnvironment {
  const byCourtInfo = classifyText(input.courtInfo ?? "");
  if (byCourtInfo !== "unknown") return byCourtInfo;

  const byTitle = classifyText(input.title ?? "");
  if (byTitle !== "unknown") return byTitle;

  const byLocation = classifyText(input.location ?? "");
  if (byLocation !== "unknown") return byLocation;

  // Fallback: if location or title explicitly mentions 실내 without outdoor ambiguity
  const combined = `${input.courtInfo ?? ""} ${input.location ?? ""} ${input.title ?? ""}`.toLowerCase();
  if (hasAnyKeyword(combined, INDOOR_KEYWORDS)) return "indoor";
  if (hasAnyKeyword(combined, OUTDOOR_KEYWORDS)) return "outdoor";
  return "unknown";
}
