import { describe, expect, it } from "vitest";
import {
  formatClubBankInfo,
  formatClubRoleLabel,
  formatKRW,
  formatLoginIdentity,
  formatSessionFeeSummary,
  getErrorMessage,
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
  });
});
