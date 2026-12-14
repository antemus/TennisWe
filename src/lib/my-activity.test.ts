import { describe, expect, it } from "vitest";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import {
  buildDemoMyActivity,
  EMPTY_MY_ACTIVITY,
  splitUpcomingAndPastCreatedSessions,
  splitUpcomingAndPastParticipations,
  summarizeMyActivityCounts,
} from "@/lib/my-activity";
import type { MyActivitySummary } from "@/types/domain";

describe("my-activity helpers", () => {
  it("splits upcoming and past participations by status and endsAt", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    const { upcoming, past } = splitUpcomingAndPastParticipations(
      [
        {
          participantId: 1,
          sessionId: 101,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          sessionType: "flash",
          sessionTitle: "나중 모임",
          startsAt: "2026-12-20T10:00:00Z",
          endsAt: "2026-12-20T12:00:00Z",
          location: "코트A",
          courtInfo: "",
          capacity: 8,
          sessionStatus: "open",
          participantStatus: "confirmed",
          isGuest: false,
          displayName: "회원",
        },
        {
          participantId: 2,
          sessionId: 102,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          sessionType: "regular",
          sessionTitle: "먼저 모임",
          startsAt: "2026-12-16T10:00:00Z",
          endsAt: "2026-12-16T12:00:00Z",
          location: "코트B",
          courtInfo: "",
          capacity: 8,
          sessionStatus: "closed",
          participantStatus: "waitlisted",
          waitlistOrder: 1,
          isGuest: true,
          displayName: "게스트",
        },
        {
          participantId: 3,
          sessionId: 103,
          clubId: 2,
          clubSlug: "b",
          clubName: "B클럽",
          sessionType: "flash",
          sessionTitle: "종료된 모임",
          startsAt: "2026-12-10T10:00:00Z",
          endsAt: "2026-12-10T12:00:00Z",
          location: "코트C",
          courtInfo: "",
          capacity: 8,
          sessionStatus: "completed",
          participantStatus: "confirmed",
          isGuest: false,
          displayName: "회원",
        },
      ],
      now
    );

    expect(upcoming.map((s) => s.sessionId)).toEqual([102, 101]);
    expect(past.map((s) => s.sessionId)).toEqual([103]);
  });

  it("summarizes unpaid amounts, pending applications, and active clubs", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    const sample: MyActivitySummary = {
      memberships: [
        {
          memberId: 1,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          clubRegion: "서울",
          clubIsPublic: true,
          nickname: "플로우",
          role: "member",
          ntrp: 3.0,
          eloRating: 1200,
          status: "active",
          joinedAt: "2026-12-01T00:00:00Z",
        },
        {
          memberId: 2,
          clubId: 2,
          clubSlug: "b",
          clubName: "B클럽",
          clubRegion: "울산",
          clubIsPublic: false,
          nickname: "플로우",
          role: "member",
          ntrp: 3.0,
          eloRating: 1200,
          status: "pending",
          joinedAt: "2026-12-02T00:00:00Z",
        },
      ],
      guestRequests: [
        {
          id: 10,
          clubId: 3,
          clubSlug: "c",
          clubName: "C클럽",
          sessionId: 99,
          sessionTitle: "번개",
          sessionStartsAt: "2026-12-18T10:00:00Z",
          sessionEndsAt: "2026-12-18T12:00:00Z",
          sessionLocation: "문수",
          sessionStatus: "open",
          name: "플로우",
          status: "pending",
          note: "",
          createdAt: "2026-12-14T00:00:00Z",
        },
      ],
      participations: [
        {
          participantId: 1,
          sessionId: 50,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          sessionType: "regular",
          sessionTitle: "정기",
          startsAt: "2026-12-20T09:00:00Z",
          endsAt: "2026-12-20T12:00:00Z",
          location: "코트",
          courtInfo: "",
          capacity: 8,
          sessionStatus: "open",
          participantStatus: "confirmed",
          isGuest: false,
          displayName: "플로우",
        },
      ],
      createdSessions: [
        {
          sessionId: 50,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          sessionType: "regular",
          sessionTitle: "정기",
          startsAt: "2026-12-20T09:00:00Z",
          endsAt: "2026-12-20T12:00:00Z",
          location: "코트",
          courtInfo: "",
          capacity: 8,
          sessionStatus: "open",
          guestRecruit: false,
          confirmedCount: 4,
          waitlistedCount: 0,
          pendingGuestCount: 0,
        },
        {
          sessionId: 51,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          sessionType: "flash",
          sessionTitle: "내가 만든 번개",
          startsAt: "2026-12-22T19:00:00Z",
          endsAt: "2026-12-22T21:00:00Z",
          location: "야간코트",
          courtInfo: "",
          capacity: 6,
          sessionStatus: "open",
          guestRecruit: true,
          confirmedCount: 2,
          waitlistedCount: 0,
          pendingGuestCount: 1,
        },
      ],
      settlementItems: [
        {
          itemId: 1,
          settlementId: 10,
          sessionId: 50,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          sessionTitle: "정기",
          startsAt: "2026-12-10T09:00:00Z",
          amount: 12000,
          isPaid: false,
          paymentRequested: false,
          bankInfo: "카카오뱅크 3333",
          isGuest: false,
        },
        {
          itemId: 2,
          settlementId: 11,
          sessionId: 49,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          sessionTitle: "이전",
          startsAt: "2026-12-01T09:00:00Z",
          amount: 10000,
          isPaid: true,
          paymentRequested: false,
          bankInfo: "카카오뱅크 3333",
          isGuest: false,
        },
      ],
      membershipDues: [
        {
          dueId: 7,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          periodKey: "2026-12",
          amount: 30000,
          isPaid: false,
          paymentRequested: false,
          note: "",
          bankInfo: "카카오뱅크 3333",
        },
      ],
    };

    const counts = summarizeMyActivityCounts(sample, now);
    expect(counts.upcomingParticipationCount).toBe(1);
    expect(counts.upcomingCreatedSessionCount).toBe(2);
    expect(counts.upcomingMySessionCount).toBe(2);
    expect(counts.unpaidSettlementCount).toBe(1);
    expect(counts.unpaidSettlementAmount).toBe(12000);
    expect(counts.unpaidDuesCount).toBe(1);
    expect(counts.unpaidDuesAmount).toBe(30000);
    expect(counts.totalUnpaidCount).toBe(2);
    expect(counts.totalUnpaidAmount).toBe(42000);
    expect(counts.pendingMembershipCount).toBe(1);
    expect(counts.pendingGuestRequestCount).toBe(1);
    expect(counts.pendingApplicationCount).toBe(2);
    expect(counts.activeClubCount).toBe(1);
  });

  it("splits upcoming and past created sessions cleanly", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    const { upcoming, past } = splitUpcomingAndPastCreatedSessions(
      [
        {
          sessionId: 1,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          sessionType: "flash",
          sessionTitle: "뒤 모임",
          startsAt: "2026-12-20T10:00:00Z",
          endsAt: "2026-12-20T12:00:00Z",
          location: "코트1",
          courtInfo: "",
          capacity: 8,
          sessionStatus: "open",
          guestRecruit: true,
          confirmedCount: 3,
          waitlistedCount: 0,
          pendingGuestCount: 1,
        },
        {
          sessionId: 2,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          sessionType: "regular",
          sessionTitle: "앞 모임",
          startsAt: "2026-12-16T10:00:00Z",
          endsAt: "2026-12-16T12:00:00Z",
          location: "코트2",
          courtInfo: "",
          capacity: 8,
          sessionStatus: "closed",
          guestRecruit: false,
          confirmedCount: 8,
          waitlistedCount: 2,
          pendingGuestCount: 0,
        },
        {
          sessionId: 3,
          clubId: 1,
          clubSlug: "a",
          clubName: "A클럽",
          sessionType: "flash",
          sessionTitle: "지난 모임",
          startsAt: "2026-12-10T10:00:00Z",
          endsAt: "2026-12-10T12:00:00Z",
          location: "코트3",
          courtInfo: "",
          capacity: 8,
          sessionStatus: "completed",
          guestRecruit: false,
          confirmedCount: 8,
          waitlistedCount: 0,
          pendingGuestCount: 0,
        },
      ],
      now
    );

    expect(upcoming.map((s) => s.sessionId)).toEqual([2, 1]);
    expect(past.map((s) => s.sessionId)).toEqual([3]);
  });

  it("builds demo activity for admin, member, guest, and anonymous roles", () => {
    const snapshot = getDemoClubSnapshot("gangnam-rally");
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;

    expect(buildDemoMyActivity(snapshot, "anonymous", 1)).toEqual(EMPTY_MY_ACTIVITY);

    const adminAct = buildDemoMyActivity(snapshot, "admin", 1);
    expect(adminAct.createdSessions.length).toBe(snapshot.sessions.length);

    const memberAct = buildDemoMyActivity(snapshot, "member", 2);
    expect(memberAct.memberships.length).toBe(1);
    expect(memberAct.participations.length).toBeGreaterThan(0);
    expect(memberAct.createdSessions).toEqual([]);

    const memberCreatedSnapshot = {
      ...snapshot,
      sessions: [
        ...snapshot.sessions,
        {
          ...snapshot.sessions[0],
          id: 999,
          title: "정회원 등록 번개",
          createdBy: "demo-member-2",
        },
      ],
    };
    const memberWithCreated = buildDemoMyActivity(
      memberCreatedSnapshot,
      "member",
      2
    );
    expect(memberWithCreated.createdSessions.map((s) => s.sessionId)).toEqual([
      999,
    ]);

    const guestAct = buildDemoMyActivity(snapshot, "guest", 2);
    expect(guestAct.memberships).toEqual([]);
    expect(guestAct.guestRequests.length).toBeGreaterThan(0);
    expect(guestAct.createdSessions).toEqual([]);
  });
});
