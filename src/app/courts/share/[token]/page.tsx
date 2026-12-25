import type { Metadata } from "next";
import Link from "next/link";
import { Link2Off } from "lucide-react";
import { CourtShareEntryClient } from "@/components/courts/court-share-entry-client";
import { siteConfig } from "@/config/site";
import { verifyCourtShareTokenServer } from "@/lib/courts/auth";
import { buildCanonicalUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

const VALID_TITLE = "울산 테니스 빈자리 실시간 조회";
const VALID_DESCRIPTION =
  "울주실내 · 두왕·남산 · 야음 · 문수 테니스장 실시간 빈자리를 한눈에 확인하고 공식 예약 페이지로 바로 이동하세요.";
const INVALID_TITLE = "공유 링크 만료";
const INVALID_DESCRIPTION = "임시 공유 링크가 만료되었거나 취소되었습니다.";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const result = await verifyCourtShareTokenServer(token, false);
  const title = result.valid ? VALID_TITLE : INVALID_TITLE;
  const description = result.valid ? VALID_DESCRIPTION : INVALID_DESCRIPTION;
  const ogImageUrl = buildCanonicalUrl("/api/courts/share-og");

  return {
    title,
    description,
    robots: {
      index: false,
      follow: false,
    },
    openGraph: {
      type: "website",
      locale: "ko_KR",
      siteName: siteConfig.name,
      title: `${title} | ${siteConfig.name}`,
      description,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          type: "image/png",
          alt: `${VALID_TITLE} — ${siteConfig.name}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${siteConfig.name}`,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function CourtShareEntryPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await verifyCourtShareTokenServer(token, false);

  if (result.valid) {
    return <CourtShareEntryClient token={token} />;
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] items-center justify-center px-6">
      <div className="w-full rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-amber-200">
          <Link2Off className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-base font-extrabold text-slate-900">
          임시 공유 링크가 만료되었거나 취소되었습니다.
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">
          권한이 있는 회원이라면 카카오 로그인 후 이용하거나, 관리자에게 새
          임시 공유 링크를 요청해 주세요.
        </p>
        <div className="mt-5">
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-teal-800"
          >
            TennisWe 홈으로 이동
          </Link>
        </div>
      </div>
    </main>
  );
}
