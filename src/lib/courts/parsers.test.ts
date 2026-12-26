import { describe, expect, it } from "vitest";
import {
  FACILITY_BY_ID,
  addDays,
  buildFacilityViewUrl,
  formatYmdCompact,
  parseYmdParts,
} from "@/lib/courts/facilities";
import {
  computeNamguSessions,
  computeUljuSessions,
  extractCrsHhhlist,
  mergeCalendarDays,
  parseCrsCalendarHtml,
  parseHhhlist,
  parseMunsuMonthList,
  parseMunsuTimeSlots,
} from "@/lib/courts/parsers";

describe("courts/facilities", () => {
  it("validates and transforms YYYY-MM-DD dates accurately", () => {
    expect(parseYmdParts("2026-12-26")).toEqual({
      year: 2026,
      month: 12,
      day: 26,
      dayOfWeek: 6,
    });
    expect(parseYmdParts("2026-02-30")).toBeNull();
    expect(parseYmdParts("20261226")).toBeNull();
    expect(formatYmdCompact("2026-12-26")).toBe("20261226");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("builds official booking URLs for Ulju, Namgu, and Munsu", () => {
    expect(buildFacilityViewUrl("ulju-indoor", "T0000473", "2026-12-26")).toBe(
      "https://crs.uljusiseol.or.kr/sports_facilities/facility_view?ITEM_TYPE=I&selItemKind=&mem_id=B0000203&item_id=T0000473"
    );
    expect(
      buildFacilityViewUrl("namgu-yaeum", "yaeum-3", "2026-12-26")
    ).toBe(
      "https://crs.uncmc.or.kr/sports_facilities/facility_view_r2.jsp?mem_id=B0000001&item_id=T0000271"
    );
    expect(buildFacilityViewUrl("uic-munsu", "munsu-2", "2026-12-26")).toBe(
      "https://ims.uic.or.kr/fmcs/21?facilities_type=C&base_date=20261226&rent_type=1001&center=UIMC_MS03&part=06&place=5"
    );
  });
});

describe("courts/parsers", () => {
  it("parses hhhlist and handles OK, NODATA, and error responses", () => {
    expect([...parseHhhlist("6, 7, foo, , 10")]).toEqual([6, 7, 10]);
    expect(extractCrsHhhlist([{ chk_result: "OK", hhhlist: "6,7" }])).toBe("6,7");
    expect(extractCrsHhhlist({ chk_result: "NODATA" })).toBe("");
    expect(() =>
      extractCrsHhhlist({ chk_result: "FAIL", msg: "점검중" })
    ).toThrow("점검중");
  });

  it("computes Ulju weekday vs weekend sessions", () => {
    const sessions = FACILITY_BY_ID["ulju-indoor"].sessions;
    // 2026-12-29 is Tuesday
    const weekday = computeUljuSessions("6,7", "2026-12-29", sessions);
    expect(weekday[1]).toBe(false);
    expect(weekday[2]).toBe(true);
    expect(weekday[6]).toBe(true);
    expect(weekday[7]).toBe(true);

    // 2026-12-26 is Saturday
    const saturday = computeUljuSessions("", "2026-12-26", sessions);
    expect(saturday[5]).toBe(true);
    expect(saturday[6]).toBe(false);
    expect(saturday[7]).toBe(false);

    // 2027-01-03 is Sunday (Ulju B/D live pattern)
    const sunday = computeUljuSessions(
      "08,09,10,11,13,14,15,16,",
      "2027-01-03",
      sessions
    );
    expect(sunday[1]).toBe(true);
    expect(sunday[2]).toBe(false);
    expect(sunday[3]).toBe(false);
    expect(sunday[4]).toBe(false);
    expect(sunday[5]).toBe(false);
    expect(sunday[6]).toBe(false);
    expect(sunday[7]).toBe(false);
  });

  it("merges per-court calendar days with available > closed > holiday priority", () => {
    const merged = mergeCalendarDays([
      { "2027-01-03": "closed", "2027-01-04": "holiday" }, // Court A
      { "2027-01-03": "available", "2027-01-04": "holiday" }, // Court B
      { "2027-01-03": "closed", "2027-01-04": "holiday" }, // Court C
      { "2027-01-03": "available", "2027-01-04": "holiday" }, // Court D
    ]);
    expect(merged["2027-01-03"]).toBe("available");
    expect(merged["2027-01-04"]).toBe("holiday");
  });

  it("computes Namgu winter start hour restriction properly", () => {
    const sessions = FACILITY_BY_ID["namgu-yaeum"].sessions;
    const yaeum3 = FACILITY_BY_ID["namgu-yaeum"].courts[0];
    const namsan1 = FACILITY_BY_ID["namgu-duwang-namsan"].courts[0];

    expect(computeNamguSessions("", "2026-12-26", yaeum3, sessions)[1]).toBe(false);
    expect(computeNamguSessions("", "2026-12-26", yaeum3, sessions)[2]).toBe(true);
    expect(computeNamguSessions("", "2026-06-26", yaeum3, sessions)[1]).toBe(true);
    expect(computeNamguSessions("", "2026-12-26", namsan1, sessions)[1]).toBe(true);
  });

  it("parses CRS calendar HTML with available, rev_no, holiday, and closed cells", () => {
    const html = `
      <div class="currunt_month">2026.12</div>
      <table>
        <tr>
          <td><span id="selRsvDate_20261226">26</span></td>
          <td class="rev_no"><span id="selRsvDate_20261227">27</span></td>
          <td>27</td>
          <td>28</td>
          <td>29</td>
        </tr>
      </table>
    `;
    const parsed = parseCrsCalendarHtml(html, 2026, 11);
    expect(parsed.year).toBe(2026);
    expect(parsed.month).toBe(12);
    expect(parsed.days["2026-12-26"]).toBe("available");
    expect(parsed.days["2026-12-27"]).toBe("closed");
    // 2026-12-28 is Monday -> holiday
    expect(parsed.days["2026-12-28"]).toBe("holiday");
    expect(parsed.days["2026-12-29"]).toBe("closed");
  });

  it("parses Munsu month status list", () => {
    const parsed = parseMunsuMonthList(
      [
        { date: "2026-12-25", state_cd: "10", state_nm: "공휴일", close_msg: "성탄절" },
        { date: "2026-12-26", state_cd: "10", state_nm: "예약가능", close_msg: "" },
        { date: "2026-12-27", state_cd: "30", state_nm: "휴관일", close_msg: "대회" },
        { date: "2026-12-29", state_cd: "20", state_nm: "마감", close_msg: "" },
        { date: "2027-01-01", state_cd: "30", state_nm: "공휴일", close_msg: "신정" },
      ],
      2026,
      12
    );
    expect(parsed.days["2026-12-25"]).toBe("holiday");
    expect(parsed.dayMeta["2026-12-25"].closeMsg).toBe("성탄절");
    expect(parsed.days["2026-12-26"]).toBe("available");
    expect(parsed.days["2026-12-27"]).toBe("holiday");
    expect(parsed.days["2026-12-29"]).toBe("closed");
    expect(parsed.days["2027-01-01"]).toBeUndefined();
  });

  it("parses Munsu hourly slots using real use_yn === N semantics and skips placeholders", () => {
    const sessions = FACILITY_BY_ID["uic-munsu"].sessions;
    const parsed = parseMunsuTimeSlots(
      [
        { start_time: "09:00", end_time: "10:00", use_yn: "N", rent_amt: 15000 },
        { start_time: "10:00", end_time: "11:00", use_yn: "N", rent_amt: 0 },
        { start_time: "11:00", end_time: "12:00", use_yn: "N", rent_amt: 0 },
        {
          start_time: "12:00",
          end_time: "13:00",
          use_yn: "Y",
          detail: "예약자(홍길동)",
          rent_amt: 15000,
        },
        { start_time: "13:00", end_time: "14:00", use_yn: "N", rent_amt: 0 },
      ],
      sessions
    );
    expect(parsed.dateSelectable).toBe(true);
    expect(parsed.sessions[1]).toBe(true); // 09~12 (all N)
    expect(parsed.sessions[2]).toBe(false); // 10~13 (12~13 is Y = booked)
    expect(parsed.hourlySlots).toHaveLength(5);
    expect(parsed.hourlySlots[3].available).toBe(false);
    expect(parsed.hourlySlots[4].available).toBe(true);

    const placeholder = parseMunsuTimeSlots(
      [{ use_yn: "E", rent_amt: 0 }],
      sessions
    );
    expect(placeholder.dateSelectable).toBe(false);
    expect(placeholder.hourlySlots).toHaveLength(0);

    const closed = parseMunsuTimeSlots(
      [{ start_time: "09:00", end_time: "10:00", use_yn: "E", rent_amt: 0 }],
      sessions
    );
    expect(closed.dateSelectable).toBe(false);

    // Date not yet open (state_cd !== "10") must ignore use_yn === "N"
    const notRegistable = parseMunsuTimeSlots(
      [
        { start_time: "09:00", end_time: "10:00", use_yn: "N", rent_amt: 15000 },
        { start_time: "10:00", end_time: "11:00", use_yn: "N", rent_amt: 0 },
        { start_time: "11:00", end_time: "12:00", use_yn: "N", rent_amt: 0 },
      ],
      sessions,
      false
    );
    expect(notRegistable.dateSelectable).toBe(false);
    expect(notRegistable.sessions[1]).toBe(false);
    expect(notRegistable.hourlySlots.every((s) => !s.available)).toBe(true);
  });
});
