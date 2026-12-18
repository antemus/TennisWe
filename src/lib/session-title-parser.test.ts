import { describe, expect, it } from "vitest";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import {
  buildKakaoDirectionsUrl,
  buildKakaoMapUrl,
  buildNaverMapUrl,
  extractRecentClubLocations,
} from "@/lib/map-utils";
import {
  insertWeekdayIntoSessionTitle,
  parseSessionTitle,
} from "@/lib/session-title-parser";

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

  it("parses minute-level times in 630, 6.30, 6:30 formats without misparsing dates or years", () => {
    const compactRange = parseSessionTitle("12/20 수 문수15 630-830", { now: refNow });
    expect(compactRange.dateStr).toBe("2026-12-20");
    expect(compactRange.startTime).toBe("06:30");
    expect(compactRange.endTime).toBe("08:30");
    expect(compactRange.location).toBe("문수테니스장");
    expect(compactRange.courtInfo).toBe("15번 코트");

    const dotRange = parseSessionTitle("문수15 6.30-8.30", { now: refNow });
    expect(dotRange.dateStr).toBeUndefined();
    expect(dotRange.startTime).toBe("06:30");
    expect(dotRange.endTime).toBe("08:30");
    expect(dotRange.location).toBe("문수테니스장");

    const colonSingle = parseSessionTitle("12/20 수 문수15 6:30", { now: refNow });
    expect(colonSingle.dateStr).toBe("2026-12-20");
    expect(colonSingle.startTime).toBe("06:30");
    expect(colonSingle.endTime).toBeUndefined();

    const compactSingle = parseSessionTitle("12/20 수 문수15 630", { now: refNow });
    expect(compactSingle.dateStr).toBe("2026-12-20");
    expect(compactSingle.startTime).toBe("06:30");
    expect(compactSingle.endTime).toBeUndefined();

    const dotSingle = parseSessionTitle("12/20 수 문수15 6.30", { now: refNow });
    expect(dotSingle.dateStr).toBe("2026-12-20");
    expect(dotSingle.startTime).toBe("06:30");
    expect(dotSingle.endTime).toBeUndefined();

    const pmCompact = parseSessionTitle("오후 630-830 잠원 1,2번", { now: refNow });
    expect(pmCompact.startTime).toBe("18:30");
    expect(pmCompact.endTime).toBe("20:30");
    expect(pmCompact.courtCount).toBe(2);

    // Date with dot + later range keeps June 30 date intact (rolls over to next year relative to Dec 2026)
    const june30 = parseSessionTitle("6.30 문수15 19-21", { now: refNow });
    expect(june30.dateStr).toBe("2027-06-30");
    expect(june30.startTime).toBe("19:00");
    expect(june30.endTime).toBe("21:00");

    // Calendar year "2026" is not misread as 20:26
    const withYear = parseSessionTitle("2026 문수15", { now: refNow });
    expect(withYear.startTime).toBeUndefined();
    expect(withYear.location).toBe("문수테니스장");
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

  it("recognizes alphabet courts, indoor/outdoor tags, and inserts weekday next to recognized dates", () => {
    // Alphabet courts
    const singleAlpha = parseSessionTitle("12/20 문수 A코트 19-21", { now: refNow });
    expect(singleAlpha.dateStr).toBe("2026-12-20");
    expect(singleAlpha.weekday).toBe("일");
    expect(singleAlpha.location).toBe("문수테니스장");
    expect(singleAlpha.courtInfo).toBe("A코트");
    expect(singleAlpha.courtCount).toBe(1);
    expect(singleAlpha.titleWithWeekday).toBe("12/20 (일) 문수 A코트 19-21");

    const multiAlpha = parseSessionTitle("12/20 문수 A,B코트 19-21", { now: refNow });
    expect(multiAlpha.courtInfo).toBe("A·B코트");
    expect(multiAlpha.courtCount).toBe(2);

    const rangeAlpha = parseSessionTitle("12/20 잠원 A~C코트 10-12", { now: refNow });
    expect(rangeAlpha.courtInfo).toBe("A·B·C코트");
    expect(rangeAlpha.courtCount).toBe(3);

    const gluedAlpha = parseSessionTitle("12/20 문수B코트 19-21", { now: refNow });
    expect(gluedAlpha.location).toBe("문수테니스장");
    expect(gluedAlpha.courtInfo).toBe("B코트");

    // Indoor / Outdoor with alphabet or numeric courts
    const indoorAlpha = parseSessionTitle("12/20 문수 실내 A코트 19-21", {
      now: refNow,
    });
    expect(indoorAlpha.courtEnvironment).toBe("실내");
    expect(indoorAlpha.courtInfo).toBe("실내 A코트");
    expect(indoorAlpha.courtCount).toBe(1);
    expect(indoorAlpha.location).toBe("문수테니스장");

    const indoorGlued = parseSessionTitle("12/20 문수 실내A 19-21", {
      now: refNow,
    });
    expect(indoorGlued.courtEnvironment).toBe("실내");
    expect(indoorGlued.courtInfo).toBe("실내 A코트");
    expect(indoorGlued.location).toBe("문수테니스장");

    const outdoorNum = parseSessionTitle("12/20 문수 실외 3·4번 19-21", {
      now: refNow,
    });
    expect(outdoorNum.courtEnvironment).toBe("실외");
    expect(outdoorNum.courtInfo).toBe("실외 3·4번 코트");
    expect(outdoorNum.courtCount).toBe(2);

    const indoorOnly = parseSessionTitle("12/20 문수 실내 19-21", { now: refNow });
    expect(indoorOnly.courtEnvironment).toBe("실내");
    expect(indoorOnly.courtInfo).toBe("실내 코트");
    expect(indoorOnly.courtCount).toBeUndefined();

    // Weekday insertion helper behavior
    expect(
      insertWeekdayIntoSessionTitle("12/20 문수", {
        now: refNow,
        requireTrailingWhitespace: true,
      })
    ).toBe("12/20 (일) 문수");
    expect(
      insertWeekdayIntoSessionTitle("12/20", {
        now: refNow,
        requireTrailingWhitespace: true,
      })
    ).toBe("12/20");
    expect(
      insertWeekdayIntoSessionTitle("12/20", {
        now: refNow,
        requireTrailingWhitespace: false,
      })
    ).toBe("12/20 (일)");
    // Does not duplicate when weekday already exists
    expect(
      insertWeekdayIntoSessionTitle("12/20 (일) 문수", { now: refNow })
    ).toBe("12/20 (일) 문수");
    expect(
      insertWeekdayIntoSessionTitle("12/20 수 문수", { now: refNow })
    ).toBe("12/20 수 문수");
  });
});
