export interface PaginatedSliceResult<T> {
  visibleItems: T[];
  totalCount: number;
  remainingCount: number;
  hasMore: boolean;
}

export function sliceVisibleItems<T>(
  items: readonly T[],
  visibleCount: number
): PaginatedSliceResult<T> {
  const safeCount = Number.isFinite(visibleCount)
    ? Math.max(0, Math.floor(visibleCount))
    : 0;
  const visibleItems = items.slice(0, safeCount);
  const totalCount = items.length;
  const remainingCount = Math.max(0, totalCount - visibleItems.length);
  return {
    visibleItems,
    totalCount,
    remainingCount,
    hasMore: remainingCount > 0,
  };
}

export function getNextVisibleCount(
  current: number,
  step: number,
  total: number
): number {
  const safeCurrent = Number.isFinite(current)
    ? Math.max(0, Math.floor(current))
    : 0;
  const safeStep = Number.isFinite(step) ? Math.max(1, Math.floor(step)) : 1;
  const safeTotal = Number.isFinite(total)
    ? Math.max(0, Math.floor(total))
    : 0;
  return Math.min(safeTotal, safeCurrent + safeStep);
}

export function getLoadMoreLabel(
  remainingCount: number,
  step: number,
  unitLabel = "건"
): string {
  const safeRemaining = Number.isFinite(remainingCount)
    ? Math.max(0, Math.floor(remainingCount))
    : 0;
  if (safeRemaining <= 0) {
    return "";
  }
  const safeStep = Number.isFinite(step) ? Math.max(1, Math.floor(step)) : 1;
  if (safeRemaining <= safeStep) {
    return `남은 ${safeRemaining}${unitLabel} 모두 보기`;
  }
  return `더보기 (+${safeStep}${unitLabel} · 남은 ${safeRemaining}${unitLabel})`;
}
