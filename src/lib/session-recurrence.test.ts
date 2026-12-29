import { describe, expect, it } from "vitest";
import type { CreateSessionInput } from "@/lib/session-engine";
import {
  MAX_RECURRING_SESSION_COUNT,
  buildRecurringSessionInputs,
  computeCopiedSessionDateStr,
  formatShortYmdWithWeekday,
  generateRecurringDates,
  rewriteSessionTitleDate,
} from "./session-recurrence";

describe("session-recurrence", () => {
  it("computes copied session date +7 days preserving weekday and skipping past", () => {
    const nowMs = Date.parse("2026-12-29T12:00:00+09:00");
    // Future date: Dec 30 -> Jan 6
    expect(
      computeCopiedSessionDateStr("2026-12-30T19:00:00+09:00", nowMs)
    ).toBe("2027-01-06");
    // Past date: Dec 10 (Thu) -> advances by weeks until >= Dec 29 (Thu Dec 31)
    expect(
      computeCopiedSessionDateStr("2026-12-10T19:00:00+09:00", nowMs)
    ).toBe("2026-12-31");
  });

  it("rewrites Korean date and weekday tokens in session titles", () => {
    // 2027-01-05 is Tuesday (화)
    expect(rewriteSessionTitleDate("12/20 수 문수15 630-830", "2027-01-05")).toBe(
      "1/5 화 문수15 630-830"
    );
    expect(rewriteSessionTitleDate("12/20(수) 정기모임", "2027-01-05")).toBe(
      "1/5(화) 정기모임"
    );
    expect(rewriteSessionTitleDate("12월 20일 (수) 야간", "2027-01-05")).toBe(
      "1월 5일 (화) 야간"
    );
    expect(rewriteSessionTitleDate("01.02 정기모임", "2027-01-05")).toBe(
      "01.05 정기모임"
    );
    expect(rewriteSessionTitleDate("야간 번개 · 잠원한강", "2027-01-05")).toBe(
      "야간 번개 · 잠원한강"
    );
  });

  it("generates weekly and biweekly recurring dates clamped to MAX_RECURRING_SESSION_COUNT", () => {
    expect(generateRecurringDates("2027-01-05", 1, 4)).toEqual([
      "2027-01-05",
      "2027-01-12",
      "2027-01-19",
      "2027-01-26",
    ]);
    expect(generateRecurringDates("2027-01-05", 2, 3)).toEqual([
      "2027-01-05",
      "2027-01-19",
      "2027-02-02",
    ]);
    expect(generateRecurringDates("2027-01-05", 1, 20)).toHaveLength(
      MAX_RECURRING_SESSION_COUNT
    );
    expect(formatShortYmdWithWeekday("2027-01-05")).toBe("1/05(화)");
  });

  it("builds recurring session inputs preserving duration and rewriting titles", () => {
    const base: CreateSessionInput = {
      type: "regular",
      title: "1/5(화) 정기모임",
      startsAt: "2027-01-05T19:30:00+09:00",
      endsAt: "2027-01-05T22:00:00+09:00",
      location: "문수테니스장",
      courtInfo: "1·2번",
      courtCount: 2,
      capacity: 8,
      memberFee: 10000,
      guestFee: 15000,
      settlementConfig: { courtFee: 60000, ballFee: 10000 },
    };

    const inputs = buildRecurringSessionInputs(base, [
      "2027-01-05",
      "2027-01-12",
    ]);
    expect(inputs).toHaveLength(2);
    expect(inputs[0].title).toBe("1/5(화) 정기모임");
    expect(inputs[1].title).toBe("1/12(화) 정기모임");
    const dur0 = Date.parse(inputs[0].endsAt) - Date.parse(inputs[0].startsAt);
    const dur1 = Date.parse(inputs[1].endsAt) - Date.parse(inputs[1].startsAt);
    expect(dur0).toBe(150 * 60 * 1000);
    expect(dur1).toBe(150 * 60 * 1000);
    // Cloned settlementConfig object
    expect(inputs[1].settlementConfig).not.toBe(base.settlementConfig);
    expect(inputs[1].settlementConfig).toEqual(base.settlementConfig);
  });
});
