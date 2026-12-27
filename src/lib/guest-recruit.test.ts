import { describe, expect, it } from "vitest";
import {
  extractCourtEnvironmentTag,
  formatGuestNtrpRange,
  getGuestDayOfWeekKst,
  matchesGuestSessionFilters,
} from "@/lib/guest-recruit";
import type { GuestRecruitSessionItem } from "@/types/domain";

function makeSession(
  overrides: Partial<GuestRecruitSessionItem> = {}
): GuestRecruitSessionItem {
  return {
    id: 1,
    clubId: 1,
    clubSlug: "test-club",
    clubName: "테스트 클럽",
    clubRegion: "서울",
    clubIsPublic: true,
    type: "flash",
    title: "주말 야간 번개",
    startsAt: "2026-12-26T20:00:00+09:00", // Saturday in KST
    endsAt: "2026-12-26T22:00:00+09:00",
    location: "올림픽공원",
    courtInfo: "A코트 (실내)",
    courtCount: 1,
    capacity: 8,
    guestSlots: 2,
    minNtrp: 2.5,
    maxNtrp: 3.5,
    feeType: "fixed",
    memberFee: 10000,
    guestFee: 15000,
    notice: "",
    confirmedCount: 4,
    ...overrides,
  };
}

describe("guest-recruit helpers", () => {
  it("computes KST day of week accurately near UTC midnight", () => {
    // 2026-12-25T16:00:00Z is 2026-12-26 01:00 KST (Saturday = 6)
    expect(getGuestDayOfWeekKst("2026-12-25T16:00:00Z")).toBe(6);
    // 2026-12-28T10:00:00+09:00 is Monday = 1
    expect(getGuestDayOfWeekKst("2026-12-28T10:00:00+09:00")).toBe(1);
  });

  it("formats NTRP ranges cleanly", () => {
    expect(formatGuestNtrpRange(null, null)).toBe("NTRP 무관");
    expect(formatGuestNtrpRange(2.5, 3.5)).toBe("NTRP 2.5~3.5");
    expect(formatGuestNtrpRange(3.0, null)).toBe("NTRP 3.0+");
    expect(formatGuestNtrpRange(null, 2.5)).toBe("NTRP ~2.5");
  });

  it("extracts indoor/outdoor tag from courtInfo or title", () => {
    expect(extractCourtEnvironmentTag("A코트 (실내)", "주말 번개")).toBe("실내");
    expect(extractCourtEnvironmentTag("1번 코트", "실외 야간 모임")).toBe("실외");
    expect(extractCourtEnvironmentTag("1번 코트", "주말 번개")).toBeNull();
  });

  it("filters sessions by region, query, day, NTRP band overlap, and fee", () => {
    const satIndoor = makeSession();
    const monFree = makeSession({
      id: 2,
      clubRegion: "울산",
      title: "평일 초보 모임",
      startsAt: "2026-12-28T19:00:00+09:00", // Monday
      endsAt: "2026-12-28T21:00:00+09:00",
      courtInfo: "2번 (실외)",
      minNtrp: null,
      maxNtrp: 2.0,
      feeType: "free",
      guestFee: 0,
    });
    const splitSession = makeSession({
      id: 3,
      feeType: "split_n",
      guestFee: 0,
      minNtrp: 4.0,
      maxNtrp: 5.0,
    });

    const base = { region: "all", query: "", day: "all", ntrp: "all", fee: "all" } as const;

    // Day
    expect(matchesGuestSessionFilters(satIndoor, { ...base, day: "weekend" })).toBe(true);
    expect(matchesGuestSessionFilters(satIndoor, { ...base, day: "weekday" })).toBe(false);
    expect(matchesGuestSessionFilters(monFree, { ...base, day: "weekday" })).toBe(true);

    // NTRP overlap
    expect(matchesGuestSessionFilters(satIndoor, { ...base, ntrp: "under_2_5" })).toBe(true);
    expect(matchesGuestSessionFilters(satIndoor, { ...base, ntrp: "2_5_to_3_5" })).toBe(true);
    expect(matchesGuestSessionFilters(satIndoor, { ...base, ntrp: "over_3_5" })).toBe(true);
    expect(matchesGuestSessionFilters(monFree, { ...base, ntrp: "over_3_5" })).toBe(false);
    expect(matchesGuestSessionFilters(splitSession, { ...base, ntrp: "2_5_to_3_5" })).toBe(false);
    expect(matchesGuestSessionFilters(splitSession, { ...base, ntrp: "over_3_5" })).toBe(true);

    // Fee
    expect(matchesGuestSessionFilters(monFree, { ...base, fee: "free" })).toBe(true);
    expect(matchesGuestSessionFilters(satIndoor, { ...base, fee: "free" })).toBe(false);
    expect(matchesGuestSessionFilters(satIndoor, { ...base, fee: "under_15000" })).toBe(true);
    expect(matchesGuestSessionFilters(monFree, { ...base, fee: "under_15000" })).toBe(true);
    expect(matchesGuestSessionFilters(splitSession, { ...base, fee: "under_15000" })).toBe(false);
    expect(matchesGuestSessionFilters(splitSession, { ...base, fee: "split_n" })).toBe(true);

    // Query searches courtInfo too
    expect(matchesGuestSessionFilters(satIndoor, { ...base, query: "실내" })).toBe(true);
    expect(matchesGuestSessionFilters(monFree, { ...base, query: "실내" })).toBe(false);
  });
});
