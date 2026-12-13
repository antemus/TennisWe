import type {
  ClubLedgerEntry,
  ClubMember,
  ClubSnapshot,
  LedgerEntryType,
  MembershipDue,
  SessionParticipant,
  Settlement,
  SettlementBreakdownItem,
  SettlementItem,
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
  participantWeights?: Record<number, number>;
  guestFixedFee?: number;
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

export function upsertSettlementInSnapshot(
  snapshot: ClubSnapshot,
  input: UpsertSettlementInput
): { snapshot: ClubSnapshot; settlement: Settlement; items: SettlementItem[] } {
  const session = snapshot.sessions.find((s) => s.id === input.sessionId);
  if (!session) throw new Error("모임을 찾을 수 없습니다.");

  const confirmed = snapshot.participants.filter(
    (p) => p.sessionId === input.sessionId && p.status === "confirmed"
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
    confirmed.length > 0
      ? calculateSettlementShares(confirmed, totalAmount, {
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
    bankInfo:
      input.bankInfo.trim() ||
      `${snapshot.club.bankName} ${snapshot.club.bankAccount} ${snapshot.club.bankHolder}`.trim(),
    status: newItems.length > 0 ? computeSettlementStatus(newItems) : "open",
    mode: input.mode,
    guestFixedFee: resolvedGuestFixedFee,
  };

  const otherSettlements = snapshot.settlements.filter((s) => s.id !== settlementId);
  const otherItems = snapshot.settlementItems.filter(
    (i) => i.settlementId !== settlementId
  );

  const syncedSessions = snapshot.sessions.map((s) =>
    s.id === input.sessionId && s.feeType === "split_n"
      ? { ...s, guestFee: resolvedGuestFixedFee, settlementConfig: null }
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

export function matchBankDepositsFromText(
  rawText: string,
  items: SettlementItem[],
  depositorNameByParticipantId?: Record<number, string>
): DepositMatchResult[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const unpaidItems = items.filter((i) => !i.isPaid);
  const matchedIds = new Set<number>();
  const results: DepositMatchResult[] = [];

  for (const line of lines) {
    for (const item of unpaidItems) {
      if (matchedIds.has(item.id)) continue;
      const baseName = normalizeNameForMatch(item.displayName);
      const rawDepositor = depositorNameByParticipantId?.[item.participantId] ?? "";
      const depositorName = normalizeNameForMatch(rawDepositor);

      let matchedBy: "nickname" | "depositor" | null = null;
      if (baseName && line.includes(baseName)) {
        matchedBy = "nickname";
      } else if (depositorName && line.includes(depositorName)) {
        matchedBy = "depositor";
      }

      if (!matchedBy) continue;

      const parsedAmount = parseAmountFromLine(line);
      const amountMatched = parsedAmount === null || parsedAmount === item.amount;

      matchedIds.add(item.id);
      results.push({
        itemId: item.id,
        displayName: item.displayName,
        expectedAmount: item.amount,
        matchedLine: line,
        parsedAmount,
        amountMatched,
        matchedBy,
        depositorName: depositorName || undefined,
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
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const unpaidDues = dues
    .filter((d) => !d.isPaid)
    .sort((a, b) => a.periodKey.localeCompare(b.periodKey) || a.id - b.id);
  const matchedDueIds = new Set<number>();
  const results: DuesDepositMatchResult[] = [];

  for (const line of lines) {
    for (const due of unpaidDues) {
      if (matchedDueIds.has(due.id)) continue;
      const baseName = normalizeNameForMatch(due.memberName);
      const rawDepositor = depositorNameByMemberId?.[due.memberId] ?? "";
      const depositorName = normalizeNameForMatch(rawDepositor);

      let matchedBy: "nickname" | "depositor" | null = null;
      if (baseName && line.includes(baseName)) {
        matchedBy = "nickname";
      } else if (depositorName && line.includes(depositorName)) {
        matchedBy = "depositor";
      }

      if (!matchedBy) continue;

      const parsedAmount = parseAmountFromLine(line);
      const amountMatched = parsedAmount === null || parsedAmount === due.amount;

      matchedDueIds.add(due.id);
      results.push({
        dueId: due.id,
        memberId: due.memberId,
        periodKey: due.periodKey,
        memberName: due.memberName,
        expectedAmount: due.amount,
        matchedLine: line,
        parsedAmount,
        amountMatched,
        matchedBy,
        depositorName: depositorName || undefined,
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
