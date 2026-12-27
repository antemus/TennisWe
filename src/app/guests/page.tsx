import type { Metadata } from "next";
import { HomeHubClient } from "@/components/home/home-hub-client";
import { buildGuestsPageJsonLd, serializeJsonLd } from "@/lib/seo";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = {
  title: "테니스 게스트 모집 · 번개 참여",
  description:
    "클럽 가입 없이 전국 지역별 테니스 게스트 모집 모임을 확인하고 바로 신청하세요. NTRP·요일·비용 필터, 지도 보기, 맞춤 알림까지 지원합니다.",
  alternates: {
    canonical: "/guests",
  },
  openGraph: {
    title: "테니스 게스트 모집 · 번개 참여",
    description:
      "클럽 가입 없이 전국 지역별 테니스 게스트 모집 모임을 확인하고 바로 신청하세요. NTRP·요일·비용 필터, 지도 보기, 맞춤 알림까지 지원합니다.",
    url: "/guests",
  },
};

export default function GuestsPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(buildGuestsPageJsonLd()),
        }}
      />
      <HomeHubClient
        supabaseConfigured={isSupabaseConfigured()}
        initialTab="guests"
      />
    </>
  );
}
