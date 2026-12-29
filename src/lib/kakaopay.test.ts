import { describe, expect, it } from "vitest";
import {
  isValidKakaoPayLink,
  normalizeKakaoPayLink,
  resolveEffectiveKakaoPayLink,
  validateKakaoPayLink,
} from "./kakaopay";

describe("kakaopay link helpers", () => {
  it("accepts valid qr.kakaopay.com links and trims whitespace", () => {
    const valid = "  https://qr.kakaopay.com/Ej9abc_123-XYZ  ";
    expect(validateKakaoPayLink(valid)).toEqual({
      valid: true,
      normalized: "https://qr.kakaopay.com/Ej9abc_123-XYZ",
    });
    expect(isValidKakaoPayLink(valid)).toBe(true);
    expect(normalizeKakaoPayLink(valid)).toBe(
      "https://qr.kakaopay.com/Ej9abc_123-XYZ"
    );
  });

  it("allows empty string in validateKakaoPayLink as optional field", () => {
    expect(validateKakaoPayLink("")).toEqual({ valid: true, normalized: "" });
    expect(validateKakaoPayLink("   ")).toEqual({ valid: true, normalized: "" });
    expect(isValidKakaoPayLink("")).toBe(false);
  });

  it("rejects non-kakaopay, http, javascript, query strings, or too-short codes", () => {
    const badUrls = [
      "http://qr.kakaopay.com/Ej9abc123",
      "https://evil.com/qr.kakaopay.com/Ej9abc123",
      "https://qr.kakaopay.com/abc",
      "https://qr.kakaopay.com/Ej9abc123?amount=1000",
      "https://qr.kakaopay.com/Ej9abc123/extra",
      "javascript:alert(1)",
    ];
    for (const url of badUrls) {
      expect(validateKakaoPayLink(url).valid).toBe(false);
      expect(isValidKakaoPayLink(url)).toBe(false);
      expect(normalizeKakaoPayLink(url)).toBe("");
    }
  });

  it("resolves the first valid link among candidates", () => {
    expect(
      resolveEffectiveKakaoPayLink(
        "",
        "https://invalid.example/pay",
        "https://qr.kakaopay.com/ClubLink123",
        "https://qr.kakaopay.com/Fallback456"
      )
    ).toBe("https://qr.kakaopay.com/ClubLink123");
    expect(resolveEffectiveKakaoPayLink(null, undefined, "")).toBe("");
  });
});
