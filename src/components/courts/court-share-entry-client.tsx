"use client";

import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

interface CourtShareEntryClientProps {
  token: string;
}

export function CourtShareEntryClient({ token }: CourtShareEntryClientProps) {
  const [error, setError] = useState<string | null>(null);

  const exchange = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/courts/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ token }),
      });

      if (res.ok) {
        window.location.replace("/courts");
        return;
      }

      if (res.status === 403) {
        window.location.replace("/courts/share-invalid");
        return;
      }

      setError("일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.");
    } catch {
      setError("네트워크 연결을 확인한 뒤 다시 시도해 주세요.");
    }
  }, [token]);

  useEffect(() => {
    void exchange();
  }, [exchange]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] items-center justify-center px-6">
      <div className="w-full rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        {error ? (
          <>
            <p className="text-sm font-extrabold text-slate-900">
              연결에 실패했습니다
            </p>
            <p className="mt-2 text-xs text-slate-600">{error}</p>
            <button
              type="button"
              onClick={() => void exchange()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-teal-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              다시 시도
            </button>
          </>
        ) : (
          <>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 ring-1 ring-teal-200">
              <RefreshCw className="h-5 w-5 animate-spin" />
            </div>
            <p className="mt-4 text-sm font-extrabold text-slate-900">
              울산 테니스 빈자리 화면으로 이동 중...
            </p>
            <p className="mt-1.5 text-xs text-slate-500">
              임시 공유 링크를 확인하고 있습니다.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
