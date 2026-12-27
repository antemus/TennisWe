import { extractKstDateTimeParts } from "@/lib/utils";
import type { GuestRecruitSessionItem } from "@/types/domain";

export type GuestDayFilter = "all" | "weekday" | "weekend";
export type GuestNtrpFilter = "all" | "under_2_5" | "2_5_to_3_5" | "over_3_5";
export type GuestFeeFilter = "all" | "free" | "under_15000" | "split_n";

export interface GuestSessionFilterOptions {
  region: string;
  query: string;
  day: GuestDayFilter;
  ntrp: GuestNtrpFilter;
  fee: GuestFeeFilter;
}

export function getGuestDayOfWeekKst(startsAt: string): number {
  const { date } = extractKstDateTimeParts(startsAt);
  const [y, m, d] = date.split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return new Date(startsAt).getDay();
  }
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function formatGuestNtrpRange(
  minNtrp: number | null,
  maxNtrp: number | null
): string {
  if (minNtrp == null && maxNtrp == null) return "NTRP 무관";
  if (minNtrp != null && maxNtrp != null) {
    return `NTRP ${minNtrp.toFixed(1)}~${maxNtrp.toFixed(1)}`;
  }
  if (minNtrp != null) {
    return `NTRP ${minNtrp.toFixed(1)}+`;
  }
  return `NTRP ~${maxNtrp!.toFixed(1)}`;
}

export function extractCourtEnvironmentTag(
  courtInfo: string,
  title: string
): "실내" | "실외" | null {
  const text = `${courtInfo} ${title}`;
  if (text.includes("실내")) return "실내";
  if (text.includes("실외")) return "실외";
  return null;
}

const NTRP_BANDS: Record<Exclude<GuestNtrpFilter, "all">, [number, number]> = {
  under_2_5: [1.0, 2.5],
  "2_5_to_3_5": [2.5, 3.5],
  over_3_5: [3.5, 7.0],
};

export function matchesGuestSessionFilters(
  item: GuestRecruitSessionItem,
  filters: GuestSessionFilterOptions
): boolean {
  if (filters.region !== "all" && item.clubRegion !== filters.region) {
    return false;
  }

  const trimmedQuery = filters.query.trim().toLowerCase();
  if (trimmedQuery) {
    const hay = `${item.clubName} ${item.clubRegion} ${item.title} ${item.location} ${item.courtInfo}`.toLowerCase();
    if (!hay.includes(trimmedQuery)) return false;
  }

  if (filters.day !== "all") {
    const dow = getGuestDayOfWeekKst(item.startsAt);
    const isWeekend = dow === 0 || dow === 6;
    if (filters.day === "weekend" && !isWeekend) return false;
    if (filters.day === "weekday" && isWeekend) return false;
  }

  if (filters.ntrp !== "all") {
    const [bandMin, bandMax] = NTRP_BANDS[filters.ntrp];
    const min = item.minNtrp ?? 1.0;
    const max = item.maxNtrp ?? 7.0;
    if (!(min <= bandMax && max >= bandMin)) return false;
  }

  if (filters.fee !== "all") {
    if (filters.fee === "free" && item.feeType !== "free") return false;
    if (filters.fee === "split_n" && item.feeType !== "split_n") return false;
    if (filters.fee === "under_15000") {
      const ok =
        item.feeType === "free" ||
        (item.feeType === "fixed" && item.guestFee <= 15000);
      if (!ok) return false;
    }
  }

  return true;
}
