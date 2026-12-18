import type { ClubRecentLocation } from "@/lib/map-utils";

export interface ParsedSessionTitle {
  dateStr?: string;
  weekday?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  locationAddress?: string;
  locationLat?: number | null;
  locationLng?: number | null;
  locationMapUrl?: string;
  matchedRecentLocation?: boolean;
  courtEnvironment?: "실내" | "실외";
  courtInfo?: string;
  courtCount?: number;
  titleWithWeekday?: string;
  hasAny: boolean;
}

const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function getWeekdayFromDateStr(dateStr: string): string | undefined {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return undefined;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!isValidMonthDay(year, month, day)) return undefined;
  const dayIndex = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return WEEKDAYS_KO[dayIndex];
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

interface ExtractedDateResult {
  dateStr?: string;
  weekday?: string;
  matchStart?: number;
  matchEnd?: number;
  hasExplicitWeekday?: boolean;
  rest: string;
}

function extractDate(text: string, now: Date): ExtractedDateResult {
  let working = text;

  // 1) Explicit YYYY-MM-DD / YYYY.MM.DD / YYYY/MM/DD
  const fullDateMatch = working.match(
    /(^|[\s([·])(\d{4})[-./](\d{1,2})[-./](\d{1,2})(\s*\(?([월화수목금토일])(?:요일)?\)?)?(?=$|[\s)\].,·])/
  );
  if (fullDateMatch) {
    const lead = fullDateMatch[1];
    const year = Number(fullDateMatch[2]);
    const month = Number(fullDateMatch[3]);
    const day = Number(fullDateMatch[4]);
    const matchIndex = fullDateMatch.index ?? 0;
    if (isValidMonthDay(year, month, day)) {
      const dateStr = `${year}-${pad2(month)}-${pad2(day)}`;
      const weekday = getWeekdayFromDateStr(dateStr);
      const hasExplicitWeekday = Boolean(fullDateMatch[6]);
      const matchStart = matchIndex + lead.length;
      const matchEnd = matchIndex + fullDateMatch[0].length;
      working =
        working.slice(0, matchIndex) + " " + working.slice(matchEnd);
      return {
        dateStr,
        weekday,
        matchStart,
        matchEnd,
        hasExplicitWeekday,
        rest: working,
      };
    }
  }

  // 2) Korean M월 D일
  const korDateMatch = working.match(
    /(^|[\s([·])(\d{1,2})\s*월\s*(\d{1,2})\s*일(\s*\(?([월화수목금토일])(?:요일)?\)?)?(?=$|[\s)\].,·])/
  );
  if (korDateMatch) {
    const lead = korDateMatch[1];
    const month = Number(korDateMatch[2]);
    const day = Number(korDateMatch[3]);
    const year = resolveYearForMonthDay(month, day, now);
    const matchIndex = korDateMatch.index ?? 0;
    if (isValidMonthDay(year, month, day)) {
      const dateStr = `${year}-${pad2(month)}-${pad2(day)}`;
      const weekday = getWeekdayFromDateStr(dateStr);
      const hasExplicitWeekday = Boolean(korDateMatch[5]);
      const matchStart = matchIndex + lead.length;
      const matchEnd = matchIndex + korDateMatch[0].length;
      working =
        working.slice(0, matchIndex) + " " + working.slice(matchEnd);
      return {
        dateStr,
        weekday,
        matchStart,
        matchEnd,
        hasExplicitWeekday,
        rest: working,
      };
    }
  }

  // 3) Short M/D or M.D (e.g. 12/20, 12.20), avoiding dot-formatted times like 6.30 or 6.30-8.30
  const shortDateRegex =
    /(^|[\s([·])(\d{1,2})([/.])(\d{1,2})(\s*\(?([월화수목금토일])(?:요일)?\)?)?(?=$|[\s)\].,·~-])/g;
  for (const match of working.matchAll(shortDateRegex)) {
    const full = match[0];
    const lead = match[1];
    const monthStr = match[2];
    const sep = match[3];
    const dayStr = match[4];
    const matchIndex = match.index ?? 0;

    if (sep === ".") {
      const before = working.slice(0, matchIndex);
      const after = working.slice(matchIndex + full.length);
      if (/(?:오전|아침|새벽|오후|저녁|야간|밤)\s*$/.test(before)) {
        continue;
      }
      if (/^\s*[-~]\s*\d/.test(after)) {
        continue;
      }
      const hasOtherTimeHint =
        /(?:\d{1,2}:\d{2}|\d{1,2}\s*시|\d{1,2}\s*[-~]\s*\d{1,2}|\d{3,4})/.test(
          after
        );
      if (matchIndex > 0 && !hasOtherTimeHint && dayStr.length === 2) {
        continue;
      }
    }

    const month = Number(monthStr);
    const day = Number(dayStr);
    const year = resolveYearForMonthDay(month, day, now);
    if (isValidMonthDay(year, month, day)) {
      const dateStr = `${year}-${pad2(month)}-${pad2(day)}`;
      const weekday = getWeekdayFromDateStr(dateStr);
      const hasExplicitWeekday = Boolean(match[6]);
      const matchStart = matchIndex + lead.length;
      const matchEnd = matchIndex + full.length;
      working =
        working.slice(0, matchIndex) + " " + working.slice(matchEnd);
      return {
        dateStr,
        weekday,
        matchStart,
        matchEnd,
        hasExplicitWeekday,
        rest: working,
      };
    }
  }

  return { rest: working };
}

/**
 * Inserts `(요일)` next to a recognized date in the session title when no weekday is already present.
 */
export function insertWeekdayIntoSessionTitle(
  rawTitle: string,
  options?: { now?: Date; requireTrailingWhitespace?: boolean }
): string {
  if (!rawTitle) return rawTitle;
  const now = options?.now ?? new Date();
  const dateRes = extractDate(rawTitle, now);
  if (
    !dateRes.dateStr ||
    !dateRes.weekday ||
    dateRes.matchEnd == null ||
    dateRes.hasExplicitWeekday
  ) {
    return rawTitle;
  }

  const after = rawTitle.slice(dateRes.matchEnd);
  if (options?.requireTrailingWhitespace && !/^\s/.test(after)) {
    return rawTitle;
  }

  const before = rawTitle.slice(0, dateRes.matchEnd);
  return `${before} (${dateRes.weekday})${after}`;
}

interface ParsedTimeToken {
  hour: number;
  minute: number;
  isExplicit: boolean; // has ':', '.', '시', or 3-4 compact digits
}

function parseSingleTimeToken(
  token: string,
  hasPeriodContext: boolean
): ParsedTimeToken | null {
  const clean = token.trim();

  // HH:MM or HH.MM
  const colonOrDot = clean.match(/^(\d{1,2})[:.](\d{2})$/);
  if (colonOrDot) {
    const hour = Number(colonOrDot[1]);
    const minute = Number(colonOrDot[2]);
    if (minute >= 0 && minute <= 59 && hour >= 0 && hour <= 24) {
      if (hour === 24 && minute > 0) return null;
      return { hour, minute, isExplicit: true };
    }
    return null;
  }

  // HH시(MM분|반)?
  const kor = clean.match(/^(\d{1,2})\s*시(?:\s*(반)|(?:\s*(\d{1,2})\s*분?))?$/);
  if (kor) {
    const hour = Number(kor[1]);
    const minute = kor[2] ? 30 : kor[3] ? Number(kor[3]) : 0;
    if (minute >= 0 && minute <= 59 && hour >= 0 && hour <= 24) {
      if (hour === 24 && minute > 0) return null;
      return { hour, minute, isExplicit: true };
    }
    return null;
  }

  // Compact 3-4 digit HMM / HHMM (e.g. 630 -> 6:30, 0630 -> 6:30, 1930 -> 19:30)
  if (/^\d{3,4}$/.test(clean)) {
    const numericVal = Number(clean);
    if (!hasPeriodContext && clean.length === 4 && numericVal >= 2020 && numericVal <= 2039) {
      return null;
    }
    const hour =
      clean.length === 3 ? Number(clean.slice(0, 1)) : Number(clean.slice(0, 2));
    const minute = Number(clean.slice(-2));
    if (minute < 0 || minute > 59 || hour > 24 || (hour === 24 && minute > 0)) {
      return null;
    }
    if (!hasPeriodContext && hour < 5) {
      return null;
    }
    if (hasPeriodContext && hour === 0) {
      return null;
    }
    return { hour, minute, isExplicit: true };
  }

  // Bare 1-2 digit hour
  if (/^\d{1,2}$/.test(clean)) {
    const hour = Number(clean);
    if (hour >= 0 && hour <= 24) {
      return { hour, minute: 0, isExplicit: false };
    }
  }

  return null;
}

const TIME_TOKEN_PATTERN =
  "(?:\\d{1,2}:\\d{2}|\\d{1,2}\\.\\d{2}|\\d{1,2}\\s*시(?:\\s*(?:반|\\d{1,2}\\s*분?))?|\\d{3,4}|\\d{1,2})";
const EXPLICIT_TIME_TOKEN_PATTERN =
  "(?:\\d{1,2}:\\d{2}|\\d{1,2}\\.\\d{2}|\\d{1,2}\\s*시(?:\\s*(?:반|\\d{1,2}\\s*분?))?|\\d{3,4})";
const PERIOD_WORDS_PATTERN = "(오전|아침|새벽|오후|저녁|야간|밤)";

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
    if (rawEndM > 0) return null;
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

function normalizeSingleStartTime(
  rawH: number,
  rawM: number,
  isPmContext: boolean
): string | null {
  if (rawM < 0 || rawM > 59) return null;
  let hour = rawH;
  if (isPmContext && hour >= 1 && hour <= 11) {
    hour += 12;
  }
  if (hour < 0 || hour > 23) return null;
  return `${pad2(hour)}:${pad2(rawM)}`;
}

function extractTimeRange(text: string): {
  startTime?: string;
  endTime?: string;
  rest: string;
} {
  // Pattern A: Time range (e.g. 19-21, 630-830, 6.30~8.30, 6:30-9, 오후 6시30분~8시반)
  const rangeRegex = new RegExp(
    `(?:^|[\\s(·])${PERIOD_WORDS_PATTERN}?\\s*(${TIME_TOKEN_PATTERN})\\s*[-~]\\s*(?:${PERIOD_WORDS_PATTERN}\\s*)?(${TIME_TOKEN_PATTERN})(?![가-힣a-zA-Z0-9]|\\s*(?:번|코트|면|명|인|원))`,
    "g"
  );
  for (const match of text.matchAll(rangeRegex)) {
    const startPeriod = match[1] ?? "";
    const startRaw = match[2];
    const endPeriod = match[3] ?? "";
    const endRaw = match[4];

    const startTok = parseSingleTimeToken(startRaw, Boolean(startPeriod));
    const endTok = parseSingleTimeToken(endRaw, Boolean(endPeriod || startPeriod));
    if (!startTok || !endTok) continue;

    // Require at least one explicit format or period hint OR realistic bare hour range (>= 5 AM)
    if (!startTok.isExplicit && !endTok.isExplicit && !startPeriod && !endPeriod) {
      if (startTok.hour < 5 || endTok.hour > 24) continue;
    }

    const isPm = ["오후", "저녁", "야간", "밤"].includes(endPeriod || startPeriod);
    const normalized = normalizeTimePair(
      startTok.hour,
      startTok.minute,
      endTok.hour,
      endTok.minute,
      isPm
    );
    if (normalized) {
      const idx = match.index ?? 0;
      return {
        ...normalized,
        rest: text.slice(0, idx) + " " + text.slice(idx + match[0].length),
      };
    }
  }

  // Pattern B: Single start time (e.g. 630, 6.30, 6:30, 오후 6시30분, 19시반)
  const singleRegex = new RegExp(
    `(?:^|[\\s(·])${PERIOD_WORDS_PATTERN}?\\s*(${EXPLICIT_TIME_TOKEN_PATTERN})(?![가-힣a-zA-Z0-9]|\\s*(?:번|코트|면|명|인|원))`,
    "g"
  );
  for (const match of text.matchAll(singleRegex)) {
    const periodWord = match[1] ?? "";
    const rawTok = match[2];
    const tok = parseSingleTimeToken(rawTok, Boolean(periodWord));
    if (!tok || !tok.isExplicit) continue;

    const isPm = ["오후", "저녁", "야간", "밤"].includes(periodWord);
    const startTime = normalizeSingleStartTime(tok.hour, tok.minute, isPm);
    if (startTime) {
      const idx = match.index ?? 0;
      return {
        startTime,
        rest: text.slice(0, idx) + " " + text.slice(idx + match[0].length),
      };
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

function expandAlphabetCourts(raw: string): string[] {
  const cleaned = raw.trim().toUpperCase();
  const rangeMatch = cleaned.match(/^([A-Z])\s*[~-]\s*([A-Z])$/);
  if (rangeMatch) {
    const a = rangeMatch[1].charCodeAt(0);
    const b = rangeMatch[2].charCodeAt(0);
    if (b >= a && b - a <= 11) {
      const list: string[] = [];
      for (let code = a; code <= b; code += 1) {
        list.push(String.fromCharCode(code));
      }
      return list;
    }
  }
  const parts = cleaned
    .split(/[,·ㆍ/]/)
    .map((p) => p.trim())
    .filter((token) => /^[A-Z](?:\d{1,2})?$/.test(token));
  return Array.from(new Set(parts)).slice(0, 12);
}

function formatCourtInfo(options: {
  courtNums: number[];
  courtLabels: string[];
  courtEnvironment?: "실내" | "실외";
}): {
  courtInfo: string;
  courtCount?: number;
} | null {
  const envPrefix = options.courtEnvironment ? `${options.courtEnvironment} ` : "";
  if (options.courtNums.length > 0) {
    const unique = Array.from(new Set(options.courtNums)).slice(0, 12);
    return {
      courtInfo: `${envPrefix}${unique.join("·")}번 코트`,
      courtCount: Math.max(1, Math.min(12, unique.length)),
    };
  }
  if (options.courtLabels.length > 0) {
    const unique = Array.from(new Set(options.courtLabels)).slice(0, 12);
    return {
      courtInfo: `${envPrefix}${unique.join("·")}코트`,
      courtCount: Math.max(1, Math.min(12, unique.length)),
    };
  }
  if (options.courtEnvironment) {
    return {
      courtInfo: `${options.courtEnvironment} 코트`,
    };
  }
  return null;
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
    "새벽",
    "모임",
    "혼복",
    "남복",
    "여복",
    "복식",
    "단식",
    "실내",
    "실외",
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

  let courtEnvironment: "실내" | "실외" | undefined;
  let courtNums: number[] = [];
  let courtLabels: string[] = [];

  // 0) Glued indoor/outdoor + alphabet court like "실내A", "실외 B", "실내A,B"
  const gluedEnvAlphaMatch = rest.match(
    /(^|[\s([·가-힣])(실내|실외)\s*([A-Za-z](?:\s*(?:[,·ㆍ/~-])\s*[A-Za-z])*)(?=$|[\s)\].,·])/
  );
  if (gluedEnvAlphaMatch) {
    const labels = expandAlphabetCourts(gluedEnvAlphaMatch[3]);
    if (labels.length > 0) {
      courtEnvironment = gluedEnvAlphaMatch[2] as "실내" | "실외";
      courtLabels = labels;
      rest = rest.replace(gluedEnvAlphaMatch[0], `${gluedEnvAlphaMatch[1]} `);
    }
  }

  // Detect indoor/outdoor keywords anywhere else in remaining text
  if (!courtEnvironment) {
    const envMatch = rest.match(/(실내|실외)/);
    if (envMatch) {
      courtEnvironment = envMatch[1] as "실내" | "실외";
      rest = rest.replace(/(실내|실외)/g, " ");
    }
  } else {
    rest = rest.replace(/(실내|실외)/g, " ");
  }

  // 1a) Explicit alphabet courts like "A코트", "B코트", "A,B코트", "A~C코트", "문수A코트"
  if (courtLabels.length === 0) {
    const explicitAlphaMatch = rest.match(
      /(^|[\s([·가-힣])([A-Za-z](?:\d{1,2})?(?:\s*(?:[,·ㆍ/~-])\s*[A-Za-z](?:\d{1,2})?)*)\s*(?:번\s*코트|코트|면)(?=$|[\s)\].,·])/
    );
    if (explicitAlphaMatch) {
      const labels = expandAlphabetCourts(explicitAlphaMatch[2]);
      if (labels.length > 0) {
        courtLabels = labels;
        rest = rest.replace(explicitAlphaMatch[0], `${explicitAlphaMatch[1]} `);
      }
    }
  }

  // 1b) Separate numeric court tokens like "15번 코트", "1·2번", "3,4코트"
  if (courtLabels.length === 0) {
    const explicitCourtMatch = rest.match(
      /(\d{1,2}(?:\s*(?:[,·ㆍ/~-])\s*\d{1,2})*)\s*(?:번\s*코트|번|코트|면)(?=$|[\s)\].,·])/
    );
    if (explicitCourtMatch) {
      courtNums = expandCourtNumbers(explicitCourtMatch[1]);
      rest = rest.replace(explicitCourtMatch[0], " ");
    }
  }

  // 2) Glued venue + court number like "문수15", "잠원3,4", "올림픽1·2"
  let gluedVenueName = "";
  if (courtNums.length === 0 && courtLabels.length === 0) {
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

  // 2b) Standalone alphabet court token after venue like "문수 A 19-21", "문수 A,B"
  if (courtNums.length === 0 && courtLabels.length === 0) {
    const standaloneAlphaMatch = rest.match(
      /(^|[\s([·])([A-Za-z](?:\s*(?:[,·ㆍ/~-])\s*[A-Za-z])*)(?=$|[\s)\].,·])/
    );
    if (standaloneAlphaMatch) {
      const labels = expandAlphabetCourts(standaloneAlphaMatch[2]);
      if (labels.length > 0) {
        courtLabels = labels;
        rest = rest.replace(standaloneAlphaMatch[0], `${standaloneAlphaMatch[1]} `);
      }
    }
  }

  const courtFormatted = formatCourtInfo({
    courtNums,
    courtLabels,
    courtEnvironment,
  });

  const cleanedVenue = cleanVenueText(rest) || cleanVenueText(gluedVenueName);
  const matchedRecent = cleanedVenue
    ? matchRecentVenue(cleanedVenue, recentLocations)
    : null;

  const resolvedLocation = matchedRecent
    ? matchedRecent.location
    : cleanedVenue.length >= 2
      ? formatFallbackLocationName(cleanedVenue)
      : undefined;

  const titleWithWeekday = insertWeekdayIntoSessionTitle(trimmed, { now });

  const hasAny = Boolean(
    dateRes.dateStr ||
      timeRes.startTime ||
      resolvedLocation ||
      courtFormatted ||
      courtEnvironment
  );

  return {
    dateStr: dateRes.dateStr,
    weekday: dateRes.weekday,
    startTime: timeRes.startTime,
    endTime: timeRes.endTime,
    location: resolvedLocation,
    locationAddress: matchedRecent?.locationAddress || undefined,
    locationLat: matchedRecent?.locationLat ?? null,
    locationLng: matchedRecent?.locationLng ?? null,
    locationMapUrl: matchedRecent?.locationMapUrl || undefined,
    matchedRecentLocation: Boolean(matchedRecent),
    courtEnvironment,
    courtInfo: courtFormatted?.courtInfo,
    courtCount: courtFormatted?.courtCount,
    titleWithWeekday: titleWithWeekday !== trimmed ? titleWithWeekday : undefined,
    hasAny,
  };
}
