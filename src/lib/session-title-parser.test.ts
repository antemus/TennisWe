import { describe, expect, it } from "vitest";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import {
  buildKakaoDirectionsUrl,
  buildKakaoMapUrl,
  buildNaverMapUrl,
  extractRecentClubLocations,
} from "@/lib/map-utils";
import { parseSessionTitle } from "@/lib/session-title-parser";

describe("session-title-parser & map-utils", () => {
  const refNow = new Date("2026-12-16T12:00:00+09:00");

  it("parses compact Korean session title with date, weekday, glued venue+court, and time range", () => {
    const parsed = parseSessionTitle("12/20 수 문수15 19-21", { now: refNow });
    expect(parsed.hasAny).toBe(true);
    expect(parsed.dateStr).toBe("2026-12-20");
    expect(parsed.startTime).toBe("19:00");
    expect(parsed.endTime).toBe("21:00");
    expect(parsed.location).toBe("문수테니스장");
    expect(parsed.courtInfo).toBe("15번 코트");
    expect(parsed.courtCount).toBe(1);
  });

  it("matches saved club recent locations and copies saved map coordinates", () => {
    const parsed = parseSessionTitle("12/20 수 문수15 19-21", {
      now: refNow,
      recentLocations: [
        {
          location: "울산문수테니스장",
          locationAddress: "울산 남구 문수로 44",
          locationLat: 35.5352,
          locationLng: 129.2611,
          locationMapUrl: "https://place.map.kakao.com/123",
          courtInfo: "15번 코트",
        },
      ],
    });
    expect(parsed.matchedRecentLocation).toBe(true);
    expect(parsed.location).toBe("울산문수테니스장");
    expect(parsed.locationAddress).toBe("울산 남구 문수로 44");
    expect(parsed.locationLat).toBe(35.5352);
    expect(parsed.locationLng).toBe(129.2611);
    expect(parsed.courtInfo).toBe("15번 코트");
  });

  it("handles multi-court specs, Korean month/day dates, PM hint, and year rollover", () => {
    const multi = parseSessionTitle("12/22 화 잠원3,4번 19:30~22:00", {
      now: refNow,
    });
    expect(multi.dateStr).toBe("2026-12-22");
    expect(multi.startTime).toBe("19:30");
    expect(multi.endTime).toBe("22:00");
    expect(multi.location).toBe("잠원테니스장");
    expect(multi.courtInfo).toBe("3·4번 코트");
    expect(multi.courtCount).toBe(2);

    const janRollover = parseSessionTitle("1월 5일 올림픽 3·4·5코트 오후 7-9", {
      now: refNow,
    });
    expect(janRollover.dateStr).toBe("2027-01-05");
    expect(janRollover.startTime).toBe("19:00");
    expect(janRollover.endTime).toBe("21:00");
    expect(janRollover.location).toBe("올림픽테니스장");
    expect(janRollover.courtInfo).toBe("3·4·5번 코트");
    expect(janRollover.courtCount).toBe(3);
  });

  it("extracts deduplicated recent club locations and builds Kakao/Naver map links", () => {
    const snapshot = getDemoClubSnapshot("gangnam-rally");
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;

    const recent = extractRecentClubLocations(snapshot.sessions);
    expect(recent.length).toBeGreaterThanOrEqual(3);
    expect(recent[0].location).toBe("올림픽공원 테니스장");
    expect(recent[0].locationLat).toBe(37.5159);

    expect(buildKakaoDirectionsUrl("문수테니스장", 35.5352, 129.2611)).toContain(
      "https://map.kakao.com/link/to/"
    );
    expect(buildKakaoMapUrl("문수테니스장", null, null, null)).toContain(
      "https://map.kakao.com/link/search/"
    );
    expect(buildNaverMapUrl("문수테니스장", "울산 남구 문수로 44")).toContain(
      "https://map.naver.com/p/search/"
    );
  });
});
