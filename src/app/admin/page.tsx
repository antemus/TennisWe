import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminDashboardClient } from "@/components/admin/admin-dashboard-client";
import {
  mapRawAdminDashboard,
  mapRawAdminUsersPage,
} from "@/lib/admin-monitoring";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "운영 모니터링",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminMonitoringPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    notFound();
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    notFound();
  }

  const { data, error } = await supabase.rpc("get_platform_admin_dashboard", {
    p_days: 14,
  });

  if (error || !data) {
    notFound();
  }

  const initialData = mapRawAdminDashboard(data);

  const { data: usersData, error: usersError } = await supabase.rpc(
    "get_platform_admin_users",
    {
      p_filter: "all",
      p_query: "",
      p_limit: 30,
      p_offset: 0,
    }
  );
  const initialUsers =
    !usersError && usersData ? mapRawAdminUsersPage(usersData) : null;

  return (
    <AdminDashboardClient
      initialData={initialData}
      initialUsers={initialUsers}
    />
  );
}
