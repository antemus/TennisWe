export const COURT_SHARE_COOKIE_NAME = "tenniswe_court_share";

export const COURT_SHARE_EXPIRY_OPTIONS = [
  { hours: 2, label: "2시간" },
  { hours: 6, label: "6시간" },
  { hours: 24, label: "24시간 (1일)" },
  { hours: 72, label: "3일" },
  { hours: 168, label: "7일" },
] as const;

export interface CourtShareLinkRow {
  id: number;
  label: string;
  tokenPrefix: string;
  shareToken: string | null;
  expiresAt: string;
  revokedAt: string | null;
  useCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export function buildCourtShareUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/courts/share/${token}`;
}

export type CourtShareLinkStatus = "active" | "expired" | "revoked";

const SHARE_TOKEN_FORMAT = /^[A-Za-z0-9_-]{20,128}$/;

export function isValidCourtShareTokenFormat(token: string): boolean {
  return typeof token === "string" && SHARE_TOKEN_FORMAT.test(token);
}

export function clampShareExpiryHours(hours: unknown): number {
  const num = Number(hours);
  if (!Number.isFinite(num)) return 24;
  return Math.max(1, Math.min(720, Math.round(num)));
}

export function getCourtShareLinkStatus(
  link: Pick<CourtShareLinkRow, "expiresAt" | "revokedAt">,
  nowMs = Date.now()
): CourtShareLinkStatus {
  if (link.revokedAt) {
    return "revoked";
  }
  const expiresMs = Date.parse(link.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return "expired";
  }
  return "active";
}

export function mapRawCourtShareLink(raw: unknown): CourtShareLinkRow {
  const r =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const id = Number(r.id);
  const useCount = Number(r.use_count);
  return {
    id: Number.isFinite(id) ? id : 0,
    label: typeof r.label === "string" ? r.label : "",
    tokenPrefix: typeof r.token_prefix === "string" ? r.token_prefix : "",
    shareToken:
      typeof r.share_token === "string" && r.share_token
        ? r.share_token
        : null,
    expiresAt: typeof r.expires_at === "string" ? r.expires_at : "",
    revokedAt:
      typeof r.revoked_at === "string" && r.revoked_at ? r.revoked_at : null,
    useCount: Number.isFinite(useCount) ? Math.max(0, useCount) : 0,
    lastUsedAt:
      typeof r.last_used_at === "string" && r.last_used_at
        ? r.last_used_at
        : null,
    createdAt: typeof r.created_at === "string" ? r.created_at : "",
  };
}
