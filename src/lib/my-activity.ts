import { resolveAutoSessionStatus } from "@/lib/session-engine";
import { formatClubBankInfo } from "@/lib/utils";
import type {
  ClubSnapshot,
  DemoRole,
  MyActivitySummary,
  MyCreatedSessionActivity,
  MyDueActivity,
  MyGuestRequestActivity,
  MyMembershipActivity,
  MyParticipationActivity,
  MySettlementActivity,
} from "@/types/domain";

export const EMPTY_MY_ACTIVITY: MyActivitySummary = {
  memberships: [],
  guestRequests: [],
  participations: [],
  createdSessions: [],
  settlementItems: [],
  membershipDues: [],
};

export interface MyActivityCounts {
  upcomingParticipationCount: number;
  pastParticipationCount: number;
  upcomingCreatedSessionCount: number;
  pastCreatedSessionCount: number;
  upcomingMySessionCount: number;
  unpaidSettlementCount: number;
  unpaidSettlementAmount: number;
  unpaidDuesCount: number;
  unpaidDuesAmount: number;
  totalUnpaidCount: number;
  totalUnpaidAmount: number;
  pendingMembershipCount: number;
  pendingGuestRequestCount: number;
  pendingApplicationCount: number;
  activeClubCount: number;
}

export function isUpcomingParticipation(
  item: Pick<MyParticipationActivity, "sessionStatus" | "endsAt">,
  nowMs = Date.now()
): boolean {
  if (item.sessionStatus === "completed" || item.sessionStatus === "canceled") {
    return false;
  }
  const endMs = Date.parse(item.endsAt);
  if (Number.isNaN(endMs)) {
    return item.sessionStatus === "open" || item.sessionStatus === "closed";
  }
  return endMs > nowMs;
}

export function splitUpcomingAndPastParticipations(
  participations: MyParticipationActivity[],
  nowMs = Date.now()
): {
  upcoming: MyParticipationActivity[];
  past: MyParticipationActivity[];
} {
  const upcoming: MyParticipationActivity[] = [];
  const past: MyParticipationActivity[] = [];

  for (const item of participations) {
    if (isUpcomingParticipation(item, nowMs)) {
      upcoming.push(item);
    } else {
      past.push(item);
    }
  }

  upcoming.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  past.sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));

  return { upcoming, past };
}

export function splitUpcomingAndPastCreatedSessions(
  createdSessions: MyCreatedSessionActivity[],
  nowMs = Date.now()
): {
  upcoming: MyCreatedSessionActivity[];
  past: MyCreatedSessionActivity[];
} {
  const upcoming: MyCreatedSessionActivity[] = [];
  const past: MyCreatedSessionActivity[] = [];

  for (const item of createdSessions) {
    if (isUpcomingParticipation(item, nowMs)) {
      upcoming.push(item);
    } else {
      past.push(item);
    }
  }

  upcoming.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  past.sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));

  return { upcoming, past };
}

export function summarizeMyActivityCounts(
  activity: MyActivitySummary,
  nowMs = Date.now()
): MyActivityCounts {
  const { upcoming, past } = splitUpcomingAndPastParticipations(
    activity.participations,
    nowMs
  );
  const { upcoming: upcomingCreated, past: pastCreated } =
    splitUpcomingAndPastCreatedSessions(activity.createdSessions, nowMs);
  const upcomingMySessionCount = new Set([
    ...upcoming.map((p) => p.sessionId),
    ...upcomingCreated.map((c) => c.sessionId),
  ]).size;

  const unpaidSettlements = activity.settlementItems.filter(
    (item) => !item.isPaid
  );
  const unpaidDues = activity.membershipDues.filter((due) => !due.isPaid);

  const unpaidSettlementAmount = unpaidSettlements.reduce(
    (sum, item) => sum + item.amount,
    0
  );
  const unpaidDuesAmount = unpaidDues.reduce(
    (sum, due) => sum + due.amount,
    0
  );

  const pendingMembershipCount = activity.memberships.filter(
    (m) => m.status === "pending"
  ).length;
  const pendingGuestRequestCount = activity.guestRequests.filter(
    (g) => g.status === "pending"
  ).length;
  const activeClubCount = activity.memberships.filter(
    (m) => m.status === "active"
  ).length;

  return {
    upcomingParticipationCount: upcoming.length,
    pastParticipationCount: past.length,
    upcomingCreatedSessionCount: upcomingCreated.length,
    pastCreatedSessionCount: pastCreated.length,
    upcomingMySessionCount,
    unpaidSettlementCount: unpaidSettlements.length,
    unpaidSettlementAmount,
    unpaidDuesCount: unpaidDues.length,
    unpaidDuesAmount,
    totalUnpaidCount: unpaidSettlements.length + unpaidDues.length,
    totalUnpaidAmount: unpaidSettlementAmount + unpaidDuesAmount,
    pendingMembershipCount,
    pendingGuestRequestCount,
    pendingApplicationCount: pendingMembershipCount + pendingGuestRequestCount,
    activeClubCount,
  };
}

export function buildDemoMyActivity(
  snapshot: ClubSnapshot | null,
  role: DemoRole,
  activeMemberId: number
): MyActivitySummary {
  if (!snapshot || role === "anonymous") {
    return EMPTY_MY_ACTIVITY;
  }

  const {
    club,
    members,
    sessions,
    participants,
    guestRequests,
    settlements,
    settlementItems,
    membershipDues,
  } = snapshot;

  const sessionMap = new Map(sessions.map((s) => [s.id, s]));
  const settlementMap = new Map(settlements.map((st) => [st.id, st]));
  const bankInfo = formatClubBankInfo(club);

  if (role === "guest") {
    const guestReqs: MyGuestRequestActivity[] = guestRequests.map((g) => {
      const s = sessionMap.get(g.sessionId);
      return {
        id: g.id,
        clubId: club.id,
        clubSlug: club.slug,
        clubName: club.name,
        sessionId: g.sessionId,
        sessionTitle: s?.title ?? `모임 #${g.sessionId}`,
        sessionStartsAt: s?.startsAt ?? g.createdAt,
        sessionEndsAt: s?.endsAt ?? g.createdAt,
        sessionLocation: s?.location ?? "",
        sessionStatus: s?.status ?? "open",
        name: g.name,
        status: g.status,
        note: g.note,
        createdAt: g.createdAt,
      };
    });

    const guestParticipants = participants.filter(
      (p) => p.isGuest && p.status !== "canceled"
    );
    const guestParticipantIds = new Set(guestParticipants.map((p) => p.id));

    const participations: MyParticipationActivity[] = guestParticipants
      .map((p): MyParticipationActivity | null => {
        const s = sessionMap.get(p.sessionId);
        if (!s) return null;
        return {
          participantId: p.id,
          sessionId: s.id,
          clubId: club.id,
          clubSlug: club.slug,
          clubName: club.name,
          sessionType: s.type,
          sessionTitle: s.title,
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          location: s.location,
          courtInfo: s.courtInfo,
          capacity: s.capacity,
          sessionStatus: s.status,
          participantStatus: p.status,
          waitlistOrder: p.waitlistOrder,
          isGuest: true,
          displayName: p.displayName,
        };
      })
      .filter((item): item is MyParticipationActivity => item !== null);

    const mySettlements: MySettlementActivity[] = settlementItems
      .filter((item) => guestParticipantIds.has(item.participantId))
      .map((item): MySettlementActivity | null => {
        const st = settlementMap.get(item.settlementId);
        const s = st ? sessionMap.get(st.sessionId) : undefined;
        if (!st || !s) return null;
        return {
          itemId: item.id,
          settlementId: st.id,
          sessionId: s.id,
          clubId: club.id,
          clubSlug: club.slug,
          clubName: club.name,
          sessionTitle: s.title,
          startsAt: s.startsAt,
          amount: item.amount,
          isPaid: item.isPaid,
          paymentRequested: Boolean(item.paymentRequested),
          bankInfo: st.bankInfo || bankInfo,
          kakaopayLink: st.kakaopayLink || club.kakaopayLink || "",
          isGuest: true,
        };
      })
      .filter((item): item is MySettlementActivity => item !== null);

    return {
      memberships: [],
      guestRequests: guestReqs,
      participations,
      createdSessions: [],
      settlementItems: mySettlements,
      membershipDues: [],
    };
  }

  const targetMember =
    members.find((m) => m.id === activeMemberId && m.status === "active") ??
    (role === "admin"
      ? members.find((m) => (m.role === "owner" || m.role === "admin") && m.status === "active")
      : members.find((m) => m.status === "active")) ??
    null;

  if (!targetMember) {
    return EMPTY_MY_ACTIVITY;
  }

  const memberships: MyMembershipActivity[] = [
    {
      memberId: targetMember.id,
      clubId: club.id,
      clubSlug: club.slug,
      clubName: club.name,
      clubRegion: club.region ?? "",
      clubIsPublic: club.isPublic,
      nickname: targetMember.nickname,
      role: targetMember.role,
      ntrp: targetMember.ntrp,
      eloRating: targetMember.eloRating,
      status: targetMember.status,
      joinedAt: club.createdAt ?? new Date().toISOString(),
    },
  ];

  const myParticipants = participants.filter(
    (p) => p.memberId === targetMember.id && p.status !== "canceled"
  );
  const myParticipantIds = new Set(myParticipants.map((p) => p.id));

  const participations: MyParticipationActivity[] = myParticipants
    .map((p): MyParticipationActivity | null => {
      const s = sessionMap.get(p.sessionId);
      if (!s) return null;
      return {
        participantId: p.id,
        sessionId: s.id,
        clubId: club.id,
        clubSlug: club.slug,
        clubName: club.name,
        sessionType: s.type,
        sessionTitle: s.title,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        location: s.location,
        courtInfo: s.courtInfo,
        capacity: s.capacity,
        sessionStatus: s.status,
        participantStatus: p.status,
        waitlistOrder: p.waitlistOrder,
        isGuest: false,
        displayName: p.displayName,
      };
    })
    .filter((item): item is MyParticipationActivity => item !== null);

  const mySettlements: MySettlementActivity[] = settlementItems
    .filter((item) => myParticipantIds.has(item.participantId))
    .map((item): MySettlementActivity | null => {
      const st = settlementMap.get(item.settlementId);
      const s = st ? sessionMap.get(st.sessionId) : undefined;
      if (!st || !s || s.status === "canceled") return null;
      return {
        itemId: item.id,
        settlementId: st.id,
        sessionId: s.id,
        clubId: club.id,
        clubSlug: club.slug,
        clubName: club.name,
        sessionTitle: s.title,
        startsAt: s.startsAt,
        amount: item.amount,
        isPaid: item.isPaid,
        paymentRequested: Boolean(item.paymentRequested),
        bankInfo: st.bankInfo || bankInfo,
        kakaopayLink: st.kakaopayLink || club.kakaopayLink || "",
        isGuest: false,
      };
    })
    .filter((item): item is MySettlementActivity => item !== null);

  const myDues: MyDueActivity[] = membershipDues
    .filter((d) => d.memberId === targetMember.id)
    .map((d) => ({
      dueId: d.id,
      clubId: club.id,
      clubSlug: club.slug,
      clubName: club.name,
      periodKey: d.periodKey,
      amount: d.amount,
      isPaid: d.isPaid,
      paymentRequested: Boolean(d.paymentRequested),
      note: d.note ?? "",
      bankInfo,
      kakaopayLink: club.kakaopayLink || "",
    }));

  const createdSessions: MyCreatedSessionActivity[] = sessions
    .filter((s) =>
      role === "admin"
        ? !s.createdBy || s.createdBy === "demo-admin"
        : s.createdBy === `demo-member-${targetMember.id}`
    )
    .map((s) => {
      const sessionParticipants = participants.filter(
        (p) => p.sessionId === s.id
      );
      const confirmedCount = sessionParticipants.filter(
        (p) => p.status === "confirmed"
      ).length;
      const waitlistedCount = sessionParticipants.filter(
        (p) => p.status === "waitlisted"
      ).length;
      const pendingGuestCount = guestRequests.filter(
        (g) => g.sessionId === s.id && g.status === "pending"
      ).length;
      return {
        sessionId: s.id,
        clubId: club.id,
        clubSlug: club.slug,
        clubName: club.name,
        sessionType: s.type,
        sessionTitle: s.title,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        location: s.location,
        courtInfo: s.courtInfo,
        capacity: s.capacity,
        sessionStatus: resolveAutoSessionStatus(s, confirmedCount),
        guestRecruit: Boolean(s.guestRecruit),
        guestSlots: s.guestSlots ?? null,
        confirmedCount,
        waitlistedCount,
        pendingGuestCount,
      };
    })
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));

  return {
    memberships,
    guestRequests: [],
    participations,
    createdSessions,
    settlementItems: mySettlements,
    membershipDues: myDues,
  };
}
