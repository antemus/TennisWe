import type {
  Club,
  ClubMember,
  ClubSnapshot,
  DemoRole,
  GuestRequest,
  SessionParticipant,
  TennisSession,
} from "@/types/domain";

export function isClubMemberRole(role: DemoRole): boolean {
  return role === "admin" || role === "member";
}

export function canViewClubMemberCount(options: {
  isAuthenticated: boolean;
  isPublic: boolean;
  isJoinedMember: boolean;
}): boolean {
  if (!options.isAuthenticated) return false;
  if (!options.isPublic && !options.isJoinedMember) return false;
  return true;
}

/**
 * Admins always see real names regardless of club visibility setting.
 * Regular members see real names only when `club.showRealName` is enabled.
 * Guests and anonymous users never see real names.
 */
export function canViewRealName(
  role: DemoRole,
  club: Pick<Club, "showRealName">
): boolean {
  if (role === "admin") return true;
  if (role === "member") return Boolean(club.showRealName);
  return false;
}

export function formatMemberDisplayName(
  nickname: string,
  realName?: string | null,
  showRealName = false
): string {
  const cleanNick = nickname.trim();
  const cleanReal = (realName ?? "").trim();
  const guestSuffix = "(게스트)";
  const hasGuestSuffix = cleanNick.endsWith(guestSuffix);
  const coreNick = hasGuestSuffix
    ? cleanNick.slice(0, cleanNick.length - guestSuffix.length).trim()
    : cleanNick;
  if (showRealName && cleanReal && cleanReal !== coreNick) {
    return hasGuestSuffix
      ? `${coreNick}(${cleanReal})${guestSuffix}`
      : `${coreNick}(${cleanReal})`;
  }
  return cleanNick;
}

export function resolveParticipantRealName(
  participant: Pick<
    SessionParticipant,
    "memberId" | "guestRequestId" | "depositorName"
  >,
  memberMap: Map<number, Pick<ClubMember, "depositorName">>,
  guestRequestMap?: Map<number, Pick<GuestRequest, "depositorName">>
): string | null {
  if (participant.memberId != null) {
    return memberMap.get(participant.memberId)?.depositorName ?? null;
  }
  if (participant.depositorName?.trim()) {
    return participant.depositorName.trim();
  }
  if (participant.guestRequestId != null && guestRequestMap) {
    return guestRequestMap.get(participant.guestRequestId)?.depositorName ?? null;
  }
  return null;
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

export function resolveSessionCreatorDisplay(
  session: Pick<
    TennisSession,
    "createdBy" | "createdByMemberId" | "createdByName"
  >,
  members: readonly Pick<
    ClubMember,
    "id" | "userId" | "nickname" | "depositorName" | "role"
  >[],
  options: {
    showRealName: boolean;
    maskForNonMember: boolean;
  }
): string | null {
  let matched:
    | Pick<ClubMember, "id" | "userId" | "nickname" | "depositorName" | "role">
    | undefined;

  if (session.createdByMemberId != null) {
    matched = members.find((m) => m.id === session.createdByMemberId);
  }
  if (!matched && session.createdBy) {
    matched = members.find((m) => Boolean(m.userId) && m.userId === session.createdBy);
  }
  if (!matched && session.createdBy === "demo-admin") {
    matched =
      members.find((m) => m.role === "owner") ??
      members.find((m) => m.role === "admin");
  }
  if (!matched && session.createdBy?.startsWith("demo-member-")) {
    const parsedId = Number(session.createdBy.slice("demo-member-".length));
    if (Number.isFinite(parsedId)) {
      matched = members.find((m) => m.id === parsedId);
    }
  }

  let label: string | null = null;
  if (matched) {
    label = formatMemberDisplayName(
      matched.nickname,
      matched.depositorName,
      options.showRealName
    );
  } else if (session.createdByName?.trim()) {
    label = session.createdByName.trim();
  }

  if (!label) return null;
  return options.maskForNonMember ? maskDisplayName(label) : label;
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
