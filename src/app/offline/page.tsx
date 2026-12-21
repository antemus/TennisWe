import Link from "next/link";
import { WifiOff } from "lucide-react";
import { OfflineRetryButton } from "@/components/pwa/offline-retry-button";

export const metadata = {
  title: "오프라인",
  description: "인터넷 연결이 끊어졌습니다.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-[420px] rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
          <WifiOff className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-lg font-extrabold text-slate-900">
          인터넷 연결이 끊어졌어요
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">
          와이파이 또는 모바일 데이터 연결 상태를 확인한 뒤 다시 시도해 주세요.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <OfflineRetryButton />
          <Link
            href="/"
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
          >
            홈으로 이동
          </Link>
        </div>
      </div>
    </main>
  );
}
