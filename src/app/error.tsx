"use client";

import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface the failure to monitoring/devtools without exposing details in the UI.
    console.error("[route-error]", error.digest ?? "", error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-lg font-extrabold text-slate-900">
        문제가 발생했습니다
      </h1>
      <p className="text-sm text-slate-600">
        일시적인 오류일 수 있어요. 다시 시도하거나 홈으로 돌아가 주세요.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white hover:bg-teal-800 active:bg-teal-900"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          다시 시도
        </button>
        <Link
          href="/"
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
        >
          홈으로
        </Link>
      </div>
    </main>
  );
}
