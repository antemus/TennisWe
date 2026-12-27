import { describe, expect, it } from "vitest";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import {
  applyAutoSessionStatuses,
  cancelParticipationInSnapshot,
  createSessionInSnapshot,
  isSessionActiveOrUpcoming,
  joinSessionInSnapshot,
  matchesSessionPeriodFilter,
  matchesSessionStatusFilter,
  pickNextUpcomingSession,
  resolveAutoSessionStatus,
  reviewGuestRequestInSnapshot,
  sortClubSessions,
  submitGuestRequestInSnapshot,
  updateSessionInSnapshot,
  updateSessionStatusInSnapshot,
} from "@/lib/session-engine";

function loadFixture() {
  const snapshot = getDemoClubSnapshot("gangnam-rally");
  if (!snapshot) throw new Error("Missing demo fixture");
  return structuredClone(snapshot);
}

describe("session-engine", () => {
  it("creates a new open session and updates its status", () => {
    const initial = loadFixture();
    const { snapshot, session } = createSessionInSnapshot(initial, {
      type: "flash",
      title: "토요 아침 번개 · 반포종합",
      startsAt: "2026-12-19T08:00:00+09:00",
      endsAt: "2026-12-19T10:00:00+09:00",
      location: "반포종합운동장 테니스장",
      courtInfo: "5·6번 코트",
      courtCount: 2,
      capacity: 8,
      minNtrp: 2.5,
      maxNtrp: 4.0,
      memberFee: 10000,
      guestFee: 14000,
      notice: "KDK 진행",
    });

    expect(session.id).toBe(4);
    expect(session.status).toBe("open");
    expect(snapshot.sessions[0].title).toBe("토요 아침 번개 · 반포종합");

    const closed = updateSessionStatusInSnapshot(snapshot, session.id, "closed");
    expect(closed.sessions.find((s) => s.id === session.id)?.status).toBe("closed");

    const { session: edited } = updateSessionInSnapshot(closed, session.id, {
      type: "flash",
      title: "토요 아침 번개 (수정)",
      startsAt: "2026-12-19T09:00:00+09:00",
      endsAt: "2026-12-19T11:00:00+09:00",
      location: "양재시민의숲",
      courtInfo: "1·2번 코트",
      courtCount: 2,
      capacity: 10,
      minNtrp: 2.0,
      maxNtrp: 3.5,
      feeType: "free",
      memberFee: 10000,
      guestFee: 14000,
      notice: "수정 공지",
    });
    expect(edited.title).toBe("토요 아침 번개 (수정)");
    expect(edited.capacity).toBe(10);
    expect(edited.feeType).toBe("free");
    expect(edited.memberFee).toBe(0);
    expect(edited.guestFee).toBe(0);

    const { session: splitSession } = createSessionInSnapshot(closed, {
      type: "flash",
      title: "1/N 번개",
      startsAt: "2026-12-20T19:00:00+09:00",
      endsAt: "2026-12-20T21:00:00+09:00",
      location: "남구 코트",
      courtInfo: "3번",
      courtCount: 1,
      capacity: 4,
      feeType: "split_n",
      memberFee: 9999,
      guestFee: 15000,
      guestRecruit: true,
      guestSlots: 2,
      settlementConfig: {
        courtFee: 40000,
        ballFee: 10000,
        splitMode: "equal",
        roundingUnit: 100,
        bankInfo: "카카오뱅크 3333-01",
      },
    });
    expect(splitSession.feeType).toBe("split_n");
    expect(splitSession.memberFee).toBe(0);
    expect(splitSession.guestFee).toBe(15000);
    expect(splitSession.guestRecruit).toBe(true);
    expect(splitSession.guestSlots).toBe(2);
    expect(splitSession.settlementConfig?.courtFee).toBe(40000);
    expect(splitSession.settlementConfig?.splitMode).toBe("equal");
  });

  it("confirms join when capacity remains and prevents joining closed sessions or duplicating", () => {
    const initial = loadFixture();
    // Session 2 has 9 confirmed / 12 capacity; member 10 (드롭샷빈) is not joined yet
    const first = joinSessionInSnapshot(initial, 2, 10);
    expect(first.outcome).toBe("confirmed");
    expect(first.participant.status).toBe("confirmed");

    const dup = joinSessionInSnapshot(first.snapshot, 2, 10);
    expect(dup.outcome).toBe("already_joined");

    const closed = updateSessionStatusInSnapshot(first.snapshot, 2, "closed");
    expect(() => joinSessionInSnapshot(closed, 2, 1)).toThrow("모집 중인 모임만");
  });

  it("places joiners onto waitlist when full and auto-promotes #1 when confirmed cancels", () => {
    const initial = loadFixture();
    // Session 1 has 8 confirmed / 8 capacity and 2 waitlisted (109: 백핸드호 #1, 110: 드롭샷빈 #2)
    // Cancel confirmed participant 101 (랠리킹)
    const { snapshot: afterCancel, canceled, promoted } = cancelParticipationInSnapshot(
      initial,
      1,
      101
    );

    expect(canceled.status).toBe("canceled");
    expect(promoted?.id).toBe(109);
    expect(promoted?.displayName).toBe("백핸드호");
    expect(promoted?.status).toBe("confirmed");

    const remainingWaitlist = afterCancel.participants.filter(
      (p) => p.sessionId === 1 && p.status === "waitlisted"
    );
    expect(remainingWaitlist).toHaveLength(1);
    expect(remainingWaitlist[0].displayName).toBe("드롭샷빈");
    expect(remainingWaitlist[0].waitlistOrder).toBe(1);

    // Re-joining Session 1 now that it is full again (8 confirmed) puts 랠리킹 at waitlist #2
    const rejoin = joinSessionInSnapshot(afterCancel, 1, 1);
    expect(rejoin.outcome).toBe("waitlisted");
    expect(rejoin.participant.waitlistOrder).toBe(2);
  });

  it("renumbers remaining waitlisters when a waitlisted participant cancels", () => {
    const initial = loadFixture();
    const { snapshot, promoted } = cancelParticipationInSnapshot(initial, 1, 109);
    expect(promoted).toBeNull();

    const remaining = snapshot.participants.filter(
      (p) => p.sessionId === 1 && p.status === "waitlisted"
    );
    expect(remaining).toHaveLength(1);
    expect(remaining[0].displayName).toBe("드롭샷빈");
    expect(remaining[0].waitlistOrder).toBe(1);
  });

  it("submits guest requests and handles approval into confirmed vs waitlist and rejection", () => {
    const initial = loadFixture();
    const { snapshot: withReq, request } = submitGuestRequestInSnapshot(initial, {
      sessionId: 2,
      name: "김테니",
      gender: "F",
      ntrp: 3.0,
      careerMonths: 24,
      phoneLast4: "9012",
      note: "오픈채팅 보고 신청합니다",
    });
    expect(request.status).toBe("pending");

    // Approve into Session 2 (9/12 confirmed -> confirmed)
    const approved = reviewGuestRequestInSnapshot(withReq, request.id, "approved");
    expect(approved.request.status).toBe("approved");
    expect(approved.addedParticipant?.status).toBe("confirmed");
    expect(approved.addedParticipant?.displayName).toBe("김테니(게스트)");

    // Approve existing pending guest #1 into full Session 1 -> waitlisted #3
    const approvedWait = reviewGuestRequestInSnapshot(approved.snapshot, 1, "approved");
    expect(approvedWait.addedParticipant?.status).toBe("waitlisted");
    expect(approvedWait.addedParticipant?.waitlistOrder).toBe(3);

    // Reject existing pending guest #2 -> no participant added
    const rejected = reviewGuestRequestInSnapshot(approvedWait.snapshot, 2, "rejected");
    expect(rejected.request.status).toBe("rejected");
    expect(rejected.addedParticipant).toBeNull();
  });

  it("allows club members to submit multiple proxy guest requests without userId conflict", () => {
    const initial = loadFixture();
    // Member #1 already participates in Session 2 and can submit two different friends as proxy guests
    const firstFriend = submitGuestRequestInSnapshot(initial, {
      sessionId: 2,
      userId: "member-uid-1",
      name: "지인A",
      gender: "M",
      ntrp: 3.5,
      careerMonths: 36,
      phoneLast4: "1111",
      note: "동반 지인",
      isProxyByMember: true,
    });
    expect(firstFriend.request.userId).toBeNull();

    const secondFriend = submitGuestRequestInSnapshot(firstFriend.snapshot, {
      sessionId: 2,
      userId: "member-uid-1",
      name: "지인B",
      gender: "F",
      ntrp: 3.0,
      careerMonths: 24,
      phoneLast4: "2222",
      note: "동반 지인2",
      isProxyByMember: true,
    });
    expect(secondFriend.request.userId).toBeNull();
  });

  it("auto-closes full sessions, reopens on cancel, and completes expired sessions", () => {
    const initial = loadFixture();
    // Create an open session with capacity 2
    const { snapshot: withCap2, session } = createSessionInSnapshot(initial, {
      type: "flash",
      title: "자동 마감 테스트",
      startsAt: "2026-12-25T19:00:00+09:00",
      endsAt: "2026-12-25T21:00:00+09:00",
      location: "올림픽공원",
      courtInfo: "1번",
      courtCount: 1,
      capacity: 2,
      memberFee: 0,
      guestFee: 0,
    });

    const j1 = joinSessionInSnapshot(withCap2, session.id, 1);
    expect(j1.snapshot.sessions.find((s) => s.id === session.id)?.status).toBe("open");

    // 2nd member fills capacity -> status becomes closed automatically
    const j2 = joinSessionInSnapshot(j1.snapshot, session.id, 2);
    expect(j2.outcome).toBe("confirmed");
    expect(j2.snapshot.sessions.find((s) => s.id === session.id)?.status).toBe("closed");

    // 3rd member can still join waitlist even while closed due to capacity
    const j3 = joinSessionInSnapshot(j2.snapshot, session.id, 3);
    expect(j3.outcome).toBe("waitlisted");

    // Cancel waitlisted -> still full (2/2) -> stays closed
    const cancelWait = cancelParticipationInSnapshot(j3.snapshot, session.id, j3.participant.id);
    expect(cancelWait.snapshot.sessions.find((s) => s.id === session.id)?.status).toBe("closed");

    // Cancel confirmed -> 1/2 -> reopens to open
    const cancelConf = cancelParticipationInSnapshot(
      cancelWait.snapshot,
      session.id,
      j1.participant.id
    );
    expect(cancelConf.snapshot.sessions.find((s) => s.id === session.id)?.status).toBe("open");

    // Time expiry -> completed
    const afterEndMs = Date.parse("2026-12-25T21:01:00+09:00");
    expect(resolveAutoSessionStatus(session, 1, afterEndMs)).toBe("completed");
    const expiredSnap = applyAutoSessionStatuses(cancelConf.snapshot, afterEndMs);
    expect(expiredSnap.sessions.find((s) => s.id === session.id)?.status).toBe("completed");
  });

  it("removes unpaid settlement on session cancel and blocks canceling when paid items exist", () => {
    const initial = loadFixture();
    const unpaidSnap = {
      ...initial,
      settlements: [
        ...initial.settlements,
        {
          id: 77,
          sessionId: 1,
          clubId: 1,
          totalAmount: 20000,
          breakdown: [{ label: "코트비", amount: 20000 }],
          roundingUnit: 100,
          bankInfo: "카카오뱅크 1234",
          status: "open" as const,
        },
      ],
      settlementItems: [
        ...initial.settlementItems,
        {
          id: 771,
          settlementId: 77,
          participantId: 101,
          displayName: "회원A",
          weight: 1,
          amount: 20000,
          isPaid: false,
        },
      ],
    };

    const canceledUnpaid = updateSessionStatusInSnapshot(
      unpaidSnap,
      1,
      "canceled",
      "우천"
    );
    expect(canceledUnpaid.sessions.find((s) => s.id === 1)?.status).toBe("canceled");
    expect(canceledUnpaid.settlements.find((st) => st.id === 77)).toBeUndefined();
    expect(
      canceledUnpaid.settlementItems.filter((item) => item.settlementId === 77)
    ).toHaveLength(0);

    const paidSnap = {
      ...unpaidSnap,
      settlementItems: unpaidSnap.settlementItems.map((item) =>
        item.id === 771 ? { ...item, isPaid: true } : item
      ),
    };
    expect(() =>
      updateSessionStatusInSnapshot(paidSnap, 1, "canceled", "우천")
    ).toThrow("이미 입금 완료된 정산 내역이 있어 모임을 취소할 수 없습니다.");
  });

  it("prevents duplicate guest requests for the same session and handles canceled reason", () => {
    const initial = loadFixture();
    const first = submitGuestRequestInSnapshot(initial, {
      sessionId: 2,
      userId: "user-123",
      name: "게스트유저",
      gender: "M",
      ntrp: 3.0,
      careerMonths: 12,
      careerStartYm: "2025-12",
      phoneLast4: "1234",
      note: "첫 신청",
    });

    expect(() =>
      submitGuestRequestInSnapshot(first.snapshot, {
        sessionId: 2,
        userId: "user-123",
        name: "다른이름",
        gender: "M",
        ntrp: 3.0,
        careerMonths: 12,
        phoneLast4: "9999",
        note: "중복 신청",
      })
    ).toThrow("이미 이 모임에 게스트 신청을 제출했습니다.");

    const canceled = updateSessionStatusInSnapshot(
      first.snapshot,
      2,
      "canceled",
      "우천"
    );
    const canceledSession = canceled.sessions.find((s) => s.id === 2)!;
    expect(canceledSession.status).toBe("canceled");
    expect(canceledSession.cancelReason).toBe("우천");

    expect(() => joinSessionInSnapshot(canceled, 2, 1)).toThrow(
      "취소된 모임입니다."
    );
  });

  it("closes open sessions at startsAt, completes at endsAt, and allows proxy guest requests when closed", () => {
    const initial = loadFixture();
    const { snapshot: withSess, session } = createSessionInSnapshot(initial, {
      type: "flash",
      title: "모집상태 라이프사이클",
      startsAt: "2026-12-26T10:00:00+09:00",
      endsAt: "2026-12-26T12:00:00+09:00",
      location: "올림픽공원",
      courtInfo: "1번",
      courtCount: 1,
      capacity: 4,
      memberFee: 0,
      guestFee: 0,
    });

    const beforeStart = Date.parse("2026-12-26T09:30:00+09:00");
    const duringSession = Date.parse("2026-12-26T10:30:00+09:00");
    const afterEnd = Date.parse("2026-12-26T12:30:00+09:00");

    expect(resolveAutoSessionStatus(session, 1, beforeStart)).toBe("open");
    expect(resolveAutoSessionStatus(session, 4, beforeStart)).toBe("closed");
    expect(resolveAutoSessionStatus(session, 1, duringSession)).toBe("closed");
    expect(resolveAutoSessionStatus(session, 1, afterEnd)).toBe("completed");

    // Closed session rejects external guest requests, but allows member proxy guest requests
    const closedSnap = updateSessionStatusInSnapshot(withSess, session.id, "closed");
    expect(() =>
      submitGuestRequestInSnapshot(closedSnap, {
        sessionId: session.id,
        userId: "ext-guest-1",
        name: "외부인",
        gender: "M",
        ntrp: 3.0,
        careerMonths: 12,
        phoneLast4: "1234",
        note: "",
        isProxyByMember: false,
      })
    ).toThrow("모집 중인 모임만");

    const proxyRes = submitGuestRequestInSnapshot(closedSnap, {
      sessionId: session.id,
      userId: "member-uid",
      name: "지인게스트",
      gender: "F",
      ntrp: 3.0,
      careerMonths: 24,
      phoneLast4: "5678",
      note: "동반 지인",
      isProxyByMember: true,
    });
    expect(proxyRes.request.status).toBe("pending");
    expect(proxyRes.request.userId).toBeNull();
  });

  it("records pre vs post cancellation status and clears it on re-join", () => {
    const initial = loadFixture();
    const session2 = initial.sessions.find((s) => s.id === 2)!;
    const startsMs = Date.parse(session2.startsAt);
    // AM session default cutoff is 12h before start
    const beforeDeadline = startsMs - 15 * 60 * 60 * 1000;
    const afterDeadline = startsMs - 90 * 60 * 1000;

    // Participant 201 is confirmed in Session 2
    const preCancel = cancelParticipationInSnapshot(initial, 2, 201, beforeDeadline);
    expect(preCancel.canceled.cancelStatus).toBe("pre");

    // Re-join resets cancelStatus
    const rejoined = joinSessionInSnapshot(preCancel.snapshot, 2, 1);
    expect(rejoined.participant.cancelStatus).toBe("none");

    // Cancel after deadline -> post
    const postCancel = cancelParticipationInSnapshot(
      rejoined.snapshot,
      2,
      rejoined.participant.id,
      afterDeadline
    );
    expect(postCancel.canceled.cancelStatus).toBe("post");
  });

  it("blocks canceling on completed or canceled sessions and cleans up unpaid settlement items only", () => {
    const initial = loadFixture();
    const completed = updateSessionStatusInSnapshot(initial, 1, "completed");
    expect(() => cancelParticipationInSnapshot(completed, 1, 101)).toThrow(
      "종료되거나 취소된 모임은 참석 취소를 할 수 없습니다."
    );

    const canceled = updateSessionStatusInSnapshot(initial, 1, "canceled");
    expect(() => cancelParticipationInSnapshot(canceled, 1, 101)).toThrow(
      "종료되거나 취소된 모임은 참석 취소를 할 수 없습니다."
    );

    // Attach settlement items to Session 1: participant 101 unpaid (pre-cancel), 102 paid (pre-cancel), 103 unpaid (post-cancel)
    const session1 = initial.sessions.find((s) => s.id === 1)!;
    const session1StartsMs = Date.parse(session1.startsAt);
    const beforePreDeadline = session1StartsMs - 24 * 60 * 60 * 1000;
    const afterPreDeadline = session1StartsMs - 30 * 60 * 1000;

    const withSettlement = {
      ...initial,
      settlements: [
        ...initial.settlements,
        {
          id: 99,
          sessionId: 1,
          clubId: 1,
          totalAmount: 36000,
          breakdown: [{ label: "코트비", amount: 36000 }],
          roundingUnit: 100,
          bankInfo: "카카오뱅크 1234",
          status: "open" as const,
        },
      ],
      settlementItems: [
        ...initial.settlementItems,
        {
          id: 991,
          settlementId: 99,
          participantId: 101,
          displayName: "랠리킹",
          weight: 1,
          amount: 12000,
          isPaid: false,
        },
        {
          id: 992,
          settlementId: 99,
          participantId: 102,
          displayName: "서브장인",
          weight: 1,
          amount: 12000,
          isPaid: true,
        },
        {
          id: 993,
          settlementId: 99,
          participantId: 103,
          displayName: "발리요정",
          weight: 1,
          amount: 12000,
          isPaid: false,
        },
      ],
    };

    // Pre-canceling unpaid participant 101 removes 991
    const afterPreUnpaidCancel = cancelParticipationInSnapshot(
      withSettlement,
      1,
      101,
      beforePreDeadline
    );
    expect(afterPreUnpaidCancel.canceled.cancelStatus).toBe("pre");
    expect(
      afterPreUnpaidCancel.snapshot.settlementItems.find((i) => i.id === 991)
    ).toBeUndefined();
    expect(
      afterPreUnpaidCancel.snapshot.settlementItems.find((i) => i.id === 992)
    ).toBeDefined();
    expect(
      afterPreUnpaidCancel.snapshot.settlements.find((s) => s.id === 99)?.status
    ).toBe("open");

    // Pre-canceling paid participant 102 keeps paid item 992 for refund tracking
    const afterPaidCancel = cancelParticipationInSnapshot(
      afterPreUnpaidCancel.snapshot,
      1,
      102,
      beforePreDeadline
    );
    expect(afterPaidCancel.canceled.cancelStatus).toBe("pre");
    expect(
      afterPaidCancel.snapshot.settlementItems.find((i) => i.id === 992)
    ).toBeDefined();

    // Post-canceling unpaid participant 103 removes unpaid item 993 (default 0원/미포함)
    const afterPostUnpaidCancel = cancelParticipationInSnapshot(
      afterPaidCancel.snapshot,
      1,
      103,
      afterPreDeadline
    );
    expect(afterPostUnpaidCancel.canceled.cancelStatus).toBe("post");
    expect(
      afterPostUnpaidCancel.snapshot.settlementItems.find((i) => i.id === 993)
    ).toBeUndefined();
    expect(
      afterPostUnpaidCancel.snapshot.settlements.find((s) => s.id === 99)?.status
    ).toBe("settled");
  });

  it("sorts active/upcoming ascending then ended ascending, picks nearest upcoming session, and filters by period", () => {
    const nowMs = Date.parse("2026-12-18T12:00:00+09:00");
    const items = [
      {
        id: 10,
        status: "completed" as const,
        startsAt: "2026-12-15T10:00:00+09:00",
        endsAt: "2026-12-15T12:00:00+09:00",
      },
      {
        id: 11,
        status: "open" as const,
        startsAt: "2026-12-25T10:00:00+09:00",
        endsAt: "2026-12-25T12:00:00+09:00",
      },
      {
        id: 12,
        status: "completed" as const,
        startsAt: "2026-11-20T10:00:00+09:00",
        endsAt: "2026-11-20T12:00:00+09:00",
      },
      {
        id: 13,
        status: "closed" as const,
        startsAt: "2026-12-19T19:00:00+09:00",
        endsAt: "2026-12-19T21:00:00+09:00",
      },
    ];

    expect(isSessionActiveOrUpcoming(items[3], nowMs)).toBe(true);
    expect(isSessionActiveOrUpcoming(items[0], nowMs)).toBe(false);

    // Status filter separates upcoming, ended, and canceled mutually exclusively
    const canceledItem = {
      id: 14,
      status: "canceled" as const,
      startsAt: "2026-12-20T10:00:00+09:00",
      endsAt: "2026-12-20T12:00:00+09:00",
    };
    const withCanceled = [...items, canceledItem];
    expect(
      withCanceled
        .filter((s) => matchesSessionStatusFilter(s, "upcoming", nowMs))
        .map((s) => s.id)
    ).toEqual([11, 13]);
    expect(
      withCanceled
        .filter((s) => matchesSessionStatusFilter(s, "ended", nowMs))
        .map((s) => s.id)
    ).toEqual([10, 12]);
    expect(
      withCanceled
        .filter((s) => matchesSessionStatusFilter(s, "canceled", nowMs))
        .map((s) => s.id)
    ).toEqual([14]);
    expect(
      withCanceled
        .filter((s) => matchesSessionStatusFilter(s, "all", nowMs))
        .map((s) => s.id)
    ).toEqual([10, 11, 12, 13, 14]);

    // Active/upcoming ascending (13 -> 11), then ended ascending (12 -> 10)
    const sorted = sortClubSessions(items, nowMs);
    expect(sorted.map((s) => s.id)).toEqual([13, 11, 12, 10]);

    // Nearest active/upcoming session is 13
    expect(pickNextUpcomingSession(items, nowMs)?.id).toBe(13);
    expect(pickNextUpcomingSession([items[0], items[2]], nowMs)).toBeNull();

    // Period filters relative to 2026-12-18 (Friday)
    expect(matchesSessionPeriodFilter("2026-12-19T19:00:00+09:00", "this_week", undefined, nowMs)).toBe(true);
    expect(matchesSessionPeriodFilter("2026-12-25T10:00:00+09:00", "this_week", undefined, nowMs)).toBe(false);
    expect(matchesSessionPeriodFilter("2026-12-25T10:00:00+09:00", "this_month", undefined, nowMs)).toBe(true);
    expect(matchesSessionPeriodFilter("2027-01-10T10:00:00+09:00", "next_month", undefined, nowMs)).toBe(true);
    expect(matchesSessionPeriodFilter("2026-12-25T10:00:00+09:00", "next_month", undefined, nowMs)).toBe(false);
    expect(
      matchesSessionPeriodFilter(
        "2026-12-19T19:00:00+09:00",
        "custom",
        { from: "2026-12-18", to: "2026-12-20" },
        nowMs
      )
    ).toBe(true);
    expect(
      matchesSessionPeriodFilter(
        "2026-12-25T10:00:00+09:00",
        "custom",
        { from: "2026-12-18", to: "2026-12-20" },
        nowMs
      )
    ).toBe(false);
  });
});
