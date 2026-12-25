import { describe, expect, it, vi } from "vitest";
import {
  LAST_SEEN_TOUCH_INTERVAL_MS,
  getLastSeenStorageKey,
  readLastSeenTouchMs,
  shouldTouchLastSeen,
  writeLastSeenTouchMs,
} from "./last-seen";

describe("last-seen helpers", () => {
  it("uses v2 storage key per user", () => {
    expect(getLastSeenStorageKey("user-1")).toBe("tenniswe:last-seen:v2:user-1");
  });

  it("determines when to touch last seen safely", () => {
    const now = 1_700_000_000_000;
    expect(shouldTouchLastSeen(null, now)).toBe(true);
    expect(shouldTouchLastSeen(0, now)).toBe(true);
    expect(shouldTouchLastSeen(-100, now)).toBe(true);
    expect(shouldTouchLastSeen(Number.NaN, now)).toBe(true);
    expect(shouldTouchLastSeen(now - LAST_SEEN_TOUCH_INTERVAL_MS + 1, now)).toBe(false);
    expect(shouldTouchLastSeen(now - LAST_SEEN_TOUCH_INTERVAL_MS, now)).toBe(true);
    expect(shouldTouchLastSeen(now - LAST_SEEN_TOUCH_INTERVAL_MS - 5000, now)).toBe(true);
    // Future clock skew > 60s should re-touch instead of locking out
    expect(shouldTouchLastSeen(now + 120_000, now)).toBe(true);
    // Minor clock skew <= 60s stays throttled
    expect(shouldTouchLastSeen(now + 30_000, now)).toBe(false);
  });

  it("reads and writes timestamps with safe fallbacks", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
    };

    expect(readLastSeenTouchMs(storage, "u1")).toBeNull();
    writeLastSeenTouchMs(storage, "u1", 123456);
    expect(readLastSeenTouchMs(storage, "u1")).toBe(123456);

    map.set(getLastSeenStorageKey("u2"), "NaN");
    expect(readLastSeenTouchMs(storage, "u2")).toBeNull();
    map.set(getLastSeenStorageKey("u3"), "-5");
    expect(readLastSeenTouchMs(storage, "u3")).toBeNull();
    map.set(getLastSeenStorageKey("u4"), "");
    expect(readLastSeenTouchMs(storage, "u4")).toBeNull();
  });

  it("ignores storage errors gracefully", () => {
    const throwingStorage = {
      getItem: vi.fn(() => {
        throw new Error("blocked");
      }),
      setItem: vi.fn(() => {
        throw new Error("quota");
      }),
    };

    expect(readLastSeenTouchMs(throwingStorage, "u1")).toBeNull();
    expect(() => writeLastSeenTouchMs(throwingStorage, "u1", 1000)).not.toThrow();
  });
});
