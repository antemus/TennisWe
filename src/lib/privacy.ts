import type { ClubSnapshot, DemoRole } from "@/types/domain";

export function isClubMemberRole(role: DemoRole): boolean {
  return role === "admin" || role === "member";
}

/**
 * Masks member/participant display names for non-members while preserving
 * an explicit "(게스트)" suffix if present.
 */
export function maskDisplayName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "***";

  const guestSuffix = "(게스트)";
  const hasGuestSuffix = trimmed.endsWith(guestSuffix);
  const core = hasGuestSuffix
    ? trimmed.slice(0, trimmed.length - guestSuffix.length).trim()
    : trimmed;

  const chars = Array.from(core);
  let maskedCore: string;
  if (chars.length <= 1) {
    maskedCore = "*";
  } else if (chars.length === 2) {
    maskedCore = `${chars[0]}*`;
  } else {
    maskedCore = `${chars[0]}${"*".repeat(chars.length - 2)}${chars[chars.length - 1]}`;
  }

  return hasGuestSuffix ? `${maskedCore}${guestSuffix}` : maskedCore;
}

export interface GuestParticipationInfo {
  allowedSessionIds: Set<number>;
  myGuestParticipantIds: Set<number>;
}

/**
 * Resolves which sessions (and settlement participant IDs) a logged-in guest
 * has participated in so they can view those sessions without unmasking the rest of the club.
 */
export function getGuestParticipationInfo(
  snapshot: ClubSnapshot,
  options: {
    mode: "live" | "demo";
    role: DemoRole;
    userId?: string | null;
  }
): GuestParticipationInfo {
  const allowedSessionIds = new Set<number>();
  const myGuestParticipantIds = new Set<number>();

  if (options.role !== "guest") {
    return { allowedSessionIds, myGuestParticipantIds };
  }

  if (options.mode === "demo") {
    for (const p of snapshot.participants) {
      if (
        p.isGuest &&
        (p.status === "confirmed" || p.status === "waitlisted")
      ) {
        allowedSessionIds.add(p.sessionId);
        myGuestParticipantIds.add(p.id);
      }
    }
    return { allowedSessionIds, myGuestParticipantIds };
  }

  if (!options.userId) {
    return { allowedSessionIds, myGuestParticipantIds };
  }

  const myGuestReqIds = new Set(
    snapshot.guestRequests
      .filter((g) => g.userId === options.userId)
      .map((g) => g.id)
  );

  for (const p of snapshot.participants) {
    if (
      p.guestRequestId != null &&
      myGuestReqIds.has(p.guestRequestId) &&
      (p.status === "confirmed" || p.status === "waitlisted")
    ) {
      allowedSessionIds.add(p.sessionId);
      myGuestParticipantIds.add(p.id);
    }
  }

  return { allowedSessionIds, myGuestParticipantIds };
}

export function canViewSessionPrivateData(
  role: DemoRole,
  sessionId: number,
  allowedSessionIds: Set<number>
): boolean {
  if (isClubMemberRole(role)) return true;
  if (role === "guest") return allowedSessionIds.has(sessionId);
  return false;
}
