import type { Club } from "@/types/domain";

export const MAX_OWNED_CLUBS_PER_USER = 3;
export const STALE_TEST_CLUB_DAYS = 14;
export const DORMANT_CLUB_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

function parseTimeMs(value?: string | null): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Determines whether a club should be hidden from the public home directory
 * due to being an untouched test club (14+ days, <=1 member, 0 sessions)
 * or dormant for 90+ days. Members can still access it via "내 가입 클럽" or invite link.
 */
export function isClubDirectoryHidden(
  club: Pick<
    Club,
    | "createdAt"
    | "memberCount"
    | "sessionCount"
    | "lastSessionAt"
    | "isDirectoryHidden"
  >,
  nowMs = Date.now()
): boolean {
  if (typeof club.isDirectoryHidden === "boolean") {
    return club.isDirectoryHidden;
  }

  const createdMs = parseTimeMs(club.createdAt);
  if (createdMs === null) {
    return false;
  }

  const memberCount = club.memberCount ?? 0;
  const sessionCount = club.sessionCount ?? 0;
  const staleCutoffMs = nowMs - STALE_TEST_CLUB_DAYS * DAY_MS;

  if (createdMs < staleCutoffMs && memberCount <= 1 && sessionCount === 0) {
    return true;
  }

  const dormantCutoffMs = nowMs - DORMANT_CLUB_DAYS * DAY_MS;
  const lastActivityMs = parseTimeMs(club.lastSessionAt) ?? createdMs;
  if (createdMs < dormantCutoffMs && lastActivityMs < dormantCutoffMs) {
    return true;
  }

  return false;
}

/**
 * Sorts directory clubs by activity: visible first, has sessions first,
 * most recent activity first, higher member count, then newest createdAt.
 */
export function sortDirectoryClubs(clubs: Club[], nowMs = Date.now()): Club[] {
  return [...clubs].sort((a, b) => {
    const aHidden = isClubDirectoryHidden(a, nowMs) ? 1 : 0;
    const bHidden = isClubDirectoryHidden(b, nowMs) ? 1 : 0;
    if (aHidden !== bHidden) return aHidden - bHidden;

    const aHasSession = (a.sessionCount ?? 0) > 0 ? 1 : 0;
    const bHasSession = (b.sessionCount ?? 0) > 0 ? 1 : 0;
    if (aHasSession !== bHasSession) return bHasSession - aHasSession;

    const aActivity =
      parseTimeMs(a.lastSessionAt) ?? parseTimeMs(a.createdAt) ?? 0;
    const bActivity =
      parseTimeMs(b.lastSessionAt) ?? parseTimeMs(b.createdAt) ?? 0;
    if (aActivity !== bActivity) return bActivity - aActivity;

    const aMembers = a.memberCount ?? 0;
    const bMembers = b.memberCount ?? 0;
    if (aMembers !== bMembers) return bMembers - aMembers;

    const aCreated = parseTimeMs(a.createdAt) ?? 0;
    const bCreated = parseTimeMs(b.createdAt) ?? 0;
    return bCreated - aCreated;
  });
}

export function countOwnedClubs(clubs: Club[]): number {
  return clubs.filter(
    (club) => club.myRole === "owner" && club.myMemberStatus === "active"
  ).length;
}
