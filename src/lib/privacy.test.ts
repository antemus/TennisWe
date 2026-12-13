import { describe, expect, it } from "vitest";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import {
  canViewSessionPrivateData,
  getGuestParticipationInfo,
  isClubMemberRole,
  maskDisplayName,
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
});
