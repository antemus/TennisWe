export type FacilityEngine = "ulju-crs" | "namgu-crs" | "uic-fmcs";

export type SessionPeriod = "morning" | "afternoon" | "evening";

export type DayStatus = "available" | "closed" | "holiday" | "error";

export interface CourtConfig {
  id: string;
  name: string;
  shortName: string;
  indoor: boolean;
  code?: string;
  itemId?: string;
  winterStartHour?: number;
  sUseTime?: string;
  calGroup?: string;
  placeCd?: string;
}

export interface SessionConfig {
  num: number;
  label: string;
  shortLabel: string;
  period: SessionPeriod;
  timeTdIndices?: number[];
  weekendOperating?: boolean;
  hourTitles?: string[];
}

export interface FacilityConfig {
  id: string;
  name: string;
  shortName: string;
  group: string;
  engine: FacilityEngine;
  baseUrl: string;
  listUrl: string;
  memId?: string;
  itemType?: string;
  center?: string;
  part?: string;
  facilitiesType?: string;
  rentType?: string;
  openTime: string;
  bookingWindowText: string;
  hasIndoorFilter: boolean;
  lat?: number;
  lng?: number;
  courts: CourtConfig[];
  sessions: SessionConfig[];
}

export interface MunsuDayMeta {
  stateCd: string;
  stateNm: string;
  closeMsg: string;
}

export interface MunsuHourlySlot {
  title: string;
  startTime: string;
  endTime: string;
  useYn: string;
  available: boolean;
  rentAmt: number;
}

export interface CourtAvailabilityResult {
  courtId: string;
  name: string;
  shortName: string;
  indoor: boolean;
  dateSelectable: boolean;
  dayStatus: DayStatus;
  closeMsg?: string;
  sessions: Record<number, boolean>;
  hourlySlots?: MunsuHourlySlot[];
  bookingUrl: string;
}

export interface FacilitySummary {
  totalCourts: number;
  availableCourtCount: number;
  availableSlotCount: number;
}

export interface FacilityAvailabilityResult {
  facilityId: string;
  facilityName: string;
  shortName: string;
  date: string;
  dateSelectable: boolean;
  dayStatus: DayStatus;
  closeMsg?: string;
  fetchedAt: string;
  summary: FacilitySummary;
  courts: CourtAvailabilityResult[];
  error: string | null;
}

export interface AllFacilitiesAvailabilityResult {
  date: string;
  fetchedAt: string;
  facilities: Record<string, FacilityAvailabilityResult>;
}

export interface FacilityCalendarResult {
  facilityId: string;
  courtId: string;
  courtName: string;
  year: number;
  month: number;
  days: Record<string, Exclude<DayStatus, "error">>;
  dayMeta?: Record<string, MunsuDayMeta>;
  fetchedAt: string;
}

export interface CourtsMetaResponse {
  facilities: FacilityConfig[];
  kstToday: string;
  kstTomorrow: string;
}
