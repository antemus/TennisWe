"use client";

import { getLoadMoreLabel } from "@/lib/list-pagination";

interface LoadMoreFooterProps {
  totalCount: number;
  visibleCount: number;
  initialCount: number;
  step: number;
  onLoadMore: () => void;
  onCollapse?: () => void;
  unitLabel?: string;
}

export function LoadMoreFooter({
  totalCount,
  visibleCount,
  initialCount,
  step,
  onLoadMore,
  onCollapse,
  unitLabel = "건",
}: LoadMoreFooterProps) {
  if (totalCount <= initialCount) {
    return null;
  }

  const clampedVisible = Math.min(Math.max(0, visibleCount), totalCount);
  const remainingCount = Math.max(0, totalCount - clampedVisible);
  const loadMoreLabel = getLoadMoreLabel(remainingCount, step, unitLabel);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
      <span className="whitespace-nowrap text-[11px] font-medium text-slate-500">
        표시 중 {clampedVisible} / {totalCount}
        {unitLabel}
      </span>
      <div className="flex items-center gap-1.5">
        {remainingCount > 0 && (
          <button
            type="button"
            onClick={onLoadMore}
            className="shrink-0 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
          >
            {loadMoreLabel}
          </button>
        )}
        {clampedVisible > initialCount && onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            className="shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
          >
            접기
          </button>
        )}
      </div>
    </div>
  );
}
