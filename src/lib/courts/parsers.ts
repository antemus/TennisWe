import { parseYmdParts } from "./facilities";
import type {
  CourtConfig,
  DayStatus,
  MunsuDayMeta,
  MunsuHourlySlot,
  SessionConfig,
  SessionPeriod,
} from "./types";

const pad2 = (n: number) => String(n).padStart(2, "0");

export function parseHhhlist(hhhlist: unknown): Set<number> {
  const unavailable = new Set<number>();
  if (typeof hhhlist !== "string" || !hhhlist.trim()) {
    return unavailable;
  }
  for (const part of hhhlist.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const num = Number(trimmed);
    if (Number.isInteger(num)) {
      unavailable.add(num);
    }
  }
  return unavailable;
}

export function extractCrsHhhlist(json: unknown, courtName = "코트"): string {
  const payload = (Array.isArray(json) ? json[0] : json) as
    | { chk_result?: unknown; msg?: unknown; hhhlist?: unknown }
    | null
    | undefined;
  const status = String(payload?.chk_result ?? "").trim();
  if (status !== "OK" && status !== "NODATA") {
    const errMsg =
      typeof payload?.msg === "string" && payload.msg.trim()
        ? payload.msg
        : `${courtName} 시간 조회 실패`;
    throw new Error(errMsg);
  }
  return typeof payload?.hhhlist === "string" ? payload.hhhlist : "";
}

export function isSessionAvailableFromHhhlist(
  hhhlist: string,
  timeTdIndices?: number[]
): boolean {
  if (!Array.isArray(timeTdIndices) || timeTdIndices.length === 0) {
    return false;
  }
  const blocked = parseHhhlist(hhhlist);
  return timeTdIndices.every((idx) => !blocked.has(idx));
}

export function computeUljuSessions(
  hhhlist: string,
  dateStr: string,
  sessions?: SessionConfig[]
): Record<number, boolean> {
  const parts = parseYmdParts(dateStr);
  const isWeekend = parts ? parts.dayOfWeek === 0 || parts.dayOfWeek === 6 : false;
  const result: Record<number, boolean> = {};
  for (const s of sessions ?? []) {
    if (isWeekend && s.weekendOperating === false) {
      result[s.num] = false;
    } else {
      result[s.num] = isSessionAvailableFromHhhlist(hhhlist, s.timeTdIndices);
    }
  }
  return result;
}

export function computeNamguSessions(
  hhhlist: string,
  dateStr: string,
  court: Pick<CourtConfig, "winterStartHour"> | undefined,
  sessions?: SessionConfig[]
): Record<number, boolean> {
  const parts = parseYmdParts(dateStr);
  const month = parts ? parts.month : 0;
  const isWinter = month > 0 && (month <= 3 || month >= 10);
  const blockHour6 = Boolean(court?.winterStartHour === 7 && isWinter);
  const result: Record<number, boolean> = {};
  for (const s of sessions ?? []) {
    if (
      blockHour6 &&
      Array.isArray(s.timeTdIndices) &&
      s.timeTdIndices.includes(6)
    ) {
      result[s.num] = false;
    } else {
      result[s.num] = isSessionAvailableFromHhhlist(hhhlist, s.timeTdIndices);
    }
  }
  return result;
}

export function parseCrsCalendarHtml(
  html: unknown,
  fallbackYear: number,
  fallbackMonth: number
): {
  year: number;
  month: number;
  days: Record<string, Exclude<DayStatus, "error">>;
} {
  const raw = String(html ?? "");
  let year = Number(fallbackYear);
  let month = Number(fallbackMonth);

  const monthHeaderMatch =
    /<div[^>]*class=["'][^"']*currunt_month[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(
      raw
    );
  if (monthHeaderMatch) {
    const headerText = monthHeaderMatch[1].replace(/<[^>]+>/g, "").trim();
    const ym = /(\d{4})\s*[.\-년/]\s*(\d{1,2})/.exec(headerText);
    if (ym) {
      year = Number(ym[1]);
      month = Number(ym[2]);
    }
  }

  const days: Record<string, Exclude<DayStatus, "error">> = {};
  const tdRegex = /<td\b([^>]*)>([\s\S]*?)<\/td>/gi;
  let match: RegExpExecArray | null;
  while ((match = tdRegex.exec(raw)) !== null) {
    const attrs = match[1] || "";
    const inner = match[2] || "";
    const isRevNo = /\brev_no\b/i.test(attrs);
    const selMatch = /id=["']selRsvDate_(\d{4})(\d{2})(\d{2})["']/i.exec(inner);

    if (selMatch && !isRevNo) {
      const dateStr = `${selMatch[1]}-${selMatch[2]}-${selMatch[3]}`;
      days[dateStr] = "available";
      continue;
    }

    const plainText = inner
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .trim();
    if (/^\d{1,2}$/.test(plainText)) {
      const dayNum = Number(plainText);
      if (
        dayNum >= 1 &&
        dayNum <= 31 &&
        Number.isInteger(year) &&
        Number.isInteger(month) &&
        month >= 1 &&
        month <= 12
      ) {
        const dateStr = `${year}-${pad2(month)}-${pad2(dayNum)}`;
        if (days[dateStr] === "available") continue;
        const dow = new Date(Date.UTC(year, month - 1, dayNum)).getUTCDay();
        days[dateStr] = dow === 1 ? "holiday" : "closed";
      }
    }
  }

  return { year, month, days };
}

const DAY_STATUS_PRIORITY: Record<Exclude<DayStatus, "error">, number> = {
  holiday: 1,
  closed: 2,
  available: 3,
};

export function mergeCalendarDays(
  daysList: Array<Record<string, Exclude<DayStatus, "error">>>
): Record<string, Exclude<DayStatus, "error">> {
  const merged: Record<string, Exclude<DayStatus, "error">> = {};
  for (const days of daysList) {
    for (const [dateStr, status] of Object.entries(days)) {
      const current = merged[dateStr];
      if (!current || DAY_STATUS_PRIORITY[status] > DAY_STATUS_PRIORITY[current]) {
        merged[dateStr] = status;
      }
    }
  }
  return merged;
}

export function parseMunsuMonthList(
  items: unknown,
  targetYear: number,
  targetMonth: number
): {
  year: number;
  month: number;
  days: Record<string, Exclude<DayStatus, "error">>;
  dayMeta: Record<string, MunsuDayMeta>;
} {
  const year = Number(targetYear);
  const month = Number(targetMonth);
  const prefix = `${year}-${pad2(month)}-`;
  const days: Record<string, Exclude<DayStatus, "error">> = {};
  const dayMeta: Record<string, MunsuDayMeta> = {};

  const list = Array.isArray(items) ? items : [];
  for (const rawItem of list) {
    const item = rawItem as {
      date?: unknown;
      state_cd?: unknown;
      state_nm?: unknown;
      close_msg?: unknown;
    } | null;
    const dateStr = String(item?.date ?? "").trim();
    if (!dateStr.startsWith(prefix)) continue;

    const stateCd = String(item?.state_cd ?? "");
    const stateNm = String(item?.state_nm ?? "");
    const closeMsg = item?.close_msg ? String(item.close_msg).trim() : "";

    if (stateCd === "30" || stateNm === "공휴일") {
      days[dateStr] = "holiday";
    } else if (stateCd === "10") {
      days[dateStr] = "available";
    } else {
      days[dateStr] = "closed";
    }

    dayMeta[dateStr] = { stateCd, stateNm, closeMsg };
  }

  return { year, month, days, dayMeta };
}

export function parseMunsuTimeSlots(
  items: unknown,
  sessions?: SessionConfig[],
  isDateRegistable = true
): {
  dateSelectable: boolean;
  sessions: Record<number, boolean>;
  hourlySlots: MunsuHourlySlot[];
} {
  const list = Array.isArray(items) ? items : [];
  const hourlySlots: MunsuHourlySlot[] = [];
  for (const rawItem of list) {
    const x = rawItem as {
      start_time?: unknown;
      end_time?: unknown;
      use_yn?: unknown;
      detail?: unknown;
      rent_amt?: unknown;
    } | null;
    const startTime = String(x?.start_time ?? "").trim();
    const endTime = String(x?.end_time ?? "").trim();
    if (!startTime || !endTime) continue;

    const useYn = String(x?.use_yn ?? "").trim();
    const detail = String(x?.detail ?? "").trim();
    hourlySlots.push({
      title: `${startTime}~${endTime}`,
      startTime,
      endTime,
      useYn,
      available: isDateRegistable && useYn === "N" && !detail,
      rentAmt: Number(x?.rent_amt ?? 0),
    });
  }

  const availableTitles = new Set(
    hourlySlots.filter((slot) => slot.available).map((slot) => slot.title)
  );

  const sessionsMap: Record<number, boolean> = {};
  for (const s of sessions ?? []) {
    sessionsMap[s.num] =
      isDateRegistable && Array.isArray(s.hourTitles) && s.hourTitles.length > 0
        ? s.hourTitles.every((t) => availableTitles.has(t))
        : false;
  }

  const dateSelectable =
    isDateRegistable &&
    hourlySlots.length > 0 &&
    (hourlySlots.some((s) => s.available) ||
      hourlySlots.some((s) => s.useYn !== "E"));

  return { dateSelectable, sessions: sessionsMap, hourlySlots };
}

export const MUNSU_HOURS = [
  9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
] as const;

export function getMunsuHoursForPeriod(period: "all" | SessionPeriod): number[] {
  if (period === "morning") return [9, 10, 11];
  if (period === "afternoon") return [12, 13, 14, 15, 16];
  if (period === "evening") return [17, 18, 19, 20, 21];
  return [...MUNSU_HOURS];
}

export interface MunsuAvailableSpan {
  startHour: number;
  endHour: number;
  hours: number;
  bookable: boolean;
  label: string;
  fullLabel: string;
}

export function getMunsuAvailableSpans(
  hourlySlots?: MunsuHourlySlot[]
): MunsuAvailableSpan[] {
  const availableTitles = new Set(
    (hourlySlots ?? [])
      .filter((slot) => slot.available)
      .map((slot) => slot.title)
  );
  const availHours = MUNSU_HOURS.filter((h) =>
    availableTitles.has(`${pad2(h)}:00~${pad2(h + 1)}:00`)
  );
  const spans: MunsuAvailableSpan[] = [];
  let idx = 0;
  while (idx < availHours.length) {
    const startHour = availHours[idx];
    let endHour = startHour + 1;
    while (idx + 1 < availHours.length && availHours[idx + 1] === endHour) {
      idx += 1;
      endHour += 1;
    }
    const hours = endHour - startHour;
    spans.push({
      startHour,
      endHour,
      hours,
      bookable: hours >= 3,
      label: `${pad2(startHour)}~${pad2(endHour)}`,
      fullLabel: `${pad2(startHour)}:00~${pad2(endHour)}:00 (${hours}시간)`,
    });
    idx += 1;
  }
  return spans;
}

export type MunsuTimelineCell =
  | {
      kind: "empty";
      hour: number;
      colSpan: 1;
    }
  | {
      kind: "available";
      startHour: number;
      endHour: number;
      colSpan: number;
      bookable: boolean;
      fullSpanStartHour: number;
      fullSpanEndHour: number;
      fullSpanHours: number;
      label: string;
    };

export function buildMunsuTimelineCells(
  hourlySlots: MunsuHourlySlot[] | undefined,
  visibleHours: number[]
): MunsuTimelineCell[] {
  const fullSpans = getMunsuAvailableSpans(hourlySlots);
  const spanByHour = new Map<number, MunsuAvailableSpan>();
  for (const span of fullSpans) {
    for (let h = span.startHour; h < span.endHour; h += 1) {
      spanByHour.set(h, span);
    }
  }

  const cells: MunsuTimelineCell[] = [];
  let idx = 0;
  while (idx < visibleHours.length) {
    const h = visibleHours[idx];
    const span = spanByHour.get(h);
    if (!span) {
      cells.push({ kind: "empty", hour: h, colSpan: 1 });
      idx += 1;
      continue;
    }
    const startHour = h;
    let endHour = h + 1;
    while (
      idx + 1 < visibleHours.length &&
      visibleHours[idx + 1] === endHour &&
      spanByHour.get(visibleHours[idx + 1]) === span
    ) {
      idx += 1;
      endHour += 1;
    }
    cells.push({
      kind: "available",
      startHour,
      endHour,
      colSpan: endHour - startHour,
      bookable: span.bookable,
      fullSpanStartHour: span.startHour,
      fullSpanEndHour: span.endHour,
      fullSpanHours: span.hours,
      label: `${pad2(startHour)}~${pad2(endHour)}`,
    });
    idx += 1;
  }
  return cells;
}
