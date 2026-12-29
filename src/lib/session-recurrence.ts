import type { CreateSessionInput } from "@/lib/session-engine";
import { extractKstDateTimeParts } from "@/lib/utils";

export const MAX_RECURRING_SESSION_COUNT = 8;

const KOREAN_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getKstTodayDateStr(nowMs = Date.now()): string {
  const kst = new Date(nowMs + KST_OFFSET_MS);
  return `${kst.getUTCFullYear()}-${pad2(kst.getUTCMonth() + 1)}-${pad2(kst.getUTCDate())}`;
}

export function parseYmdUtc(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function addDaysYmd(dateStr: string, deltaDays: number): string {
  const dt = parseYmdUtc(dateStr);
  if (!dt) return dateStr;
  const next = new Date(dt.getTime() + deltaDays * DAY_MS);
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

export function formatShortYmdWithWeekday(dateStr: string): string {
  const dt = parseYmdUtc(dateStr);
  if (!dt) return dateStr;
  const month = dt.getUTCMonth() + 1;
  const day = dt.getUTCDate();
  const weekday = KOREAN_WEEKDAYS[dt.getUTCDay()];
  return `${month}/${pad2(day)}(${weekday})`;
}

/**
 * Shifts the source session date forward by +7 days (preserving weekday).
 * If still in the past relative to KST today, keeps stepping by +7 days until >= today.
 */
export function computeCopiedSessionDateStr(
  originalStartsAt: string,
  nowMs = Date.now()
): string {
  const { date } = extractKstDateTimeParts(originalStartsAt);
  const today = getKstTodayDateStr(nowMs);
  if (!parseYmdUtc(date)) {
    return addDaysYmd(today, 7);
  }
  let candidate = addDaysYmd(date, 7);
  let guard = 0;
  while (candidate < today && guard < 260) {
    candidate = addDaysYmd(candidate, 7);
    guard += 1;
  }
  return candidate;
}

/**
 * Replaces the first Korean date token in a session title with targetDateStr's
 * month/day (and weekday when the original token included a weekday).
 * Supports: `M/D (요일)`, `M/D 요일`, `M.D (요일)`, `M월 D일 (요일)`, `M/D`.
 */
export function rewriteSessionTitleDate(
  title: string,
  targetDateStr: string
): string {
  const dt = parseYmdUtc(targetDateStr);
  if (!dt || !title) return title;

  const newMonth = dt.getUTCMonth() + 1;
  const newDay = dt.getUTCDate();
  const newWeekday = KOREAN_WEEKDAYS[dt.getUTCDay()];

  const replaceMatch = (
    match: string,
    hasWeekday: boolean,
    formatDate: (m: number, d: number) => string,
    weekdayPrefix: string,
    weekdaySuffix: string,
    origMonth: string,
    origDay: string
  ) => {
    const m = Number(origMonth);
    const d = Number(origDay);
    if (m < 1 || m > 12 || d < 1 || d > 31) return match;
    const datePart = formatDate(newMonth, newDay);
    return hasWeekday
      ? `${datePart}${weekdayPrefix}${newWeekday}${weekdaySuffix}`
      : datePart;
  };

  // 1) `12월 20일 (수)` or `12월 20일 수` or `12월 20일`
  const koreanRegex =
    /(\d{1,2})\s*월\s*(\d{1,2})\s*일(\s*\(\s*[일월화수목금토]\s*\)|\s+[일월화수목금토](?![가-힣]))?/;
  if (koreanRegex.test(title)) {
    return title.replace(
      koreanRegex,
      (match, m: string, d: string, wd?: string) => {
        const hasWd = Boolean(wd);
        const isParen = Boolean(wd && wd.includes("("));
        const spaceLead = wd ? (/^\s+/.exec(wd)?.[0] ?? " ") : "";
        return replaceMatch(
          match,
          hasWd,
          (nm, nd) => `${nm}월 ${nd}일`,
          isParen ? `${spaceLead}(` : spaceLead,
          isParen ? ")" : "",
          m,
          d
        );
      }
    );
  }

  // 2) `12/20 (수)`, `12/20 수`, `12/20(수)`, `12.20 (수)`, `12/20`
  const slashDotRegex =
    /(?<![\d/.])(\d{1,2})([/.])(\d{1,2})(?![\d/.])(\s*\(\s*[일월화수목금토]\s*\)|\s+[일월화수목금토](?![가-힣]))?/;
  if (slashDotRegex.test(title)) {
    return title.replace(
      slashDotRegex,
      (match, m: string, sep: string, d: string, wd?: string) => {
        const hasWd = Boolean(wd);
        const isParen = Boolean(wd && wd.includes("("));
        const spaceLead = wd ? (/^\s+/.exec(wd)?.[0] ?? "") : "";
        const padMonth = m.length === 2 && m.startsWith("0");
        const padDay = d.length === 2 && d.startsWith("0");
        return replaceMatch(
          match,
          hasWd,
          (nm, nd) =>
            `${padMonth ? pad2(nm) : nm}${sep}${padDay ? pad2(nd) : nd}`,
          isParen ? `${spaceLead}(` : spaceLead,
          isParen ? ")" : "",
          m,
          d
        );
      }
    );
  }

  return title;
}

export function generateRecurringDates(
  startDateStr: string,
  intervalWeeks: 1 | 2,
  count: number
): string[] {
  if (!parseYmdUtc(startDateStr)) return [];
  const safeCount = Math.max(
    1,
    Math.min(MAX_RECURRING_SESSION_COUNT, Math.floor(count))
  );
  const stepDays = intervalWeeks * 7;
  const dates: string[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    dates.push(addDaysYmd(startDateStr, i * stepDays));
  }
  return dates;
}

export function buildRecurringSessionInputs(
  baseInput: CreateSessionInput,
  selectedDates: string[],
  options?: { rewriteTitleDates?: boolean }
): CreateSessionInput[] {
  const rewrite = options?.rewriteTitleDates !== false;
  const startParts = extractKstDateTimeParts(baseInput.startsAt);
  const baseStartMs = Date.parse(baseInput.startsAt);
  const baseEndMs = Date.parse(baseInput.endsAt);
  const durationMs =
    Number.isFinite(baseStartMs) &&
    Number.isFinite(baseEndMs) &&
    baseEndMs > baseStartMs
      ? baseEndMs - baseStartMs
      : 2 * 60 * 60 * 1000;

  const validDates = selectedDates.filter((d) => Boolean(parseYmdUtc(d)));
  return validDates.map((dateStr) => {
    const startsIsoKst = `${dateStr}T${startParts.time}:00+09:00`;
    const startsMs = Date.parse(startsIsoKst);
    const endsIso = new Date(startsMs + durationMs).toISOString();
    const startsIso = new Date(startsMs).toISOString();

    return {
      ...baseInput,
      title: rewrite
        ? rewriteSessionTitleDate(baseInput.title, dateStr)
        : baseInput.title,
      startsAt: startsIso,
      endsAt: endsIso,
      settlementConfig: baseInput.settlementConfig
        ? { ...baseInput.settlementConfig }
        : baseInput.settlementConfig,
    };
  });
}
