import { describe, expect, it } from "vitest";
import type { FacilityAvailabilityResult } from "@/lib/courts/types";
import type { CourtAlertSubscription } from "@/types/domain";
import {
  buildGroupedCourtAlertDrafts,
  diffNewlyOpenedSlots,
  expandWatchedFacilityDates,
  isQuietCourtAlertCronWindowKst,
  makeCourtSnapshotKey,
  matchesCourtAlertRule,
  validateCourtAlertInput,
} from "./alerts";

const baseRule = (
  overrides: Partial<CourtAlertSubscription> = {}
): CourtAlertSubscription => ({
  id: 1,
  userId: "user-1",
  label: "야음 실내 주말",
  isActive: true,
  facilityIds: ["namgu-yaeum"],
  indoorOnly: true,
  targetDates: [],
  daysOfWeek: [0, 6], // Sun, Sat
  lookaheadDays: 7,
  periods: ["afternoon"],
  createdAt: "2026-12-29T00:00:00Z",
  updatedAt: "2026-12-29T00:00:00Z",
  ...overrides,
});

const sampleAvailability: FacilityAvailabilityResult = {
  facilityId: "namgu-yaeum",
  facilityName: "야음테니스장",
  shortName: "야음",
  date: "2027-01-02", // Saturday
  dateSelectable: true,
  dayStatus: "available",
  fetchedAt: "2026-12-29T09:00:00Z",
  summary: { totalCourts: 2, availableCourtCount: 2, availableSlotCount: 3 },
  error: null,
  courts: [
    {
      courtId: "yaeum-3",
      name: "야음 3코트(실내)",
      shortName: "야음3(실내)",
      indoor: true,
      dateSelectable: true,
      dayStatus: "available",
      sessions: { 5: true, 6: true }, // 12~14 (afternoon), 14~16 (afternoon)
      bookingUrl: "https://example.com",
    },
    {
      courtId: "yaeum-1",
      name: "야음 1코트(실외)",
      shortName: "야음1(실외)",
      indoor: false,
      dateSelectable: true,
      dayStatus: "available",
      sessions: { 5: true },
      bookingUrl: "https://example.com",
    },
  ],
};

describe("court alerts engine", () => {
  it("validates court alert rule input", () => {
    expect(
      validateCourtAlertInput({
        label: "",
        isActive: true,
        facilityIds: ["namgu-yaeum"],
        indoorOnly: true,
        targetDates: [],
        daysOfWeek: [0, 6],
        lookaheadDays: 7,
        periods: ["morning"],
      }).ok
    ).toBe(true);

    expect(
      validateCourtAlertInput({
        label: "",
        isActive: true,
        facilityIds: ["unknown-court"],
        indoorOnly: false,
        targetDates: [],
        daysOfWeek: [0],
        lookaheadDays: 7,
        periods: ["morning"],
      }).ok
    ).toBe(false);

    expect(
      validateCourtAlertInput({
        label: "",
        isActive: true,
        facilityIds: [],
        indoorOnly: false,
        targetDates: [],
        daysOfWeek: [],
        lookaheadDays: 7,
        periods: ["morning"],
      }).ok
    ).toBe(false);
  });

  it("detects overnight quiet cron window in KST", () => {
    expect(
      isQuietCourtAlertCronWindowKst(Date.parse("2026-12-30T02:00:00+09:00"))
    ).toBe(true);
    expect(
      isQuietCourtAlertCronWindowKst(Date.parse("2026-12-30T05:50:00+09:00"))
    ).toBe(false);
    expect(
      isQuietCourtAlertCronWindowKst(Date.parse("2026-12-30T00:05:00+09:00"))
    ).toBe(false);
  });

  it("expands deduplicated facility-date pairs sorted nearest first", () => {
    const pairs = expandWatchedFacilityDates(
      [
        baseRule({ daysOfWeek: [6], lookaheadDays: 7 }), // 2027-01-02 Sat
        baseRule({
          id: 2,
          facilityIds: ["namgu-yaeum", "ulju-indoor"],
          targetDates: ["2026-12-30"],
        }),
      ],
      "2026-12-29"
    );
    expect(pairs).toEqual([
      { facilityId: "namgu-yaeum", targetDate: "2026-12-30" },
      { facilityId: "ulju-indoor", targetDate: "2026-12-30" },
      { facilityId: "namgu-yaeum", targetDate: "2027-01-02" },
    ]);
  });

  it("emits zero alerts on initial baseline seed, then detects false -> true transitions", () => {
    const prev = new Map<string, boolean>([
      [makeCourtSnapshotKey("namgu-yaeum", "2027-01-02", "yaeum-3", 5), false],
      [makeCourtSnapshotKey("namgu-yaeum", "2027-01-02", "yaeum-3", 6), true], // already open
      [makeCourtSnapshotKey("namgu-yaeum", "2027-01-02", "yaeum-1", 5), false],
    ]);

    // First run (no baseline): silent
    expect(
      diffNewlyOpenedSlots(
        prev,
        sampleAvailability,
        false,
        Date.parse("2026-12-29T12:00:00+09:00")
      )
    ).toEqual([]);

    // Subsequent run: only yaeum-3 s5 and yaeum-1 s5 transitioned false -> true
    const opened = diffNewlyOpenedSlots(
      prev,
      sampleAvailability,
      true,
      Date.parse("2026-12-29T12:00:00+09:00")
    );
    expect(opened).toHaveLength(2);
    expect(opened.map((s) => `${s.courtId}:${s.sessionNum}`).sort()).toEqual([
      "yaeum-1:5",
      "yaeum-3:5",
    ]);
  });

  it("matches rules (indoorOnly, periods, days) and groups notifications per user/facility/date", () => {
    const prev = new Map<string, boolean>([
      [makeCourtSnapshotKey("namgu-yaeum", "2027-01-02", "yaeum-3", 5), false],
      [makeCourtSnapshotKey("namgu-yaeum", "2027-01-02", "yaeum-3", 6), false],
      [makeCourtSnapshotKey("namgu-yaeum", "2027-01-02", "yaeum-1", 5), false],
    ]);
    const opened = diffNewlyOpenedSlots(
      prev,
      sampleAvailability,
      true,
      Date.parse("2026-12-29T12:00:00+09:00")
    );

    const rule = baseRule({ indoorOnly: true });
    expect(matchesCourtAlertRule(rule, opened[0], "2026-12-29")).toBe(true);
    expect(
      matchesCourtAlertRule(
        rule,
        opened.find((s) => !s.indoor)!,
        "2026-12-29"
      )
    ).toBe(false);

    const drafts = buildGroupedCourtAlertDrafts(
      [rule],
      opened,
      "2026-12-29",
      Date.parse("2026-12-29T14:20:00+09:00")
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].title).toBe("코트 빈자리 · 야음");
    expect(drafts[0].body).toContain("외 1건");
    expect(drafts[0].url).toBe("/courts?facility=namgu-yaeum&date=2027-01-02");
    expect(drafts[0].dedupe_key).toBe(
      "court_slot:user-1:namgu-yaeum:2027-01-02:2026-12-29T14"
    );
  });
});
