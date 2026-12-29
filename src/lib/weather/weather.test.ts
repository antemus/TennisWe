import { describe, expect, it } from "vitest";
import { detectCourtEnvironment } from "./indoor";
import {
  parseKmaPrecipitationMm,
  resolveKmaBaseDateTime,
  summarizeSessionWeather,
  type KmaForecastItem,
} from "./kma-client";
import { latLngToKmaGrid, resolveWeatherCoords } from "./kma-grid";

describe("weather helpers", () => {
  it("converts known Korea coordinates to KMA grid coordinates accurately", () => {
    // Seoul City Hall / Jongno: ~(37.5665, 126.9780) -> nx=60, ny=127
    expect(latLngToKmaGrid(37.5665, 126.978)).toEqual({ nx: 60, ny: 127 });
    // Ulsan Munsu Tennis Court: ~(35.535, 129.259) -> nx=100~102, ny=83~84
    const ulsan = latLngToKmaGrid(35.535, 129.259);
    expect(ulsan.nx).toBeGreaterThanOrEqual(100);
    expect(ulsan.nx).toBeLessThanOrEqual(103);
    expect(ulsan.ny).toBeGreaterThanOrEqual(82);
    expect(ulsan.ny).toBeLessThanOrEqual(85);
  });

  it("resolves KMA baseDate/baseTime with +15 minute safety margin", () => {
    // 02:10 KST -> still use previous day 2300
    expect(
      resolveKmaBaseDateTime(Date.parse("2026-12-30T02:10:00+09:00"))
    ).toEqual({ baseDate: "20261229", baseTime: "2300" });

    // 02:15 KST -> use today 0200
    expect(
      resolveKmaBaseDateTime(Date.parse("2026-12-30T02:15:00+09:00"))
    ).toEqual({ baseDate: "20261230", baseTime: "0200" });

    // 19:30 KST -> use today 1700
    expect(
      resolveKmaBaseDateTime(Date.parse("2026-12-30T19:30:00+09:00"))
    ).toEqual({ baseDate: "20261230", baseTime: "1700" });
  });

  it("parses KMA precipitation strings", () => {
    expect(parseKmaPrecipitationMm("강수없음")).toBe(0);
    expect(parseKmaPrecipitationMm("1mm 미만")).toBe(0.5);
    expect(parseKmaPrecipitationMm("3.5mm")).toBe(3.5);
    expect(parseKmaPrecipitationMm("30.0~50.0mm")).toBe(30);
    expect(parseKmaPrecipitationMm("50.0mm 이상")).toBe(50);
  });

  it("detects indoor vs outdoor courts prioritizing courtInfo", () => {
    expect(
      detectCourtEnvironment({
        location: "야음테니스장",
        courtInfo: "야음 3코트(실내)",
      })
    ).toBe("indoor");
    expect(
      detectCourtEnvironment({
        location: "야음테니스장",
        courtInfo: "야음 1코트(실외)",
      })
    ).toBe("outdoor");
    expect(
      detectCourtEnvironment({ location: "울주실내테니스장", courtInfo: "A코트" })
    ).toBe("indoor");
    expect(
      detectCourtEnvironment({ location: "문수테니스장", courtInfo: "15번" })
    ).toBe("outdoor");
    expect(
      detectCourtEnvironment({ location: "동네공원 코트", courtInfo: "1번" })
    ).toBe("unknown");
  });

  it("summarizes hourly weather slots and triggers rainWarning", () => {
    const mk = (
      fcstTime: string,
      category: string,
      fcstValue: string
    ): KmaForecastItem => ({
      baseDate: "20261230",
      baseTime: "1400",
      fcstDate: "20261230",
      fcstTime,
      category,
      fcstValue,
      nx: 101,
      ny: 84,
    });

    const items: KmaForecastItem[] = [
      mk("1900", "TMP", "8"),
      mk("1900", "POP", "30"),
      mk("1900", "PTY", "0"),
      mk("1900", "SKY", "3"),
      mk("1900", "PCP", "강수없음"),
      mk("1900", "WSD", "3.2"),
      mk("2000", "TMP", "7"),
      mk("2000", "POP", "70"),
      mk("2000", "PTY", "1"),
      mk("2000", "SKY", "4"),
      mk("2000", "PCP", "2.0mm"),
      mk("2000", "WSD", "5.5"),
      mk("2100", "TMP", "6"),
      mk("2100", "POP", "10"),
      mk("2100", "PTY", "0"),
      mk("2100", "SKY", "1"),
      mk("2100", "PCP", "강수없음"),
      mk("2100", "WSD", "1.0"),
    ];

    const summary = summarizeSessionWeather(
      items,
      "2026-12-30T19:00:00+09:00",
      "2026-12-30T21:00:00+09:00",
      "20261230",
      "1400"
    );

    expect(summary).not.toBeNull();
    expect(summary?.slots).toHaveLength(2); // 19:00 and 20:00 (21:00 excluded)
    expect(summary?.minTempC).toBe(7);
    expect(summary?.maxTempC).toBe(8);
    expect(summary?.maxPop).toBe(70);
    expect(summary?.totalPrecipMm).toBe(2);
    expect(summary?.condition).toBe("rain");
    expect(summary?.rainWarning).toBe(true);
    expect(summary?.windWarning).toBe(false);
  });

  it("resolves fallback coordinates from court keywords and club region", () => {
    expect(
      resolveWeatherCoords({ lat: 37.5, lng: 127.0, location: "문수", region: "울산" })
    ).toEqual({ lat: 37.5, lng: 127.0 });
    expect(resolveWeatherCoords({ location: "울주실내테니스장" })).toEqual({
      lat: 35.566,
      lng: 129.124,
    });
    expect(resolveWeatherCoords({ location: "동네코트", region: "서울" })).toEqual({
      lat: 37.5665,
      lng: 126.978,
    });
    expect(resolveWeatherCoords({ location: "미정" })).toBeNull();
  });
});
