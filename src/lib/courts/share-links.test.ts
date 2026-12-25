import { describe, expect, it } from "vitest";
import {
  buildCourtShareUrl,
  clampShareExpiryHours,
  getCourtShareLinkStatus,
  isValidCourtShareTokenFormat,
  mapRawCourtShareLink,
} from "@/lib/courts/share-links";
import {
  generateCourtShareToken,
  hashCourtShareToken,
} from "@/lib/courts/share-token-server";

describe("courts/share-links", () => {
  it("generates valid URL-safe tokens and hashes deterministically with sha256", () => {
    const token = generateCourtShareToken();
    expect(isValidCourtShareTokenFormat(token)).toBe(true);
    expect(isValidCourtShareTokenFormat("short")).toBe(false);
    expect(isValidCourtShareTokenFormat("invalid!token!with!symbols!!")).toBe(
      false
    );

    const hashA = hashCourtShareToken(token);
    const hashB = hashCourtShareToken(token);
    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
  });

  it("clamps expiry hours between 1 and 720 with default 24", () => {
    expect(clampShareExpiryHours(undefined)).toBe(24);
    expect(clampShareExpiryHours("abc")).toBe(24);
    expect(clampShareExpiryHours(0)).toBe(1);
    expect(clampShareExpiryHours(-5)).toBe(1);
    expect(clampShareExpiryHours(9999)).toBe(720);
    expect(clampShareExpiryHours(72)).toBe(72);
  });

  it("computes link status accurately (active, expired, revoked)", () => {
    const now = Date.parse("2026-12-25T12:00:00Z");
    expect(
      getCourtShareLinkStatus(
        { expiresAt: "2026-12-26T12:00:00Z", revokedAt: null },
        now
      )
    ).toBe("active");
    expect(
      getCourtShareLinkStatus(
        { expiresAt: "2026-12-25T11:59:59Z", revokedAt: null },
        now
      )
    ).toBe("expired");
    expect(
      getCourtShareLinkStatus(
        {
          expiresAt: "2026-12-26T12:00:00Z",
          revokedAt: "2026-12-25T10:00:00Z",
        },
        now
      )
    ).toBe("revoked");
  });

  it("maps raw RPC rows safely and builds share URLs", () => {
    expect(
      buildCourtShareUrl("https://tenniswe.irunda.co.kr/", "AbCdEf12345678901234")
    ).toBe("https://tenniswe.irunda.co.kr/courts/share/AbCdEf12345678901234");

    const mapped = mapRawCourtShareLink({
      id: 7,
      label: "주말 번개방",
      token_prefix: "AbCdEf",
      share_token: "AbCdEf12345678901234",
      expires_at: "2026-12-26T12:00:00Z",
      revoked_at: null,
      use_count: 3,
      last_used_at: "2026-12-25T13:00:00Z",
      created_at: "2026-12-25T11:00:00Z",
    });
    expect(mapped).toEqual({
      id: 7,
      label: "주말 번개방",
      tokenPrefix: "AbCdEf",
      shareToken: "AbCdEf12345678901234",
      expiresAt: "2026-12-26T12:00:00Z",
      revokedAt: null,
      useCount: 3,
      lastUsedAt: "2026-12-25T13:00:00Z",
      createdAt: "2026-12-25T11:00:00Z",
    });

    const withoutToken = mapRawCourtShareLink({
      id: 8,
      label: "이전 링크",
      token_prefix: "XyZ123",
      expires_at: "2026-12-26T12:00:00Z",
      revoked_at: null,
      use_count: 1,
      last_used_at: null,
      created_at: "2026-12-25T11:00:00Z",
    });
    expect(withoutToken.shareToken).toBeNull();
  });
});
