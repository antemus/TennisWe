import {
  mapRawAdminDashboard,
  mapRawAdminUsersPage,
  type AdminUserFilter,
  type AdminUsersPageResult,
  type PlatformAdminDashboard,
} from "@/lib/admin-monitoring";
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
