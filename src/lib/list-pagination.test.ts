import { describe, expect, it } from "vitest";
import {
  getLoadMoreLabel,
  getNextVisibleCount,
  sliceVisibleItems,
} from "./list-pagination";

describe("list-pagination helpers", () => {
  it("slices empty and partial arrays safely", () => {
    expect(sliceVisibleItems([], 10)).toEqual({
      visibleItems: [],
      totalCount: 0,
      remainingCount: 0,
      hasMore: false,
    });

    const items = [1, 2, 3, 4, 5];
    expect(sliceVisibleItems(items, 3)).toEqual({
      visibleItems: [1, 2, 3],
      totalCount: 5,
      remainingCount: 2,
      hasMore: true,
    });

    expect(sliceVisibleItems(items, 5)).toEqual({
      visibleItems: [1, 2, 3, 4, 5],
      totalCount: 5,
      remainingCount: 0,
      hasMore: false,
    });
  });

  it("clamps negative or NaN bounds", () => {
    expect(sliceVisibleItems(["a", "b"], -5)).toEqual({
      visibleItems: [],
      totalCount: 2,
      remainingCount: 2,
      hasMore: true,
    });
    expect(sliceVisibleItems(["a", "b"], Number.NaN)).toEqual({
      visibleItems: [],
      totalCount: 2,
      remainingCount: 2,
      hasMore: true,
    });
  });

  it("calculates next visible count bounded by total", () => {
    expect(getNextVisibleCount(10, 10, 25)).toBe(20);
    expect(getNextVisibleCount(20, 10, 25)).toBe(25);
    expect(getNextVisibleCount(10, 0, 12)).toBe(11);
  });

  it("formats load more labels cleanly", () => {
    expect(getLoadMoreLabel(0, 10)).toBe("");
    expect(getLoadMoreLabel(4, 10)).toBe("남은 4건 모두 보기");
    expect(getLoadMoreLabel(10, 10)).toBe("남은 10건 모두 보기");
    expect(getLoadMoreLabel(14, 10)).toBe("더보기 (+10건 · 남은 14건)");
    expect(getLoadMoreLabel(3, 10, "개")).toBe("남은 3개 모두 보기");
  });
});
