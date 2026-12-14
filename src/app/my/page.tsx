import type { Metadata } from "next";
import { MyActivityClient } from "@/components/my/my-activity-client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = {
  title: "내 활동",
  description:
    "가입 신청, 참여 모임, 1/N 정산 및 정기 회비 납부 현황을 한눈에 모아보세요.",
};

export default function MyActivityPage() {
  return <MyActivityClient supabaseConfigured={isSupabaseConfigured()} />;
}
