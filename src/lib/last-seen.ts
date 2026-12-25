export const LAST_SEEN_TOUCH_INTERVAL_MS = 10 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 60 * 1000;

export function getLastSeenStorageKey(userId: string): string {
  return `tenniswe:last-seen:v2:${userId}`;
}

export function shouldTouchLastSeen(
  lastTouchedMs: number | null,
  nowMs = Date.now(),
  intervalMs = LAST_SEEN_TOUCH_INTERVAL_MS
): boolean {
  if (lastTouchedMs == null || !Number.isFinite(lastTouchedMs) || lastTouchedMs <= 0) {
    return true;
  }
  if (lastTouchedMs > nowMs + MAX_FUTURE_SKEW_MS) {
    return true;
  }
  return nowMs - lastTouchedMs >= intervalMs;
}

export function readLastSeenTouchMs(
  storage: Pick<Storage, "getItem"> | null | undefined,
  userId: string
): number | null {
  if (!storage || !userId) return null;
  try {
    const raw = storage.getItem(getLastSeenStorageKey(userId));
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function writeLastSeenTouchMs(
  storage: Pick<Storage, "setItem"> | null | undefined,
  userId: string,
  nowMs = Date.now()
): void {
  if (!storage || !userId) return;
  try {
    storage.setItem(getLastSeenStorageKey(userId), String(nowMs));
  } catch {
    // Ignore storage quota or private mode errors
  }
}
