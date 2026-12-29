import { formatClubBankInfo } from "@/lib/utils";
import type {
  ClubLedgerEntry,
  ClubMember,
  ClubSnapshot,
  DemoRole,
  LedgerEntryType,
  MembershipDue,
  SessionParticipant,
  SessionStatus,
  Settlement,
  SettlementBreakdownItem,
  SettlementItem,
  TennisSession,
} from "@/types/domain";

export type SettlementSplitMode = "equal" | "guest_fixed";
export type SettlementRoundingMode = "ceil" | "round";

export interface UpsertSettlementInput {
  sessionId: number;
  breakdown: SettlementBreakdownItem[];
  mode: SettlementSplitMode;
  roundingUnit: 10 | 100 | 1000;
  roundingMode: SettlementRoundingMode;
  bankInfo: string;
  kakaopayLink?: string;
  participantWeights?: Record<number, number>;
  guestFixedFee?: number;
  includedPostCanceledIds?: number[];
}

export interface DepositMatchResult {
  itemId: number;
  displayName: string;
  expectedAmount: number;
  matchedLine: string;
  parsedAmount: number | null;
  amountMatched: boolean;
  matchedBy?: "nickname" | "depositor";
  depositorName?: string;
}

export interface DuesDepositMatchResult {
  dueId: number;
  memberId: number;
  periodKey: string;
  memberName: string;
  expectedAmount: number;
  matchedLine: string;
  parsedAmount: number | null;
  amountMatched: boolean;
  matchedBy: "nickname" | "depositor";
  depositorName?: string;
}

export interface AllUnpaidDuesPeriodItem {
  dueId: number;
  periodKey: string;
  amount: number;
  paymentRequested?: boolean;
  note?: string;
}

export interface AllUnpaidDuesMemberSummary {
  memberId: number;
  memberName: string;
  depositorName?: string;
  unpaidCount: number;
  isLongTermUnpaid: boolean;
  totalAmount: number;
  unpaidPeriods: AllUnpaidDuesPeriodItem[];
}

export interface AllUnpaidDuesSummary {
  totalUnpaidCount: number;
  totalUnpaidAmount: number;
  unpaidMemberCount: number;
  byMember: AllUnpaidDuesMemberSummary[];
}

export interface ClubLedgerSummary {
  paidDuesTotal: number;
  extraIncomeTotal: number;
  expenseTotal: number;
  totalIncome: number;
  balance: number;
}

export interface CreateLedgerEntryInput {
  entryType: LedgerEntryType;
  category: string;
  title: string;
  amount: number;
  occurredOn: string;
  note?: string;
}

export const LEDGER_CATEGORIES: Record<LedgerEntryType, string[]> = {
  expense: ["코트비", "볼/용품", "음료/간식", "대회/교류전", "기타 지출"],
  income: ["이월/찬조", "게스트비 잔여", "지원금", "기타 수입"],
};

export interface ParsedLedgerLineItem {
  lineNumber: number;
  rawLine: string;
  entryType: LedgerEntryType;
  category: string;
  title: string;
  amount: number;
  occurredOn: string;
  note: string;
}

export interface LedgerPasteSkippedLine {
  lineNumber: number;
  rawLine: string;
  reason: string;
}

export interface LedgerPasteParseResult {
  items: ParsedLedgerLineItem[];
  skippedLines: LedgerPasteSkippedLine[];
}

export type LedgerPeriodPreset =
  | "all"
  | "this_month"
  | "recent_3m"
  | "this_year"
  | "custom";

export interface LedgerDateRange {
  from: string | null;
  to: string | null;
}

function nextId(items: { id: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

export function roundKRW(
  amount: number,
  unit: number,
  mode: SettlementRoundingMode = "ceil"
): number {
  if (amount <= 0) return 0;
  const safeUnit = unit > 0 ? unit : 100;
  return mode === "ceil"
    ? Math.ceil(amount / safeUnit) * safeUnit
    : Math.round(amount / safeUnit) * safeUnit;
}

export function calculateSettlementShares(
  participants: SessionParticipant[],
  totalAmount: number,
  options: {
    mode: SettlementSplitMode;
    roundingUnit: 10 | 100 | 1000;
    roundingMode: SettlementRoundingMode;
    participantWeights?: Record<number, number>;
    guestFixedFee?: number;
  }
): { participantId: number; displayName: string; weight: number; amount: number }[] {
  if (participants.length === 0) {
    throw new Error("정산할 확정 참가자가 없습니다.");
  }
  if (!Number.isFinite(totalAmount) || totalAmount < 0) {
    throw new Error("총 비용은 0원 이상이어야 합니다.");
  }

  const weights = options.participantWeights ?? {};
  const guestFixed = Math.max(0, Math.floor(options.guestFixedFee ?? 0));

  if (options.mode === "guest_fixed") {
    const guests = participants.filter((p) => p.isGuest);
    const members = participants.filter((p) => !p.isGuest);

    if (guests.length > 0 && members.length > 0) {
      const guestSum = guests.length * guestFixed;
      const memberPool = Math.max(0, totalAmount - guestSum);
      const totalMemberWeight = members.reduce(
        (sum, p) => sum + Math.max(0.25, weights[p.id] ?? 1),
        0
      );

      return participants.map((p) => {
        if (p.isGuest) {
          return {
            participantId: p.id,
            displayName: p.displayName,
            weight: 1,
            amount: guestFixed,
          };
        }
        const w = Math.max(0.25, weights[p.id] ?? 1);
        const raw = totalMemberWeight > 0 ? (memberPool * w) / totalMemberWeight : 0;
        return {
          participantId: p.id,
          displayName: p.displayName,
          weight: w,
          amount: roundKRW(raw, options.roundingUnit, options.roundingMode),
        };
      });
    }
  }

  const totalWeight = participants.reduce(
    (sum, p) => sum + Math.max(0.25, weights[p.id] ?? 1),
    0
  );

  return participants.map((p) => {
    const w = Math.max(0.25, weights[p.id] ?? 1);
    const raw = totalWeight > 0 ? (totalAmount * w) / totalWeight : 0;
    return {
      participantId: p.id,
      displayName: p.displayName,
      weight: w,
      amount: roundKRW(raw, options.roundingUnit, options.roundingMode),
    };
  });
}

function computeSettlementStatus(items: SettlementItem[]): "open" | "settled" {
  if (items.length === 0) return "open";
  return items.every((i) => i.isPaid) ? "settled" : "open";
}

export type SessionSettlementStatusKey =
  | "free"
  | "unsettled"
  | "pending"
  | "in_progress"
  | "settled";

export type SessionSettlementFilterKey =
  | "all"
  | "incomplete"
  | SessionSettlementStatusKey;

export function getSessionSettlementStatusKey(
  session: Pick<TennisSession, "feeType"> & { status?: SessionStatus },
  settlement: Settlement | null | undefined,
  items: SettlementItem[]
): SessionSettlementStatusKey | null {
  if (session.status === "canceled") {
    return null;
  }
  if (session.feeType === "free") {
    return "free";
  }
  if (!settlement) {
    return "unsettled";
  }
  const paidCount = items.filter((item) => item.isPaid).length;
  if (
    settlement.status === "settled" ||
    (items.length > 0 && paidCount === items.length)
  ) {
    return "settled";
  }
  if (items.length > 0) {
    return "in_progress";
  }
  return "pending";
}

export function matchesSessionSettlementFilter(
  filter: SessionSettlementFilterKey,
  session: Pick<TennisSession, "feeType" | "status">,
  settlement: Settlement | null | undefined,
  items: SettlementItem[]
): boolean {
  if (filter === "all") return true;
  const statusKey = getSessionSettlementStatusKey(session, settlement, items);
  if (statusKey === null) return false;
  if (filter === "incomplete") {
    return (
      statusKey === "unsettled" ||
      statusKey === "pending" ||
      statusKey === "in_progress"
    );
  }
  return statusKey === filter;
}

export function getSessionSettlementStatusBadge(
  session: Pick<TennisSession, "feeType"> & { status?: SessionStatus },
  settlement: Settlement | null | undefined,
  items: SettlementItem[]
): { text: string; cls: string } | null {
  const statusKey = getSessionSettlementStatusKey(session, settlement, items);
  if (statusKey === null) {
    return null;
  }
  if (statusKey === "free") {
    return { text: "무료", cls: "bg-slate-100 text-slate-600" };
  }
  if (statusKey === "unsettled") {
    return { text: "미정산", cls: "bg-slate-100 text-slate-600" };
  }
  if (statusKey === "settled") {
    return {
      text: "정산완료",
      cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
    };
  }
  if (statusKey === "in_progress") {
    const paidCount = items.filter((item) => item.isPaid).length;
    return {
      text: `정산중 ${paidCount}/${items.length}`,
      cls: "bg-sky-50 text-sky-800 ring-1 ring-sky-200",
    };
  }
  return {
    text: "정산대기",
    cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  };
}

export function isPostCanceledParticipant(
  participant?: Pick<SessionParticipant, "status" | "cancelStatus"> | null
): boolean {
  return Boolean(
    participant &&
      participant.status === "canceled" &&
      participant.cancelStatus === "post"
  );
}

export function getSettlementTargetParticipants(
  participants: SessionParticipant[],
  sessionId: number,
  includedPostCanceledIds?: readonly number[]
): SessionParticipant[] {
  const includedSet =
    includedPostCanceledIds && includedPostCanceledIds.length > 0
      ? new Set(includedPostCanceledIds)
      : null;
  return participants.filter(
    (p) =>
      p.sessionId === sessionId &&
      (p.status === "confirmed" ||
        (Boolean(includedSet) &&
          includedSet!.has(p.id) &&
          isPostCanceledParticipant(p)))
  );
}

export function getBlockingPaidSettlementItems(
  settlementItems: SettlementItem[],
  participants: SessionParticipant[],
  settlementId: number
): SettlementItem[] {
  const participantById = new Map(participants.map((p) => [p.id, p]));
  return settlementItems.filter(
    (item) =>
      item.settlementId === settlementId &&
      item.isPaid &&
      !isPostCanceledParticipant(participantById.get(item.participantId))
  );
}

export function upsertSettlementInSnapshot(
  snapshot: ClubSnapshot,
  input: UpsertSettlementInput
): { snapshot: ClubSnapshot; settlement: Settlement; items: SettlementItem[] } {
  const session = snapshot.sessions.find((s) => s.id === input.sessionId);
  if (!session) throw new Error("모임을 찾을 수 없습니다.");
  if (session.status === "canceled") {
    throw new Error("취소된 모임은 정산을 생성하거나 수정할 수 없습니다.");
  }

  const targets = getSettlementTargetParticipants(
    snapshot.participants,
    input.sessionId,
    input.includedPostCanceledIds
  );

  const cleanBreakdown = input.breakdown
    .map((b) => ({
      label: b.label.trim(),
      amount: Math.max(0, Math.floor(b.amount || 0)),
    }))
    .filter((b) => b.label.length > 0 && b.amount > 0);

  const totalAmount = cleanBreakdown.reduce((sum, b) => sum + b.amount, 0);
  const resolvedGuestFixedFee =
    input.mode === "guest_fixed"
      ? Math.max(0, Math.floor(input.guestFixedFee ?? session.guestFee ?? 0))
      : 0;

  const shares =
    targets.length > 0
      ? calculateSettlementShares(targets, totalAmount, {
          mode: input.mode,
          roundingUnit: input.roundingUnit,
          roundingMode: input.roundingMode,
          participantWeights: input.participantWeights,
          guestFixedFee: resolvedGuestFixedFee,
        })
      : [];

  const existingSettlement = snapshot.settlements.find(
    (s) => s.sessionId === input.sessionId
  );
  const settlementId = existingSettlement
    ? existingSettlement.id
    : nextId(snapshot.settlements);

  const prevItemsByParticipant = new Map<number, SettlementItem>();
  if (existingSettlement) {
    snapshot.settlementItems
      .filter((i) => i.settlementId === existingSettlement.id)
      .forEach((i) => prevItemsByParticipant.set(i.participantId, i));
  }

  let runningItemId = nextId(snapshot.settlementItems);
  const newItems: SettlementItem[] = shares.map((share) => {
    const prev = prevItemsByParticipant.get(share.participantId);
    return {
      id: prev ? prev.id : runningItemId++,
      settlementId,
      participantId: share.participantId,
      displayName: share.displayName,
      weight: share.weight,
      amount: share.amount,
      isPaid: prev?.isPaid ?? false,
      paymentRequested: prev?.paymentRequested ?? false,
    };
  });

  const updatedSettlement: Settlement = {
    id: settlementId,
    sessionId: input.sessionId,
    clubId: snapshot.club.id,
    totalAmount,
    breakdown: cleanBreakdown,
    roundingUnit: input.roundingUnit,
    bankInfo: input.bankInfo.trim() || formatClubBankInfo(snapshot.club),
    kakaopayLink:
      input.kakaopayLink !== undefined
        ? input.kakaopayLink.trim()
        : (snapshot.club.kakaopayLink ?? ""),
    status: newItems.length > 0 ? computeSettlementStatus(newItems) : "open",
    mode: input.mode,
    guestFixedFee: resolvedGuestFixedFee,
  };

  const otherSettlements = snapshot.settlements.filter((s) => s.id !== settlementId);
  const otherItems = snapshot.settlementItems.filter(
    (i) => i.settlementId !== settlementId
  );

  const syncedSessions = snapshot.sessions.map((s) =>
    s.id === input.sessionId
      ? {
          ...s,
          feeType: "split_n" as const,
          memberFee: 0,
          guestFee: resolvedGuestFixedFee,
          settlementConfig: null,
        }
      : s
  );

  return {
    snapshot: {
      ...snapshot,
      sessions: syncedSessions,
      settlements: [updatedSettlement, ...otherSettlements],
      settlementItems: [...otherItems, ...newItems],
    },
    settlement: updatedSettlement,
    items: newItems,
  };
}

export function toggleSettlementItemPaidInSnapshot(
  snapshot: ClubSnapshot,
  settlementId: number,
  itemId: number
): ClubSnapshot {
  const target = snapshot.settlementItems.find(
    (i) => i.id === itemId && i.settlementId === settlementId
  );
  if (!target) throw new Error("정산 항목을 찾을 수 없습니다.");

  const nextItems = snapshot.settlementItems.map((item) => {
    if (item.id !== itemId) return item;
    const nextPaid = !item.isPaid;
    return {
      ...item,
      isPaid: nextPaid,
      paymentRequested: nextPaid ? false : item.paymentRequested,
    };
  });

  const thisItems = nextItems.filter((i) => i.settlementId === settlementId);
  const nextStatus = computeSettlementStatus(thisItems);

  return {
    ...snapshot,
    settlementItems: nextItems,
    settlements: snapshot.settlements.map((s) =>
      s.id === settlementId ? { ...s, status: nextStatus } : s
    ),
  };
}

export function requestSettlementPaymentInSnapshot(
  snapshot: ClubSnapshot,
  settlementId: number,
  itemId: number
): ClubSnapshot {
  const target = snapshot.settlementItems.find(
    (i) => i.id === itemId && i.settlementId === settlementId
  );
  if (!target) throw new Error("정산 항목을 찾을 수 없습니다.");
  if (target.isPaid) return snapshot;

  return {
    ...snapshot,
    settlementItems: snapshot.settlementItems.map((item) =>
      item.id === itemId ? { ...item, paymentRequested: true } : item
    ),
  };
}

function normalizeNameForMatch(displayName: string): string {
  return displayName.replace(/\([^)]*\)/g, "").trim();
}

function parseAmountFromLine(line: string): number | null {
  // Match Korean amounts like "11,000원", "15000원", or standalone 4+ digit numbers like "15000" / "11,000"
  const wonMatch = line.match(/(\d{1,3}(?:,\d{3})+|\d{4,})\s*원/);
  if (wonMatch) {
    return Number(wonMatch[1].replace(/,/g, ""));
  }
  const numMatches = line.match(/\b(\d{1,3}(?:,\d{3})+|\d{4,})\b/g);
  if (!numMatches) return null;
  const candidates = numMatches
    .map((m) => Number(m.replace(/,/g, "")))
    .filter((n) => n >= 1000);
  if (candidates.length === 0) return null;
  return candidates[candidates.length - 1];
}

function matchDepositCandidate(
  line: string,
  nickname: string,
  rawDepositor: string,
  expectedAmount: number
): {
  matchedBy: "nickname" | "depositor";
  parsedAmount: number | null;
  amountMatched: boolean;
  depositorName?: string;
} | null {
  const baseName = normalizeNameForMatch(nickname);
  const depositorName = normalizeNameForMatch(rawDepositor);

  let matchedBy: "nickname" | "depositor" | null = null;
  if (baseName && line.includes(baseName)) {
    matchedBy = "nickname";
  } else if (depositorName && line.includes(depositorName)) {
    matchedBy = "depositor";
  }
  if (!matchedBy) return null;

  const parsedAmount = parseAmountFromLine(line);
  return {
    matchedBy,
    parsedAmount,
    amountMatched: parsedAmount === null || parsedAmount === expectedAmount,
    depositorName: depositorName || undefined,
  };
}

function splitNonEmptyLines(rawText: string): string[] {
  return rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export function matchBankDepositsFromText(
  rawText: string,
  items: SettlementItem[],
  depositorNameByParticipantId?: Record<number, string>
): DepositMatchResult[] {
  const lines = splitNonEmptyLines(rawText);
  const unpaidItems = items.filter((i) => !i.isPaid);
  const matchedIds = new Set<number>();
  const results: DepositMatchResult[] = [];

  for (const line of lines) {
    for (const item of unpaidItems) {
      if (matchedIds.has(item.id)) continue;
      const hit = matchDepositCandidate(
        line,
        item.displayName,
        depositorNameByParticipantId?.[item.participantId] ?? "",
        item.amount
      );
      if (!hit) continue;

      matchedIds.add(item.id);
      results.push({
        itemId: item.id,
        displayName: item.displayName,
        expectedAmount: item.amount,
        matchedLine: line,
        ...hit,
      });
    }
  }

  return results;
}

export function applyDepositMatchesInSnapshot(
  snapshot: ClubSnapshot,
  settlementId: number,
  itemIds: number[]
): ClubSnapshot {
  if (itemIds.length === 0) return snapshot;
  const idSet = new Set(itemIds);

  const nextItems = snapshot.settlementItems.map((item) =>
    item.settlementId === settlementId && idSet.has(item.id)
      ? { ...item, isPaid: true, paymentRequested: false }
      : item
  );

  const thisItems = nextItems.filter((i) => i.settlementId === settlementId);
  const nextStatus = computeSettlementStatus(thisItems);

  return {
    ...snapshot,
    settlementItems: nextItems,
    settlements: snapshot.settlements.map((s) =>
      s.id === settlementId ? { ...s, status: nextStatus } : s
    ),
  };
}

export function toggleMembershipDueInSnapshot(
  snapshot: ClubSnapshot,
  dueId: number
): ClubSnapshot {
  const exists = snapshot.membershipDues.some((d) => d.id === dueId);
  if (!exists) throw new Error("회비 내역을 찾을 수 없습니다.");

  return {
    ...snapshot,
    membershipDues: snapshot.membershipDues.map((d) => {
      if (d.id !== dueId) return d;
      const nextPaid = !d.isPaid;
      return {
        ...d,
        isPaid: nextPaid,
        paymentRequested: nextPaid ? false : d.paymentRequested,
      };
    }),
  };
}

export function requestMembershipDuePaymentInSnapshot(
  snapshot: ClubSnapshot,
  dueId: number
): ClubSnapshot {
  const target = snapshot.membershipDues.find((d) => d.id === dueId);
  if (!target) throw new Error("회비 내역을 찾을 수 없습니다.");
  if (target.isPaid) return snapshot;

  return {
    ...snapshot,
    membershipDues: snapshot.membershipDues.map((d) =>
      d.id === dueId ? { ...d, paymentRequested: true } : d
    ),
  };
}

export function updateMembershipDueInSnapshot(
  snapshot: ClubSnapshot,
  dueId: number,
  input: { amount?: number; note?: string }
): ClubSnapshot {
  const target = snapshot.membershipDues.find((d) => d.id === dueId);
  if (!target) throw new Error("회비 내역을 찾을 수 없습니다.");

  const nextAmount =
    input.amount !== undefined ? Math.floor(input.amount) : target.amount;
  if (!Number.isFinite(nextAmount) || nextAmount < 0) {
    throw new Error("회비 금액은 0원 이상이어야 합니다.");
  }

  return {
    ...snapshot,
    membershipDues: snapshot.membershipDues.map((d) =>
      d.id === dueId
        ? {
            ...d,
            amount: nextAmount,
            note: input.note !== undefined ? input.note.trim() : d.note,
          }
        : d
    ),
  };
}

export function bulkUpdatePeriodDuesAmountInSnapshot(
  snapshot: ClubSnapshot,
  periodKey: string,
  amount: number,
  onlyUnpaid = true
): { snapshot: ClubSnapshot; updatedCount: number } {
  const cleanAmount = Math.floor(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount < 0) {
    throw new Error("회비 금액을 올바르게 입력해 주세요.");
  }

  let updatedCount = 0;
  const nextDues = snapshot.membershipDues.map((d) => {
    if (d.periodKey !== periodKey) return d;
    if (onlyUnpaid && d.isPaid) return d;
    updatedCount += 1;
    return { ...d, amount: cleanAmount };
  });

  return {
    snapshot: { ...snapshot, membershipDues: nextDues },
    updatedCount,
  };
}

export function addMemberToDuesPeriodInSnapshot(
  snapshot: ClubSnapshot,
  periodKey: string,
  memberId: number,
  amount: number,
  note = ""
): { snapshot: ClubSnapshot; created: MembershipDue } {
  const cleanPeriod = periodKey.trim();
  if (!/^\d{4}-\d{2}$/.test(cleanPeriod)) {
    throw new Error("회비 기간은 YYYY-MM 형식이어야 합니다.");
  }
  const cleanAmount = Math.floor(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount < 0) {
    throw new Error("회비 금액을 올바르게 입력해 주세요.");
  }
  const member = snapshot.members.find((m) => m.id === memberId);
  if (!member) throw new Error("회원을 찾을 수 없습니다.");

  const dup = snapshot.membershipDues.some(
    (d) => d.periodKey === cleanPeriod && d.memberId === memberId
  );
  if (dup) {
    throw new Error(`${member.nickname} 님은 이미 ${cleanPeriod} 회비판에 등록되어 있습니다.`);
  }

  const created: MembershipDue = {
    id: nextId(snapshot.membershipDues),
    clubId: snapshot.club.id,
    periodKey: cleanPeriod,
    memberId: member.id,
    memberName: member.nickname,
    amount: cleanAmount,
    isPaid: false,
    paymentRequested: false,
    note: note.trim(),
  };

  return {
    snapshot: {
      ...snapshot,
      membershipDues: [...snapshot.membershipDues, created],
    },
    created,
  };
}

export function removeMembershipDueInSnapshot(
  snapshot: ClubSnapshot,
  dueId: number
): ClubSnapshot {
  const exists = snapshot.membershipDues.some((d) => d.id === dueId);
  if (!exists) throw new Error("회비 내역을 찾을 수 없습니다.");

  return {
    ...snapshot,
    membershipDues: snapshot.membershipDues.filter((d) => d.id !== dueId),
  };
}

export function createMembershipDuesPeriodInSnapshot(
  snapshot: ClubSnapshot,
  periodKey: string,
  amount: number
): { snapshot: ClubSnapshot; created: MembershipDue[] } {
  const cleanPeriod = periodKey.trim();
  if (!/^\d{4}-\d{2}$/.test(cleanPeriod)) {
    throw new Error("회비 기간은 YYYY-MM 형식(예: 2027-01)으로 입력해 주세요.");
  }
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("회비 금액을 올바르게 입력해 주세요.");
  }

  const alreadyExists = snapshot.membershipDues.some(
    (d) => d.periodKey === cleanPeriod
  );
  if (alreadyExists) {
    throw new Error(`${cleanPeriod} 회비판이 이미 존재합니다.`);
  }

  const activeMembers = snapshot.members.filter((m) => m.status === "active");
  let runningId = nextId(snapshot.membershipDues);
  const created: MembershipDue[] = activeMembers.map((m) => ({
    id: runningId++,
    clubId: snapshot.club.id,
    periodKey: cleanPeriod,
    memberId: m.id,
    memberName: m.nickname,
    amount: Math.floor(amount),
    isPaid: false,
  }));

  return {
    snapshot: {
      ...snapshot,
      membershipDues: [...created, ...snapshot.membershipDues],
    },
    created,
  };
}

/**
 * Matches pasted bank deposit SMS/notification lines against unpaid membership dues.
 * Oldest unpaid months are matched first, and each line claims at most one due item.
 */
export function matchDuesDepositsFromText(
  rawText: string,
  dues: MembershipDue[],
  depositorNameByMemberId?: Record<number, string>
): DuesDepositMatchResult[] {
  const lines = splitNonEmptyLines(rawText);
  const unpaidDues = dues
    .filter((d) => !d.isPaid)
    .sort((a, b) => a.periodKey.localeCompare(b.periodKey) || a.id - b.id);
  const matchedDueIds = new Set<number>();
  const results: DuesDepositMatchResult[] = [];

  for (const line of lines) {
    for (const due of unpaidDues) {
      if (matchedDueIds.has(due.id)) continue;
      const hit = matchDepositCandidate(
        line,
        due.memberName,
        depositorNameByMemberId?.[due.memberId] ?? "",
        due.amount
      );
      if (!hit) continue;

      matchedDueIds.add(due.id);
      results.push({
        dueId: due.id,
        memberId: due.memberId,
        periodKey: due.periodKey,
        memberName: due.memberName,
        expectedAmount: due.amount,
        matchedLine: line,
        ...hit,
      });
      break;
    }
  }

  return results;
}

export function applyDuesDepositMatchesInSnapshot(
  snapshot: ClubSnapshot,
  dueIds: number[]
): ClubSnapshot {
  if (dueIds.length === 0) return snapshot;
  const idSet = new Set(dueIds);
  return {
    ...snapshot,
    membershipDues: snapshot.membershipDues.map((d) =>
      idSet.has(d.id) ? { ...d, isPaid: true, paymentRequested: false } : d
    ),
  };
}

export function summarizeAllUnpaidDues(
  dues: MembershipDue[],
  members: ClubMember[]
): AllUnpaidDuesSummary {
  const memberById = new Map(members.map((m) => [m.id, m]));
  const grouped = new Map<number, AllUnpaidDuesMemberSummary>();
  let totalUnpaidCount = 0;
  let totalUnpaidAmount = 0;

  for (const due of dues) {
    if (due.isPaid) continue;
    totalUnpaidCount += 1;
    totalUnpaidAmount += due.amount;

    const liveMember = memberById.get(due.memberId);
    const resolvedName = liveMember?.nickname ?? due.memberName;
    const resolvedDepositor = liveMember?.depositorName?.trim() || undefined;
    const periodItem: AllUnpaidDuesPeriodItem = {
      dueId: due.id,
      periodKey: due.periodKey,
      amount: due.amount,
      paymentRequested: Boolean(due.paymentRequested),
      note: due.note?.trim() || undefined,
    };

    const existing = grouped.get(due.memberId);
    if (existing) {
      existing.unpaidCount += 1;
      existing.isLongTermUnpaid = existing.unpaidCount >= 2;
      existing.totalAmount += due.amount;
      existing.unpaidPeriods.push(periodItem);
    } else {
      grouped.set(due.memberId, {
        memberId: due.memberId,
        memberName: resolvedName,
        depositorName: resolvedDepositor,
        unpaidCount: 1,
        isLongTermUnpaid: false,
        totalAmount: due.amount,
        unpaidPeriods: [periodItem],
      });
    }
  }

  const byMember = Array.from(grouped.values())
    .map((entry) => ({
      ...entry,
      isLongTermUnpaid: entry.unpaidCount >= 2,
      unpaidPeriods: [...entry.unpaidPeriods].sort((a, b) =>
        a.periodKey.localeCompare(b.periodKey)
      ),
    }))
    .sort(
      (a, b) =>
        b.unpaidCount - a.unpaidCount ||
        b.totalAmount - a.totalAmount ||
        a.memberName.localeCompare(b.memberName, "ko")
    );

  return {
    totalUnpaidCount,
    totalUnpaidAmount,
    unpaidMemberCount: byMember.length,
    byMember,
  };
}

export function getMemberUnpaidDuesSummary(
  dues: MembershipDue[],
  memberId: number
): {
  unpaidCount: number;
  totalAmount: number;
  periods: AllUnpaidDuesPeriodItem[];
  isLongTermUnpaid: boolean;
} {
  const periods = dues
    .filter((d) => d.memberId === memberId && !d.isPaid)
    .map((d) => ({
      dueId: d.id,
      periodKey: d.periodKey,
      amount: d.amount,
      paymentRequested: Boolean(d.paymentRequested),
      note: d.note?.trim() || undefined,
    }))
    .sort((a, b) => a.periodKey.localeCompare(b.periodKey));

  return {
    unpaidCount: periods.length,
    totalAmount: periods.reduce((sum, p) => sum + p.amount, 0),
    periods,
    isLongTermUnpaid: periods.length >= 2,
  };
}

export function computeClubLedgerSummary(
  dues: MembershipDue[],
  ledgerEntries: ClubLedgerEntry[]
): ClubLedgerSummary {
  const paidDuesTotal = dues
    .filter((d) => d.isPaid)
    .reduce((sum, d) => sum + d.amount, 0);

  let extraIncomeTotal = 0;
  let expenseTotal = 0;
  for (const entry of ledgerEntries) {
    if (entry.entryType === "income") extraIncomeTotal += entry.amount;
    else expenseTotal += entry.amount;
  }

  const totalIncome = paidDuesTotal + extraIncomeTotal;
  return {
    paidDuesTotal,
    extraIncomeTotal,
    expenseTotal,
    totalIncome,
    balance: totalIncome - expenseTotal,
  };
}

export function addClubLedgerEntryInSnapshot(
  snapshot: ClubSnapshot,
  input: CreateLedgerEntryInput
): { snapshot: ClubSnapshot; created: ClubLedgerEntry } {
  const cleanTitle = input.title.trim();
  if (!cleanTitle) throw new Error("항목 내용을 입력해 주세요.");

  const cleanAmount = Math.floor(input.amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount < 0) {
    throw new Error("금액을 0원 이상으로 입력해 주세요.");
  }

  const currentEntries = snapshot.ledgerEntries ?? [];
  const created: ClubLedgerEntry = {
    id: nextId(currentEntries),
    clubId: snapshot.club.id,
    entryType: input.entryType,
    category: input.category.trim() || "기타",
    title: cleanTitle,
    amount: cleanAmount,
    occurredOn: input.occurredOn || new Date().toISOString().slice(0, 10),
    note: input.note?.trim() || "",
    createdAt: new Date().toISOString(),
  };

  return {
    snapshot: {
      ...snapshot,
      ledgerEntries: [created, ...currentEntries],
    },
    created,
  };
}

export function deleteClubLedgerEntryInSnapshot(
  snapshot: ClubSnapshot,
  entryId: number
): ClubSnapshot {
  const currentEntries = snapshot.ledgerEntries ?? [];
  return {
    ...snapshot,
    ledgerEntries: currentEntries.filter((e) => e.id !== entryId),
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function getKstTodayDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(
    now
  );
}

export function inferLedgerCategory(
  entryType: LedgerEntryType,
  text: string
): string {
  const normalized = text.trim();
  if (entryType === "expense") {
    if (/코트|예약|대관|테니스장|실내|조명/.test(normalized)) return "코트비";
    if (/볼|공|윌슨|헤드|던롭|테크니|시합구|용품|그립|네트|스트링/.test(normalized)) {
      return "볼/용품";
    }
    if (/음료|생수|물|간식|커피|이온|포카리|게토레이|식사|회식|치킨|피자/.test(normalized)) {
      return "음료/간식";
    }
    if (/대회|교류전|참가비|시상|상품|트로피/.test(normalized)) {
      return "대회/교류전";
    }
    return "기타 지출";
  }

  if (/이월|찬조|후원|기부|인수인계/.test(normalized)) return "이월/찬조";
  if (/게스트|참가비/.test(normalized)) return "게스트비 잔여";
  if (/지원금|보조금|협회/.test(normalized)) return "지원금";
  return "기타 수입";
}

function isValidMonthDay(month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

function extractDateToken(
  text: string,
  fallbackYear: string
): { date: string; matchedText: string } | null {
  const fullIso = text.match(/((?:19|20)\d{2})[-./](\d{1,2})[-./](\d{1,2})(?!\d)/);
  if (fullIso) {
    const m = Number(fullIso[2]);
    const d = Number(fullIso[3]);
    if (isValidMonthDay(m, d)) {
      return {
        date: `${fullIso[1]}-${pad2(m)}-${pad2(d)}`,
        matchedText: fullIso[0],
      };
    }
  }

  const fullKor = text.match(/((?:19|20)\d{2})년\s*(\d{1,2})월\s*(\d{1,2})일/);
  if (fullKor) {
    const m = Number(fullKor[2]);
    const d = Number(fullKor[3]);
    if (isValidMonthDay(m, d)) {
      return {
        date: `${fullKor[1]}-${pad2(m)}-${pad2(d)}`,
        matchedText: fullKor[0],
      };
    }
  }

  const shortMatch = text.match(/(?:^|[^\d.])(\d{1,2})([-/])(\d{1,2})(?!\d)/);
  if (shortMatch) {
    const m = Number(shortMatch[1]);
    const d = Number(shortMatch[3]);
    if (isValidMonthDay(m, d)) {
      const token = `${shortMatch[1]}${shortMatch[2]}${shortMatch[3]}`;
      return {
        date: `${fallbackYear}-${pad2(m)}-${pad2(d)}`,
        matchedText: token,
      };
    }
  }

  const shortDotMatch = text.match(/(?:^|[^\d.])(\d{1,2})\.(\d{2})(?!\d)/);
  if (shortDotMatch) {
    const m = Number(shortDotMatch[1]);
    const d = Number(shortDotMatch[2]);
    if (isValidMonthDay(m, d)) {
      const token = `${shortDotMatch[1]}.${shortDotMatch[2]}`;
      return {
        date: `${fallbackYear}-${pad2(m)}-${pad2(d)}`,
        matchedText: token,
      };
    }
  }

  return null;
}

function parseExactLedgerAmountCell(
  cell: string
): { amount: number; sign: "+" | "-" | null } | null {
  const trimmed = cell.trim();
  if (!trimmed || /^잔액/i.test(trimmed)) return null;
  const m = trimmed.match(
    /^([+-])?\s*(?:₩|￦)?\s*(\d{1,3}(?:,\d{3})+|\d+)\s*원?$/
  );
  if (!m) return null;
  const amount = Number(m[2].replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount < 0) return null;
  const sign = m[1] === "+" || m[1] === "-" ? m[1] : null;
  return { amount, sign };
}

function detectLedgerEntryTypeFromText(
  text: string,
  sign: "+" | "-" | null
): LedgerEntryType | null {
  if (sign === "+") return "income";
  if (sign === "-") return "expense";

  const hasExpense = /(?:출금|지출|결제|구매|구입|사용|이체출금)/.test(text);
  const hasIncome = /(?:입금|수입|이월|찬조|지원금|환불)/.test(text);

  if (hasExpense && !hasIncome) return "expense";
  if (hasIncome && !hasExpense) return "income";
  return null;
}

function matchExplicitCategory(text: string): {
  category: string;
  inferredType: LedgerEntryType;
} | null {
  const trimmed = text.trim();
  for (const cat of LEDGER_CATEGORIES.expense) {
    if (cat === trimmed) return { category: cat, inferredType: "expense" };
  }
  for (const cat of LEDGER_CATEGORIES.income) {
    if (cat === trimmed) return { category: cat, inferredType: "income" };
  }
  return null;
}

function extractAmountFromFreeText(line: string): {
  amount: number;
  sign: "+" | "-" | null;
  matchedText: string;
} | null {
  // Strip trailing balance notices first so "출금 64,000원 잔액 286,000원" captures 64,000
  const withoutBalance = line.replace(
    /잔액\s*[:：]?\s*[+-]?\s*(?:₩|￦)?\s*\d[\d,]*(?:\s*원)?/g,
    " "
  );
  const regex = /([+-])?\s*(?:₩|￦)?\s*(\d{1,3}(?:,\d{3})+|\d+)(\s*원)?/g;

  const strongCandidates: {
    amount: number;
    sign: "+" | "-" | null;
    matchedText: string;
  }[] = [];
  const plainCandidates: {
    amount: number;
    sign: "+" | "-" | null;
    matchedText: string;
  }[] = [];

  for (const m of withoutBalance.matchAll(regex)) {
    const idx = m.index ?? 0;
    const full = m[0];
    const prevTwo = idx >= 2 ? withoutBalance.slice(idx - 2, idx) : "";
    // Skip middle segments of hyphenated phone/account numbers (e.g., 3333-01-9284)
    if (/\d-$/.test(prevTwo)) continue;

    const after = withoutBalance.slice(idx + full.length);
    if (/^\s*(?:캔|박스|개|명|면|번|시|분|월|일|코트|통|병|잔|세트|년)/.test(after)) {
      continue;
    }

    const sign = m[1] === "+" || m[1] === "-" ? m[1] : null;
    const rawNum = m[2];
    const hasCurrencyFormat = Boolean(
      m[3] || sign || rawNum.includes(",") || /[₩￦]/.test(full)
    );
    const amount = Number(rawNum.replace(/,/g, ""));
    if (!Number.isFinite(amount) || amount <= 0) continue;

    if (hasCurrencyFormat) {
      strongCandidates.push({ amount, sign, matchedText: full.trim() });
    } else if (amount >= 10) {
      plainCandidates.push({ amount, sign, matchedText: full.trim() });
    }
  }

  if (strongCandidates.length > 0) return strongCandidates[0];
  if (plainCandidates.length > 0) {
    return plainCandidates[plainCandidates.length - 1];
  }
  return null;
}

function cleanFreeTextTitle(raw: string): string {
  return raw
    .replace(/^\[[^\]]+\]\s*/g, "")
    .replace(/잔액\s*[:：]?\s*[+-]?\s*(?:₩|￦)?\s*\d[\d,]*(?:\s*원)?/g, " ")
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ")
    .replace(/(?:^|\s)(?:입금|출금|지출|수입|결제)(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[·\-:|/,\s]+|[·\-:|/,\s]+$/g, "")
    .trim();
}

function isDelimitedHeaderCells(cells: string[]): boolean {
  const joined = cells.join(" ");
  const hasDateCol = /(?:날짜|일자|일시|거래일)/.test(joined);
  const hasDetailCol = /(?:내용|적요|항목|금액|입금|출금|구분)/.test(joined);
  const hasAmount = cells.some((c) => {
    const parsed = parseExactLedgerAmountCell(c);
    return parsed !== null && parsed.amount > 0;
  });
  return hasDateCol && hasDetailCol && !hasAmount;
}

/**
 * Parses pasted Excel/sheet rows or bank/SMS ledger lines into structured ledger items.
 */
export function parseLedgerEntriesFromText(
  rawText: string,
  options?: {
    defaultEntryType?: LedgerEntryType;
    defaultDate?: string;
  }
): LedgerPasteParseResult {
  const defaultEntryType: LedgerEntryType = options?.defaultEntryType ?? "expense";
  const defaultDate =
    options?.defaultDate && /^\d{4}-\d{2}-\d{2}$/.test(options.defaultDate)
      ? options.defaultDate
      : getKstTodayDateString();
  const fallbackYear = defaultDate.slice(0, 4);

  const rawLines = rawText.split(/\r?\n/);
  const items: ParsedLedgerLineItem[] = [];
  const skippedLines: LedgerPasteSkippedLine[] = [];
  let balanceColumnIndex: number | null = null;

  rawLines.forEach((origLine, idx) => {
    const lineNumber = idx + 1;
    const line = origLine.trim();
    if (!line) return;

    const delimiter = line.includes("\t") ? "\t" : line.includes("|") ? "|" : null;

    if (delimiter) {
      let cells = line.split(delimiter).map((c) => c.trim());
      if (delimiter === "|") {
        if (cells.length > 0 && cells[0] === "") cells = cells.slice(1);
        if (cells.length > 0 && cells[cells.length - 1] === "") {
          cells = cells.slice(0, -1);
        }
      }
      if (cells.every((c) => /^[-:\s]*$/.test(c))) {
        return;
      }
      if (isDelimitedHeaderCells(cells)) {
        const balIdx = cells.findIndex((c) => /잔액/.test(c));
        balanceColumnIndex = balIdx >= 0 ? balIdx : null;
        skippedLines.push({ lineNumber, rawLine: line, reason: "헤더 행" });
        return;
      }

      let occurredOn = defaultDate;
      let explicitType: LedgerEntryType | null = null;
      let explicitCategory: string | null = null;
      let parsedAmount: { amount: number; sign: "+" | "-" | null } | null = null;
      const leftoverCells: string[] = [];

      cells.forEach((cell, cellIdx) => {
        if (!cell) return;
        if (balanceColumnIndex !== null && cellIdx === balanceColumnIndex) {
          return;
        }

        const dateHit = extractDateToken(cell, fallbackYear);
        if (
          dateHit &&
          cell.replace(dateHit.matchedText, "").replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, "").trim() === ""
        ) {
          occurredOn = dateHit.date;
          return;
        }

        if (/^(?:지출|출금|비용)$/i.test(cell)) {
          explicitType = "expense";
          return;
        }
        if (/^(?:수입|입금)$/i.test(cell)) {
          explicitType = "income";
          return;
        }

        const catHit = matchExplicitCategory(cell);
        if (catHit && !explicitCategory) {
          explicitCategory = catHit.category;
          if (!explicitType) explicitType = catHit.inferredType;
          return;
        }

        const amtHit = parseExactLedgerAmountCell(cell);
        if (amtHit) {
          if (!parsedAmount && amtHit.amount > 0) {
            parsedAmount = amtHit;
          }
          return;
        }

        leftoverCells.push(cell);
      });

      if (!parsedAmount) {
        skippedLines.push({
          lineNumber,
          rawLine: line,
          reason: "금액을 인식할 수 없음",
        });
        return;
      }

      const resolvedAmount: { amount: number; sign: "+" | "-" | null } =
        parsedAmount;
      const joinedText = leftoverCells.join(" ");
      const entryType =
        explicitType ??
        detectLedgerEntryTypeFromText(joinedText, resolvedAmount.sign) ??
        defaultEntryType;
      const title =
        leftoverCells[0] ||
        explicitCategory ||
        inferLedgerCategory(entryType, joinedText);
      const note = leftoverCells.slice(1).join(" · ");
      const category =
        explicitCategory ?? inferLedgerCategory(entryType, `${title} ${note}`);

      items.push({
        lineNumber,
        rawLine: line,
        entryType,
        category,
        title,
        amount: resolvedAmount.amount,
        occurredOn,
        note,
      });
      return;
    }

    // Free-text line (bank SMS, Kakao memo, etc.)
    let working = line;
    const dateHit = extractDateToken(working, fallbackYear);
    const occurredOn = dateHit ? dateHit.date : defaultDate;
    if (dateHit) {
      working = working.replace(dateHit.matchedText, " ");
    }
    working = working.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ");

    const amountHit = extractAmountFromFreeText(working);
    if (!amountHit) {
      skippedLines.push({
        lineNumber,
        rawLine: line,
        reason: "금액을 인식할 수 없음",
      });
      return;
    }

    const entryType =
      detectLedgerEntryTypeFromText(line, amountHit.sign) ?? defaultEntryType;
    const withoutAmount = working.replace(amountHit.matchedText, " ");
    const cleanedTitle = cleanFreeTextTitle(withoutAmount);
    const category = inferLedgerCategory(entryType, `${cleanedTitle} ${line}`);
    const title = cleanedTitle || category;

    items.push({
      lineNumber,
      rawLine: line,
      entryType,
      category,
      title,
      amount: amountHit.amount,
      occurredOn,
      note: "",
    });
  });

  return { items, skippedLines };
}

export function addClubLedgerEntriesBulkInSnapshot(
  snapshot: ClubSnapshot,
  inputs: CreateLedgerEntryInput[]
): { snapshot: ClubSnapshot; created: ClubLedgerEntry[] } {
  if (inputs.length === 0) {
    throw new Error("등록할 장부 내역이 없습니다.");
  }

  const currentEntries = snapshot.ledgerEntries ?? [];
  let runningId = nextId(currentEntries);
  const nowIso = new Date().toISOString();
  const fallbackDate = getKstTodayDateString();

  const created: ClubLedgerEntry[] = inputs.map((input, idx) => {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new Error(`${idx + 1}번째 항목의 내용을 입력해 주세요.`);
    }
    const cleanAmount = Math.floor(input.amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount < 0) {
      throw new Error(`${idx + 1}번째 항목의 금액은 0원 이상이어야 합니다.`);
    }
    return {
      id: runningId++,
      clubId: snapshot.club.id,
      entryType: input.entryType,
      category: input.category.trim() || "기타",
      title: cleanTitle,
      amount: cleanAmount,
      occurredOn: input.occurredOn || fallbackDate,
      note: input.note?.trim() || "",
      createdAt: nowIso,
    };
  });

  return {
    snapshot: {
      ...snapshot,
      ledgerEntries: [...created, ...currentEntries],
    },
    created,
  };
}

export function resolveLedgerPeriodRange(
  preset: LedgerPeriodPreset,
  options?: {
    todayIso?: string;
    customFrom?: string;
    customTo?: string;
  }
): LedgerDateRange {
  if (preset === "all") {
    return { from: null, to: null };
  }

  const todayIso =
    options?.todayIso && /^\d{4}-\d{2}-\d{2}$/.test(options.todayIso)
      ? options.todayIso
      : getKstTodayDateString();

  if (preset === "custom") {
    const rawFrom =
      options?.customFrom && /^\d{4}-\d{2}-\d{2}$/.test(options.customFrom)
        ? options.customFrom
        : null;
    const rawTo =
      options?.customTo && /^\d{4}-\d{2}-\d{2}$/.test(options.customTo)
        ? options.customTo
        : null;
    if (rawFrom && rawTo && rawFrom > rawTo) {
      return { from: rawTo, to: rawFrom };
    }
    return { from: rawFrom, to: rawTo };
  }

  const year = Number(todayIso.slice(0, 4));
  const month = Number(todayIso.slice(5, 7));
  const lastDayOfCurrentMonth = new Date(
    Date.UTC(year, month, 0)
  ).getUTCDate();
  const currentMonthEnd = `${year}-${pad2(month)}-${pad2(lastDayOfCurrentMonth)}`;

  if (preset === "this_month") {
    return {
      from: `${year}-${pad2(month)}-01`,
      to: currentMonthEnd,
    };
  }

  if (preset === "recent_3m") {
    const startTotalMonths = year * 12 + (month - 1) - 2;
    const startYear = Math.floor(startTotalMonths / 12);
    const startMonth = (startTotalMonths % 12) + 1;
    return {
      from: `${startYear}-${pad2(startMonth)}-01`,
      to: currentMonthEnd,
    };
  }

  // this_year
  return {
    from: `${year}-01-01`,
    to: `${year}-12-31`,
  };
}

export function filterLedgerEntriesByPeriod(
  entries: ClubLedgerEntry[],
  range: LedgerDateRange
): ClubLedgerEntry[] {
  const filtered = entries.filter((entry) => {
    if (range.from && entry.occurredOn < range.from) return false;
    if (range.to && entry.occurredOn > range.to) return false;
    return true;
  });

  return [...filtered].sort(
    (a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.id - a.id
  );
}

export function filterDuesByLedgerRange(
  dues: MembershipDue[],
  range: LedgerDateRange
): MembershipDue[] {
  const fromMonth = range.from ? range.from.slice(0, 7) : null;
  const toMonth = range.to ? range.to.slice(0, 7) : null;
  return dues.filter((due) => {
    if (fromMonth && due.periodKey < fromMonth) return false;
    if (toMonth && due.periodKey > toMonth) return false;
    return true;
  });
}

export function canManageSessionSettlement(
  role: DemoRole,
  session: Pick<TennisSession, "createdBy" | "createdByMemberId">,
  options: {
    mode: "live" | "demo";
    userId?: string | null;
    myMemberId?: number | null;
    activeMemberId?: number | null;
  }
): boolean {
  if (role === "admin") return true;
  if (role !== "member") return false;
  if (options.mode === "live") {
    return (
      (Boolean(options.userId) && session.createdBy === options.userId) ||
      (options.myMemberId != null &&
        session.createdByMemberId === options.myMemberId)
    );
  }
  return (
    (options.activeMemberId != null &&
      session.createdBy === `demo-member-${options.activeMemberId}`) ||
    (options.activeMemberId != null &&
      session.createdByMemberId === options.activeMemberId)
  );
}

export function deleteSettlementItemInSnapshot(
  snapshot: ClubSnapshot,
  settlementId: number,
  itemId: number
): ClubSnapshot {
  const nextItems = snapshot.settlementItems.filter(
    (item) => !(item.settlementId === settlementId && item.id === itemId)
  );
  const remaining = nextItems.filter((item) => item.settlementId === settlementId);
  const nextStatus = computeSettlementStatus(remaining);
  const nextSettlements = snapshot.settlements.map((st) =>
    st.id === settlementId ? { ...st, status: nextStatus } : st
  );
  return {
    ...snapshot,
    settlements: nextSettlements,
    settlementItems: nextItems,
  };
}

export function updateSettlementItemAmountInSnapshot(
  snapshot: ClubSnapshot,
  settlementId: number,
  itemId: number,
  amount: number
): ClubSnapshot {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("금액은 0원 이상이어야 합니다.");
  }
  const normalized = Math.floor(amount);
  const nextItems = snapshot.settlementItems.map((item) =>
    item.settlementId === settlementId && item.id === itemId
      ? { ...item, amount: normalized }
      : item
  );
  return {
    ...snapshot,
    settlementItems: nextItems,
  };
}

export interface SettlementAmountSummary {
  totalAmount: number;
  allocatedAmount: number;
  diffAmount: number;
  hasMismatch: boolean;
  isShortfall: boolean;
  isSurplus: boolean;
}

export function getSettlementAmountSummary(
  settlement: Pick<Settlement, "totalAmount">,
  items: Pick<SettlementItem, "amount">[]
): SettlementAmountSummary {
  const totalAmount = settlement.totalAmount;
  const allocatedAmount = items.reduce((sum, item) => sum + item.amount, 0);
  const diffAmount = allocatedAmount - totalAmount;
  const hasMismatch = items.length > 0 && diffAmount !== 0;
  return {
    totalAmount,
    allocatedAmount,
    diffAmount,
    hasMismatch,
    isShortfall: hasMismatch && diffAmount < 0,
    isSurplus: hasMismatch && diffAmount > 0,
  };
}

export function suggestSettlementAmountForParticipant(
  settlement: Pick<Settlement, "totalAmount" | "mode" | "guestFixedFee" | "roundingUnit">,
  session: Pick<TennisSession, "guestFee">,
  items: Pick<SettlementItem, "amount" | "weight" | "participantId">[],
  participants: Pick<SessionParticipant, "id" | "isGuest">[],
  target: Pick<SessionParticipant, "id" | "isGuest">
): number {
  if (settlement.mode === "guest_fixed" && target.isGuest) {
    return Math.max(0, Math.floor(settlement.guestFixedFee ?? session.guestFee ?? 0));
  }
  const participantById = new Map(participants.map((p) => [p.id, p]));
  const referenceRegular = items.find((item) => {
    const p = participantById.get(item.participantId);
    return item.weight === 1 && !p?.isGuest;
  });
  if (referenceRegular) {
    return referenceRegular.amount;
  }
  if (items.length > 0) {
    return items[0].amount;
  }
  return roundKRW(
    settlement.totalAmount / Math.max(1, items.length + 1),
    settlement.roundingUnit || 100,
    "ceil"
  );
}

export function addSettlementItemInSnapshot(
  snapshot: ClubSnapshot,
  settlementId: number,
  participantId: number,
  amount: number
): { snapshot: ClubSnapshot; item: SettlementItem } {
  const settlement = snapshot.settlements.find((st) => st.id === settlementId);
  if (!settlement) {
    throw new Error("정산 정보를 찾을 수 없습니다.");
  }
  const participant = snapshot.participants.find(
    (p) => p.id === participantId && p.sessionId === settlement.sessionId
  );
  if (!participant) {
    throw new Error("해당 모임의 참가자를 찾을 수 없습니다.");
  }
  const duplicate = snapshot.settlementItems.some(
    (item) =>
      item.settlementId === settlementId && item.participantId === participantId
  );
  if (duplicate) {
    throw new Error("이미 정산 목록에 포함된 참가자입니다.");
  }
  const normalizedAmount = Math.max(0, Math.floor(amount || 0));
  const newItem: SettlementItem = {
    id: nextId(snapshot.settlementItems),
    settlementId,
    participantId,
    displayName: participant.displayName,
    weight: 1,
    amount: normalizedAmount,
    isPaid: false,
    paymentRequested: false,
  };
  const nextItems = [...snapshot.settlementItems, newItem];
  const thisItems = nextItems.filter((item) => item.settlementId === settlementId);
  const nextStatus = computeSettlementStatus(thisItems);
  const nextSettlements = snapshot.settlements.map((st) =>
    st.id === settlementId ? { ...st, status: nextStatus } : st
  );
  return {
    snapshot: {
      ...snapshot,
      settlements: nextSettlements,
      settlementItems: nextItems,
    },
    item: newItem,
  };
}
