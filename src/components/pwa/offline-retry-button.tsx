"use client";

import { RotateCw } from "lucide-react";

export function OfflineRetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-teal-800 active:scale-[0.98]"
    >
      <RotateCw className="h-4 w-4" />
      다시 연결하기
    </button>
  );
}
