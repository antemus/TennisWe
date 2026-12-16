import type { ClubRecentLocation } from "@/lib/map-utils";

export interface ParsedSessionTitle {
  dateStr?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  locationAddress?: string;
  locationLat?: number | null;
  locationLng?: number | null;
  locationMapUrl?: string;
  matchedRecentLocation?: boolean;
  courtInfo?: string;
  courtCount?: number;
  hasAny: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isValidMonthDay(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(year, month - 1, day);
  return (
    dt.getFullYear() === year &&
    dt.getMonth() === month - 1 &&
    dt.getDate() === day
  );
}

function resolveYearForMonthDay(month: number, day: number, now: Date): number {
  const currentYear = now.getFullYear();
  const candidate = new Date(currentYear, month - 1, day);
  const diffDays =
    (candidate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000);
  // If parsed month/day is more than 60 days in the past, roll forward to next year
  if (diffDays < -60) {
    return currentYear + 1;
  }
  return currentYear;
}

function extractDate(
  text: string,
  now: Date
): { dateStr?: string; rest: string } {
  let working = text;

  // 1) Explicit YYYY-MM-DD / YYYY.MM.DD / YYYY/MM/DD
  const fullDateMatch = working.match(
    /(?:^|[\s([·])(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:\s*\(?[월화수목금토일](?:요일)?\)?)?(?=$|[\s)\].,·])/
  );
  if (fullDateMatch) {
    const year = Number(fullDateMatch[1]);
    const month = Number(fullDateMatch[2]);
    const day = Number(fullDateMatch[3]);
    if (isValidMonthDay(year, month, day)) {
      working = working.replace(fullDateMatch[0], " ");
      return {
        dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
        rest: working,
      };
    }
  }

  // 2) Korean M월 D일
  const korDateMatch = working.match(
    /(?:^|[\s([·])(\d{1,2})\s*월\s*(\d{1,2})\s*일(?:\s*\(?[월화수목금토일](?:요일)?\)?)?(?=$|[\s)\].,·])/
  );
  if (korDateMatch) {
    const month = Number(korDateMatch[1]);
    const day = Number(korDateMatch[2]);
    const year = resolveYearForMonthDay(month, day, now);
    if (isValidMonthDay(year, month, day)) {
      working = working.replace(korDateMatch[0], " ");
      return {
        dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
        rest: working,
      };
    }
  }

  // 3) Short M/D or M.D (e.g. 12/20, 12.20)
  const shortDateMatch = working.match(
    /(?:^|[\s([·])(\d{1,2})[/.](\d{1,2})(?:\s*\(?[월화수목금토일](?:요일)?\)?)?(?=$|[\s)\].,·])/
  );
  if (shortDateMatch) {
    const month = Number(shortDateMatch[1]);
    const day = Number(shortDateMatch[2]);
    const year = resolveYearForMonthDay(month, day, now);
    if (isValidMonthDay(year, month, day)) {
      working = working.replace(shortDateMatch[0], " ");
      return {
        dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
        rest: working,
      };
    }
  }

  return { rest: working };
}

function normalizeTimePair(
  rawStartH: number,
  rawStartM: number,
  rawEndH: number,
  rawEndM: number,
  isPmContext: boolean
): { startTime: string; endTime: string } | null {
  if (rawStartM < 0 || rawStartM > 59 || rawEndM < 0 || rawEndM > 59) {
    return null;
  }
  let startH = rawStartH;
  let endH = rawEndH;

  if (isPmContext && startH >= 1 && startH <= 11) {
    startH += 12;
  }
  if (isPmContext && endH >= 1 && endH <= 11) {
    endH += 12;
  }
  if (!isPmContext && endH < startH && endH <= 11 && endH + 12 >= startH) {
    endH += 12;
  }
  if (startH < 0 || startH > 23 || endH < 0 || endH > 24) {
    return null;
  }
  if (endH === 24) {
    return {
      startTime: `${pad2(startH)}:${pad2(rawStartM)}`,
      endTime: "23:59",
    };
  }
  if (endH * 60 + rawEndM <= startH * 60 + rawStartM) {
    return null;
  }
  return {
    startTime: `${pad2(startH)}:${pad2(rawStartM)}`,
    endTime: `${pad2(endH)}:${pad2(rawEndM)}`,
  };
}

function extractTimeRange(text: string): {
  startTime?: string;
  endTime?: string;
  rest: string;
} {
  // Pattern A: HH:MM ~ HH:MM or HH시(MM분)? ~ HH시(MM분)?
  const explicitMatch = text.match(
    /(?:(오전|아침|오후|저녁|야간|밤)\s*)?(?:(\d{1,2}):(\d{2})|(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분?)?)\s*[-~]\s*(?:(\d{1,2}):(\d{2})|(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분?)?)/
  );
  if (explicitMatch) {
    const periodWord = explicitMatch[1] ?? "";
    const isPm = ["오후", "저녁", "야간", "밤"].includes(periodWord);
    const startH = Number(explicitMatch[2] ?? explicitMatch[4]);
    const startM = Number(explicitMatch[3] ?? explicitMatch[5] ?? 0);
    const endH = Number(explicitMatch[6] ?? explicitMatch[8]);
    const endM = Number(explicitMatch[7] ?? explicitMatch[9] ?? 0);
    const normalized = normalizeTimePair(startH, startM, endH, endM, isPm);
    if (normalized) {
      return {
        ...normalized,
        rest: text.replace(explicitMatch[0], " "),
      };
    }
  }

  // Pattern B: bare hour range like 19-21, 19~21, 오후 7-9 (never match court numbers like 3-4번/코트/면)
  const bareMatch = text.match(
    /(?:^|[\s(·])(?:(오전|아침|오후|저녁|야간|밤)\s*)?(\d{1,2})\s*[-~]\s*(\d{1,2})(?!\s*(?:번|코트|면|명|인|[가-힣a-zA-Z0-9]))/
  );
  if (bareMatch) {
    const periodWord = bareMatch[1] ?? "";
    const isPm = ["오후", "저녁", "야간", "밤"].includes(periodWord);
    const startH = Number(bareMatch[2]);
    const endH = Number(bareMatch[3]);
    // For bare H-H without 시/:, require realistic hour range (>= 5 AM or explicit 오전/오후)
    if (periodWord || (startH >= 5 && endH <= 24)) {
      const normalized = normalizeTimePair(startH, 0, endH, 0, isPm);
      if (normalized) {
        return {
          ...normalized,
          rest: text.replace(bareMatch[0], " "),
        };
      }
    }
  }

  return { rest: text };
}

function expandCourtNumbers(raw: string): number[] {
  const cleaned = raw.trim();
  const rangeMatch = cleaned.match(/^(\d{1,2})\s*[~-]\s*(\d{1,2})$/);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (a >= 1 && b >= a && b - a <= 11) {
      const list: number[] = [];
      for (let i = a; i <= b; i += 1) {
        list.push(i);
      }
      return list;
    }
  }
  const parts = cleaned
    .split(/[,·ㆍ/]/)
    .map((p) => Number(p.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 99);
  return Array.from(new Set(parts));
}

function formatCourtInfoFromNumbers(nums: number[]): {
  courtInfo: string;
  courtCount: number;
} {
  const unique = Array.from(new Set(nums)).slice(0, 12);
  return {
    courtInfo: `${unique.join("·")}번 코트`,
    courtCount: Math.max(1, Math.min(12, unique.length)),
  };
}

function cleanVenueText(raw: string): string {
  const tokens = raw
    .replace(/[()[\],·ㆍ~]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const noise = new Set([
    "번개",
    "정기",
    "정기모임",
    "친선",
    "친선전",
    "야간",
    "주간",
    "오전",
    "오후",
    "저녁",
    "아침",
    "모임",
    "혼복",
    "남복",
    "여복",
    "복식",
    "단식",
    "게스트",
    "모집",
    "월",
    "화",
    "수",
    "목",
    "금",
    "토",
    "일",
    "월요일",
    "화요일",
    "수요일",
    "목요일",
    "금요일",
    "토요일",
    "일요일",
  ]);

  const kept = tokens.filter((token) => {
    if (noise.has(token)) return false;
    if (/^\d+$/.test(token)) return false;
    if (/^(?:\d+명|\d+인|\d+면|\d+시간)$/.test(token)) return false;
    return true;
  });

  return kept.join(" ").trim();
}

function normalizeForMatch(s: string): string {
  return s.replace(/\s+/g, "").toLowerCase();
}

function stripVenueSuffix(s: string): string {
  return s.replace(
    /(?:테니스장|테니스코트|테니스|코트|공원|운동장|체육관|센터|파크)$/g,
    ""
  );
}

function matchRecentVenue(
  venueCandidate: string,
  recentLocations: ClubRecentLocation[]
): ClubRecentLocation | null {
  const norm = normalizeForMatch(venueCandidate);
  if (norm.length < 2) return null;

  // 1) Exact normalized match first
  for (const loc of recentLocations) {
    if (normalizeForMatch(loc.location) === norm) {
      return loc;
    }
  }
  // 2) Stem/substring match (e.g. "문수" -> "문수테니스장", "잠원" -> "잠원한강공원 테니스장")
  const stem = normalizeForMatch(stripVenueSuffix(venueCandidate));
  for (const loc of recentLocations) {
    const locNorm = normalizeForMatch(loc.location);
    if (
      locNorm.includes(norm) ||
      (stem.length >= 2 && locNorm.includes(stem)) ||
      norm.includes(locNorm)
    ) {
      return loc;
    }
  }
  return null;
}

function formatFallbackLocationName(venueStem: string): string {
  const clean = venueStem.trim();
  if (!clean) return "";
  if (
    /(?:테니스장|테니스|코트|공원|운동장|체육관|센터|클럽|아카데미|파크|경기장)$/.test(
      clean
    )
  ) {
    return clean;
  }
  return `${clean}테니스장`;
}

/**
 * Parses Korean tennis session titles like `"12/20 수 문수15 19-21"` into structured session fields.
 */
export function parseSessionTitle(
  rawTitle: string,
  options?: {
    now?: Date;
    recentLocations?: ClubRecentLocation[];
  }
): ParsedSessionTitle {
  const trimmed = rawTitle.trim();
  if (!trimmed) {
    return { hasAny: false };
  }

  const now = options?.now ?? new Date();
  const recentLocations = options?.recentLocations ?? [];

  const dateRes = extractDate(trimmed, now);
  const timeRes = extractTimeRange(dateRes.rest);
  let rest = timeRes.rest;

  let courtNums: number[] = [];

  // 1) Separate court tokens like "15번 코트", "1·2번", "3,4코트"
  const explicitCourtMatch = rest.match(
    /(\d{1,2}(?:\s*(?:[,·ㆍ/~-])\s*\d{1,2})*)\s*(?:번\s*코트|번|코트|면)(?=$|[\s)\].,·])/
  );
  if (explicitCourtMatch) {
    courtNums = expandCourtNumbers(explicitCourtMatch[1]);
    rest = rest.replace(explicitCourtMatch[0], " ");
  }

  // 2) Glued venue + court number like "문수15", "잠원3,4", "올림픽1·2"
  let gluedVenueName = "";
  if (courtNums.length === 0) {
    const gluedMatch = rest.match(
      /([가-힣a-zA-Z]{2,})\s*(\d{1,2}(?:\s*(?:[,·ㆍ~-])\s*\d{1,2})*)(?=$|[\s)\].,·])/
    );
    if (gluedMatch) {
      const nums = expandCourtNumbers(gluedMatch[2]);
      if (nums.length > 0) {
        gluedVenueName = gluedMatch[1].trim();
        courtNums = nums;
        rest = rest.replace(gluedMatch[0], ` ${gluedVenueName} `);
      }
    }
  }

  const courtFormatted =
    courtNums.length > 0 ? formatCourtInfoFromNumbers(courtNums) : null;

  const cleanedVenue = cleanVenueText(rest) || cleanVenueText(gluedVenueName);
  const matchedRecent = cleanedVenue
    ? matchRecentVenue(cleanedVenue, recentLocations)
    : null;

  const resolvedLocation = matchedRecent
    ? matchedRecent.location
    : cleanedVenue.length >= 2
      ? formatFallbackLocationName(cleanedVenue)
      : undefined;

  const hasAny = Boolean(
    dateRes.dateStr ||
      timeRes.startTime ||
      resolvedLocation ||
      courtFormatted
  );

  return {
    dateStr: dateRes.dateStr,
    startTime: timeRes.startTime,
    endTime: timeRes.endTime,
    location: resolvedLocation,
    locationAddress: matchedRecent?.locationAddress || undefined,
    locationLat: matchedRecent?.locationLat ?? null,
    locationLng: matchedRecent?.locationLng ?? null,
    locationMapUrl: matchedRecent?.locationMapUrl || undefined,
    matchedRecentLocation: Boolean(matchedRecent),
    courtInfo: courtFormatted?.courtInfo,
    courtCount: courtFormatted?.courtCount,
    hasAny,
  };
}
