import {
  mapRawAdminDashboard,
  mapRawAdminUsersPage,
  type AdminUserFilter,
  type AdminUsersPageResult,
  type PlatformAdminDashboard,
} from "@/lib/admin-monitoring";
import {
  mapRawCourtShareLink,
  type CourtShareLinkRow,
} from "@/lib/courts/share-links";
import { getSupabaseClientOrThrow } from "@/lib/supabase/client-helper";

export async function fetchPlatformAdminDashboardClient(
  days = 14
): Promise<PlatformAdminDashboard> {
  const supabase = getSupabaseClientOrThrow();
  const { data, error } = await supabase.rpc("get_platform_admin_dashboard", {
    p_days: days,
  });

  if (error || !data) {
    throw new Error(error?.message ?? "모니터링 데이터를 불러오지 못했습니다.");
  }

  return mapRawAdminDashboard(data);
}

export async function fetchPlatformAdminUsersClient(options: {
  filter?: AdminUserFilter;
  query?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<AdminUsersPageResult> {
  const supabase = getSupabaseClientOrThrow();
  const { data, error } = await supabase.rpc("get_platform_admin_users", {
    p_filter: options.filter ?? "all",
    p_query: options.query ?? "",
    p_limit: options.limit ?? 30,
    p_offset: options.offset ?? 0,
  });

  if (error || !data) {
    throw new Error(error?.message ?? "가입 회원 목록을 불러오지 못했습니다.");
  }

  return mapRawAdminUsersPage(data);
}

export async function setCourtAvailabilityAccessClient(
  targetUserId: string,
  enabled: boolean,
  note = ""
): Promise<{
  userId: string;
  courtAccessGranted: boolean;
  hasCourtAccess: boolean;
}> {
  const supabase = getSupabaseClientOrThrow();
  const { data, error } = await supabase.rpc("set_court_availability_access", {
    p_target_user_id: targetUserId,
    p_enabled: enabled,
    p_note: note,
  });

  if (error || !data) {
    throw new Error(
      error?.message ?? "코트 빈자리 조회 권한을 변경하지 못했습니다."
    );
  }

  const row = data as {
    user_id?: string;
    court_access_granted?: boolean;
    has_court_access?: boolean;
  };
  return {
    userId: typeof row.user_id === "string" ? row.user_id : targetUserId,
    courtAccessGranted: Boolean(row.court_access_granted),
    hasCourtAccess: Boolean(row.has_court_access),
  };
}

export async function fetchCourtShareLinksClient(
  limit = 50
): Promise<CourtShareLinkRow[]> {
  const supabase = getSupabaseClientOrThrow();
  const { data, error } = await supabase.rpc("list_court_share_links", {
    p_limit: limit,
  });

  if (error) {
    throw new Error(error.message ?? "임시 공유 링크 목록을 불러오지 못했습니다.");
  }

  return Array.isArray(data) ? data.map(mapRawCourtShareLink) : [];
}

export async function createCourtShareLinkClient(options: {
  label?: string;
  expiresInHours?: number;
}): Promise<{
  link: CourtShareLinkRow;
  token: string;
  sharePath: string;
}> {
  const res = await fetch("/api/admin/court-share-links", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      label: options.label ?? "",
      expiresInHours: options.expiresInHours ?? 24,
    }),
  });
  const payload = (await res.json()) as {
    error?: string;
    link?: unknown;
    token?: string;
    sharePath?: string;
  };
  if (!res.ok || !payload.link || !payload.token || !payload.sharePath) {
    throw new Error(payload.error ?? "임시 공유 링크를 생성하지 못했습니다.");
  }
  return {
    link: mapRawCourtShareLink(payload.link),
    token: payload.token,
    sharePath: payload.sharePath,
  };
}

export async function revokeCourtShareLinkClient(linkId: number): Promise<{
  id: number;
  revokedAt: string;
}> {
  const supabase = getSupabaseClientOrThrow();
  const { data, error } = await supabase.rpc("revoke_court_share_link", {
    p_link_id: linkId,
  });

  if (error || !data) {
    throw new Error(error?.message ?? "임시 공유 링크를 폐기하지 못했습니다.");
  }

  const row = data as { id?: number; revoked_at?: string };
  return {
    id: Number(row.id ?? linkId),
    revokedAt:
      typeof row.revoked_at === "string"
        ? row.revoked_at
        : new Date().toISOString(),
  };
}
