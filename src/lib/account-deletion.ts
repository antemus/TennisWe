import { getLastSeenStorageKey } from "@/lib/last-seen";

export const ACCOUNT_DELETE_CONFIRM_TEXT = "회원탈퇴";

export interface OwnedClubBlocker {
  id: number;
  slug: string;
  name: string;
}

export function isAccountDeleteConfirmed(input: unknown): boolean {
  if (typeof input !== "string") return false;
  const trimmed = input.trim();
  return trimmed === ACCOUNT_DELETE_CONFIRM_TEXT || trimmed.toUpperCase() === "DELETE";
}

export function formatOwnedClubsBlockingMessage(clubs: OwnedClubBlocker[]): string {
  const names = clubs
    .map((club) => club.name.trim())
    .filter(Boolean)
    .join(", ");
  if (!names) {
    return "다른 활동 회원이 있는 클럽의 방장을 먼저 위임하거나 클럽을 삭제한 뒤 탈퇴해 주세요.";
  }
  return `방장으로 운영 중인 클럽(${names})에 다른 활동 회원이 있습니다. 먼저 방장을 위임하거나 클럽을 삭제한 뒤 탈퇴해 주세요.`;
}

export function clearUserLocalStorage(
  storage: Pick<Storage, "removeItem"> | null | undefined,
  userId: string
): void {
  if (!storage || !userId) return;
  const keys = [
    `tenniswe:profile:${userId}`,
    `tenniswe:profile-region:${userId}`,
    getLastSeenStorageKey(userId),
    `tenniswe:last-seen:${userId}`,
  ];
  for (const key of keys) {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage access errors in private mode
    }
  }
}
