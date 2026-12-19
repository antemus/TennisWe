import {
  mapRawAdminDashboard,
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
