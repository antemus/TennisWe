import { describe, expect, it } from "vitest";
import {
  careerMonthsToStartYm,
  careerStartYmToMonths,
  formatClubBankInfo,
  formatClubRoleLabel,
  formatKRW,
  formatLoginIdentity,
  formatSessionFeeSummary,
  getErrorMessage,
  getKstTomorrowDateString,
  isValidCareerStartYm,
  resolveDefaultSessionBankInfo,
  resolveEffectiveCareerMonths,
  sumSettlementConfigTotal,
} from "@/lib/utils";

describe("shared utils", () => {
  it("extracts error messages cleanly with fallback", () => {
    expect(getErrorMessage(new Error("실패 사유"), "기본 오류")).toBe("실패 사유");
    expect(getErrorMessage(new Error("   "), "기본 오류")).toBe("기본 오류");
    expect(getErrorMessage("raw string", "기본 오류")).toBe("기본 오류");
    expect(getErrorMessage(null, "기본 오류")).toBe("기본 오류");
  });

  it("formats club bank info, role labels, and settlement config totals", () => {
    expect(
      formatClubBankInfo({
        bankName: " 카카오뱅크 ",
        bankAccount: "3333-01-9284712",
        bankHolder: "김민수(총무)",
      })
    ).toBe("카카오뱅크 3333-01-9284712 김민수(총무)");
    expect(
      formatClubBankInfo({ bankName: "", bankAccount: "3333-01", bankHolder: "" })
    ).toBe("3333-01");

    expect(formatClubRoleLabel("owner")).toBe("방장");
    expect(formatClubRoleLabel("admin")).toBe("운영진");
    expect(formatClubRoleLabel("member")).toBe("정회원");
    expect(formatClubRoleLabel("guest")).toBe("게스트");

    expect(sumSettlementConfigTotal(null)).toBe(0);
    expect(
      sumSettlementConfigTotal({
        courtFee: 64000,
        ballFee: 16000,
        lightFee: 12000,
        extraFee: 0,
        splitMode: "equal",
        roundingUnit: 100,
      })
    ).toBe(92000);
  });

  it("formats KRW, login identity, and session fee summaries", () => {
    expect(formatKRW(12340)).toBe("12,340원");
    expect(formatLoginIdentity("플로우", "조영진")).toBe("플로우(조영진)");
    expect(formatLoginIdentity("플로우", "플로우")).toBe("플로우");
    expect(
      formatSessionFeeSummary({ feeType: "free", memberFee: 0, guestFee: 0 })
    ).toBe("비용 없음 (무료)");
    expect(
      formatSessionFeeSummary({ feeType: "split_n", memberFee: 0, guestFee: 15000 })
    ).toBe("1/N 정산 · 게스트 15,000원");
    expect(
      formatSessionFeeSummary(
        { feeType: "split_n", memberFee: 0, guestFee: 15000 },
        " · ",
        { mode: "equal", guestFixedFee: 0 }
      )
    ).toBe("1/N 사후 정산");
    expect(
      formatSessionFeeSummary(
        { feeType: "fixed", memberFee: 10000, guestFee: 15000 },
        " · ",
        { mode: "guest_fixed", guestFixedFee: 18000 }
      )
    ).toBe("1/N 정산 · 게스트 18,000원");
  });

  it("converts career start YYYY-MM, computes effective months, and resolves session default bank info", () => {
    const refDate = new Date("2026-12-16T12:00:00+09:00");
    expect(isValidCareerStartYm("2024-06")).toBe(true);
    expect(isValidCareerStartYm("2024-13")).toBe(false);
    expect(isValidCareerStartYm("invalid")).toBe(false);

    expect(careerStartYmToMonths("2024-12", refDate)).toBe(24);
    expect(careerStartYmToMonths("2026-12", refDate)).toBe(0);
    expect(careerMonthsToStartYm(24, refDate)).toBe("2024-12");
    expect(resolveEffectiveCareerMonths(10, "2024-12", refDate)).toBe(24);
    expect(resolveEffectiveCareerMonths(15, null, refDate)).toBe(15);

    const club = {
      bankName: "카카오뱅크",
      bankAccount: "3333-01-111",
      bankHolder: "김총무",
    };
    expect(
      resolveDefaultSessionBankInfo("regular", club, "신한 110-123 박등록")
    ).toBe("카카오뱅크 3333-01-111 김총무");
    expect(
      resolveDefaultSessionBankInfo("flash", club, "신한 110-123 박등록")
    ).toBe("신한 110-123 박등록");
    expect(
      resolveDefaultSessionBankInfo("friendly", club, "  ")
    ).toBe("");
  });

  it("computes tomorrow's date string in KST including midnight boundary", () => {
    // 2026-12-20 15:30 UTC = 2026-12-21 00:30 KST -> tomorrow in KST is 2026-12-22
    expect(getKstTomorrowDateString(Date.parse("2026-12-20T15:30:00.000Z"))).toBe(
      "2026-12-22"
    );
    // 2026-12-20 14:30 UTC = 2026-12-20 23:30 KST -> tomorrow in KST is 2026-12-21
    expect(getKstTomorrowDateString(Date.parse("2026-12-20T14:30:00.000Z"))).toBe(
      "2026-12-21"
    );
  });
});
