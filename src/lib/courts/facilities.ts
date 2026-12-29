import type { CourtConfig, FacilityConfig, SessionConfig, SessionPeriod } from "./types";

const pad2 = (n: number) => String(n).padStart(2, "0");
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export interface KstNow {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number;
  dateStr: string;
}

export interface YmdParts {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number;
}

export function getKstNow(nowMs = Date.now()): KstNow {
  const kst = new Date(nowMs + KST_OFFSET_MS);
  const year = kst.getUTCFullYear();
  const month = kst.getUTCMonth() + 1;
  const day = kst.getUTCDate();
  const hour = kst.getUTCHours();
  const minute = kst.getUTCMinutes();
  const second = kst.getUTCSeconds();
  const dayOfWeek = kst.getUTCDay();
  const dateStr = `${year}-${pad2(month)}-${pad2(day)}`;
  return { year, month, day, hour, minute, second, dayOfWeek, dateStr };
}

export function getKstTodayStr(nowMs = Date.now()): string {
  return getKstNow(nowMs).dateStr;
}

export function getKstTomorrowStr(nowMs = Date.now()): string {
  return addDays(getKstTodayStr(nowMs), 1);
}

export function parseYmdParts(dateStr: string): YmdParts | null {
  if (typeof dateStr !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, dayOfWeek: probe.getUTCDay() };
}

export function formatYmdCompact(dateStr: string): string {
  if (!parseYmdParts(dateStr)) {
    throw new Error(`Invalid date format (expected YYYY-MM-DD): ${dateStr}`);
  }
  return dateStr.replace(/-/g, "");
}

export function addDays(dateStr: string, delta: number): string {
  const parts = parseYmdParts(dateStr);
  if (!parts) {
    throw new Error(`Invalid date format (expected YYYY-MM-DD): ${dateStr}`);
  }
  const d = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day + Number(delta))
  );
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

const ULJU_BASE_URL = "https://crs.uljusiseol.or.kr";
const ULJU_MEM_ID = "B0000203";
const ULJU_ITEM_TYPE = "I";

const ULJU_COURTS: CourtConfig[] = [
  { id: "T0000473", code: "A", name: "테니스 A코트", shortName: "A코트", indoor: true },
  { id: "T0000481", code: "B", name: "테니스 B코트", shortName: "B코트", indoor: true },
  { id: "T0000482", code: "C", name: "테니스 C코트", shortName: "C코트", indoor: true },
  { id: "T0000483", code: "D", name: "테니스 D코트", shortName: "D코트", indoor: true },
];

const ULJU_SESSIONS: SessionConfig[] = [
  { num: 1, label: "1회차 (06:30~08:30)", shortLabel: "06:30~08:30", timeTdIndices: [6, 7], weekendOperating: true, period: "morning" },
  { num: 2, label: "2회차 (08:30~10:30)", shortLabel: "08:30~10:30", timeTdIndices: [8, 9], weekendOperating: true, period: "morning" },
  { num: 3, label: "3회차 (10:30~12:30)", shortLabel: "10:30~12:30", timeTdIndices: [10, 11], weekendOperating: true, period: "morning" },
  { num: 4, label: "4회차 (13:30~15:30)", shortLabel: "13:30~15:30", timeTdIndices: [13, 14], weekendOperating: true, period: "afternoon" },
  { num: 5, label: "5회차 (15:30~17:30)", shortLabel: "15:30~17:30", timeTdIndices: [15, 16], weekendOperating: true, period: "afternoon" },
  { num: 6, label: "6회차 (17:30~19:30)", shortLabel: "17:30~19:30", timeTdIndices: [17, 18], weekendOperating: false, period: "evening" },
  { num: 7, label: "7회차 (19:30~21:30)", shortLabel: "19:30~21:30", timeTdIndices: [19, 20], weekendOperating: false, period: "evening" },
];

const NAMGU_BASE_URL = "https://crs.uncmc.or.kr";
const NAMGU_MEM_ID = "B0000001";
const NAMGU_LIST_URL = `${NAMGU_BASE_URL}/sports_facilities/list.jsp?mem_id=${NAMGU_MEM_ID}`;

const NAMSAN_USE_TIME = "123456789ABC#0234567@06:00~22:00";
const DUWANG_YAEUM_USE_TIME = "456789#0234567@06:00~22:00|123ABC#0234567@07:00~22:00";

const NAMGU_SESSIONS: SessionConfig[] = [
  { num: 1, label: "06:00~07:00 (1시간)", shortLabel: "06~07", timeTdIndices: [6], period: "morning" },
  { num: 2, label: "07:00~08:00 (1시간)", shortLabel: "07~08", timeTdIndices: [7], period: "morning" },
  { num: 3, label: "08:00~10:00 (2시간)", shortLabel: "08~10", timeTdIndices: [8, 9], period: "morning" },
  { num: 4, label: "10:00~12:00 (2시간)", shortLabel: "10~12", timeTdIndices: [10, 11], period: "morning" },
  { num: 5, label: "12:00~14:00 (2시간)", shortLabel: "12~14", timeTdIndices: [12, 13], period: "afternoon" },
  { num: 6, label: "14:00~16:00 (2시간)", shortLabel: "14~16", timeTdIndices: [14, 15], period: "afternoon" },
  { num: 7, label: "16:00~18:00 (2시간)", shortLabel: "16~18", timeTdIndices: [16, 17], period: "afternoon" },
  { num: 8, label: "18:00~20:00 (2시간)", shortLabel: "18~20", timeTdIndices: [18, 19], period: "evening" },
  { num: 9, label: "20:00~22:00 (2시간)", shortLabel: "20~22", timeTdIndices: [20, 21], period: "evening" },
];

const DUWANG_NAMSAN_COURTS: CourtConfig[] = [
  { id: "namsan-1", name: "남산 1코트", shortName: "남산1", itemId: "T0000267", indoor: false, winterStartHour: 6, sUseTime: NAMSAN_USE_TIME, calGroup: "namsan" },
  { id: "namsan-2", name: "남산 2코트", shortName: "남산2", itemId: "T0000268", indoor: false, winterStartHour: 6, sUseTime: NAMSAN_USE_TIME, calGroup: "namsan" },
  { id: "duwang-1", name: "두왕 1코트", shortName: "두왕1", itemId: "T0000274", indoor: false, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "duwang" },
  { id: "duwang-2", name: "두왕 2코트", shortName: "두왕2", itemId: "T0000263", indoor: false, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "duwang" },
  { id: "duwang-3", name: "두왕 3코트", shortName: "두왕3", itemId: "T0000273", indoor: false, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "duwang" },
  { id: "duwang-4", name: "두왕 4코트", shortName: "두왕4", itemId: "T0000275", indoor: false, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "duwang" },
  { id: "duwang-5", name: "두왕 5코트", shortName: "두왕5", itemId: "T0000276", indoor: false, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "duwang" },
];

const YAEUM_COURTS: CourtConfig[] = [
  { id: "yaeum-3", name: "야음 3코트(실내)", shortName: "야음3(실내)", itemId: "T0000271", indoor: true, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "yaeum" },
  { id: "yaeum-4", name: "야음 4코트(실내)", shortName: "야음4(실내)", itemId: "T0000272", indoor: true, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "yaeum" },
  { id: "yaeum-5", name: "야음 5코트(실내)", shortName: "야음5(실내)", itemId: "T0000281", indoor: true, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "yaeum" },
  { id: "yaeum-6", name: "야음 6코트(실내)", shortName: "야음6(실내)", itemId: "T0000282", indoor: true, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "yaeum" },
  { id: "yaeum-1", name: "야음 1코트(실외)", shortName: "야음1(실외)", itemId: "T0000269", indoor: false, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "yaeum" },
  { id: "yaeum-2", name: "야음 2코트(실외)", shortName: "야음2(실외)", itemId: "T0000270", indoor: false, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "yaeum" },
  { id: "yaeum-7", name: "야음 7코트(실외)", shortName: "야음7(실외)", itemId: "T0000283", indoor: false, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "yaeum" },
  { id: "yaeum-8", name: "야음 8코트(실외)", shortName: "야음8(실외)", itemId: "T0000284", indoor: false, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "yaeum" },
  { id: "yaeum-9", name: "야음 9코트(실외)", shortName: "야음9(실외)", itemId: "T0000286", indoor: false, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "yaeum" },
  { id: "yaeum-10", name: "야음 10코트(실외)", shortName: "야음10(실외)", itemId: "T0000285", indoor: false, winterStartHour: 7, sUseTime: DUWANG_YAEUM_USE_TIME, calGroup: "yaeum" },
];

const MUNSU_COURTS: CourtConfig[] = [
  { id: "munsu-1", name: "문수 1번 코트", shortName: "1번", placeCd: "3", indoor: false },
  ...Array.from({ length: 21 }, (_, idx) => {
    const courtNum = idx + 2;
    const placeCd = String(idx + 5); // 2번=5 .. 22번=25 (4 is skipped)
    return {
      id: `munsu-${courtNum}`,
      name: `문수 ${courtNum}번 코트`,
      shortName: `${courtNum}번`,
      placeCd,
      indoor: false,
    };
  }),
];

const MUNSU_SESSIONS: SessionConfig[] = Array.from({ length: 11 }, (_, idx) => {
  const startHour = 9 + idx; // 09:00 .. 19:00 start -> 3-hour block
  const endHour = startHour + 3;
  const period: SessionPeriod =
    startHour < 12 ? "morning" : startHour < 17 ? "afternoon" : "evening";
  return {
    num: idx + 1,
    label: `${pad2(startHour)}:00~${pad2(endHour)}:00 (3시간)`,
    shortLabel: `${pad2(startHour)}~${pad2(endHour)}`,
    hourTitles: [0, 1, 2].map(
      (offset) => `${pad2(startHour + offset)}:00~${pad2(startHour + offset + 1)}:00`
    ),
    period,
  };
});

export const FACILITIES: FacilityConfig[] = [
  {
    id: "ulju-indoor",
    name: "울주실내테니스장",
    shortName: "울주실내",
    group: "울주군시설관리공단",
    engine: "ulju-crs",
    baseUrl: ULJU_BASE_URL,
    memId: ULJU_MEM_ID,
    itemType: ULJU_ITEM_TYPE,
    listUrl: `${ULJU_BASE_URL}/sports_facilities/list?ITEM_TYPE=${ULJU_ITEM_TYPE}&mem_id=${ULJU_MEM_ID}`,
    openTime: "06:00",
    bookingWindowText: "매일 06:00 오픈 · 월요일 휴관 · 주말 17:30 마감",
    hasIndoorFilter: false,
    lat: 35.566,
    lng: 129.124,
    courts: ULJU_COURTS,
    sessions: ULJU_SESSIONS,
  },
  {
    id: "namgu-duwang-namsan",
    name: "두왕·남산테니스장",
    shortName: "두왕·남산",
    group: "울산남구도시관리공단",
    engine: "namgu-crs",
    baseUrl: NAMGU_BASE_URL,
    memId: NAMGU_MEM_ID,
    listUrl: NAMGU_LIST_URL,
    openTime: "09:00",
    bookingWindowText: "09:00~17:00 신청 가능 · 월요일 휴관",
    hasIndoorFilter: false,
    lat: 35.512,
    lng: 129.322,
    courts: DUWANG_NAMSAN_COURTS,
    sessions: NAMGU_SESSIONS,
  },
  {
    id: "namgu-yaeum",
    name: "야음테니스장",
    shortName: "야음",
    group: "울산남구도시관리공단",
    engine: "namgu-crs",
    baseUrl: NAMGU_BASE_URL,
    memId: NAMGU_MEM_ID,
    listUrl: NAMGU_LIST_URL,
    openTime: "09:00",
    bookingWindowText: "09:00~17:00 신청 가능 · 실내 3~6코트 · 월요일 휴관",
    hasIndoorFilter: true,
    lat: 35.524,
    lng: 129.332,
    courts: YAEUM_COURTS,
    sessions: NAMGU_SESSIONS,
  },
  {
    id: "uic-munsu",
    name: "문수테니스장",
    shortName: "문수",
    group: "울산시설공단",
    engine: "uic-fmcs",
    baseUrl: "https://ims.uic.or.kr",
    listUrl: "https://ims.uic.or.kr/fmcs/21",
    center: "UIMC_MS03",
    part: "06",
    facilitiesType: "C",
    rentType: "1001",
    openTime: "09:00",
    bookingWindowText: "09:00~22:00 중 연속 3시간 단위 예약 · 22개 코트",
    hasIndoorFilter: false,
    lat: 35.535,
    lng: 129.259,
    courts: MUNSU_COURTS,
    sessions: MUNSU_SESSIONS,
  },
];

export const FACILITY_BY_ID: Record<string, FacilityConfig> = Object.fromEntries(
  FACILITIES.map((f) => [f.id, f])
);

export function buildFacilityViewUrl(
  facilityId: string,
  courtOrId?: CourtConfig | string,
  targetDate = getKstTomorrowStr()
): string {
  const facility = FACILITY_BY_ID[facilityId];
  if (!facility) {
    throw new Error(`Unknown facilityId: ${facilityId}`);
  }
  const court =
    typeof courtOrId === "string"
      ? facility.courts.find((c) => c.id === courtOrId) || facility.courts[0]
      : courtOrId || facility.courts[0];

  if (facility.engine === "ulju-crs") {
    const params = new URLSearchParams({
      ITEM_TYPE: facility.itemType ?? "",
      selItemKind: "",
      mem_id: facility.memId ?? "",
      item_id: court.id,
    });
    return `${facility.baseUrl}/sports_facilities/facility_view?${params.toString()}`;
  }

  if (facility.engine === "namgu-crs") {
    return `${facility.baseUrl}/sports_facilities/facility_view_r2.jsp?mem_id=${facility.memId ?? ""}&item_id=${court.itemId ?? ""}`;
  }

  if (facility.engine === "uic-fmcs") {
    const compact = formatYmdCompact(targetDate);
    const params = new URLSearchParams({
      facilities_type: facility.facilitiesType ?? "",
      base_date: compact,
      rent_type: facility.rentType ?? "",
      center: facility.center ?? "",
      part: facility.part ?? "",
      place: court.placeCd ?? "",
    });
    return `${facility.listUrl}?${params.toString()}`;
  }

  return facility.listUrl;
}
