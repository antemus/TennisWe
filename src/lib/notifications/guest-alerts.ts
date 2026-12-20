import type {
  GuestAlertSubscription,
  GuestAlertTimeSlot,
  GuestRecruitSessionItem,
} from "@/types/domain";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const EARTH_RADIUS_KM = 6371.0;

export const MAX_GUEST_ALERT_RULES = 5;
export const GUEST_ALERT_RADIUS_OPTIONS = [3, 5, 10, 15, 20] as const;
export const KOREAN_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export const GUEST_ALERT_TIME_SLOTS: {
  key: GuestAlertTimeSlot;
  label: string;
  rangeLabel: string;
}[] = [
  { key: "am", label: "오전", rangeLabel: "~12시" },
  { key: "pm", label: "오후", rangeLabel: "12~18시" },
  { key: "eve", label: "저녁", rangeLabel: "18시~" },
];

export interface GuestAlertRuleInput {
  label?: string;
  region: string;
  courtKeyword: string;
  centerName: string;
  centerAddress: string;
  centerLat: number | null;
  centerLng: number | null;
  radiusKm: number;
  daysOfWeek: number[];
  timeSlots: GuestAlertTimeSlot[];
  matchMyNtrp: boolean;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const clamped = Math.min(1, Math.max(0, a));
  return EARTH_RADIUS_KM * 2 * Math.asin(Math.sqrt(clamped));
}

export function extractKstDowAndSlot(startsAt: string): {
  dow: number;
  slot: GuestAlertTimeSlot;
} | null {
  const ms = Date.parse(startsAt);
  if (!Number.isFinite(ms)) return null;
  const kst = new Date(ms + KST_OFFSET_MS);
  const dow = kst.getUTCDay();
  const hour = kst.getUTCHours();
  const slot: GuestAlertTimeSlot =
    hour < 12 ? "am" : hour < 18 ? "pm" : "eve";
  return { dow, slot };
}

export function matchesGuestAlertRule(
  rule: Pick<
    GuestAlertSubscription,
    | "region"
    | "courtKeyword"
    | "centerLat"
    | "centerLng"
    | "radiusKm"
    | "daysOfWeek"
    | "timeSlots"
    | "matchMyNtrp"
  >,
  session: Pick<
    GuestRecruitSessionItem,
    | "clubRegion"
    | "location"
    | "locationAddress"
    | "locationLat"
    | "locationLng"
    | "startsAt"
    | "minNtrp"
    | "maxNtrp"
  >,
  userNtrp: number | null
): { matched: boolean; distanceKm: number | null } {
  const kstInfo = extractKstDowAndSlot(session.startsAt);
  if (!kstInfo) return { matched: false, distanceKm: null };

  // Day of week filter (empty matches all)
  if (rule.daysOfWeek.length > 0 && !rule.daysOfWeek.includes(kstInfo.dow)) {
    return { matched: false, distanceKm: null };
  }

  // Time slot filter (empty matches all)
  if (rule.timeSlots.length > 0 && !rule.timeSlots.includes(kstInfo.slot)) {
    return { matched: false, distanceKm: null };
  }

  // Optional NTRP range matching
  if (rule.matchMyNtrp && userNtrp != null && Number.isFinite(userNtrp)) {
    if (session.minNtrp != null && userNtrp < session.minNtrp) {
      return { matched: false, distanceKm: null };
    }
    if (session.maxNtrp != null && userNtrp > session.maxNtrp) {
      return { matched: false, distanceKm: null };
    }
  }

  const ruleRegion = rule.region.trim().toLowerCase();
  const ruleKeyword = rule.courtKeyword.trim().toLowerCase();
  const sessionRegion = (session.clubRegion ?? "").trim().toLowerCase();
  const sessionLocation = (session.location ?? "").trim().toLowerCase();
  const sessionAddress = (session.locationAddress ?? "").trim().toLowerCase();

  const matchesRegion =
    !ruleRegion ||
    sessionRegion === ruleRegion ||
    sessionAddress.includes(ruleRegion);
  const matchesKeyword =
    !ruleKeyword ||
    sessionLocation.includes(ruleKeyword) ||
    sessionAddress.includes(ruleKeyword);

  const hasCenter = rule.centerLat != null && rule.centerLng != null;
  const hasSessionCoords =
    session.locationLat != null && session.locationLng != null;

  if (hasCenter) {
    if (hasSessionCoords) {
      const dist = haversineKm(
        rule.centerLat as number,
        rule.centerLng as number,
        session.locationLat as number,
        session.locationLng as number
      );
      if (dist <= rule.radiusKm) {
        return { matched: true, distanceKm: Math.round(dist * 10) / 10 };
      }
      return { matched: false, distanceKm: null };
    }

    // Fallback when the session has no coordinates
    const hasRegionOrKeyword = Boolean(ruleRegion || ruleKeyword);
    if (!hasRegionOrKeyword) {
      return { matched: false, distanceKm: null };
    }
    const fallbackHit =
      (Boolean(ruleRegion) && matchesRegion) ||
      (Boolean(ruleKeyword) && matchesKeyword);
    return { matched: fallbackHit, distanceKm: null };
  }

  if (!ruleRegion && !ruleKeyword) {
    return { matched: false, distanceKm: null };
  }

  return {
    matched: matchesRegion && matchesKeyword,
    distanceKm: null,
  };
}

export function formatDaysLabel(daysOfWeek: number[]): string {
  const unique = Array.from(new Set(daysOfWeek))
    .filter((d) => d >= 0 && d <= 6)
    .sort((a, b) => a - b);
  if (unique.length === 0 || unique.length === 7) return "매일";
  const key = unique.join(",");
  if (key === "1,2,3,4,5") return "평일";
  if (key === "0,6") return "주말";
  return unique.map((d) => KOREAN_WEEKDAYS[d]).join("·");
}

export function formatTimeSlotsLabel(timeSlots: GuestAlertTimeSlot[]): string {
  const unique = new Set(timeSlots);
  if (unique.size === 0 || unique.size === 3) return "전 시간대";
  return GUEST_ALERT_TIME_SLOTS.filter((s) => unique.has(s.key))
    .map((s) => s.label)
    .join("·");
}

export function formatGuestAlertLocationLabel(
  rule: Pick<
    GuestAlertSubscription,
    "region" | "courtKeyword" | "centerName" | "centerLat" | "centerLng" | "radiusKm"
  >
): string {
  if (rule.centerLat != null && rule.centerLng != null) {
    const base = rule.centerName.trim() || "지정 위치";
    return `${base} 반경 ${rule.radiusKm}km`;
  }
  const parts: string[] = [];
  if (rule.region.trim()) parts.push(rule.region.trim());
  if (rule.courtKeyword.trim()) parts.push(`"${rule.courtKeyword.trim()}"`);
  return parts.join(" · ") || "조건 미지정";
}

export function formatGuestAlertSummary(
  rule: Pick<
    GuestAlertSubscription,
    | "region"
    | "courtKeyword"
    | "centerName"
    | "centerLat"
    | "centerLng"
    | "radiusKm"
    | "daysOfWeek"
    | "timeSlots"
    | "matchMyNtrp"
  >
): string {
  const parts = [
    formatGuestAlertLocationLabel(rule),
    formatDaysLabel(rule.daysOfWeek),
    formatTimeSlotsLabel(rule.timeSlots),
  ];
  if (rule.matchMyNtrp) {
    parts.push("내 NTRP");
  }
  return parts.join(" · ");
}

export function validateGuestAlertInput(input: GuestAlertRuleInput): string | null {
  const hasCenter = input.centerLat != null && input.centerLng != null;
  const hasRegion = Boolean(input.region.trim());
  const hasKeyword = Boolean(input.courtKeyword.trim());

  if (!hasCenter && !hasRegion && !hasKeyword) {
    return "지도 위치 반경, 지역, 테니스장 키워드 중 하나 이상을 입력해 주세요.";
  }

  if (hasCenter && (input.radiusKm < 1 || input.radiusKm > 50)) {
    return "반경은 1km에서 50km 사이로 설정해 주세요.";
  }

  if (input.daysOfWeek.length === 0) {
    return "요일을 1개 이상 선택해 주세요.";
  }

  if (input.timeSlots.length === 0) {
    return "시간대를 1개 이상 선택해 주세요.";
  }

  return null;
}
