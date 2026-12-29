import {
  FACILITIES,
  FACILITY_BY_ID,
  addDays,
  getKstNow,
  parseYmdParts,
} from "@/lib/courts/facilities";
import type { FacilityAvailabilityResult } from "@/lib/courts/types";
import type { CourtAlertPeriod, CourtAlertSubscription } from "@/types/domain";

export const MAX_COURT_ALERT_RULES = 5;
export const MAX_WATCHED_PAIRS_PER_RUN = 60;
export const COURT_ALERT_LOOKAHEAD_OPTIONS = [3, 7, 14] as const;

export const COURT_ALERT_PERIOD_OPTIONS: {
  key: CourtAlertPeriod;
  label: string;
}[] = [
  { key: "morning", label: "오전" },
  { key: "afternoon", label: "오후" },
  { key: "evening", label: "저녁" },
];

export const KOREAN_COURT_WEEKDAYS = [
  { value: 0, label: "일" },
  { value: 1, label: "월" },
  { value: 2, label: "화" },
  { value: 3, label: "수" },
  { value: 4, label: "목" },
  { value: 5, label: "금" },
  { value: 6, label: "토" },
] as const;

export interface CourtAlertRuleInput {
  label: string;
  isActive: boolean;
  facilityIds: string[];
  indoorOnly: boolean;
  targetDates: string[];
  daysOfWeek: number[];
  lookaheadDays: number;
  periods: CourtAlertPeriod[];
}

export interface NewlyOpenedCourtSlot {
  facilityId: string;
  facilityShortName: string;
  targetDate: string;
  dayOfWeek: number;
  courtId: string;
  courtShortName: string;
  indoor: boolean;
  sessionNum: number;
  sessionShortLabel: string;
  period: CourtAlertPeriod;
}

export interface CourtAlertNotificationDraft {
  user_id: string;
  title: string;
  body: string;
  url: string;
  payload: Record<string, unknown>;
  dedupe_key: string;
}

export function makeCourtSnapshotKey(
  facilityId: string,
  targetDate: string,
  courtId: string,
  sessionNum: number
): string {
  return `${facilityId}|${targetDate}|${courtId}|${sessionNum}`;
}

export function makeCourtBaselineKey(
  facilityId: string,
  targetDate: string
): string {
  return `${facilityId}|${targetDate}`;
}

export function validateCourtAlertInput(
  input: CourtAlertRuleInput
): { ok: true } | { ok: false; error: string } {
  for (const fid of input.facilityIds) {
    if (!FACILITY_BY_ID[fid]) {
      return { ok: false, error: `알 수 없는 테니스장이 포함되어 있습니다: ${fid}` };
    }
  }
  if (!Array.isArray(input.periods) || input.periods.length === 0) {
    return { ok: false, error: "감시할 시간대(오전/오후/저녁)를 최소 1개 선택해 주세요." };
  }
  const hasDates = input.targetDates.length > 0;
  if (hasDates) {
    for (const d of input.targetDates) {
      if (!parseYmdParts(d)) {
        return { ok: false, error: `올바른 날짜 형식(YYYY-MM-DD)이 아닙니다: ${d}` };
      }
    }
  } else if (!Array.isArray(input.daysOfWeek) || input.daysOfWeek.length === 0) {
    return { ok: false, error: "특정 날짜 또는 반복 요일을 최소 1개 선택해 주세요." };
  }
  if (
    !Number.isFinite(input.lookaheadDays) ||
    input.lookaheadDays < 1 ||
    input.lookaheadDays > 14
  ) {
    return { ok: false, error: "감시 기간은 1일~14일 사이로 설정해 주세요." };
  }
  return { ok: true };
}

/**
 * Quiet overnight cron window: 00:15 ~ 05:44 KST.
 * Resumes before Ulju opens at 06:00 KST.
 */
export function isQuietCourtAlertCronWindowKst(nowMs = Date.now()): boolean {
  const kst = getKstNow(nowMs);
  const mins = kst.hour * 60 + kst.minute;
  return mins >= 15 && mins < 5 * 60 + 45;
}

export function expandWatchedFacilityDates(
  rules: CourtAlertSubscription[],
  kstTodayStr: string,
  maxPairs = MAX_WATCHED_PAIRS_PER_RUN
): Array<{ facilityId: string; targetDate: string }> {
  const maxDateStr = addDays(kstTodayStr, 14);
  const seen = new Set<string>();
  const pairs: Array<{ facilityId: string; targetDate: string }> = [];

  for (const rule of rules) {
    if (!rule.isActive) continue;
    const facilityIds =
      rule.facilityIds.length > 0
        ? rule.facilityIds.filter((fid) => Boolean(FACILITY_BY_ID[fid]))
        : FACILITIES.map((f) => f.id);

    const targetDates: string[] = [];
    if (rule.targetDates.length > 0) {
      for (const d of rule.targetDates) {
        if (parseYmdParts(d) && d >= kstTodayStr && d <= maxDateStr) {
          targetDates.push(d);
        }
      }
    } else {
      const days = Math.max(1, Math.min(14, Math.floor(rule.lookaheadDays || 7)));
      for (let i = 0; i < days; i += 1) {
        const d = addDays(kstTodayStr, i);
        const parts = parseYmdParts(d);
        if (!parts) continue;
        if (rule.daysOfWeek.length === 0 || rule.daysOfWeek.includes(parts.dayOfWeek)) {
          targetDates.push(d);
        }
      }
    }

    for (const facilityId of facilityIds) {
      for (const targetDate of targetDates) {
        const key = makeCourtBaselineKey(facilityId, targetDate);
        if (!seen.has(key)) {
          seen.add(key);
          pairs.push({ facilityId, targetDate });
        }
      }
    }
  }

  // Prioritize nearest dates first
  pairs.sort((a, b) =>
    a.targetDate === b.targetDate
      ? a.facilityId.localeCompare(b.facilityId)
      : a.targetDate.localeCompare(b.targetDate)
  );
  return pairs.slice(0, maxPairs);
}

function getSessionEndMinutes(shortLabel: string): number | null {
  // Formats: "06:30~08:30", "08~10", "18~20"
  const match = /~(\d{2})(?::(\d{2}))?/.exec(shortLabel);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2] ?? "0");
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

export function diffNewlyOpenedSlots(
  previousMap: Map<string, boolean>,
  availability: FacilityAvailabilityResult,
  hasExistingBaseline: boolean,
  nowMs = Date.now()
): NewlyOpenedCourtSlot[] {
  if (!hasExistingBaseline || availability.error) return [];
  const facility = FACILITY_BY_ID[availability.facilityId];
  if (!facility) return [];

  const parts = parseYmdParts(availability.date);
  if (!parts) return [];

  const kstNow = getKstNow(nowMs);
  const nowMinutes = kstNow.hour * 60 + kstNow.minute;
  const isToday = availability.date === kstNow.dateStr;

  const sessionByNum = new Map(facility.sessions.map((s) => [s.num, s]));
  const opened: NewlyOpenedCourtSlot[] = [];

  for (const court of availability.courts) {
    for (const [numStr, isAvailable] of Object.entries(court.sessions)) {
      if (!isAvailable) continue;
      const sessionNum = Number(numStr);
      const sessionCfg = sessionByNum.get(sessionNum);
      if (!sessionCfg) continue;

      if (isToday) {
        const endMin = getSessionEndMinutes(sessionCfg.shortLabel);
        if (endMin != null && endMin <= nowMinutes) continue;
      }

      const key = makeCourtSnapshotKey(
        availability.facilityId,
        availability.date,
        court.courtId,
        sessionNum
      );
      if (previousMap.get(key) === false) {
        opened.push({
          facilityId: availability.facilityId,
          facilityShortName: facility.shortName,
          targetDate: availability.date,
          dayOfWeek: parts.dayOfWeek,
          courtId: court.courtId,
          courtShortName: court.shortName,
          indoor: court.indoor,
          sessionNum,
          sessionShortLabel: sessionCfg.shortLabel,
          period: sessionCfg.period,
        });
      }
    }
  }

  return opened;
}

export function matchesCourtAlertRule(
  rule: CourtAlertSubscription,
  slot: NewlyOpenedCourtSlot,
  kstTodayStr: string
): boolean {
  if (!rule.isActive) return false;
  if (rule.facilityIds.length > 0 && !rule.facilityIds.includes(slot.facilityId)) {
    return false;
  }
  if (rule.indoorOnly && !slot.indoor) {
    return false;
  }
  if (rule.periods.length > 0 && !rule.periods.includes(slot.period)) {
    return false;
  }
  if (rule.targetDates.length > 0) {
    return rule.targetDates.includes(slot.targetDate);
  }
  const maxDate = addDays(
    kstTodayStr,
    Math.max(0, Math.min(14, Math.floor(rule.lookaheadDays || 7)) - 1)
  );
  if (slot.targetDate < kstTodayStr || slot.targetDate > maxDate) {
    return false;
  }
  if (rule.daysOfWeek.length > 0 && !rule.daysOfWeek.includes(slot.dayOfWeek)) {
    return false;
  }
  return true;
}

function formatDateShortKo(dateStr: string): string {
  const parts = parseYmdParts(dateStr);
  if (!parts) return dateStr;
  const wd = KOREAN_COURT_WEEKDAYS[parts.dayOfWeek]?.label ?? "";
  return `${parts.month}/${parts.day}(${wd})`;
}

export function buildGroupedCourtAlertDrafts(
  rules: CourtAlertSubscription[],
  openedSlots: NewlyOpenedCourtSlot[],
  kstTodayStr: string,
  nowMs = Date.now()
): CourtAlertNotificationDraft[] {
  const kstNow = getKstNow(nowMs);
  const hourBucket = `${kstNow.dateStr}T${String(kstNow.hour).padStart(2, "0")}`;

  // Group matched unique slots by userId|facilityId|targetDate
  const groups = new Map<
    string,
    {
      userId: string;
      facilityId: string;
      facilityShortName: string;
      targetDate: string;
      slots: NewlyOpenedCourtSlot[];
      seenSlots: Set<string>;
    }
  >();

  for (const slot of openedSlots) {
    const slotKey = makeCourtSnapshotKey(
      slot.facilityId,
      slot.targetDate,
      slot.courtId,
      slot.sessionNum
    );
    for (const rule of rules) {
      if (!matchesCourtAlertRule(rule, slot, kstTodayStr)) continue;
      const groupKey = `${rule.userId}|${slot.facilityId}|${slot.targetDate}`;
      let group = groups.get(groupKey);
      if (!group) {
        group = {
          userId: rule.userId,
          facilityId: slot.facilityId,
          facilityShortName: slot.facilityShortName,
          targetDate: slot.targetDate,
          slots: [],
          seenSlots: new Set(),
        };
        groups.set(groupKey, group);
      }
      if (!group.seenSlots.has(slotKey)) {
        group.seenSlots.add(slotKey);
        group.slots.push(slot);
      }
    }
  }

  const drafts: CourtAlertNotificationDraft[] = [];
  for (const g of groups.values()) {
    if (g.slots.length === 0) continue;
    const sorted = [...g.slots].sort((a, b) =>
      a.sessionNum === b.sessionNum
        ? a.courtShortName.localeCompare(b.courtShortName)
        : a.sessionNum - b.sessionNum
    );
    const first = sorted[0];
    const extraCount = sorted.length - 1;
    const indoorTag = first.indoor ? "(실내)" : "";
    const title = `코트 빈자리 · ${g.facilityShortName}`;
    const body = `${formatDateShortKo(g.targetDate)} ${first.courtShortName}${indoorTag} ${first.sessionShortLabel}${extraCount > 0 ? ` 외 ${extraCount}건` : ""} 빈자리가 열렸습니다.`;
    const url = `/courts?facility=${encodeURIComponent(g.facilityId)}&date=${encodeURIComponent(g.targetDate)}`;

    drafts.push({
      user_id: g.userId,
      title,
      body,
      url,
      payload: {
        facility_id: g.facilityId,
        target_date: g.targetDate,
        slot_count: sorted.length,
      },
      dedupe_key: `court_slot:${g.userId}:${g.facilityId}:${g.targetDate}:${hourBucket}`,
    });
  }

  return drafts;
}

export function formatCourtAlertSummary(rule: CourtAlertSubscription): string {
  const facilityLabel =
    rule.facilityIds.length === 0
      ? "전체 테니스장"
      : rule.facilityIds
          .map((id) => FACILITY_BY_ID[id]?.shortName ?? id)
          .join("·");
  const indoorLabel = rule.indoorOnly ? " · 실내만" : "";
  const dateLabel =
    rule.targetDates.length > 0
      ? rule.targetDates.map(formatDateShortKo).join(", ")
      : rule.daysOfWeek.length === 7
        ? `매일 (${rule.lookaheadDays}일)`
        : `${rule.daysOfWeek
            .map((d) => KOREAN_COURT_WEEKDAYS[d]?.label ?? "")
            .filter(Boolean)
            .join("·")} (${rule.lookaheadDays}일)`;
  const periodLabel =
    rule.periods.length === 3
      ? "전 시간대"
      : rule.periods
          .map(
            (p) =>
              COURT_ALERT_PERIOD_OPTIONS.find((opt) => opt.key === p)?.label ?? p
          )
          .join("·");
  return `${facilityLabel}${indoorLabel} · ${dateLabel} · ${periodLabel}`;
}
