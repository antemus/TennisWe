import { cookies } from "next/headers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  COURT_SHARE_COOKIE_NAME,
  isValidCourtShareTokenFormat,
} from "./share-links";
import { hashCourtShareToken } from "./share-token-server";

export type CourtAvailabilityAccessResult =
  | { allowed: true; accessType: "member"; userId: string }
  | {
      allowed: true;
      accessType: "share_link";
      shareExpiresAt: string;
      shareLabel: string;
    }
  | { allowed: false; status: 401 | 403 | 404; error: string };

export type ShareTokenVerificationResult =
  | { valid: true; expiresAt: string; label: string }
  | { valid: false };

export async function verifyCourtShareTokenServer(
  rawToken: string,
  recordVisit = false
): Promise<ShareTokenVerificationResult> {
  if (!isValidCourtShareTokenFormat(rawToken)) {
    return { valid: false };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { valid: false };
  }

  const tokenHash = hashCourtShareToken(rawToken);
  const { data, error } = await supabase.rpc("verify_court_share_token", {
    p_token_hash: tokenHash,
    p_record_visit: recordVisit,
  });

  if (error || !data || typeof data !== "object") {
    return { valid: false };
  }

  const payload = data as {
    valid?: unknown;
    expires_at?: unknown;
    label?: unknown;
  };

  if (payload.valid !== true || typeof payload.expires_at !== "string") {
    return { valid: false };
  }

  return {
    valid: true,
    expiresAt: payload.expires_at,
    label: typeof payload.label === "string" ? payload.label : "",
  };
}

export async function checkCourtAvailabilityAccess(): Promise<CourtAvailabilityAccessResult> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      allowed: false,
      status: 404,
      error: "Supabase가 설정되지 않았습니다.",
    };
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (!authError && user) {
    const { data, error: rpcError } = await supabase.rpc(
      "has_court_availability_access"
    );
    if (!rpcError && data === true) {
      return {
        allowed: true,
        accessType: "member",
        userId: user.id,
      };
    }
  }

  const cookieStore = await cookies();
  const shareCookie = cookieStore.get(COURT_SHARE_COOKIE_NAME)?.value ?? "";
  if (shareCookie && isValidCourtShareTokenFormat(shareCookie)) {
    const verified = await verifyCourtShareTokenServer(shareCookie, false);
    if (verified.valid) {
      return {
        allowed: true,
        accessType: "share_link",
        shareExpiresAt: verified.expiresAt,
        shareLabel: verified.label,
      };
    }
  }

  if (!authError && user) {
    return {
      allowed: false,
      status: 403,
      error: "코트 빈자리 조회 권한이 없습니다.",
    };
  }

  return {
    allowed: false,
    status: 401,
    error: "로그인이 필요합니다.",
  };
}
