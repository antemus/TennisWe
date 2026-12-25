const AUTH_COOKIE_PATTERN = /^(sb-.*-auth-token)(?:\.(\d+))?$/;
const REFRESH_BUFFER_SECONDS = 300;

function decodeBase64UrlToString(input: string): string | null {
  try {
    const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(padLength);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function parseSessionPayload(rawCookieValue: string): Record<string, unknown> | null {
  const value = rawCookieValue.trim();
  if (!value) return null;

  let jsonText: string | null = null;
  if (value.startsWith("base64-")) {
    jsonText = decodeBase64UrlToString(value.slice("base64-".length));
  } else if (value.startsWith("{")) {
    jsonText = value;
  } else {
    jsonText = decodeBase64UrlToString(value);
  }

  if (!jsonText) return null;

  try {
    const parsed = JSON.parse(jsonText) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function extractJwtExpSeconds(accessToken: unknown): number | null {
  if (typeof accessToken !== "string") return null;
  const parts = accessToken.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  const payloadText = decodeBase64UrlToString(parts[1]);
  if (!payloadText) return null;
  try {
    const payload = JSON.parse(payloadText) as { exp?: unknown };
    return typeof payload.exp === "number" && Number.isFinite(payload.exp)
      ? payload.exp
      : null;
  } catch {
    return null;
  }
}

function reassembleAuthTokenCookie(
  cookies: readonly { name: string; value: string }[]
): string | null {
  const groups = new Map<
    string,
    { unchunked?: string; chunks: { index: number; value: string }[] }
  >();

  for (const cookie of cookies) {
    const match = cookie.name.match(AUTH_COOKIE_PATTERN);
    if (!match) continue;
    const baseName = match[1];
    const chunkIndexStr = match[2];
    const existing = groups.get(baseName) ?? { chunks: [] };
    if (chunkIndexStr === undefined) {
      existing.unchunked = cookie.value;
    } else {
      existing.chunks.push({ index: Number(chunkIndexStr), value: cookie.value });
    }
    groups.set(baseName, existing);
  }

  if (groups.size === 0) return null;

  for (const group of groups.values()) {
    if (typeof group.unchunked === "string" && group.unchunked.length > 0) {
      return group.unchunked;
    }
    if (group.chunks.length > 0) {
      const sorted = [...group.chunks].sort((a, b) => a.index - b.index);
      return sorted.map((c) => c.value).join("");
    }
  }

  return null;
}

/**
 * Returns true when middleware should call supabase.auth.getUser() to refresh/verify
 * auth cookies. Skips remote auth round-trips for anonymous visitors and sessions
 * whose access token still has more than 5 minutes before expiration.
 */
export function shouldRefreshSupabaseSessionInMiddleware(
  pathname: string,
  cookies: readonly { name: string; value: string }[],
  nowSec = Math.floor(Date.now() / 1000)
): boolean {
  if (pathname === "/api/courts/share-og") {
    return false;
  }

  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname.startsWith("/api/admin/") ||
    pathname === "/courts" ||
    pathname.startsWith("/courts/") ||
    pathname.startsWith("/api/courts/")
  ) {
    return true;
  }

  const rawToken = reassembleAuthTokenCookie(cookies);
  if (!rawToken) {
    return false;
  }

  const session = parseSessionPayload(rawToken);
  if (!session) {
    return true;
  }

  const expiresAt =
    typeof session.expires_at === "number" && Number.isFinite(session.expires_at)
      ? session.expires_at
      : extractJwtExpSeconds(session.access_token);

  if (expiresAt === null) {
    return true;
  }

  return expiresAt - nowSec <= REFRESH_BUFFER_SECONDS;
}
