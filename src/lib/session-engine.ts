import { isBeforePreNoticeDeadline } from "@/lib/elo";
import {
  extractKstDateTimeParts,
  resolveEffectiveCareerMonths,
} from "@/lib/utils";
import type {
  AttendanceNoticeKind,
  ClubSnapshot,
  Gender,
  GuestRequest,
  SessionFeeType,
  SessionParticipant,
  SessionSettlementConfig,
  SessionStatus,
  SessionType,
  TennisSession,
} from "@/types/domain";

export interface CreateSessionInput {
  type: SessionType;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  locationAddress?: string;
  locationLat?: number | null;
  locationLng?: number | null;
  locationMapUrl?: string;
  courtInfo: string;
  courtCount: number;
  capacity: number;
  minNtrp?: number | null;
  maxNtrp?: number | null;
  feeType?: SessionFeeType;
  memberFee: number;
  guestFee: number;
  notice?: string;
  createdBy?: string | null;
  createdByMemberId?: number | null;
  createdByName?: string | null;
  guestRecruit?: boolean;
  guestSlots?: number | null;
  settlementConfig?: SessionSettlementConfig | null;
}

export type UpdateSessionInput = CreateSessionInput;

export interface SubmitGuestRequestInput {
  sessionId: number;
  userId?: string | null;
  name: string;
  depositorName?: string;
  gender: Gender;
  ntrp: number;
  careerMonths: number;
  careerStartYm?: string | null;
  phoneLast4: string;
  note: string;
  isProxyByMember?: boolean;
}

function nextId(items: { id: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

function renumberWaitlist(
  participants: SessionParticipant[],
  sessionId: number
): SessionParticipant[] {
  const orderedIds = participants
    .filter((p) => p.sessionId === sessionId && p.status === "waitlisted")
    .sort((a, b) => (a.waitlistOrder ?? 999) - (b.waitlistOrder ?? 999) || a.id - b.id)
    .map((p) => p.id);

  if (orderedIds.length === 0) return participants;

  return participants.map((p) => {
    if (p.sessionId !== sessionId || p.status !== "waitlisted") return p;
    const order = orderedIds.indexOf(p.id) + 1;
    return { ...p, waitlistOrder: order };
  });
}

function normalizeSessionFees(input: {
  feeType?: SessionFeeType;
  memberFee: number;
  guestFee: number;
}): { feeType: SessionFeeType; memberFee: number; guestFee: number } {
  const feeType: SessionFeeType = input.feeType ?? "fixed";
  if (feeType === "free") {
    return { feeType: "free", memberFee: 0, guestFee: 0 };
  }
  if (feeType === "split_n") {
    return {
      feeType: "split_n",
      memberFee: 0,
      guestFee: Math.max(0, Math.floor(input.guestFee || 0)),
    };
  }
  return {
    feeType: "fixed",
    memberFee: Math.max(0, Math.floor(input.memberFee || 0)),
    guestFee: Math.max(0, Math.floor(input.guestFee || 0)),
  };
}

export function createSessionInSnapshot(
  snapshot: ClubSnapshot,
  input: CreateSessionInput
): { snapshot: ClubSnapshot; session: TennisSession } {
  const title = input.title.trim();
  const location = input.location.trim();
  if (!title) throw new Error("모임 제목을 입력해 주세요.");
  if (!location) throw new Error("코트 장소를 입력해 주세요.");
  if (!Number.isFinite(input.capacity) || input.capacity < 2) {
    throw new Error("정원은 최소 2명 이상이어야 합니다.");
  }

  const fees = normalizeSessionFees(input);

  const session: TennisSession = {
    id: nextId(snapshot.sessions),
    clubId: snapshot.club.id,
    type: input.type,
    title,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    location,
    locationAddress: input.locationAddress?.trim() || "",
    locationLat: input.locationLat ?? null,
    locationLng: input.locationLng ?? null,
    locationMapUrl: input.locationMapUrl?.trim() || "",
    courtInfo: input.courtInfo.trim(),
    courtCount: Math.max(1, Math.floor(input.courtCount || 1)),
    capacity: Math.floor(input.capacity),
    maleLimit: null,
    femaleLimit: null,
    minNtrp: input.minNtrp ?? null,
    maxNtrp: input.maxNtrp ?? null,
    feeType: fees.feeType,
    memberFee: fees.memberFee,
    guestFee: fees.guestFee,
    notice: (input.notice ?? "").trim(),
    status: "open",
    createdBy: input.createdBy ?? null,
    createdByMemberId: input.createdByMemberId ?? null,
    createdByName: input.createdByName ?? null,
    guestRecruit: Boolean(input.guestRecruit),
    guestSlots: input.guestSlots ?? null,
    settlementConfig: input.settlementConfig ?? null,
  };

  return {
    snapshot: {
      ...snapshot,
      sessions: [session, ...snapshot.sessions],
    },
    session,
  };
}

export function resolveAutoSessionStatus(
  session: Pick<TennisSession, "status" | "endsAt" | "capacity"> & {
    startsAt?: string;
  },
  confirmedCount: number,
  nowMs = Date.now()
): SessionStatus {
  if (session.status === "canceled" || session.status === "completed") {
    return session.status;
  }
  const endsMs = Date.parse(session.endsAt);
  if (Number.isFinite(endsMs) && endsMs <= nowMs) {
    return "completed";
  }
  const startsMs = session.startsAt ? Date.parse(session.startsAt) : NaN;
  if (
    session.status === "open" &&
    ((Number.isFinite(startsMs) && startsMs <= nowMs) ||
      confirmedCount >= session.capacity)
  ) {
    return "closed";
  }
  return session.status;
}

export function isSessionActiveOrUpcoming(
  session: Pick<TennisSession, "status" | "endsAt">,
  nowMs = Date.now()
): boolean {
  if (session.status === "completed" || session.status === "canceled") {
    return false;
  }
  const endsMs = Date.parse(session.endsAt);
  if (Number.isFinite(endsMs) && endsMs <= nowMs) {
    return false;
  }
  return true;
}

export type SessionStatusFilter = "upcoming" | "ended" | "canceled" | "all";

export function matchesSessionStatusFilter(
  session: Pick<TennisSession, "status" | "endsAt">,
  filter: SessionStatusFilter,
  nowMs = Date.now()
): boolean {
  if (filter === "all") return true;
  if (filter === "canceled") return session.status === "canceled";
  if (filter === "upcoming") return isSessionActiveOrUpcoming(session, nowMs);
  return session.status !== "canceled" && !isSessionActiveOrUpcoming(session, nowMs);
}

export function sortClubSessions<
  T extends Pick<TennisSession, "id" | "status" | "startsAt" | "endsAt">,
>(sessions: readonly T[], nowMs = Date.now()): T[] {
  return [...sessions].sort((a, b) => {
    const aActive = isSessionActiveOrUpcoming(a, nowMs) ? 0 : 1;
    const bActive = isSessionActiveOrUpcoming(b, nowMs) ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    const aStart = Date.parse(a.startsAt);
    const bStart = Date.parse(b.startsAt);
    const safeA = Number.isFinite(aStart) ? aStart : 0;
    const safeB = Number.isFinite(bStart) ? bStart : 0;
    return safeA - safeB || a.id - b.id;
  });
}

export function pickNextUpcomingSession<
  T extends Pick<TennisSession, "id" | "status" | "startsAt" | "endsAt">,
>(sessions: readonly T[], nowMs = Date.now()): T | null {
  const active = sessions.filter((s) => isSessionActiveOrUpcoming(s, nowMs));
  if (active.length === 0) return null;
  return sortClubSessions(active, nowMs)[0] ?? null;
}

export type SessionPeriodFilter =
  | "all"
  | "this_week"
  | "this_month"
  | "next_month"
  | "custom";

function shiftDateStrDays(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function matchesSessionPeriodFilter(
  startsAt: string,
  period: SessionPeriodFilter,
  customRange?: { from?: string; to?: string },
  nowMs = Date.now()
): boolean {
  if (period === "all") return true;
  const sessionDate = extractKstDateTimeParts(startsAt).date;
  const nowKstDate = extractKstDateTimeParts(new Date(nowMs).toISOString()).date;

  if (period === "this_week") {
    const [y, m, d] = nowKstDate.split("-").map(Number);
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const weekStart = shiftDateStrDays(nowKstDate, diffToMon);
    const weekEnd = shiftDateStrDays(weekStart, 6);
    return sessionDate >= weekStart && sessionDate <= weekEnd;
  }

  if (period === "this_month") {
    return sessionDate.slice(0, 7) === nowKstDate.slice(0, 7);
  }

  if (period === "next_month") {
    const [y, m] = nowKstDate.split("-").map(Number);
    const nextDt = new Date(Date.UTC(y, m, 1));
    const nextYm = nextDt.toISOString().slice(0, 7);
    return sessionDate.slice(0, 7) === nextYm;
  }

  const from = customRange?.from?.trim() || "";
  const to = customRange?.to?.trim() || "";
  if (from && sessionDate < from) return false;
  if (to && sessionDate > to) return false;
  return true;
}

export function applyAutoSessionStatuses(
  snapshot: ClubSnapshot,
  nowMs = Date.now()
): ClubSnapshot {
  let changed = false;
  const nextSessions = snapshot.sessions.map((s) => {
    if (s.status === "canceled" || s.status === "completed") return s;
    const confirmedCount = snapshot.participants.filter(
      (p) => p.sessionId === s.id && p.status === "confirmed"
    ).length;
    const nextStatus = resolveAutoSessionStatus(s, confirmedCount, nowMs);
    if (nextStatus !== s.status) {
      changed = true;
      return { ...s, status: nextStatus };
    }
    return s;
  });
  return changed ? { ...snapshot, sessions: nextSessions } : snapshot;
}

export function updateSessionInSnapshot(
  snapshot: ClubSnapshot,
  sessionId: number,
  input: UpdateSessionInput
): { snapshot: ClubSnapshot; session: TennisSession } {
  const existing = snapshot.sessions.find((s) => s.id === sessionId);
  if (!existing) throw new Error("수정할 모임을 찾을 수 없습니다.");

  const title = input.title.trim();
  const location = input.location.trim();
  if (!title) throw new Error("모임 제목을 입력해 주세요.");
  if (!location) throw new Error("코트 장소를 입력해 주세요.");
  if (!Number.isFinite(input.capacity) || input.capacity < 2) {
    throw new Error("정원은 최소 2명 이상이어야 합니다.");
  }

  const fees = normalizeSessionFees(input);
  const nextCapacity = Math.floor(input.capacity);
  const confirmedCount = snapshot.participants.filter(
    (p) => p.sessionId === sessionId && p.status === "confirmed"
  ).length;
  const startsMs = Date.parse(input.startsAt);
  const endsMs = Date.parse(input.endsAt);
  const nowMs = Date.now();
  let nextStatus: SessionStatus = existing.status;
  if (existing.status !== "canceled") {
    if (Number.isFinite(endsMs) && endsMs <= nowMs) {
      nextStatus = "completed";
    } else if (
      existing.status === "open" &&
      ((Number.isFinite(startsMs) && startsMs <= nowMs) ||
        confirmedCount >= nextCapacity)
    ) {
      nextStatus = "closed";
    } else if (
      existing.status === "closed" &&
      confirmedCount < nextCapacity &&
      (!Number.isFinite(startsMs) || startsMs > nowMs)
    ) {
      nextStatus = "open";
    }
  }

  const updated: TennisSession = {
    ...existing,
    type: input.type,
    title,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    location,
    locationAddress: input.locationAddress?.trim() ?? existing.locationAddress ?? "",
    locationLat:
      input.locationLat !== undefined
        ? input.locationLat
        : (existing.locationLat ?? null),
    locationLng:
      input.locationLng !== undefined
        ? input.locationLng
        : (existing.locationLng ?? null),
    locationMapUrl: input.locationMapUrl?.trim() ?? existing.locationMapUrl ?? "",
    courtInfo: input.courtInfo.trim(),
    courtCount: Math.max(1, Math.floor(input.courtCount || 1)),
    capacity: nextCapacity,
    minNtrp: input.minNtrp ?? null,
    maxNtrp: input.maxNtrp ?? null,
    feeType: fees.feeType,
    memberFee: fees.memberFee,
    guestFee: fees.guestFee,
    notice: (input.notice ?? "").trim(),
    status: nextStatus,
    guestRecruit: Boolean(input.guestRecruit),
    guestSlots: input.guestSlots ?? null,
    settlementConfig: input.settlementConfig ?? null,
  };

  return {
    snapshot: {
      ...snapshot,
      sessions: snapshot.sessions.map((s) => (s.id === sessionId ? updated : s)),
    },
    session: updated,
  };
}

export function updateSessionStatusInSnapshot(
  snapshot: ClubSnapshot,
  sessionId: number,
  status: SessionStatus,
  cancelReason?: string
): ClubSnapshot {
  const exists = snapshot.sessions.some((s) => s.id === sessionId);
  if (!exists) throw new Error("모임을 찾을 수 없습니다.");

  let nextSettlements = snapshot.settlements;
  let nextSettlementItems = snapshot.settlementItems;

  if (status === "canceled") {
    const targetSettlement = snapshot.settlements.find(
      (st) => st.sessionId === sessionId
    );
    if (targetSettlement) {
      const hasPaidItem = snapshot.settlementItems.some(
        (item) => item.settlementId === targetSettlement.id && item.isPaid
      );
      if (hasPaidItem) {
        throw new Error(
          "이미 입금 완료된 정산 내역이 있어 모임을 취소할 수 없습니다. 환불 확인 후 해당 항목을 '미입금'으로 변경하거나 삭제한 뒤 다시 시도해 주세요."
        );
      }
      nextSettlements = snapshot.settlements.filter(
        (st) => st.id !== targetSettlement.id
      );
      nextSettlementItems = snapshot.settlementItems.filter(
        (item) => item.settlementId !== targetSettlement.id
      );
    }
  }

  const resolvedReason = status === "canceled" ? (cancelReason ?? "").trim() : "";

  return {
    ...snapshot,
    sessions: snapshot.sessions.map((s) =>
      s.id === sessionId ? { ...s, status, cancelReason: resolvedReason } : s
    ),
    settlements: nextSettlements,
    settlementItems: nextSettlementItems,
  };
}

export function joinSessionInSnapshot(
  snapshot: ClubSnapshot,
  sessionId: number,
  memberId: number
): {
  snapshot: ClubSnapshot;
  participant: SessionParticipant;
  outcome: "confirmed" | "waitlisted" | "already_joined";
} {
  const session = snapshot.sessions.find((s) => s.id === sessionId);
  if (!session) throw new Error("모임을 찾을 수 없습니다.");
  if (session.status === "canceled") throw new Error("취소된 모임입니다.");

  const nowMs = Date.now();
  const startsMs = Date.parse(session.startsAt);
  const endsMs = Date.parse(session.endsAt);
  if (Number.isFinite(endsMs) && endsMs <= nowMs) {
    throw new Error("이미 종료된 모임입니다.");
  }

  const confirmedCount = snapshot.participants.filter(
    (p) => p.sessionId === sessionId && p.status === "confirmed"
  ).length;
  const effectiveStatus: SessionStatus =
    session.status === "open" && Number.isFinite(startsMs) && startsMs <= nowMs
      ? "closed"
      : session.status;
  const canJoinWaitlistWhenClosed =
    effectiveStatus === "closed" && confirmedCount >= session.capacity;
  if (effectiveStatus !== "open" && !canJoinWaitlistWhenClosed) {
    throw new Error("모집 중인 모임만 신청할 수 있습니다.");
  }

  const member = snapshot.members.find((m) => m.id === memberId && m.status === "active");
  if (!member) throw new Error("활동 중인 클럽 회원을 찾을 수 없습니다.");

  const existing = snapshot.participants.find(
    (p) => p.sessionId === sessionId && p.memberId === memberId
  );

  if (existing && (existing.status === "confirmed" || existing.status === "waitlisted")) {
    return {
      snapshot,
      participant: existing,
      outcome: "already_joined",
    };
  }

  const outcome: "confirmed" | "waitlisted" =
    confirmedCount < session.capacity ? "confirmed" : "waitlisted";

  const nextWaitlistOrder =
    outcome === "waitlisted"
      ? snapshot.participants
          .filter((p) => p.sessionId === sessionId && p.status === "waitlisted")
          .reduce((max, p) => Math.max(max, p.waitlistOrder ?? 0), 0) + 1
      : null;

  let updatedParticipant: SessionParticipant;
  let nextParticipants: SessionParticipant[];

  if (existing) {
    updatedParticipant = {
      ...existing,
      displayName: member.nickname,
      gender: member.gender,
      ntrp: member.ntrp,
      status: outcome,
      waitlistOrder: nextWaitlistOrder,
      cancelStatus: "none",
      canceledAt: null,
    };
    nextParticipants = snapshot.participants.map((p) =>
      p.id === existing.id ? updatedParticipant : p
    );
  } else {
    updatedParticipant = {
      id: nextId(snapshot.participants),
      sessionId,
      memberId: member.id,
      displayName: member.nickname,
      gender: member.gender,
      ntrp: member.ntrp,
      status: outcome,
      waitlistOrder: nextWaitlistOrder,
      isGuest: false,
    };
    nextParticipants = [...snapshot.participants, updatedParticipant];
  }

  const nextSessions =
    outcome === "confirmed" &&
    confirmedCount + 1 >= session.capacity &&
    session.status === "open"
      ? snapshot.sessions.map((s) =>
          s.id === sessionId ? { ...s, status: "closed" as const } : s
        )
      : snapshot.sessions;

  return {
    snapshot: {
      ...snapshot,
      sessions: nextSessions,
      participants: nextParticipants,
    },
    participant: updatedParticipant,
    outcome,
  };
}

export function cancelParticipationInSnapshot(
  snapshot: ClubSnapshot,
  sessionId: number,
  participantId: number,
  nowMs = Date.now()
): {
  snapshot: ClubSnapshot;
  canceled: SessionParticipant;
  promoted: SessionParticipant | null;
} {
  const target = snapshot.participants.find(
    (p) =>
      p.id === participantId &&
      p.sessionId === sessionId &&
      (p.status === "confirmed" || p.status === "waitlisted")
  );

  if (!target) {
    throw new Error("취소할 신청 내역을 찾을 수 없습니다.");
  }

  const session = snapshot.sessions.find((s) => s.id === sessionId);
  if (session && (session.status === "completed" || session.status === "canceled")) {
    throw new Error("종료되거나 취소된 모임은 참석 취소를 할 수 없습니다.");
  }
  const wasConfirmed = target.status === "confirmed";
  const cancelStatus: AttendanceNoticeKind =
    wasConfirmed && session && session.status !== "canceled"
      ? isBeforePreNoticeDeadline(session, snapshot.club, nowMs)
        ? "pre"
        : "post"
      : "none";

  const canceled: SessionParticipant = {
    ...target,
    status: "canceled",
    waitlistOrder: null,
    cancelStatus,
    canceledAt: new Date(nowMs).toISOString(),
  };

  let nextParticipants = snapshot.participants.map((p) =>
    p.id === target.id ? canceled : p
  );

  let promoted: SessionParticipant | null = null;

  if (wasConfirmed) {
    const nextWaitlisted = nextParticipants
      .filter((p) => p.sessionId === sessionId && p.status === "waitlisted")
      .sort((a, b) => (a.waitlistOrder ?? 999) - (b.waitlistOrder ?? 999) || a.id - b.id)[0];

    if (nextWaitlisted) {
      promoted = {
        ...nextWaitlisted,
        status: "confirmed",
        waitlistOrder: null,
        cancelStatus: "none",
        canceledAt: null,
      };
      nextParticipants = nextParticipants.map((p) =>
        p.id === nextWaitlisted.id ? promoted! : p
      );
    }
  }

  nextParticipants = renumberWaitlist(nextParticipants, sessionId);

  const confirmedAfter = nextParticipants.filter(
    (p) => p.sessionId === sessionId && p.status === "confirmed"
  ).length;
  const startsMs = session ? Date.parse(session.startsAt) : NaN;
  const endsMs = session ? Date.parse(session.endsAt) : NaN;
  const shouldReopen =
    Boolean(session) &&
    session?.status === "closed" &&
    confirmedAfter < (session?.capacity ?? 0) &&
    (!Number.isFinite(startsMs) || startsMs > nowMs) &&
    (!Number.isFinite(endsMs) || endsMs > nowMs);

  const nextSessions = shouldReopen
    ? snapshot.sessions.map((s) =>
        s.id === sessionId ? { ...s, status: "open" as const } : s
      )
    : snapshot.sessions;

  const targetSettlement = snapshot.settlements.find(
    (st) => st.sessionId === sessionId
  );
  let nextSettlementItems = snapshot.settlementItems;
  let nextSettlements = snapshot.settlements;

  if (targetSettlement) {
    const unpaidItemExists = snapshot.settlementItems.some(
      (item) =>
        item.settlementId === targetSettlement.id &&
        item.participantId === target.id &&
        !item.isPaid
    );
    if (unpaidItemExists) {
      nextSettlementItems = snapshot.settlementItems.filter(
        (item) =>
          !(
            item.settlementId === targetSettlement.id &&
            item.participantId === target.id &&
            !item.isPaid
          )
      );
      const remaining = nextSettlementItems.filter(
        (item) => item.settlementId === targetSettlement.id
      );
      const nextSettlementStatus =
        remaining.length > 0 && remaining.every((item) => item.isPaid)
          ? "settled"
          : "open";
      nextSettlements = snapshot.settlements.map((st) =>
        st.id === targetSettlement.id
          ? { ...st, status: nextSettlementStatus }
          : st
      );
    }
  }

  return {
    snapshot: {
      ...snapshot,
      sessions: nextSessions,
      participants: nextParticipants,
      settlements: nextSettlements,
      settlementItems: nextSettlementItems,
    },
    canceled,
    promoted,
  };
}

export function submitGuestRequestInSnapshot(
  snapshot: ClubSnapshot,
  input: SubmitGuestRequestInput
): { snapshot: ClubSnapshot; request: GuestRequest } {
  const session = snapshot.sessions.find((s) => s.id === input.sessionId);
  if (!session) throw new Error("모임을 찾을 수 없습니다.");
  if (session.status === "canceled") {
    throw new Error("취소된 모임에는 게스트 신청을 할 수 없습니다.");
  }
  if (session.status === "completed") {
    throw new Error("종료된 모임에는 게스트 신청을 할 수 없습니다.");
  }
  const canApplyWhenClosed = Boolean(input.isProxyByMember);
  if (session.status !== "open" && !(canApplyWhenClosed && session.status === "closed")) {
    throw new Error("모집 중인 모임만 게스트 신청이 가능합니다.");
  }

  const name = input.name.trim();
  if (!name) throw new Error("게스트 이름을 입력해 주세요.");
  if (!Number.isFinite(input.ntrp) || input.ntrp < 1.0 || input.ntrp > 7.0) {
    throw new Error("NTRP는 1.0 ~ 7.0 사이로 입력해 주세요.");
  }

  const cleanPhoneLast4 = input.phoneLast4.trim().slice(0, 4);
  const normalizedName = name.toLowerCase();
  const effectiveUserId = input.isProxyByMember ? null : (input.userId ?? null);
  const duplicateRequest = snapshot.guestRequests.find((g) => {
    if (g.sessionId !== input.sessionId) return false;
    if (g.status !== "pending" && g.status !== "approved") return false;
    if (effectiveUserId && g.userId) {
      return g.userId === effectiveUserId;
    }
    return (
      g.name.trim().toLowerCase() === normalizedName &&
      (g.phoneLast4 ?? "").trim() === cleanPhoneLast4
    );
  });
  if (duplicateRequest) {
    throw new Error(
      duplicateRequest.status === "approved"
        ? "이미 이 모임에 게스트로 승인되었습니다."
        : "이미 이 모임에 게스트 신청을 제출했습니다."
    );
  }

  const request: GuestRequest = {
    id: nextId(snapshot.guestRequests),
    clubId: snapshot.club.id,
    sessionId: input.sessionId,
    userId: effectiveUserId,
    name,
    depositorName: input.depositorName?.trim() || undefined,
    gender: input.gender,
    ntrp: Number(input.ntrp.toFixed(1)),
    careerMonths: resolveEffectiveCareerMonths(
      input.careerMonths,
      input.careerStartYm
    ),
    careerStartYm: input.careerStartYm ?? null,
    phoneLast4: cleanPhoneLast4,
    note: input.note.trim(),
    status: "pending",
    createdAt: new Date().toISOString(),
  };

  return {
    snapshot: {
      ...snapshot,
      guestRequests: [request, ...snapshot.guestRequests],
    },
    request,
  };
}

export function reviewGuestRequestInSnapshot(
  snapshot: ClubSnapshot,
  requestId: number,
  decision: "approved" | "rejected"
): {
  snapshot: ClubSnapshot;
  request: GuestRequest;
  addedParticipant: SessionParticipant | null;
} {
  const target = snapshot.guestRequests.find((g) => g.id === requestId);
  if (!target) throw new Error("게스트 신청 내역을 찾을 수 없습니다.");

  const updatedRequest: GuestRequest = {
    ...target,
    status: decision,
  };

  const nextRequests = snapshot.guestRequests.map((g) =>
    g.id === requestId ? updatedRequest : g
  );

  if (decision === "rejected") {
    return {
      snapshot: {
        ...snapshot,
        guestRequests: nextRequests,
      },
      request: updatedRequest,
      addedParticipant: null,
    };
  }

  const existingParticipant = snapshot.participants.find(
    (p) =>
      p.sessionId === target.sessionId &&
      p.guestRequestId === target.id &&
      (p.status === "confirmed" || p.status === "waitlisted")
  );

  if (existingParticipant) {
    return {
      snapshot: {
        ...snapshot,
        guestRequests: nextRequests,
      },
      request: updatedRequest,
      addedParticipant: existingParticipant,
    };
  }

  const session = snapshot.sessions.find((s) => s.id === target.sessionId);
  const capacity = session?.capacity ?? 8;
  const confirmedCount = snapshot.participants.filter(
    (p) => p.sessionId === target.sessionId && p.status === "confirmed"
  ).length;

  const status = confirmedCount < capacity ? "confirmed" : "waitlisted";
  const waitlistOrder =
    status === "waitlisted"
      ? snapshot.participants
          .filter((p) => p.sessionId === target.sessionId && p.status === "waitlisted")
          .reduce((max, p) => Math.max(max, p.waitlistOrder ?? 0), 0) + 1
      : null;

  const addedParticipant: SessionParticipant = {
    id: nextId(snapshot.participants),
    sessionId: target.sessionId,
    guestRequestId: target.id,
    displayName: `${target.name}(게스트)`,
    depositorName: target.depositorName,
    gender: target.gender,
    ntrp: target.ntrp,
    status,
    waitlistOrder,
    isGuest: true,
  };

  const nextSessions =
    status === "confirmed" &&
    confirmedCount + 1 >= capacity &&
    session?.status === "open"
      ? snapshot.sessions.map((s) =>
          s.id === target.sessionId ? { ...s, status: "closed" as const } : s
        )
      : snapshot.sessions;

  return {
    snapshot: {
      ...snapshot,
      sessions: nextSessions,
      guestRequests: nextRequests,
      participants: [...snapshot.participants, addedParticipant],
    },
    request: updatedRequest,
    addedParticipant,
  };
}
