import { describe, expect, it } from "vitest";
import { getDemoClubSnapshot, migrateLegacyDemoSnapshot } from "@/lib/demo-data";
import {
  canViewRealName,
  canViewSessionPrivateData,
  formatMemberDisplayName,
  getGuestParticipationInfo,
  isClubMemberRole,
  maskDisplayName,
  resolveParticipantRealName,
} from "@/lib/privacy";

describe("privacy helpers", () => {
  it("masks personal names while preserving guest suffix", () => {
    expect(maskDisplayName("박준영")).toBe("박*영");
    expect(maskDisplayName("김철")).toBe("김*");
    expect(maskDisplayName("이준호(게스트)")).toBe("이*호(게스트)");
    expect(maskDisplayName("남궁민수")).toBe("남**수");
  });

  it("identifies club member roles vs guest and anonymous", () => {
    expect(isClubMemberRole("admin")).toBe(true);
    expect(isClubMemberRole("member")).toBe(true);
    expect(isClubMemberRole("guest")).toBe(false);
    expect(isClubMemberRole("anonymous")).toBe(false);
  });

  it("restricts demo and live guest visibility to participated sessions only", () => {
    const snap = getDemoClubSnapshot("gangnam-rally");
    if (!snap) throw new Error("Missing fixture");

    const demoGuest = getGuestParticipationInfo(snap, {
      mode: "demo",
      role: "guest",
    });
    expect(demoGuest.allowedSessionIds.has(3)).toBe(true);
    expect(demoGuest.allowedSessionIds.has(1)).toBe(false);
    expect(demoGuest.myGuestParticipantIds.has(308)).toBe(true);

    expect(canViewSessionPrivateData("guest", 3, demoGuest.allowedSessionIds)).toBe(true);
    expect(canViewSessionPrivateData("guest", 1, demoGuest.allowedSessionIds)).toBe(false);
    expect(canViewSessionPrivateData("anonymous", 3, demoGuest.allowedSessionIds)).toBe(
      false
    );
    expect(canViewSessionPrivateData("member", 1, new Set())).toBe(true);

    const liveSnap = {
      ...snap,
      guestRequests: [
        {
          id: 901,
          clubId: 1,
          sessionId: 3,
          userId: "user-guest-1",
          name: "이준호",
          gender: "M" as const,
          ntrp: 3.0,
          careerMonths: 24,
          phoneLast4: "1111",
          note: "",
          status: "approved" as const,
          createdAt: "2026-12-09T09:00:00+09:00",
        },
      ],
    };

    const liveGuest = getGuestParticipationInfo(liveSnap, {
      mode: "live",
      role: "guest",
      userId: "user-guest-1",
    });
    expect(liveGuest.allowedSessionIds.has(3)).toBe(true);
    expect(liveGuest.myGuestParticipantIds.has(308)).toBe(true);

    const otherGuest = getGuestParticipationInfo(liveSnap, {
      mode: "live",
      role: "guest",
      userId: "other-user",
    });
    expect(otherGuest.allowedSessionIds.size).toBe(0);
  });

  it("controls real-name visibility by role and club setting", () => {
    expect(canViewRealName("admin", { showRealName: false })).toBe(true);
    expect(canViewRealName("admin", { showRealName: true })).toBe(true);
    expect(canViewRealName("member", { showRealName: false })).toBe(false);
    expect(canViewRealName("member", { showRealName: true })).toBe(true);
    expect(canViewRealName("guest", { showRealName: true })).toBe(false);
    expect(canViewRealName("anonymous", { showRealName: true })).toBe(false);

    expect(formatMemberDisplayName("플로우", "조영진", true)).toBe("플로우(조영진)");
    expect(formatMemberDisplayName("플로우", "조영진", false)).toBe("플로우");
    expect(formatMemberDisplayName("조영진", "조영진", true)).toBe("조영진");
    expect(formatMemberDisplayName("플로우", "", true)).toBe("플로우");

    // Guest suffix formatting preserves "(게스트)" after real name
    expect(formatMemberDisplayName("플로우(게스트)", "조영진", true)).toBe(
      "플로우(조영진)(게스트)"
    );
    expect(formatMemberDisplayName("조영진(게스트)", "조영진", true)).toBe(
      "조영진(게스트)"
    );
    expect(formatMemberDisplayName("플로우(게스트)", "조영진", false)).toBe(
      "플로우(게스트)"
    );

    const memberMap = new Map([[1, { depositorName: "박준영" }]]);
    const guestMap = new Map([[901, { depositorName: "조영진" }]]);
    expect(
      resolveParticipantRealName(
        { memberId: 1, guestRequestId: null },
        memberMap,
        guestMap
      )
    ).toBe("박준영");
    expect(
      resolveParticipantRealName(
        { memberId: null, guestRequestId: 901 },
        memberMap,
        guestMap
      )
    ).toBe("조영진");
    expect(
      resolveParticipantRealName(
        { memberId: null, guestRequestId: 901, depositorName: "홍길동" },
        memberMap,
        guestMap
      )
    ).toBe("홍길동");
  });

  it("migrates legacy cached gangnam-rally snapshots without depositorName", () => {
    const current = getDemoClubSnapshot("gangnam-rally");
    if (!current) throw new Error("Missing fixture");

    const legacy = {
      ...current,
      club: { ...current.club, showRealName: true },
      members: current.members.map((m) => ({
        ...m,
        nickname: m.depositorName ?? m.nickname,
        depositorName: undefined,
      })),
      participants: current.participants.map((p) => {
        const matched = current.members.find((m) => m.id === p.memberId);
        return matched?.depositorName ? { ...p, displayName: matched.depositorName } : p;
      }),
      settlementItems: current.settlementItems.map((item) => {
        const part = current.participants.find((p) => p.id === item.participantId);
        const matched = current.members.find((m) => m.id === part?.memberId);
        return matched?.depositorName ? { ...item, displayName: matched.depositorName } : item;
      }),
      membershipDues: current.membershipDues.map((due) => {
        const matched = current.members.find((m) => m.id === due.memberId);
        return matched?.depositorName ? { ...due, memberName: matched.depositorName } : due;
      }),
    };

    const { snapshot: migrated, changed } = migrateLegacyDemoSnapshot(legacy);
    expect(changed).toBe(true);
    expect(migrated.club.showRealName).toBe(true);
    expect(migrated.members[0].nickname).toBe("랠리킹");
    expect(migrated.members[0].depositorName).toBe("박준영");
    expect(migrated.participants[0].displayName).toBe("랠리킹");
    expect(migrated.settlementItems[4].displayName).toBe("발리마스터");
    expect(migrated.membershipDues[0].memberName).toBe("랠리킹");

    const secondPass = migrateLegacyDemoSnapshot(migrated);
    expect(secondPass.changed).toBe(false);
  });
});
