import { describe, expect, it } from "vitest";
import {
  formatGuestAlertSummary,
  haversineKm,
  matchesGuestAlertRule,
  validateGuestAlertInput,
} from "./guest-alerts";

const BASE_SESSION = {
  clubRegion: "서울 강남/서초",
  location: "올림픽공원 테니스장",
  locationAddress: "서울 송파구 올림픽로 424",
  locationLat: 37.5194,
  locationLng: 127.1252,
  // 2026-12-26 (Sat) 10:00 KST (01:00 UTC)
  startsAt: "2026-12-26T01:00:00.000Z",
  minNtrp: 2.5,
  maxNtrp: 3.5,
};

describe("guest alerts logic", () => {
  it("computes accurate Haversine distance in km", () => {
    // Gangnam Station (37.4979, 127.0276) -> Olympic Park Tennis (37.5194, 127.1252) ~ 8.9km
    const dist = haversineKm(37.4979, 127.0276, 37.5194, 127.1252);
    expect(dist).toBeGreaterThan(8);
    expect(dist).toBeLessThan(10);
    expect(haversineKm(37.5, 127.0, 37.5, 127.0)).toBe(0);
  });

  it("matches sessions within radius and rejects sessions outside radius", () => {
    const rule = {
      region: "",
      courtKeyword: "",
      centerLat: 37.5145,
      centerLng: 127.1059, // Jamsil (~1.8km away)
      radiusKm: 3,
      daysOfWeek: [0, 6],
      timeSlots: ["am" as const],
      matchMyNtrp: true,
    };

    const hit = matchesGuestAlertRule(rule, BASE_SESSION, 3.0);
    expect(hit.matched).toBe(true);
    expect(hit.distanceKm).not.toBeNull();
    expect(hit.distanceKm!).toBeLessThan(3);

    const outOfRange = matchesGuestAlertRule(
      { ...rule, radiusKm: 1 },
      BASE_SESSION,
      3.0
    );
    expect(outOfRange.matched).toBe(false);
  });

  it("falls back to region/keyword when session has no coordinates", () => {
    const noCoordSession = {
      ...BASE_SESSION,
      locationLat: null,
      locationLng: null,
    };

    const ruleWithFallback = {
      region: "서울 강남/서초",
      courtKeyword: "양재",
      centerLat: 37.5,
      centerLng: 127.0,
      radiusKm: 5,
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      timeSlots: ["am" as const, "pm" as const, "eve" as const],
      matchMyNtrp: false,
    };
    expect(matchesGuestAlertRule(ruleWithFallback, noCoordSession, null).matched).toBe(
      true
    );

    const ruleNoFallback = {
      ...ruleWithFallback,
      region: "",
      courtKeyword: "",
    };
    expect(matchesGuestAlertRule(ruleNoFallback, noCoordSession, null).matched).toBe(
      false
    );
  });

  it("requires both region and keyword in area mode", () => {
    const rule = {
      region: "서울 강남/서초",
      courtKeyword: "올림픽",
      centerLat: null,
      centerLng: null,
      radiusKm: 5,
      daysOfWeek: [6],
      timeSlots: ["am" as const],
      matchMyNtrp: false,
    };
    expect(matchesGuestAlertRule(rule, BASE_SESSION, null).matched).toBe(true);
    expect(
      matchesGuestAlertRule({ ...rule, courtKeyword: "양재" }, BASE_SESSION, null)
        .matched
    ).toBe(false);
  });

  it("filters by KST weekday, time slot, and NTRP range", () => {
    const baseRule = {
      region: "서울 강남/서초",
      courtKeyword: "",
      centerLat: null,
      centerLng: null,
      radiusKm: 5,
      daysOfWeek: [0, 6],
      timeSlots: ["am" as const],
      matchMyNtrp: true,
    };

    // Wrong weekday (weekdays only)
    expect(
      matchesGuestAlertRule(
        { ...baseRule, daysOfWeek: [1, 2, 3, 4, 5] },
        BASE_SESSION,
        3.0
      ).matched
    ).toBe(false);

    // Wrong time slot (evening only)
    expect(
      matchesGuestAlertRule({ ...baseRule, timeSlots: ["eve"] }, BASE_SESSION, 3.0)
        .matched
    ).toBe(false);

    // Out of NTRP range
    expect(matchesGuestAlertRule(baseRule, BASE_SESSION, 4.0).matched).toBe(false);
    // Unknown user NTRP skips NTRP exclusion
    expect(matchesGuestAlertRule(baseRule, BASE_SESSION, null).matched).toBe(true);
  });

  it("validates alert input and formats concise Korean summary", () => {
    expect(
      validateGuestAlertInput({
        region: "",
        courtKeyword: "",
        centerName: "",
        centerAddress: "",
        centerLat: null,
        centerLng: null,
        radiusKm: 5,
        daysOfWeek: [0, 6],
        timeSlots: ["am"],
        matchMyNtrp: false,
      })
    ).toBeTruthy();

    expect(
      validateGuestAlertInput({
        region: "서울 송파",
        courtKeyword: "",
        centerName: "",
        centerAddress: "",
        centerLat: null,
        centerLng: null,
        radiusKm: 5,
        daysOfWeek: [],
        timeSlots: ["am"],
        matchMyNtrp: false,
      })
    ).toBeTruthy();

    expect(
      formatGuestAlertSummary({
        region: "",
        courtKeyword: "",
        centerName: "잠실 종합운동장",
        centerLat: 37.515,
        centerLng: 127.073,
        radiusKm: 5,
        daysOfWeek: [1, 2, 3, 4, 5],
        timeSlots: ["eve"],
        matchMyNtrp: true,
      })
    ).toBe("잠실 종합운동장 반경 5km · 평일 · 저녁 · 내 NTRP");
  });
});
