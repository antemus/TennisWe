import { describe, expect, it } from "vitest";
import { shouldRefreshSupabaseSessionInMiddleware } from "@/lib/supabase/middleware-auth";

function toBase64Url(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

describe("shouldRefreshSupabaseSessionInMiddleware", () => {
  const nowSec = 1_700_000_000;

  it("always refreshes on /admin, /api/admin, /courts, and /api/courts routes", () => {
    expect(shouldRefreshSupabaseSessionInMiddleware("/admin", [], nowSec)).toBe(true);
    expect(
      shouldRefreshSupabaseSessionInMiddleware("/admin/settings", [], nowSec)
    ).toBe(true);
    expect(
      shouldRefreshSupabaseSessionInMiddleware(
        "/api/admin/court-share-links",
        [],
        nowSec
      )
    ).toBe(true);
    expect(shouldRefreshSupabaseSessionInMiddleware("/courts", [], nowSec)).toBe(true);
    expect(
      shouldRefreshSupabaseSessionInMiddleware("/courts/sub", [], nowSec)
    ).toBe(true);
    expect(
      shouldRefreshSupabaseSessionInMiddleware(
        "/api/courts/availability",
        [],
        nowSec
      )
    ).toBe(true);
    expect(
      shouldRefreshSupabaseSessionInMiddleware(
        "/api/courts/share-og",
        [],
        nowSec
      )
    ).toBe(false);
  });

  it("skips refresh when no Supabase auth cookies exist", () => {
    expect(
      shouldRefreshSupabaseSessionInMiddleware(
        "/c/gangnam-rally",
        [{ name: "theme", value: "light" }],
        nowSec
      )
    ).toBe(false);
  });

  it("skips refresh for a valid raw JSON auth cookie expiring in >5 minutes", () => {
    const cookieValue = JSON.stringify({
      access_token: "token",
      expires_at: nowSec + 900,
    });
    expect(
      shouldRefreshSupabaseSessionInMiddleware(
        "/",
        [{ name: "sb-proj-auth-token", value: cookieValue }],
        nowSec
      )
    ).toBe(false);
  });

  it("skips refresh for valid base64-prefixed chunked cookies", () => {
    const encoded = `base64-${toBase64Url(
      JSON.stringify({
        access_token: "a.b.c",
        expires_at: nowSec + 1200,
      })
    )}`;
    const mid = Math.ceil(encoded.length / 2);
    expect(
      shouldRefreshSupabaseSessionInMiddleware(
        "/c/gangnam-rally/sessions",
        [
          { name: "sb-proj-auth-token.1", value: encoded.slice(mid) },
          { name: "sb-proj-auth-token.0", value: encoded.slice(0, mid) },
        ],
        nowSec
      )
    ).toBe(false);
  });

  it("refreshes when token expires within 5 minutes or is already expired", () => {
    const expiringSoon = JSON.stringify({
      access_token: "token",
      expires_at: nowSec + 120,
    });
    expect(
      shouldRefreshSupabaseSessionInMiddleware(
        "/",
        [{ name: "sb-proj-auth-token", value: expiringSoon }],
        nowSec
      )
    ).toBe(true);

    const expired = JSON.stringify({
      access_token: "token",
      expires_at: nowSec - 10,
    });
    expect(
      shouldRefreshSupabaseSessionInMiddleware(
        "/",
        [{ name: "sb-proj-auth-token", value: expired }],
        nowSec
      )
    ).toBe(true);
  });

  it("fails safe and refreshes on malformed cookies", () => {
    expect(
      shouldRefreshSupabaseSessionInMiddleware(
        "/",
        [{ name: "sb-proj-auth-token", value: "base64-not-valid-json!!!" }],
        nowSec
      )
    ).toBe(true);
  });
});
