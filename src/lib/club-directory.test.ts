import { describe, expect, it } from "vitest";
import {
  countOwnedClubs,
  isClubDirectoryHidden,
  sortDirectoryClubs,
} from "@/lib/club-directory";
import type { Club } from "@/types/domain";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW_MS = Date.parse("2026-12-14T00:00:00+09:00");

function makeClub(overrides: Partial<Club>): Club {
  return {
    id: 1,
    slug: "test-club",
    name: "테스트 클럽",
    description: "",
    inviteCode: "TEST-0001",
    isPublic: true,
    bankName: "",
    bankAccount: "",
    bankHolder: "",
    scoringRules: { win: 3, draw: 1, loss: 0 },
    ...overrides,
  };
}

describe("club directory lifecycle helpers", () => {
  it("hides untouched test clubs (14+ days, <=1 member, 0 sessions) and 90+ day dormant clubs", () => {
    // 3 days old with 1 member and 0 sessions -> visible
    expect(
      isClubDirectoryHidden(
        {
          createdAt: new Date(NOW_MS - 3 * DAY_MS).toISOString(),
          memberCount: 1,
          sessionCount: 0,
          lastSessionAt: null,
        },
        NOW_MS
      )
    ).toBe(false);

    // 20 days old with 1 member and 0 sessions -> hidden (stale test club)
    expect(
      isClubDirectoryHidden(
        {
          createdAt: new Date(NOW_MS - 20 * DAY_MS).toISOString(),
          memberCount: 1,
          sessionCount: 0,
          lastSessionAt: null,
        },
        NOW_MS
      )
    ).toBe(true);

    // 20 days old with 3 members and 0 sessions -> visible
    expect(
      isClubDirectoryHidden(
        {
          createdAt: new Date(NOW_MS - 20 * DAY_MS).toISOString(),
          memberCount: 3,
          sessionCount: 0,
          lastSessionAt: null,
        },
        NOW_MS
      )
    ).toBe(false);

    // 100 days old with recent session 10 days ago -> visible
    expect(
      isClubDirectoryHidden(
        {
          createdAt: new Date(NOW_MS - 100 * DAY_MS).toISOString(),
          memberCount: 12,
          sessionCount: 8,
          lastSessionAt: new Date(NOW_MS - 10 * DAY_MS).toISOString(),
        },
        NOW_MS
      )
    ).toBe(false);

    // 120 days old with last session 100 days ago -> hidden (dormant)
    expect(
      isClubDirectoryHidden(
        {
          createdAt: new Date(NOW_MS - 120 * DAY_MS).toISOString(),
          memberCount: 10,
          sessionCount: 2,
          lastSessionAt: new Date(NOW_MS - 100 * DAY_MS).toISOString(),
        },
        NOW_MS
      )
    ).toBe(true);

    // Respects explicit server flag when provided
    expect(
      isClubDirectoryHidden({
        createdAt: new Date(NOW_MS - 1 * DAY_MS).toISOString(),
        memberCount: 20,
        sessionCount: 10,
        isDirectoryHidden: true,
      })
    ).toBe(true);
    expect(
      isClubDirectoryHidden({
        createdAt: new Date(NOW_MS - 120 * DAY_MS).toISOString(),
        memberCount: 1,
        sessionCount: 0,
        isDirectoryHidden: false,
      })
    ).toBe(false);
  });

  it("sorts visible clubs with sessions and recent activity above inactive or hidden clubs", () => {
    const stale = makeClub({
      id: 1,
      name: "오래된 테스트방",
      createdAt: new Date(NOW_MS - 20 * DAY_MS).toISOString(),
      memberCount: 1,
      sessionCount: 0,
    });
    const activeNoSession = makeClub({
      id: 2,
      name: "신규 개설 클럽",
      createdAt: new Date(NOW_MS - 1 * DAY_MS).toISOString(),
      memberCount: 4,
      sessionCount: 0,
    });
    const olderSessionClub = makeClub({
      id: 3,
      name: "예전 활동 클럽",
      createdAt: new Date(NOW_MS - 40 * DAY_MS).toISOString(),
      memberCount: 25,
      sessionCount: 5,
      lastSessionAt: new Date(NOW_MS - 10 * DAY_MS).toISOString(),
    });
    const hotClub = makeClub({
      id: 4,
      name: "활발한 클럽",
      createdAt: new Date(NOW_MS - 15 * DAY_MS).toISOString(),
      memberCount: 12,
      sessionCount: 3,
      lastSessionAt: new Date(NOW_MS - 1 * DAY_MS).toISOString(),
    });

    const sorted = sortDirectoryClubs(
      [stale, activeNoSession, olderSessionClub, hotClub],
      NOW_MS
    );

    expect(sorted.map((c) => c.name)).toEqual([
      "활발한 클럽",
      "예전 활동 클럽",
      "신규 개설 클럽",
      "오래된 테스트방",
    ]);
  });

  it("counts only active owner clubs", () => {
    const clubs: Club[] = [
      makeClub({ id: 1, myRole: "owner", myMemberStatus: "active" }),
      makeClub({ id: 2, myRole: "owner", myMemberStatus: "active" }),
      makeClub({ id: 3, myRole: "admin", myMemberStatus: "active" }),
      makeClub({ id: 4, myRole: "member", myMemberStatus: "active" }),
      makeClub({ id: 5, myRole: "owner", myMemberStatus: "pending" }),
    ];

    expect(countOwnedClubs(clubs)).toBe(2);
  });
});
