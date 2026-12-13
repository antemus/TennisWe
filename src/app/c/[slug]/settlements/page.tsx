"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardPaste,
  Lock,
  Pencil,
  Plus,
  Settings,
  Trash2,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useDemo } from "@/components/providers/demo-provider";
import { CopyButton } from "@/components/ui/copy-button";
import { KakaoShareButton } from "@/components/ui/kakao-share-button";
import {
  formatAllUnpaidDuesNotice,
  formatDuesNotice,
} from "@/lib/kakao-template";
import {
  canViewRealName,
  formatMemberDisplayName,
  isClubMemberRole,
} from "@/lib/privacy";
import {
  computeClubLedgerSummary,
  matchDuesDepositsFromText,
  summarizeAllUnpaidDues,
} from "@/lib/settlement";
import {
  KOREA_REGIONS,
  cn,
  formatCareer,
  formatGenderLabel,
  formatKRW,
  formatNtrp,
} from "@/lib/utils";
import type { Gender, LedgerEntryType } from "@/types/domain";

const LEDGER_CATEGORIES: Record<LedgerEntryType, string[]> = {
  expense: ["코트비", "볼/용품", "음료/간식", "대회/교류전", "기타 지출"],
  income: ["이월/찬조", "게스트비 잔여", "지원금", "기타 수입"],
};

function SettlementsContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const slug = params.slug;
  const {
    getClubMode,
    getMyMember,
    getEffectiveRole,
    resolveSnapshot,
    toggleMembershipDue,
    requestMembershipDuePayment,
    updateMembershipDue,
    bulkUpdatePeriodDuesAmount,
    addMemberToDuesPeriod,
    removeMembershipDue,
    applyDuesDepositMatches,
    createMembershipDuesPeriod,
    addClubLedgerEntry,
    deleteClubLedgerEntry,
    updateClubSettings,
    updateMemberProfile,
    reviewMemberJoin,
    setMemberRole,
    transferClubOwner,
    setMemberStatus,
  } = useDemo();
  const role = getEffectiveRole(slug);
  const mode = getClubMode(slug);
  const myMember = getMyMember(slug);
  const isOwner =
    mode === "live"
      ? myMember?.status === "active" && myMember.role === "owner"
      : role === "admin";

  const initialTab = searchParams.get("tab") === "members" ? "members" : "settlements";
  const [activeTab, setActiveTab] = useState<"settlements" | "members">(initialTab);
  const [memberFeedback, setMemberFeedback] = useState<string | null>(null);
  const [settlementFeedback, setSettlementFeedback] = useState<string | null>(null);

  const snapshot = resolveSnapshot(slug);

  // Monthly dues & bank deposit auto-matcher state
  const [selectedPeriod, setSelectedPeriod] = useState<string>("2026-12");
  const [showNewPeriodForm, setShowNewPeriodForm] = useState(false);
  const [newPeriodKey, setNewPeriodKey] = useState("2027-01");
  const [newPeriodAmount, setNewPeriodAmount] = useState(30000);
  const [showBulkAmountForm, setShowBulkAmountForm] = useState(false);
  const [bulkAmountInput, setBulkAmountInput] = useState(30000);
  const [bulkOnlyUnpaid, setBulkOnlyUnpaid] = useState(true);
  const [showAddDueMemberForm, setShowAddDueMemberForm] = useState(false);
  const [addDueMemberId, setAddDueMemberId] = useState<number>(0);
  const [addDueAmount, setAddDueAmount] = useState(30000);
  const [addDueNote, setAddDueNote] = useState("");
  const [editingDueId, setEditingDueId] = useState<number | null>(null);
  const [editDueAmount, setEditDueAmount] = useState(30000);
  const [editDueNote, setEditDueNote] = useState("");
  const [showDuesMatcher, setShowDuesMatcher] = useState(false);
  const [duesMatchScope, setDuesMatchScope] = useState<"period" | "all">("period");
  const [duesDepositText, setDuesDepositText] = useState("");
  const [applyingDuesMatches, setApplyingDuesMatches] = useState(false);

  // Club ledger (income/expense/balance) state
  const [ledgerFilter, setLedgerFilter] = useState<"all" | LedgerEntryType>("all");
  const [showLedgerForm, setShowLedgerForm] = useState(false);
  const [ledgerEntryType, setLedgerEntryType] = useState<LedgerEntryType>("expense");
  const [ledgerCategory, setLedgerCategory] = useState("코트비");
  const [ledgerTitle, setLedgerTitle] = useState("");
  const [ledgerAmount, setLedgerAmount] = useState(0);
  const [ledgerDate, setLedgerDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [ledgerNote, setLedgerNote] = useState("");
  const [savingLedger, setSavingLedger] = useState(false);

  // Club settings & member profile edit state
  const [clubNameInput, setClubNameInput] = useState("");
  const [clubDescInput, setClubDescInput] = useState("");
  const [regionInput, setRegionInput] = useState("");
  const [bankNameInput, setBankNameInput] = useState("");
  const [bankAccountInput, setBankAccountInput] = useState("");
  const [bankHolderInput, setBankHolderInput] = useState("");
  const [nicknameRuleInput, setNicknameRuleInput] = useState("");
  const [requireApprovalInput, setRequireApprovalInput] = useState(false);
  const [isPublicInput, setIsPublicInput] = useState(true);
  const [showRealNameInput, setShowRealNameInput] = useState(false);
  const [savingClubSettings, setSavingClubSettings] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<number | null>(null);
  const [editMemberNickname, setEditMemberNickname] = useState("");
  const [editMemberDepositor, setEditMemberDepositor] = useState("");
  const [editMemberGender, setEditMemberGender] = useState<Gender>("M");
  const [editMemberNtrp, setEditMemberNtrp] = useState(3.0);
  const [savingMemberEdit, setSavingMemberEdit] = useState(false);

  useEffect(() => {
    if (searchParams.get("tab") === "members") {
      setActiveTab("members");
    }
  }, [searchParams]);

  // Primitive club fields drive the form sync so unrelated snapshot refreshes
  // (which create new object identities) never overwrite in-progress edits.
  const syncClub = snapshot?.club;
  const syncClubId = syncClub?.id;
  const syncName = syncClub?.name;
  const syncDescription = syncClub?.description;
  const syncRegion = syncClub?.region;
  const syncIsPublic = syncClub?.isPublic;
  const syncBankName = syncClub?.bankName;
  const syncBankAccount = syncClub?.bankAccount;
  const syncBankHolder = syncClub?.bankHolder;
  const syncNicknameRule = syncClub?.nicknameRule;
  const syncRequireApproval = syncClub?.requireJoinApproval;
  const syncShowRealName = syncClub?.showRealName;

  useEffect(() => {
    if (syncClubId === undefined) return;
    setClubNameInput(syncName ?? "");
    setClubDescInput(syncDescription ?? "");
    setRegionInput(syncRegion ?? "");
    setBankNameInput(syncBankName ?? "");
    setBankAccountInput(syncBankAccount ?? "");
    setBankHolderInput(syncBankHolder ?? "");
    setNicknameRuleInput(syncNicknameRule ?? "");
    setRequireApprovalInput(Boolean(syncRequireApproval));
    setIsPublicInput(syncIsPublic ?? true);
    setShowRealNameInput(Boolean(syncShowRealName));
  }, [
    syncClubId,
    syncName,
    syncDescription,
    syncRegion,
    syncIsPublic,
    syncBankName,
    syncBankAccount,
    syncBankHolder,
    syncNicknameRule,
    syncRequireApproval,
    syncShowRealName,
  ]);

  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-600">
        클럽 정보를 찾을 수 없습니다.
      </div>
    );
  }

  const {
    club,
    members,
    membershipDues,
    ledgerEntries = [],
  } = snapshot;

  const canViewMemberDetails = isClubMemberRole(role);
  const showRealNames = canViewRealName(role, club);
  const memberById = new Map(members.map((m) => [m.id, m]));

  const activeMembers = members.filter((m) => m.status === "active");
  const pendingMembers = members.filter((m) => m.status === "pending");
  const inactiveMembers = members.filter((m) => m.status === "inactive");

  const resolvedDues = membershipDues.map((d) => ({
    ...d,
    memberName: memberById.get(d.memberId)?.nickname ?? d.memberName,
  }));

  const availablePeriods = Array.from(
    new Set(resolvedDues.map((d) => d.periodKey))
  ).sort((a, b) => b.localeCompare(a));

  const currentPeriodKey = availablePeriods.includes(selectedPeriod)
    ? selectedPeriod
    : availablePeriods[0] ?? "2026-12";
  const currentPeriodDues = resolvedDues.filter(
    (d) => d.periodKey === currentPeriodKey
  );

  const allUnpaidSummary = summarizeAllUnpaidDues(resolvedDues, members);
  const depositorNameByMemberId: Record<number, string> = {};
  for (const m of members) {
    if (m.depositorName?.trim()) {
      depositorNameByMemberId[m.id] = m.depositorName.trim();
    }
  }
  const matcherTargetDues =
    duesMatchScope === "all" ? resolvedDues : currentPeriodDues;
  const matcherUnpaidDues = matcherTargetDues.filter((d) => !d.isPaid);
  const duesMatches = duesDepositText.trim()
    ? matchDuesDepositsFromText(
        duesDepositText,
        matcherTargetDues,
        depositorNameByMemberId
      )
    : [];

  const clubBankText = `${club.bankName} ${club.bankAccount} ${club.bankHolder}`.trim();

  const existingPeriodMemberIds = new Set(currentPeriodDues.map((d) => d.memberId));
  const missingActiveMembers = activeMembers.filter(
    (m) => !existingPeriodMemberIds.has(m.id)
  );
  const ledgerSummary = computeClubLedgerSummary(resolvedDues, ledgerEntries);
  const filteredLedgerEntries = ledgerEntries.filter(
    (entry) => ledgerFilter === "all" || entry.entryType === ledgerFilter
  );

  async function handleApplyDuesMatches() {
    if (duesMatches.length === 0) return;
    const dueIds = duesMatches.map((m) => m.dueId);
    setApplyingDuesMatches(true);
    setSettlementFeedback(null);
    try {
      await applyDuesDepositMatches(slug, dueIds);
      setDuesDepositText("");
      setShowDuesMatcher(false);
      setSettlementFeedback(
        `✅ 회비 입금 내역과 매칭된 ${dueIds.length}건을 일괄 납부 완료 처리했습니다.`
      );
    } catch (err) {
      setSettlementFeedback(
        err instanceof Error ? err.message : "일괄 회비 납부 처리 중 오류가 발생했습니다."
      );
    } finally {
      setApplyingDuesMatches(false);
    }
  }

  async function handleSaveBulkAmount(e: FormEvent) {
    e.preventDefault();
    setSettlementFeedback(null);
    try {
      const updatedCount = await bulkUpdatePeriodDuesAmount(
        slug,
        currentPeriodKey,
        bulkAmountInput,
        bulkOnlyUnpaid
      );
      setShowBulkAmountForm(false);
      setSettlementFeedback(
        `✅ ${currentPeriodKey} 회비 ${updatedCount}건의 금액을 ${formatKRW(Math.floor(bulkAmountInput))}으로 수정했습니다.`
      );
    } catch (err) {
      setSettlementFeedback(
        err instanceof Error ? err.message : "회비 금액 일괄 수정 중 오류가 발생했습니다."
      );
    }
  }

  async function handleAddDueMember(e: FormEvent) {
    e.preventDefault();
    const targetId = addDueMemberId || missingActiveMembers[0]?.id || 0;
    if (!targetId) return;
    setSettlementFeedback(null);
    try {
      await addMemberToDuesPeriod(
        slug,
        currentPeriodKey,
        targetId,
        addDueAmount,
        addDueNote
      );
      setShowAddDueMemberForm(false);
      setAddDueNote("");
      setSettlementFeedback(
        `✅ ${currentPeriodKey} 회비판에 회원을 추가했습니다.`
      );
    } catch (err) {
      setSettlementFeedback(
        err instanceof Error ? err.message : "회원 추가 중 오류가 발생했습니다."
      );
    }
  }

  async function handleSaveDueEdit(e: FormEvent, dueId: number) {
    e.preventDefault();
    setSettlementFeedback(null);
    try {
      await updateMembershipDue(slug, dueId, {
        amount: editDueAmount,
        note: editDueNote,
      });
      setEditingDueId(null);
      setSettlementFeedback("✅ 개별 회비 금액 및 메모가 저장되었습니다.");
    } catch (err) {
      setSettlementFeedback(
        err instanceof Error ? err.message : "회비 수정 중 오류가 발생했습니다."
      );
    }
  }

  async function handleAddLedgerEntry(e: FormEvent) {
    e.preventDefault();
    if (!ledgerTitle.trim()) {
      setSettlementFeedback("장부 항목 내용을 입력해 주세요.");
      return;
    }
    setSavingLedger(true);
    setSettlementFeedback(null);
    try {
      await addClubLedgerEntry(slug, {
        entryType: ledgerEntryType,
        category: ledgerCategory,
        title: ledgerTitle,
        amount: ledgerAmount,
        occurredOn: ledgerDate,
        note: ledgerNote,
      });
      setLedgerTitle("");
      setLedgerAmount(0);
      setLedgerNote("");
      setShowLedgerForm(false);
      setSettlementFeedback("✅ 회비 장부 내역이 추가되었습니다.");
    } catch (err) {
      setSettlementFeedback(
        err instanceof Error ? err.message : "장부 기록 저장 중 오류가 발생했습니다."
      );
    } finally {
      setSavingLedger(false);
    }
  }

  async function handleCreateDuesPeriod(e: FormEvent) {
    e.preventDefault();
    setSettlementFeedback(null);
    try {
      const count = await createMembershipDuesPeriod(slug, newPeriodKey, newPeriodAmount);
      setSelectedPeriod(newPeriodKey.trim());
      setShowNewPeriodForm(false);
      setSettlementFeedback(
        `✅ ${newPeriodKey.trim()} 정기 회비판(${count}명)을 생성했습니다.`
      );
    } catch (err) {
      setSettlementFeedback(
        err instanceof Error ? err.message : "회비판 생성 중 오류가 발생했습니다."
      );
    }
  }

  async function handleSaveClubSettings(e: FormEvent) {
    e.preventDefault();
    setSavingClubSettings(true);
    setMemberFeedback(null);
    try {
      await updateClubSettings(slug, {
        name: clubNameInput.trim(),
        description: clubDescInput.trim(),
        region: regionInput,
        isPublic: isPublicInput,
        bankName: bankNameInput.trim(),
        bankAccount: bankAccountInput.trim(),
        bankHolder: bankHolderInput.trim(),
        nicknameRule: nicknameRuleInput.trim(),
        requireJoinApproval: requireApprovalInput,
        showRealName: showRealNameInput,
      });
      setMemberFeedback("✅ 클럽 정보 및 운영 설정이 저장되었습니다.");
    } catch (err) {
      setMemberFeedback(
        err instanceof Error ? err.message : "클럽 설정 저장 중 오류가 발생했습니다."
      );
    } finally {
      setSavingClubSettings(false);
    }
  }

  async function handleReviewMemberJoin(
    memberId: number,
    nickname: string,
    decision: "approved" | "rejected"
  ) {
    setMemberFeedback(null);
    try {
      await reviewMemberJoin(slug, memberId, decision);
      setMemberFeedback(
        decision === "approved"
          ? `✅ ${nickname} 님의 정회원 가입을 승인했습니다.`
          : `${nickname} 님의 가입 신청을 거절했습니다.`
      );
    } catch (err) {
      setMemberFeedback(
        err instanceof Error ? err.message : "가입 승인 처리 중 오류가 발생했습니다."
      );
    }
  }

  async function handleSaveMemberEdit(e: FormEvent, memberId: number) {
    e.preventDefault();
    setSavingMemberEdit(true);
    setMemberFeedback(null);
    try {
      await updateMemberProfile(slug, memberId, {
        nickname: editMemberNickname.trim(),
        depositorName: editMemberDepositor.trim(),
        gender: editMemberGender,
        ntrp: editMemberNtrp,
      });
      setEditingMemberId(null);
      setMemberFeedback(
        "✅ 회원 정보가 수정되었으며 예정 모임 명단과 미정산 내역에도 반영되었습니다."
      );
    } catch (err) {
      setMemberFeedback(
        err instanceof Error ? err.message : "회원 정보 수정 중 오류가 발생했습니다."
      );
    } finally {
      setSavingMemberEdit(false);
    }
  }

  async function handleToggleAdminRole(
    memberId: number,
    nickname: string,
    currentRole: "admin" | "member"
  ) {
    const nextRole = currentRole === "admin" ? "member" : "admin";
    setMemberFeedback(null);
    try {
      await setMemberRole(slug, memberId, nextRole);
      setMemberFeedback(
        nextRole === "admin"
          ? `✅ ${nickname} 님을 운영진으로 임명했습니다.`
          : `${nickname} 님의 운영진 권한을 해제했습니다.`
      );
    } catch (err) {
      setMemberFeedback(
        err instanceof Error ? err.message : "운영진 권한 변경 중 오류가 발생했습니다."
      );
    }
  }

  async function handleTransferOwner(memberId: number, nickname: string) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `${nickname} 님에게 방장을 위임하시겠습니까? 위임 후 회원님은 운영진으로 전환됩니다.`
      )
    ) {
      return;
    }
    setMemberFeedback(null);
    try {
      await transferClubOwner(slug, memberId);
      setEditingMemberId(null);
      setMemberFeedback(
        `👑 ${nickname} 님에게 방장을 위임했습니다. 회원님은 운영진으로 전환되었습니다.`
      );
    } catch (err) {
      setMemberFeedback(
        err instanceof Error ? err.message : "방장 위임 중 오류가 발생했습니다."
      );
    }
  }

  async function handleToggleMemberStatus(
    memberId: number,
    nickname: string,
    nextStatus: "active" | "inactive"
  ) {
    if (
      nextStatus === "inactive" &&
      typeof window !== "undefined" &&
      !window.confirm(
        `${nickname} 님을 비활성(내보내기) 처리하시겠습니까? 과거 경기·정산 기록은 유지됩니다.`
      )
    ) {
      return;
    }
    setMemberFeedback(null);
    try {
      await setMemberStatus(slug, memberId, nextStatus);
      setEditingMemberId(null);
      setMemberFeedback(
        nextStatus === "inactive"
          ? `${nickname} 님을 비활성 처리했습니다. (기록 보존)`
          : `✅ ${nickname} 님을 정회원으로 재활성화했습니다.`
      );
    } catch (err) {
      setMemberFeedback(
        err instanceof Error ? err.message : "회원 상태 변경 중 오류가 발생했습니다."
      );
    }
  }

  return (
    <div className="space-y-4">
      {/* Segmented Switch */}
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setActiveTab("settlements")}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition",
            activeTab === "settlements"
              ? "bg-white text-teal-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          )}
        >
          <Wallet className="h-3.5 w-3.5" />
          정기 회비
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("members")}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition",
            activeTab === "members"
              ? "bg-white text-teal-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          )}
        >
          <Users className="h-3.5 w-3.5" />
          클럽 · 회원 ({activeMembers.length})
          {pendingMembers.length > 0 && role === "admin" && (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
              +{pendingMembers.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === "settlements" ? (
        <div className="space-y-4">
          {settlementFeedback && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-950">
              {settlementFeedback}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
            <span className="text-slate-600">
              모임별 1/N 코트비 정산은 모임 일정에서 관리할 수 있습니다.
            </span>
            <Link
              href={`/c/${slug}/sessions`}
              className="inline-flex shrink-0 items-center gap-1 font-bold text-teal-700 hover:underline"
            >
              모임 보기
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {!canViewMemberDetails ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 text-center">
              <Lock className="mx-auto h-6 w-6 text-slate-400" />
              <h3 className="mt-2 text-sm font-bold text-slate-900">
                정회원 전용 정기 회비 관리
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                정기 회비 납부 현황과 누적 미납 내역은 클럽 정회원 로그인 후 열람할 수 있습니다.
              </p>
            </section>
          ) : (
            <>
              {/* All-Period Cumulative Unpaid Dues Summary */}
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    전체 회비 미납 현황
                  </h3>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                      allUnpaidSummary.totalUnpaidCount === 0
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    )}
                  >
                    {allUnpaidSummary.totalUnpaidCount === 0
                      ? "전원 완납"
                      : `미납 ${allUnpaidSummary.unpaidMemberCount}명 · ${allUnpaidSummary.totalUnpaidCount}건`}
                  </span>
                </div>

                {allUnpaidSummary.totalUnpaidCount === 0 ? (
                  <p className="mt-2.5 flex items-center gap-1.5 rounded-xl bg-emerald-50/70 px-3 py-2.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    등록된 전체 회비 기간 중 미납 내역이 없습니다.
                  </p>
                ) : (
                  <>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-amber-50/70 p-2.5">
                        <p className="text-[10px] font-semibold text-amber-800">
                          미납 인원
                        </p>
                        <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                          {allUnpaidSummary.unpaidMemberCount}명
                        </p>
                      </div>
                      <div className="rounded-xl bg-amber-50/70 p-2.5">
                        <p className="text-[10px] font-semibold text-amber-800">
                          미납 건수
                        </p>
                        <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                          {allUnpaidSummary.totalUnpaidCount}건
                        </p>
                      </div>
                      <div className="rounded-xl bg-amber-50/70 p-2.5">
                        <p className="text-[10px] font-semibold text-amber-800">
                          총 미납액
                        </p>
                        <p className="mt-0.5 text-sm font-extrabold text-amber-800">
                          {formatKRW(allUnpaidSummary.totalUnpaidAmount)}
                        </p>
                      </div>
                    </div>

                    <ul className="mt-3 divide-y divide-slate-100">
                      {allUnpaidSummary.byMember.map((row) => (
                        <li key={row.memberId} className="py-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-900">
                                {formatMemberDisplayName(
                                  row.memberName,
                                  row.depositorName,
                                  showRealNames
                                )}
                              </span>
                              {row.isLongTermUnpaid && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  장기 미납
                                </span>
                              )}
                            </div>
                            <span className="shrink-0 font-bold text-amber-800">
                              {formatKRW(row.totalAmount)} ({row.unpaidCount}개월)
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {row.unpaidPeriods.map((up) =>
                              role === "admin" ? (
                                <button
                                  key={up.dueId}
                                  type="button"
                                  onClick={() => {
                                    void toggleMembershipDue(slug, up.dueId)
                                      .then(() =>
                                        setSettlementFeedback(
                                          `✅ ${row.memberName} 님의 ${up.periodKey} 회비를 납부 완료 처리했습니다.`
                                        )
                                      )
                                      .catch((err) =>
                                        setSettlementFeedback(
                                          err instanceof Error
                                            ? err.message
                                            : "회비 상태 변경 중 오류가 발생했습니다."
                                        )
                                      );
                                  }}
                                  title="눌러서 납부 완료 처리"
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-emerald-50 hover:text-emerald-800"
                                >
                                  <span>
                                    {up.periodKey} · {formatKRW(up.amount)}
                                  </span>
                                  {up.paymentRequested && (
                                    <span className="rounded bg-sky-100 px-1 py-0.5 text-[9px] font-bold text-sky-800">
                                      확인요청
                                    </span>
                                  )}
                                  {up.note && (
                                    <span className="text-[10px] text-slate-500">
                                      ({up.note})
                                    </span>
                                  )}
                                </button>
                              ) : (
                                <span
                                  key={up.dueId}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900"
                                >
                                  <span>
                                    {up.periodKey} · {formatKRW(up.amount)}
                                  </span>
                                  {up.paymentRequested && (
                                    <span className="rounded bg-sky-100 px-1 py-0.5 text-[9px] font-bold text-sky-800">
                                      확인요청
                                    </span>
                                  )}
                                  {up.note && (
                                    <span className="text-[10px] text-slate-500">
                                      ({up.note})
                                    </span>
                                  )}
                                </span>
                              )
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-3">
                      <KakaoShareButton
                        title={`[${club.name}] 전체 누적 회비 미납 안내`}
                        description={`미납 ${allUnpaidSummary.unpaidMemberCount}명 · 총 ${formatKRW(allUnpaidSummary.totalUnpaidAmount)}`}
                        text={formatAllUnpaidDuesNotice(club, allUnpaidSummary)}
                        url={`/c/${slug}/settlements`}
                        imageUrl={`/c/${slug}/opengraph-image`}
                        label="전체 미납 안내 카톡 공유"
                        variant="kakao"
                        size="sm"
                        className="w-full py-2"
                      />
                    </div>
                  </>
                )}
              </section>

              {/* Interactive Monthly Membership Dues Board */}
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">월별 정기 회비판</h3>
                    {availablePeriods.length > 0 && (
                      <select
                        aria-label="회비 기간 선택"
                        value={currentPeriodKey}
                        onChange={(e) => setSelectedPeriod(e.target.value)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-800 outline-none"
                      >
                        {availablePeriods.map((period) => (
                          <option key={period} value={period}>
                            {period}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-teal-700">
                      {currentPeriodDues.filter((d) => d.isPaid).length}/
                      {currentPeriodDues.length}명
                    </span>
                    {role === "admin" && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewPeriodForm((prev) => !prev);
                            setShowBulkAmountForm(false);
                            setShowAddDueMemberForm(false);
                          }}
                          className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                        >
                          <Plus className="h-3 w-3" />
                          새 월
                        </button>
                        {currentPeriodDues.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setBulkAmountInput(currentPeriodDues[0]?.amount ?? 30000);
                              setShowBulkAmountForm((prev) => !prev);
                              setShowNewPeriodForm(false);
                              setShowAddDueMemberForm(false);
                            }}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                          >
                            금액 수정
                          </button>
                        )}
                        {missingActiveMembers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setAddDueMemberId(missingActiveMembers[0]?.id ?? 0);
                              setAddDueAmount(currentPeriodDues[0]?.amount ?? 30000);
                              setShowAddDueMemberForm((prev) => !prev);
                              setShowNewPeriodForm(false);
                              setShowBulkAmountForm(false);
                            }}
                            className="inline-flex items-center gap-0.5 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                          >
                            <Plus className="h-3 w-3" />
                            회원 추가
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {clubBankText && (
                  <div className="mt-3 rounded-xl border border-teal-100 bg-teal-50/70 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-teal-800">
                          회비 입금 계좌
                        </p>
                        <p className="break-all text-xs font-bold text-slate-900">
                          {clubBankText}
                        </p>
                      </div>
                      <CopyButton text={clubBankText} label="계좌 복사" />
                    </div>
                  </div>
                )}

                {role === "admin" && showNewPeriodForm && (
                  <form
                    onSubmit={handleCreateDuesPeriod}
                    className="mt-3 grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-xl border border-teal-200 bg-teal-50/50 p-2.5"
                  >
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600">
                        기간 (YYYY-MM)
                      </label>
                      <input
                        aria-label="기간 (YYYY-MM)"
                        type="text"
                        required
                        value={newPeriodKey}
                        onChange={(e) => setNewPeriodKey(e.target.value)}
                        placeholder="2027-01"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600">
                        회비(원)
                      </label>
                      <input
                        aria-label="회비(원)"
                        type="number"
                        min={0}
                        step={10}
                        value={newPeriodAmount}
                        onChange={(e) => setNewPeriodAmount(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                    >
                      생성
                    </button>
                  </form>
                )}

                {role === "admin" && showBulkAmountForm && (
                  <form
                    onSubmit={handleSaveBulkAmount}
                    className="mt-3 space-y-2 rounded-xl border border-teal-200 bg-teal-50/50 p-2.5 text-xs"
                  >
                    <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600">
                          {currentPeriodKey} 회비 금액 일괄 변경(원)
                        </label>
                        <input
                          aria-label="일괄 회비 금액(원)"
                          type="number"
                          min={0}
                          step={10}
                          value={bulkAmountInput}
                          onChange={(e) => setBulkAmountInput(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                      >
                        일괄 적용
                      </button>
                    </div>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-700">
                      <input
                        type="checkbox"
                        checked={bulkOnlyUnpaid}
                        onChange={(e) => setBulkOnlyUnpaid(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-teal-700"
                      />
                      <span>미납 회원 금액만 변경 (이미 납부한 회원 금액 유지)</span>
                    </label>
                  </form>
                )}

                {role === "admin" && showAddDueMemberForm && missingActiveMembers.length > 0 && (
                  <form
                    onSubmit={handleAddDueMember}
                    className="mt-3 space-y-2 rounded-xl border border-teal-200 bg-teal-50/50 p-2.5 text-xs"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600">
                          추가할 정회원
                        </label>
                        <select
                          aria-label="회비판에 추가할 정회원"
                          value={addDueMemberId || missingActiveMembers[0]?.id || 0}
                          onChange={(e) => setAddDueMemberId(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                        >
                          {missingActiveMembers.map((m) => (
                            <option key={m.id} value={m.id}>
                              {formatMemberDisplayName(
                                m.nickname,
                                m.depositorName,
                                showRealNames
                              )}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600">
                          금액(원)
                        </label>
                        <input
                          aria-label="추가 회원 회비 금액(원)"
                          type="number"
                          min={0}
                          step={10}
                          value={addDueAmount}
                          onChange={(e) => setAddDueAmount(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                        />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <input
                        aria-label="사유 메모 (선택)"
                        type="text"
                        value={addDueNote}
                        onChange={(e) => setAddDueNote(e.target.value)}
                        placeholder="메모 (예: 신규 월할 50%, 면제 등)"
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
                      />
                      <button
                        type="submit"
                        className="shrink-0 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                      >
                        추가
                      </button>
                    </div>
                  </form>
                )}

                {role === "admin" && allUnpaidSummary.totalUnpaidCount > 0 && (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => setShowDuesMatcher((prev) => !prev)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                    >
                      <ClipboardPaste className="h-3.5 w-3.5 text-teal-700" />
                      <span>
                        {showDuesMatcher
                          ? "회비 입금 내역 자동 매칭 닫기"
                          : "입금 내역 붙여넣기 자동 매칭"}
                      </span>
                    </button>

                    {showDuesMatcher && (
                      <div className="mt-2.5 space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/50 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-teal-950">
                            은행 입금 알림 텍스트 붙여넣기
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDuesMatchScope("period")}
                              className={cn(
                                "rounded-lg px-2 py-1 text-[10px] font-bold transition",
                                duesMatchScope === "period"
                                  ? "bg-teal-700 text-white"
                                  : "bg-white text-slate-600 ring-1 ring-slate-200"
                              )}
                            >
                              {currentPeriodKey}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDuesMatchScope("all")}
                              className={cn(
                                "rounded-lg px-2 py-1 text-[10px] font-bold transition",
                                duesMatchScope === "all"
                                  ? "bg-teal-700 text-white"
                                  : "bg-white text-slate-600 ring-1 ring-slate-200"
                              )}
                            >
                              전체 미납 ({allUnpaidSummary.totalUnpaidCount})
                            </button>
                            <button
                              type="button"
                              disabled={matcherUnpaidDues.length === 0}
                              onClick={() =>
                                setDuesDepositText(
                                  matcherUnpaidDues
                                    .slice(0, 4)
                                    .map((u) => {
                                      const sampleName =
                                        depositorNameByMemberId[u.memberId] ||
                                        u.memberName.replace(/\(.*\)/, "");
                                      return `12/14 ${sampleName} ${u.amount.toLocaleString()}원 입금`;
                                    })
                                    .join("\n")
                                )
                              }
                              className="rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50 disabled:opacity-50"
                            >
                              예시 넣기
                            </button>
                          </div>
                        </div>

                        <textarea
                          aria-label="은행 입금 알림 텍스트"
                          rows={3}
                          value={duesDepositText}
                          onChange={(e) => setDuesDepositText(e.target.value)}
                          placeholder="예: 12/14 홍길동 30,000원 입금 (오픈채팅 닉네임·입금자명 모두 매칭)"
                          className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs outline-none focus:border-teal-600"
                        />

                        {duesMatches.length > 0 ? (
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-1.5">
                              {duesMatches.map((m) => (
                                <span
                                  key={m.dueId}
                                  className={cn(
                                    "rounded-lg px-2 py-1 text-[11px] font-bold",
                                    m.amountMatched
                                      ? "bg-emerald-100 text-emerald-900"
                                      : "bg-amber-100 text-amber-900"
                                  )}
                                >
                                  {formatMemberDisplayName(
                                    m.memberName,
                                    m.depositorName,
                                    showRealNames
                                  )}{" "}
                                  ({m.periodKey}) ·{" "}
                                  {m.amountMatched
                                    ? `${formatKRW(m.expectedAmount)} 일치`
                                    : "금액 확인 필요"}
                                  {m.matchedBy === "depositor" && " · 입금자명 매칭"}
                                </span>
                              ))}
                            </div>
                            <button
                              type="button"
                              disabled={applyingDuesMatches}
                              onClick={() => void handleApplyDuesMatches()}
                              className="w-full rounded-xl bg-teal-700 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                            >
                              {applyingDuesMatches
                                ? "납부 처리 중..."
                                : `매칭된 ${duesMatches.length}건 일괄 납부 처리`}
                            </button>
                          </div>
                        ) : duesDepositText.trim() ? (
                          <p className="text-[11px] text-amber-700">
                            선택한 대상({duesMatchScope === "all" ? "전체 미납" : currentPeriodKey})의
                            미납 회원 닉네임 또는 입금자명과 일치하는 줄을 찾지 못했습니다.
                          </p>
                        ) : null}
                      </div>
                    )}
                  </div>
                )}

                {currentPeriodDues.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">등록된 회비 내역이 없습니다.</p>
                ) : (
                  <>
                    <ul className="mt-3 divide-y divide-slate-100">
                      {currentPeriodDues.map((due) => {
                        const displayMemberName = formatMemberDisplayName(
                          due.memberName,
                          memberById.get(due.memberId)?.depositorName,
                          showRealNames
                        );
                        const unpaidCount =
                          allUnpaidSummary.byMember.find(
                            (b) => b.memberId === due.memberId
                          )?.unpaidCount ?? 0;
                        const canRequestThisDue =
                          role === "member" &&
                          !due.isPaid &&
                          (mode === "demo" || myMember?.id === due.memberId);
                        const isEditingThisDue = editingDueId === due.id;

                        return (
                          <li key={due.id} className="py-2.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-slate-900">
                                    {displayMemberName}
                                  </span>
                                  {!due.isPaid && unpaidCount >= 2 && (
                                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                      장기 미납
                                    </span>
                                  )}
                                  {!due.isPaid && due.paymentRequested && (
                                    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                                      확인요청
                                    </span>
                                  )}
                                </div>
                                {due.note && (
                                  <p className="mt-0.5 text-[11px] text-slate-500">
                                    메모: {due.note}
                                  </p>
                                )}
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <span className="font-bold text-slate-800">
                                  {formatKRW(due.amount)}
                                </span>

                                {role === "admin" ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void toggleMembershipDue(slug, due.id).catch((err) =>
                                          setSettlementFeedback(
                                            err instanceof Error
                                              ? err.message
                                              : "회비 상태 변경 중 오류가 발생했습니다."
                                          )
                                        );
                                      }}
                                      className={cn(
                                        "rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                                        due.isPaid
                                          ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                                          : "bg-amber-100 text-amber-800 hover:bg-amber-200"
                                      )}
                                    >
                                      {due.isPaid ? "납부" : "미납"}
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`${due.memberName} 회비 수정`}
                                      onClick={() => {
                                        if (isEditingThisDue) {
                                          setEditingDueId(null);
                                        } else {
                                          setEditingDueId(due.id);
                                          setEditDueAmount(due.amount);
                                          setEditDueNote(due.note ?? "");
                                        }
                                      }}
                                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                  </>
                                ) : canRequestThisDue ? (
                                  <button
                                    type="button"
                                    disabled={due.paymentRequested}
                                    onClick={() => {
                                      void requestMembershipDuePayment(slug, due.id)
                                        .then(() =>
                                          setSettlementFeedback(
                                            `📩 ${due.periodKey} 회비 입금 확인 요청을 총무에게 전달했습니다.`
                                          )
                                        )
                                        .catch((err) =>
                                          setSettlementFeedback(
                                            err instanceof Error
                                              ? err.message
                                              : "입금 확인 요청 중 오류가 발생했습니다."
                                          )
                                        );
                                    }}
                                    className={cn(
                                      "rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                                      due.paymentRequested
                                        ? "bg-sky-50 text-sky-700"
                                        : "border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                                    )}
                                  >
                                    {due.paymentRequested ? "확인요청됨" : "입금했어요"}
                                  </button>
                                ) : (
                                  <span
                                    className={cn(
                                      "rounded-lg px-2 py-1 text-[11px] font-bold",
                                      due.isPaid
                                        ? "bg-emerald-50 text-emerald-700"
                                        : "bg-amber-50 text-amber-700"
                                    )}
                                  >
                                    {due.isPaid ? "납부" : "미납"}
                                  </span>
                                )}
                              </div>
                            </div>

                            {role === "admin" && isEditingThisDue && (
                              <form
                                onSubmit={(e) => void handleSaveDueEdit(e, due.id)}
                                className="mt-2 space-y-2 rounded-xl border border-teal-200 bg-teal-50/40 p-2.5"
                              >
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[10px] font-semibold text-slate-600">
                                      금액(원)
                                    </label>
                                    <input
                                      aria-label="개별 회비 금액(원)"
                                      type="number"
                                      min={0}
                                      step={10}
                                      value={editDueAmount}
                                      onChange={(e) =>
                                        setEditDueAmount(Number(e.target.value))
                                      }
                                      className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-slate-600">
                                      사유 메모
                                    </label>
                                    <input
                                      aria-label="개별 회비 사유 메모"
                                      type="text"
                                      value={editDueNote}
                                      onChange={(e) => setEditDueNote(e.target.value)}
                                      placeholder="예: 면제, 휴회, 월할"
                                      className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none"
                                    />
                                  </div>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void removeMembershipDue(slug, due.id)
                                        .then(() => {
                                          setEditingDueId(null);
                                          setSettlementFeedback(
                                            `${due.memberName} 님을 ${due.periodKey} 회비판에서 제외했습니다.`
                                          );
                                        })
                                        .catch((err) =>
                                          setSettlementFeedback(
                                            err instanceof Error
                                              ? err.message
                                              : "회비 제외 중 오류가 발생했습니다."
                                          )
                                        );
                                    }}
                                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                                  >
                                    대상 제외
                                  </button>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setEditingDueId(null)}
                                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600"
                                    >
                                      취소
                                    </button>
                                    <button
                                      type="submit"
                                      className="rounded-lg bg-teal-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-teal-800"
                                    >
                                      저장
                                    </button>
                                  </div>
                                </div>
                              </form>
                            )}
                          </li>
                        );
                      })}
                    </ul>

                    <div className="mt-3">
                      <KakaoShareButton
                        title={`[${club.name}] ${currentPeriodKey} 정기 회비 안내`}
                        description={`납부 현황 ${currentPeriodDues.filter((d) => d.isPaid).length}/${currentPeriodDues.length}명`}
                        text={formatDuesNotice(club, currentPeriodKey, resolvedDues)}
                        url={`/c/${slug}/settlements`}
                        imageUrl={`/c/${slug}/opengraph-image`}
                        label="해당 월 회비 안내 카톡 공유"
                        variant="kakao"
                        size="sm"
                        className="w-full py-2"
                      />
                    </div>
                  </>
                )}
              </section>

              {/* Club Ledger (Income / Expense / Balance) */}
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <BookOpen className="h-4 w-4 text-teal-700" />
                    <h3 className="text-sm font-bold text-slate-900">
                      회비 장부 · 클럽 잔액
                    </h3>
                  </div>
                  {role === "admin" && (
                    <button
                      type="button"
                      onClick={() => setShowLedgerForm((prev) => !prev)}
                      className="inline-flex items-center gap-0.5 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                    >
                      <Plus className="h-3 w-3" />
                      {showLedgerForm ? "닫기" : "내역 추가"}
                    </button>
                  )}
                </div>

                <div className="mt-3 rounded-xl bg-gradient-to-br from-teal-900 to-emerald-800 p-3.5 text-white">
                  <p className="text-[11px] text-teal-100">현재 클럽 회비 잔액</p>
                  <p className="mt-0.5 text-xl font-extrabold text-lime-300">
                    {formatKRW(ledgerSummary.balance)}
                  </p>
                  <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/15 pt-2.5 text-[11px]">
                    <div>
                      <p className="text-teal-100/80">회비 수입</p>
                      <p className="font-bold">{formatKRW(ledgerSummary.paidDuesTotal)}</p>
                    </div>
                    <div>
                      <p className="text-teal-100/80">기타 수입</p>
                      <p className="font-bold">{formatKRW(ledgerSummary.extraIncomeTotal)}</p>
                    </div>
                    <div>
                      <p className="text-teal-100/80">총 지출</p>
                      <p className="font-bold text-rose-200">
                        -{formatKRW(ledgerSummary.expenseTotal)}
                      </p>
                    </div>
                  </div>
                </div>

                {role === "admin" && showLedgerForm && (
                  <form
                    onSubmit={handleAddLedgerEntry}
                    className="mt-3 space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/40 p-3 text-xs"
                  >
                    <div className="grid grid-cols-2 gap-1.5">
                      {(["expense", "income"] as const).map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => {
                            setLedgerEntryType(type);
                            setLedgerCategory(LEDGER_CATEGORIES[type][0]);
                          }}
                          className={cn(
                            "rounded-lg py-1.5 text-xs font-bold transition",
                            ledgerEntryType === type
                              ? type === "expense"
                                ? "bg-rose-600 text-white"
                                : "bg-teal-700 text-white"
                              : "bg-white text-slate-600 ring-1 ring-slate-200"
                          )}
                        >
                          {type === "expense" ? "지출 기록" : "수입 기록"}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600">
                          분류
                        </label>
                        <select
                          aria-label="장부 항목 분류"
                          value={ledgerCategory}
                          onChange={(e) => setLedgerCategory(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                        >
                          {LEDGER_CATEGORIES[ledgerEntryType].map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600">
                          일자
                        </label>
                        <input
                          aria-label="장부 발생 일자"
                          type="date"
                          value={ledgerDate}
                          onChange={(e) => setLedgerDate(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-[1fr_110px] gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600">
                          내용 *
                        </label>
                        <input
                          aria-label="장부 항목 내용"
                          type="text"
                          required
                          value={ledgerTitle}
                          onChange={(e) => setLedgerTitle(e.target.value)}
                          placeholder="예: 시합구 1박스 구매"
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600">
                          금액(원) *
                        </label>
                        <input
                          aria-label="장부 금액(원)"
                          type="number"
                          min={0}
                          step={10}
                          required
                          value={ledgerAmount}
                          onChange={(e) => setLedgerAmount(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <input
                        aria-label="장부 비고"
                        type="text"
                        value={ledgerNote}
                        onChange={(e) => setLedgerNote(e.target.value)}
                        placeholder="비고 (선택)"
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
                      />
                      <button
                        type="submit"
                        disabled={savingLedger}
                        className="shrink-0 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                      >
                        {savingLedger ? "저장 중..." : "저장"}
                      </button>
                    </div>
                  </form>
                )}

                <div className="mt-3 flex items-center gap-1.5">
                  {(
                    [
                      { key: "all", label: "전체" },
                      { key: "income", label: "수입" },
                      { key: "expense", label: "지출" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setLedgerFilter(f.key)}
                      className={cn(
                        "rounded-full px-3 py-1 text-[11px] font-semibold transition",
                        ledgerFilter === f.key
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <ul className="mt-2.5 divide-y divide-slate-100">
                  {ledgerFilter !== "expense" && (
                    <li className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            정기회비
                          </span>
                          <span className="font-bold text-slate-900">
                            월별 회비 납부 합계 (자동 집계)
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          납부 완료 처리된 정기 회비가 자동 합산됩니다
                        </p>
                      </div>
                      <span className="shrink-0 font-bold text-emerald-700">
                        +{formatKRW(ledgerSummary.paidDuesTotal)}
                      </span>
                    </li>
                  )}
                  {filteredLedgerEntries.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.5 text-[10px] font-bold",
                              entry.entryType === "income"
                                ? "bg-teal-100 text-teal-800"
                                : "bg-rose-100 text-rose-700"
                            )}
                          >
                            {entry.category}
                          </span>
                          <span className="font-bold text-slate-900">{entry.title}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {entry.occurredOn}
                          {entry.note ? ` · ${entry.note}` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={cn(
                            "font-bold",
                            entry.entryType === "income"
                              ? "text-teal-700"
                              : "text-rose-600"
                          )}
                        >
                          {entry.entryType === "income" ? "+" : "-"}
                          {formatKRW(entry.amount)}
                        </span>
                        {role === "admin" && (
                          <button
                            type="button"
                            aria-label={`${entry.title} 장부 내역 삭제`}
                            onClick={() => {
                              void deleteClubLedgerEntry(slug, entry.id).catch((err) =>
                                setSettlementFeedback(
                                  err instanceof Error
                                    ? err.message
                                    : "장부 내역 삭제 중 오류가 발생했습니다."
                                )
                              );
                            }}
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                  {filteredLedgerEntries.length === 0 && ledgerFilter === "expense" && (
                    <li className="py-4 text-center text-xs text-slate-500">
                      등록된 지출 내역이 없습니다.
                    </li>
                  )}
                </ul>
              </section>
            </>
          )}
        </div>
      ) : !canViewMemberDetails ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 text-center">
          <Lock className="mx-auto h-6 w-6 text-slate-400" />
          <h3 className="mt-2 text-sm font-bold text-slate-900">
            정회원 전용 클럽 · 회원 관리
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            클럽 설정, 회원 목록, NTRP, 입금자 정보는 클럽 정회원 로그인 후 열람할 수 있습니다.
          </p>
        </section>
      ) : (
        <div className="space-y-4">
          {memberFeedback && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs font-semibold text-teal-950">
              {memberFeedback}
            </div>
          )}

          {/* Club Info & Join Approval Settings (Admin Only) */}
          {role === "admin" && (
            <form
              onSubmit={handleSaveClubSettings}
              className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Settings className="h-4 w-4 text-teal-700" />
                  클럽 정보 · 운영 설정
                </h2>
                <span className="text-[11px] text-slate-400">운영진 전용</span>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  클럽 / 오픈채팅방 이름 *
                </label>
                <input aria-label="클럽 / 오픈채팅방 이름"
                  type="text"
                  required
                  value={clubNameInput}
                  onChange={(e) => setClubNameInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  한 줄 소개
                </label>
                <input aria-label="한 줄 소개"
                  type="text"
                  value={clubDescInput}
                  onChange={(e) => setClubDescInput(e.target.value)}
                  placeholder="예: NTRP 2.5~3.5 매주 주말 모임"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  활동 지역
                </label>
                <select aria-label="활동 지역"
                  value={regionInput}
                  onChange={(e) => setRegionInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-teal-600"
                >
                  <option value="">지역 선택 (선택)</option>
                  {KOREA_REGIONS.map((reg) => (
                    <option key={reg} value={reg}>
                      {reg}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    총무 은행
                  </label>
                  <input aria-label="총무 은행"
                    type="text"
                    value={bankNameInput}
                    onChange={(e) => setBankNameInput(e.target.value)}
                    placeholder="카카오뱅크"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    정산 계좌번호
                  </label>
                  <input aria-label="정산 계좌번호"
                    type="text"
                    value={bankAccountInput}
                    onChange={(e) => setBankAccountInput(e.target.value)}
                    placeholder="3333-01-..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    예금주
                  </label>
                  <input aria-label="예금주"
                    type="text"
                    value={bankHolderInput}
                    onChange={(e) => setBankHolderInput(e.target.value)}
                    placeholder="총무 성명"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  회원 닉네임 양식 안내
                </label>
                <input aria-label="회원 닉네임 양식 안내"
                  type="text"
                  value={nicknameRuleInput}
                  onChange={(e) => setNicknameRuleInput(e.target.value)}
                  placeholder="예: 이름/출생연도/성별 (민수/90/남)"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={requireApprovalInput}
                  onChange={(e) => setRequireApprovalInput(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700"
                />
                <span>
                  <strong>가입 승인제</strong> 켜기 (신규 가입 신청을 운영진이 확인 후 승인)
                </span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={!isPublicInput}
                  onChange={(e) => setIsPublicInput(!e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700"
                />
                <span>
                  <strong>비공개 클럽</strong>으로 전환 (회원 외 입장 불가 · 초대코드로만 가입)
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={showRealNameInput}
                  onChange={(e) => setShowRealNameInput(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700"
                />
                <span>
                  <strong>회원 실명(입금자명) 공개</strong>
                  <span className="mt-0.5 block text-[11px] text-slate-500">
                    회원 목록·입금 현황·랭킹 등에 &apos;닉네임(실명)&apos;으로 표시합니다. 비공개로 설정해도 운영진에게는 실명이 표시됩니다.
                  </span>
                </span>
              </label>
              <button
                type="submit"
                disabled={savingClubSettings}
                className="w-full rounded-xl bg-slate-900 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {savingClubSettings ? "저장 중..." : "클럽 정보 저장"}
              </button>
            </form>
          )}

          {/* Pending Member Join Approval Queue */}
          {(pendingMembers.length > 0 || club.requireJoinApproval) && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <UserCheck className="h-4 w-4 text-amber-600" />
                  정회원 가입 승인 대기 ({pendingMembers.length}명)
                </h2>
                {role !== "admin" && (
                  <span className="text-[11px] text-slate-400">운영진만 승인 가능</span>
                )}
              </div>
              {pendingMembers.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  승인 대기 중인 가입 신청이 없습니다.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {pendingMembers.map((pm) => (
                    <div
                      key={pm.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900">
                            {formatMemberDisplayName(
                              pm.nickname,
                              pm.depositorName,
                              showRealNames
                            )}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatGenderLabel(pm.gender)} · NTRP {formatNtrp(pm.ntrp)}
                        </p>
                      </div>
                      {role === "admin" && (
                        <div className="flex shrink-0 gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void handleReviewMemberJoin(pm.id, pm.nickname, "rejected")
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                          >
                            거절
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleReviewMemberJoin(pm.id, pm.nickname, "approved")
                            }
                            className="rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-800"
                          >
                            승인
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Member Directory */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-bold text-slate-900">
              정회원 명단 ({activeMembers.length}명)
            </h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {activeMembers.map((member) => {
                const isEditing = editingMemberId === member.id;
                return (
                  <li key={member.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-slate-900">
                            {formatMemberDisplayName(
                              member.nickname,
                              member.depositorName,
                              showRealNames
                            )}
                          </span>
                          {member.role !== "member" && (
                            <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                              {member.role === "owner" ? "방장" : "운영진"}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatGenderLabel(member.gender)} · 구력{" "}
                          {formatCareer(member.careerMonths)} ·{" "}
                          {member.hand === "L" ? "왼손" : "오른손"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800">
                          NTRP {formatNtrp(member.ntrp)}
                        </span>
                        {role === "admin" && (
                          <button
                            type="button"
                            aria-label={`${member.nickname} 정보 수정`}
                            onClick={() => {
                              if (isEditing) {
                                setEditingMemberId(null);
                              } else {
                                setEditingMemberId(member.id);
                                setEditMemberNickname(member.nickname);
                                setEditMemberDepositor(member.depositorName ?? "");
                                setEditMemberGender(member.gender);
                                setEditMemberNtrp(member.ntrp);
                              }
                            }}
                            className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>관리</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {role === "admin" && isEditing && (
                      <div className="mt-2.5 space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/40 p-2.5 text-xs">
                        <form
                          onSubmit={(e) => void handleSaveMemberEdit(e, member.id)}
                          className="space-y-2"
                        >
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600">
                                오픈채팅 닉네임 *
                              </label>
                              <input aria-label="오픈채팅 닉네임"
                                type="text"
                                required
                                value={editMemberNickname}
                                onChange={(e) => setEditMemberNickname(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-teal-600"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600">
                                입금자명 (정산 확인용)
                              </label>
                              <input aria-label="입금자명 (정산 확인용)"
                                type="text"
                                value={editMemberDepositor}
                                onChange={(e) => setEditMemberDepositor(e.target.value)}
                                placeholder="실명/송금명"
                                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-teal-600"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-[1fr_1fr_auto_auto] items-end gap-1.5">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600">
                                성별
                              </label>
                              <select aria-label="성별"
                                value={editMemberGender}
                                onChange={(e) => setEditMemberGender(e.target.value as Gender)}
                                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                              >
                                <option value="M">남</option>
                                <option value="F">여</option>
                                <option value="O">기타</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600">
                                NTRP
                              </label>
                              <input aria-label="NTRP"
                                type="number"
                                step="0.5"
                                min={1.0}
                                max={7.0}
                                value={editMemberNtrp}
                                onChange={(e) => setEditMemberNtrp(Number(e.target.value))}
                                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => setEditingMemberId(null)}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600"
                            >
                              취소
                            </button>
                            <button
                              type="submit"
                              disabled={savingMemberEdit}
                              className="rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                            >
                              {savingMemberEdit ? "저장..." : "저장"}
                            </button>
                          </div>
                        </form>

                        {member.role !== "owner" && member.id !== myMember?.id && (
                          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-teal-200/70 pt-2">
                            <span className="text-[10px] font-semibold text-slate-500">
                              권한 · 상태 관리
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {isOwner && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleToggleAdminRole(
                                        member.id,
                                        member.nickname,
                                        member.role === "admin" ? "admin" : "member"
                                      )
                                    }
                                    className="rounded-lg border border-teal-300 bg-white px-2 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-50"
                                  >
                                    {member.role === "admin" ? "운영진 해제" : "운영진 임명"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleTransferOwner(member.id, member.nickname)
                                    }
                                    className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                                  >
                                    방장 위임
                                  </button>
                                </>
                              )}
                              {(isOwner || (role === "admin" && member.role === "member")) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleToggleMemberStatus(
                                      member.id,
                                      member.nickname,
                                      "inactive"
                                    )
                                  }
                                  className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                                >
                                  내보내기
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Inactive Members (Admin Only) */}
          {role === "admin" && inactiveMembers.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-700">
                  비활성 회원 ({inactiveMembers.length}명)
                </h2>
                <span className="text-[11px] text-slate-400">과거 기록 보존됨</span>
              </div>
              <ul className="mt-2.5 divide-y divide-slate-100">
                {inactiveMembers.map((im) => (
                  <li
                    key={im.id}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-slate-700">
                        {formatMemberDisplayName(
                          im.nickname,
                          im.depositorName,
                          showRealNames
                        )}
                      </span>
                      <span className="ml-1.5 text-[11px] text-slate-400">
                        {formatGenderLabel(im.gender)} · NTRP {formatNtrp(im.ntrp)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleMemberStatus(im.id, im.nickname, "active")
                      }
                      className="shrink-0 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                    >
                      재활성화
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export default function SettlementsPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
          정산·회원 정보를 불러오는 중...
        </div>
      }
    >
      <SettlementsContent />
    </Suspense>
  );
}
