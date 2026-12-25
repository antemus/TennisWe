import type { Metadata } from "next";
import Link from "next/link";
import { Link2Off } from "lucide-react";

export const metadata: Metadata = {
  title: "공유 링크 만료",
  robots: {
    index: false,
    follow: false,
  },
};

export default function CourtShareInvalidPage() {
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
