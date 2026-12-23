import { describe, expect, it } from "vitest";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import {
  addClubLedgerEntriesBulkInSnapshot,
  addClubLedgerEntryInSnapshot,
  addMemberToDuesPeriodInSnapshot,
  applyDepositMatchesInSnapshot,
  applyDuesDepositMatchesInSnapshot,
  bulkUpdatePeriodDuesAmountInSnapshot,
  calculateSettlementShares,
  canManageSessionSettlement,
  computeClubLedgerSummary,
  createMembershipDuesPeriodInSnapshot,
  deleteClubLedgerEntryInSnapshot,
  deleteSettlementItemInSnapshot,
  filterDuesByLedgerRange,
  filterLedgerEntriesByPeriod,
  getMemberUnpaidDuesSummary,
  getSessionSettlementStatusBadge,
  matchBankDepositsFromText,
  matchDuesDepositsFromText,
  parseLedgerEntriesFromText,
  removeMembershipDueInSnapshot,
  requestMembershipDuePaymentInSnapshot,
  requestSettlementPaymentInSnapshot,
  resolveLedgerPeriodRange,
  summarizeAllUnpaidDues,
  toggleMembershipDueInSnapshot,
  toggleSettlementItemPaidInSnapshot,
  updateMembershipDueInSnapshot,
  updateSettlementItemAmountInSnapshot,
  upsertSettlementInSnapshot,
} from "@/lib/settlement";

function loadFixture() {
  const snapshot = getDemoClubSnapshot("gangnam-rally");
  if (!snapshot) throw new Error("Missing demo fixture");
  return structuredClone(snapshot);
}

describe("settlement engine", () => {
  it("calculates equal 1/N shares with weights and rounding units", () => {
    const initial = loadFixture();
    const participants = initial.participants.filter(
      (p) => p.sessionId === 3 && p.status === "confirmed"
    );
    const weights: Record<number, number> = {
      [participants[0].id]: 0.5,
    };

    const shares = calculateSettlementShares(participants, 92000, {
      mode: "equal",
      roundingUnit: 100,
      roundingMode: "ceil",
      participantWeights: weights,
    });

    expect(shares).toHaveLength(8);
    // Total weight = 7.5 -> 0.5 weight share = 6,133 -> ceil 100 = 6,200; 1.0 weight share = 12,266 -> 12,300
    expect(shares[0].amount).toBe(6200);
    expect(shares[1].amount).toBe(12300);
  });

  it("calculates guest_fixed shares subtracting guest fees before splitting among members", () => {
    const initial = loadFixture();
    const participants = initial.participants.filter(
      (p) => p.sessionId === 3 && p.status === "confirmed"
    ); // 7 members + 1 guest

    const shares = calculateSettlementShares(participants, 92000, {
      mode: "guest_fixed",
      roundingUnit: 100,
      roundingMode: "ceil",
      guestFixedFee: 15000,
    });

    const guestShare = shares.find((s) => s.displayName.includes("게스트"));
    const memberShare = shares.find((s) => !s.displayName.includes("게스트"));

    expect(guestShare?.amount).toBe(15000);
    // (92,000 - 15,000) / 7 = 11,000
    expect(memberShare?.amount).toBe(11000);
  });

  it("creates or updates settlements and transitions status to settled when all items are paid", () => {
    const initial = loadFixture();
    // Create settlement for Session 1 (8 confirmed)
    const { snapshot: createdSnap, settlement, items } = upsertSettlementInSnapshot(
      initial,
      {
        sessionId: 1,
        breakdown: [
          { label: "코트비", amount: 64000 },
          { label: "볼비", amount: 16000 },
        ],
        mode: "equal",
        roundingUnit: 1000,
        roundingMode: "ceil",
        bankInfo: "카카오뱅크 3333-01-9284712 김민수",
      }
    );

    expect(settlement.totalAmount).toBe(80000);
    expect(items).toHaveLength(8);
    expect(items[0].amount).toBe(10000);

    // Member requests payment on item #1
    const requestedSnap = requestSettlementPaymentInSnapshot(
      createdSnap,
      settlement.id,
      items[0].id
    );
    expect(
      requestedSnap.settlementItems.find((i) => i.id === items[0].id)?.paymentRequested
    ).toBe(true);

    // Toggle all items paid -> settlement.status becomes settled
    let cur = requestedSnap;
    for (const item of items) {
      cur = toggleSettlementItemPaidInSnapshot(cur, settlement.id, item.id);
    }
    expect(cur.settlements.find((s) => s.id === settlement.id)?.status).toBe("settled");
  });

  it("matches bank deposit SMS/notification lines against unpaid settlement items", () => {
    const initial = loadFixture();
    const items = initial.settlementItems.filter((i) => i.settlementId === 1);

    const rawText = [
      "12/13 15:10 발리마스터 11,000원 입금",
      "12/13 15:14 이준호 15000",
      "12/13 15:15 무관한입금 5,000원",
    ].join("\n");

    const matches = matchBankDepositsFromText(rawText, items);
    expect(matches).toHaveLength(2);
    expect(matches[0].displayName).toBe("발리마스터");
    expect(matches[0].amountMatched).toBe(true);
    expect(matches[1].displayName).toBe("이준호(게스트)");
    expect(matches[1].amountMatched).toBe(true);

    const applied = applyDepositMatchesInSnapshot(
      initial,
      1,
      matches.map((m) => m.itemId)
    );
    expect(applied.settlements.find((s) => s.id === 1)?.status).toBe("settled");
  });

  it("matches bank deposit lines via separate depositorName when open-chat nickname differs", () => {
    const items = [
      {
        id: 901,
        settlementId: 10,
        participantId: 77,
        displayName: "랠리왕",
        weight: 1,
        amount: 11000,
        isPaid: false,
      },
    ];
    const matches = matchBankDepositsFromText(
      "12/13 18:40 조영진 11,000원 입금",
      items,
      { 77: "조영진" }
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].displayName).toBe("랠리왕");
    expect(matches[0].matchedBy).toBe("depositor");
    expect(matches[0].depositorName).toBe("조영진");
    expect(matches[0].amountMatched).toBe(true);
  });

  it("creates a new monthly dues period and toggles paid state", () => {
    const initial = loadFixture();
    const { snapshot, created } = createMembershipDuesPeriodInSnapshot(
      initial,
      "2027-01",
      30000
    );
    expect(created).toHaveLength(initial.members.length);
    expect(created[0].isPaid).toBe(false);

    const toggled = toggleMembershipDueInSnapshot(snapshot, created[0].id);
    expect(
      toggled.membershipDues.find((d) => d.id === created[0].id)?.isPaid
    ).toBe(true);
  });

  it("supports 10-won rounding unit and saving pre-session settlement with zero confirmed participants", () => {
    const initial = loadFixture();
    const withEmptySession = {
      ...initial,
      sessions: [
        ...initial.sessions,
        {
          ...initial.sessions[0],
          id: 99,
          title: "예비 번개",
          feeType: "split_n" as const,
          memberFee: 0,
          guestFee: 12340,
        },
      ],
    };

    const { snapshot: updated, settlement, items } = upsertSettlementInSnapshot(
      withEmptySession,
      {
        sessionId: 99,
        breakdown: [
          { label: "코트 대관비 (2면)", amount: 40010 },
          { label: "캔볼비", amount: 12000 },
        ],
        mode: "guest_fixed",
        roundingUnit: 10,
        roundingMode: "ceil",
        bankInfo: "카카오뱅크 3333-01",
        guestFixedFee: 12340,
      }
    );

    expect(settlement.totalAmount).toBe(52010);
    expect(settlement.roundingUnit).toBe(10);
    expect(settlement.mode).toBe("guest_fixed");
    expect(settlement.guestFixedFee).toBe(12340);
    expect(items).toHaveLength(0);
    expect(updated.sessions.find((s) => s.id === 99)?.guestFee).toBe(12340);

    const session3Participants = initial.participants.filter(
      (p) => p.sessionId === 3 && p.status === "confirmed"
    );
    const shares = calculateSettlementShares(session3Participants, 80050, {
      mode: "equal",
      roundingUnit: 10,
      roundingMode: "ceil",
    });
    expect(shares[0].amount).toBe(10010);
  });

  it("matches bank deposit lines for unpaid membership dues and summarizes all-period unpaid totals", () => {
    const initial = loadFixture();
    // Create a second unpaid period (2027-01) so member 8, 9, 10 have 2 unpaid months
    const { snapshot: withTwoPeriods } = createMembershipDuesPeriodInSnapshot(
      initial,
      "2027-01",
      30000
    );

    const summaryBefore = summarizeAllUnpaidDues(
      withTwoPeriods.membershipDues,
      withTwoPeriods.members
    );
    // 2026-12 had 3 unpaid (members 8,9,10) + 2027-01 has 10 unpaid = 13 total unpaid dues
    expect(summaryBefore.totalUnpaidCount).toBe(13);
    expect(summaryBefore.totalUnpaidAmount).toBe(390000);
    expect(summaryBefore.unpaidMemberCount).toBe(10);
    // Members with 2 unpaid months come first
    expect(summaryBefore.byMember[0].unpaidCount).toBe(2);
    expect(summaryBefore.byMember[0].unpaidPeriods.map((p) => p.periodKey)).toEqual([
      "2026-12",
      "2027-01",
    ]);

    const depositorMap: Record<number, string> = {};
    for (const m of withTwoPeriods.members) {
      if (m.depositorName) depositorMap[m.id] = m.depositorName;
    }

    const rawText = [
      "12/14 10:00 정하은 30,000원 입금",
      "12/14 10:05 백핸드호 25000",
      "12/14 10:10 무관한입금 10,000원",
    ].join("\n");

    const matches = matchDuesDepositsFromText(
      rawText,
      withTwoPeriods.membershipDues,
      depositorMap
    );
    expect(matches).toHaveLength(2);
    // Oldest unpaid month (2026-12) is matched first and 1 line claims only 1 due
    expect(matches[0].memberName).toBe("테린이은");
    expect(matches[0].matchedBy).toBe("depositor");
    expect(matches[0].periodKey).toBe("2026-12");
    expect(matches[0].amountMatched).toBe(true);

    expect(matches[1].memberName).toBe("백핸드호");
    expect(matches[1].matchedBy).toBe("nickname");
    expect(matches[1].periodKey).toBe("2026-12");
    expect(matches[1].amountMatched).toBe(false);

    const applied = applyDuesDepositMatchesInSnapshot(
      withTwoPeriods,
      matches.map((m) => m.dueId)
    );
    const summaryAfter = summarizeAllUnpaidDues(
      applied.membershipDues,
      applied.members
    );
    expect(summaryAfter.totalUnpaidCount).toBe(11);
  });

  it("supports dues payment requests, individual/bulk editing, long-term unpaid detection, and ledger balance", () => {
    const initial = loadFixture();
    // 1) Request payment on unpaid due #9 (백핸드호) then mark paid -> clears request flag
    const unpaidDue9 = initial.membershipDues.find((d) => d.memberId === 9)!;
    const requested = requestMembershipDuePaymentInSnapshot(initial, unpaidDue9.id);
    expect(
      requested.membershipDues.find((d) => d.id === unpaidDue9.id)?.paymentRequested
    ).toBe(true);
    const paid = toggleMembershipDueInSnapshot(requested, unpaidDue9.id);
    expect(
      paid.membershipDues.find((d) => d.id === unpaidDue9.id)?.paymentRequested
    ).toBe(false);

    // 2) Create 2027-01 so unpaid member 10 (드롭샷빈) reaches 2 months -> isLongTermUnpaid = true
    const { snapshot: withJan } = createMembershipDuesPeriodInSnapshot(
      initial,
      "2027-01",
      30000
    );
    const member10Status = getMemberUnpaidDuesSummary(withJan.membershipDues, 10);
    expect(member10Status.isLongTermUnpaid).toBe(true);
    expect(member10Status.unpaidCount).toBe(2);
    expect(member10Status.totalAmount).toBe(60000);

    // 3) Individual update (amount + note), remove & re-add member, and bulk update only unpaid
    const targetDue = withJan.membershipDues.find(
      (d) => d.periodKey === "2027-01" && d.memberId === 10
    )!;
    const edited = updateMembershipDueInSnapshot(withJan, targetDue.id, {
      amount: 15000,
      note: "신규 월할 50%",
    });
    expect(edited.membershipDues.find((d) => d.id === targetDue.id)?.note).toBe(
      "신규 월할 50%"
    );

    const removed = removeMembershipDueInSnapshot(edited, targetDue.id);
    expect(removed.membershipDues.some((d) => d.id === targetDue.id)).toBe(false);
    const { snapshot: reAdded, created } = addMemberToDuesPeriodInSnapshot(
      removed,
      "2027-01",
      10,
      15000,
      "면제 예외"
    );
    expect(created.note).toBe("면제 예외");

    const { snapshot: bulkUpdated, updatedCount } =
      bulkUpdatePeriodDuesAmountInSnapshot(reAdded, "2026-12", 35000, true);
    expect(updatedCount).toBe(3); // only 3 unpaid members in 2026-12 updated

    // 4) Club ledger summary + add/delete entry
    const baseLedger = computeClubLedgerSummary(
      bulkUpdated.membershipDues,
      bulkUpdated.ledgerEntries ?? []
    );
    // Paid dues: 7 * 30,000 = 210,000; extra income: 350,000; expense: 144,000 + 64,000 + 28,000 = 236,000
    expect(baseLedger.paidDuesTotal).toBe(210000);
    expect(baseLedger.extraIncomeTotal).toBe(350000);
    expect(baseLedger.expenseTotal).toBe(236000);
    expect(baseLedger.balance).toBe(324000);

    const { snapshot: withExpense, created: newEntry } = addClubLedgerEntryInSnapshot(
      bulkUpdated,
      {
        entryType: "expense",
        category: "볼/용품",
        title: "추가 공 10캔",
        amount: 40000,
        occurredOn: "2026-12-14",
        note: "송년회용",
      }
    );
    expect(
      computeClubLedgerSummary(
        withExpense.membershipDues,
        withExpense.ledgerEntries ?? []
      ).balance
    ).toBe(284000);

    const afterDelete = deleteClubLedgerEntryInSnapshot(withExpense, newEntry.id);
    expect(
      computeClubLedgerSummary(
        afterDelete.membershipDues,
        afterDelete.ledgerEntries ?? []
      ).balance
    ).toBe(324000);
  });

  it("parses pasted Excel rows, pipe tables, and bank SMS lines for ledger import", () => {
    const raw = [
      "날짜\t구분\t분류\t내용\t금액\t비고",
      "2026-12-05\t지출\t볼/용품\t윌슨 시합구 1박스\t144,000\t12월 공동구매",
      "12/08 | 수입 | 전월 이월 찬조금 | 50,000원 | 김총무",
      "|---|---|---|",
      "[카카오뱅크] 12/10 19:20 출금 64,000원 잠원코트 예약 잔액 286,000원",
      "12.11 생수 이온음료 24캔 구매 28,000원",
      "연말 회비 +100,000원 찬조 입금",
      "메모만 있는 줄",
    ].join("\n");

    const parsed = parseLedgerEntriesFromText(raw, {
      defaultEntryType: "expense",
      defaultDate: "2026-12-14",
    });

    expect(parsed.items).toHaveLength(5);
    expect(parsed.items[0]).toMatchObject({
      entryType: "expense",
      category: "볼/용품",
      title: "윌슨 시합구 1박스",
      amount: 144000,
      occurredOn: "2026-12-05",
      note: "12월 공동구매",
    });
    expect(parsed.items[1]).toMatchObject({
      entryType: "income",
      category: "이월/찬조",
      title: "전월 이월 찬조금",
      amount: 50000,
      occurredOn: "2026-12-08",
      note: "김총무",
    });
    expect(parsed.items[2]).toMatchObject({
      entryType: "expense",
      category: "코트비",
      amount: 64000,
      occurredOn: "2026-12-10",
    });
    expect(parsed.items[2].title).toContain("잠원코트 예약");
    expect(parsed.items[3]).toMatchObject({
      entryType: "expense",
      category: "음료/간식",
      amount: 28000,
      occurredOn: "2026-12-11",
    });
    expect(parsed.items[4]).toMatchObject({
      entryType: "income",
      category: "이월/찬조",
      amount: 100000,
      occurredOn: "2026-12-14",
    });

    expect(parsed.skippedLines).toHaveLength(2);
    expect(parsed.skippedLines[0].reason).toBe("헤더 행");
    expect(parsed.skippedLines[1].reason).toBe("금액을 인식할 수 없음");
  });

  it("bulk inserts club ledger entries with sequential IDs and updates balance", () => {
    const initial = loadFixture();
    const { snapshot, created } = addClubLedgerEntriesBulkInSnapshot(initial, [
      {
        entryType: "income",
        category: "이월/찬조",
        title: "송년회 찬조",
        amount: 100000,
        occurredOn: "2026-12-12",
      },
      {
        entryType: "expense",
        category: "코트비",
        title: "실내 코트 추가 대관",
        amount: 60000,
        occurredOn: "2026-12-13",
      },
    ]);

    expect(created).toHaveLength(2);
    expect(created[1].id).toBe(created[0].id + 1);
    const summary = computeClubLedgerSummary(
      snapshot.membershipDues,
      snapshot.ledgerEntries ?? []
    );
    // Initial ledger balance on demo fixture: 210,000 + 350,000 - 236,000 = 324,000; +100k - 60k = 364,000
    expect(summary.balance).toBe(364000);
  });

  it("resolves ledger period ranges (including year boundary) and filters entries and dues", () => {
    expect(resolveLedgerPeriodRange("all")).toEqual({ from: null, to: null });
    expect(
      resolveLedgerPeriodRange("this_month", { todayIso: "2026-12-14" })
    ).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(
      resolveLedgerPeriodRange("recent_3m", { todayIso: "2026-01-15" })
    ).toEqual({ from: "2025-11-01", to: "2026-01-31" });
    expect(
      resolveLedgerPeriodRange("this_year", { todayIso: "2026-12-14" })
    ).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(
      resolveLedgerPeriodRange("custom", {
        customFrom: "2026-12-10",
        customTo: "2026-12-01",
      })
    ).toEqual({ from: "2026-12-01", to: "2026-12-10" });

    const initial = loadFixture();
    const { snapshot } = addClubLedgerEntriesBulkInSnapshot(initial, [
      {
        entryType: "expense",
        category: "코트비",
        title: "10월 대관",
        amount: 30000,
        occurredOn: "2026-10-15",
      },
      {
        entryType: "expense",
        category: "음료/간식",
        title: "12월 말 송년회",
        amount: 50000,
        occurredOn: "2026-12-20",
      },
    ]);

    const decOnly = filterLedgerEntriesByPeriod(
      snapshot.ledgerEntries ?? [],
      { from: "2026-12-01", to: "2026-12-10" }
    );
    expect(decOnly.every((e) => e.occurredOn >= "2026-12-01" && e.occurredOn <= "2026-12-10")).toBe(true);
    expect(decOnly.map((e) => e.occurredOn)).toEqual([
      "2026-12-09",
      "2026-12-08",
      "2026-12-05",
      "2026-12-01",
    ]);

    const duesJan = filterDuesByLedgerRange(snapshot.membershipDues, {
      from: "2027-01-01",
      to: "2027-01-31",
    });
    expect(duesJan).toHaveLength(0);
    const duesDec = filterDuesByLedgerRange(snapshot.membershipDues, {
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(duesDec.length).toBeGreaterThan(0);
    expect(duesDec.every((d) => d.periodKey === "2026-12")).toBe(true);
  });

  it("returns consistent session settlement status badges", () => {
    expect(getSessionSettlementStatusBadge({ feeType: "free" }, null, []).text).toBe("무료");
    expect(getSessionSettlementStatusBadge({ feeType: "split_n" }, null, []).text).toBe("미정산");
    expect(
      getSessionSettlementStatusBadge(
        { feeType: "split_n" },
        {
          id: 1,
          sessionId: 1,
          clubId: 1,
          totalAmount: 50000,
          breakdown: [],
          roundingUnit: 100,
          bankInfo: "",
          status: "open",
        },
        []
      ).text
    ).toBe("정산대기");
    expect(
      getSessionSettlementStatusBadge(
        { feeType: "split_n" },
        {
          id: 1,
          sessionId: 1,
          clubId: 1,
          totalAmount: 50000,
          breakdown: [],
          roundingUnit: 100,
          bankInfo: "",
          status: "open",
        },
        [
          { id: 1, settlementId: 1, participantId: 1, displayName: "A", weight: 1, amount: 25000, isPaid: true },
          { id: 2, settlementId: 1, participantId: 2, displayName: "B", weight: 1, amount: 25000, isPaid: false },
        ]
      ).text
    ).toBe("정산중 1/2");
    expect(
      getSessionSettlementStatusBadge(
        { feeType: "split_n" },
        {
          id: 1,
          sessionId: 1,
          clubId: 1,
          totalAmount: 50000,
          breakdown: [],
          roundingUnit: 100,
          bankInfo: "",
          status: "open",
        },
        [
          { id: 1, settlementId: 1, participantId: 1, displayName: "A", weight: 1, amount: 25000, isPaid: true },
        ]
      ).text
    ).toBe("정산완료");
  });

  it("syncs session feeType and resets guestFee to 0 when settlement changes from guest_fixed to equal", () => {
    const initial = loadFixture();
    const { snapshot: withFixed } = upsertSettlementInSnapshot(initial, {
      sessionId: 1,
      breakdown: [{ label: "코트 대관비", amount: 64000 }],
      mode: "guest_fixed",
      roundingUnit: 100,
      roundingMode: "ceil",
      bankInfo: "카카오뱅크 3333-01",
      guestFixedFee: 16000,
    });
    expect(withFixed.sessions.find((s) => s.id === 1)?.feeType).toBe("split_n");
    expect(withFixed.sessions.find((s) => s.id === 1)?.guestFee).toBe(16000);

    const { snapshot: withEqual } = upsertSettlementInSnapshot(withFixed, {
      sessionId: 1,
      breakdown: [{ label: "코트 대관비", amount: 64000 }],
      mode: "equal",
      roundingUnit: 100,
      roundingMode: "ceil",
      bankInfo: "카카오뱅크 3333-01",
    });
    const updatedSession = withEqual.sessions.find((s) => s.id === 1)!;
    expect(updatedSession.feeType).toBe("split_n");
    expect(updatedSession.memberFee).toBe(0);
    expect(updatedSession.guestFee).toBe(0);
  });

  it("allows session creators (any type) to manage settlements and supports item edit/delete", () => {
    expect(
      canManageSessionSettlement(
        "admin",
        { createdBy: "other-user", createdByMemberId: 99 },
        { mode: "live", userId: "me", myMemberId: 1 }
      )
    ).toBe(true);
    expect(
      canManageSessionSettlement(
        "member",
        { createdBy: "me", createdByMemberId: 2 },
        { mode: "live", userId: "me", myMemberId: 2 }
      )
    ).toBe(true);
    expect(
      canManageSessionSettlement(
        "member",
        { createdBy: "other", createdByMemberId: 9 },
        { mode: "live", userId: "me", myMemberId: 2 }
      )
    ).toBe(false);
    expect(
      canManageSessionSettlement(
        "member",
        { createdBy: "demo-member-2", createdByMemberId: 2 },
        { mode: "demo", activeMemberId: 2 }
      )
    ).toBe(true);
    expect(
      canManageSessionSettlement(
        "guest",
        { createdBy: "me", createdByMemberId: 2 },
        { mode: "live", userId: "me", myMemberId: 2 }
      )
    ).toBe(false);

    const initial = loadFixture();
    const { snapshot: withSettlement, settlement, items } = upsertSettlementInSnapshot(
      initial,
      {
        sessionId: 1,
        breakdown: [{ label: "코트 대관비", amount: 80000 }],
        mode: "equal",
        roundingUnit: 100,
        roundingMode: "ceil",
        bankInfo: "카카오뱅크 3333-01",
      }
    );

    const edited = updateSettlementItemAmountInSnapshot(
      withSettlement,
      settlement.id,
      items[0].id,
      15000
    );
    expect(
      edited.settlementItems.find((i) => i.id === items[0].id)?.amount
    ).toBe(15000);
    expect(() =>
      updateSettlementItemAmountInSnapshot(edited, settlement.id, items[0].id, -100)
    ).toThrow("0원 이상");

    // Mark all items except items[0] as paid, then delete items[0] -> status becomes settled
    let marked = edited;
    for (const it of items.slice(1)) {
      marked = toggleSettlementItemPaidInSnapshot(marked, settlement.id, it.id);
    }
    expect(marked.settlements.find((s) => s.id === settlement.id)?.status).toBe("open");

    const deleted = deleteSettlementItemInSnapshot(marked, settlement.id, items[0].id);
    expect(deleted.settlementItems.find((i) => i.id === items[0].id)).toBeUndefined();
    expect(deleted.settlements.find((s) => s.id === settlement.id)?.status).toBe("settled");
  });
});
