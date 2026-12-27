import { describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_DELETE_CONFIRM_TEXT,
  clearUserLocalStorage,
  formatOwnedClubsBlockingMessage,
  isAccountDeleteConfirmed,
} from "@/lib/account-deletion";
import { getLastSeenStorageKey } from "@/lib/last-seen";

describe("account deletion helpers", () => {
  it("validates confirmation text strictly", () => {
    expect(isAccountDeleteConfirmed(ACCOUNT_DELETE_CONFIRM_TEXT)).toBe(true);
    expect(isAccountDeleteConfirmed("  회원탈퇴  ")).toBe(true);
    expect(isAccountDeleteConfirmed("DELETE")).toBe(true);
    expect(isAccountDeleteConfirmed("delete")).toBe(true);
    expect(isAccountDeleteConfirmed("")).toBe(false);
    expect(isAccountDeleteConfirmed("탈퇴")).toBe(false);
    expect(isAccountDeleteConfirmed(null)).toBe(false);
    expect(isAccountDeleteConfirmed(undefined)).toBe(false);
  });

  it("formats blocking owned club messages", () => {
    expect(formatOwnedClubsBlockingMessage([])).toContain("방장을 먼저 위임");
    expect(
      formatOwnedClubsBlockingMessage([
        { id: 1, slug: "a", name: "강남 랠리방" },
        { id: 2, slug: "b", name: "송파 테니스" },
      ])
    ).toContain("강남 랠리방, 송파 테니스");
  });

  it("clears all user-scoped localStorage keys", () => {
    const removeItem = vi.fn();
    clearUserLocalStorage({ removeItem }, "user-123");

    expect(removeItem).toHaveBeenCalledWith("tenniswe:profile:user-123");
    expect(removeItem).toHaveBeenCalledWith("tenniswe:profile-region:user-123");
    expect(removeItem).toHaveBeenCalledWith(getLastSeenStorageKey("user-123"));
  });

  it("safely ignores missing storage or storage errors", () => {
    expect(() => clearUserLocalStorage(null, "user-123")).not.toThrow();
    const throwingStorage = {
      removeItem: () => {
        throw new Error("Quota/Security error");
      },
    };
    expect(() => clearUserLocalStorage(throwingStorage, "user-123")).not.toThrow();
  });
});
