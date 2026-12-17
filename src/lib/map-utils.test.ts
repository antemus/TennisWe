import { describe, expect, it } from "vitest";
import {
  buildKakaoDirectionsUrl,
  buildKakaoMapUrl,
  buildNaverMapUrl,
  getRegionMapCenter,
  groupSessionsByCoordinate,
} from "./map-utils";

describe("getRegionMapCenter", () => {
  it("returns region center and falls back to Korea default", () => {
    expect(getRegionMapCenter("서울").lat).toBeCloseTo(37.5665, 3);
    expect(getRegionMapCenter("전국/기타").level).toBe(12);
    expect(getRegionMapCenter("모름").lat).toBeCloseTo(36.35, 2);
  });
});

describe("groupSessionsByCoordinate", () => {
  it("groups same-court sessions and separates unmapped ones", () => {
    const { groups, unmapped } = groupSessionsByCoordinate([
      { id: 1, location: "A코트", locationLat: 37.1, locationLng: 127.1 },
      { id: 2, location: "A코트", locationLat: 37.10001, locationLng: 127.10001 },
      { id: 3, location: "B코트", locationLat: 35.2, locationLng: 129.1 },
      { id: 4, location: "C코트", locationLat: null, locationLng: null },
      { id: 5, location: "D코트", locationLat: Number.NaN, locationLng: 127 },
      { id: 6, location: "E코트" },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].sessions.map((s) => s.id)).toEqual([1, 2]);
    expect(unmapped.map((s) => s.id)).toEqual([4, 5, 6]);
  });
});

describe("map url builders", () => {
  it("builds kakao/naver urls", () => {
    expect(buildKakaoMapUrl("문수", 35.5, 129.3)).toContain("35.5,129.3");
    expect(buildKakaoMapUrl("문수", null, null, "https://x.test/a")).toBe(
      "https://x.test/a"
    );
    expect(buildKakaoDirectionsUrl("문수")).toContain("/search/");
    expect(buildNaverMapUrl("문수", "울산")).toContain("map.naver.com");
  });
});
