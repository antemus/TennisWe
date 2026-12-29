"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Pencil,
  Plus,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { useDemo } from "@/components/providers/demo-provider";
import { CopyButton } from "@/components/ui/copy-button";
import { KakaoPaySendButton } from "@/components/ui/kakaopay-send-button";
import { KakaoShareButton } from "@/components/ui/kakao-share-button";
import { NumericInput } from "@/components/ui/numeric-input";
import {
  formatAllUnpaidDuesNotice,
  formatDuesNotice,
} from "@/lib/kakao-template";
import { formatMemberDisplayName } from "@/lib/privacy";
import {
  matchDuesDepositsFromText,
  summarizeAllUnpaidDues,
} from "@/lib/settlement";
import { cn, formatClubBankInfo, formatKRW, getErrorMessage } from "@/lib/utils";
import type { ClubMember, ClubSnapshot, DemoRole } from "@/types/domain";

interface DuesManagementSectionProps {
  slug: string;
  snapshot: ClubSnapshot;
  role: DemoRole;
  mode: "live" | "demo";
  myMember: ClubMember | null;
  showRealNames: boolean;
  onFeedback: (msg: string | null) => void;
}

export function DuesManagementSection({
  slug,
  snapshot,
  role,
  mode,
  myMember,
  showRealNames,
  onFeedback,
}: DuesManagementSectionProps) {
  const {
    toggleMembershipDue,
    requestMembershipDuePayment,
    updateMembershipDue,
    bulkUpdatePeriodDuesAmount,
    addMemberToDuesPeriod,
    removeMembershipDue,
    applyDuesDepositMatches,
    createMembershipDuesPeriod,
  } = useDemo();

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

  const { club, members, membershipDues } = snapshot;
  const memberById = new Map(members.map((m) => [m.id, m]));
  const activeMembers = members.filter((m) => m.status === "active");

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

  const clubBankText = formatClubBankInfo(club);
  const existingPeriodMemberIds = new Set(currentPeriodDues.map((d) => d.memberId));
  const missingActiveMembers = activeMembers.filter(
    (m) => !existingPeriodMemberIds.has(m.id)
  );

  async function handleCreateDuesPeriod(e: FormEvent) {
    e.preventDefault();
    onFeedback(null);
    try {
      const count = await createMembershipDuesPeriod(
        slug,
        newPeriodKey,
        newPeriodAmount
      );
      setSelectedPeriod(newPeriodKey.trim());
      setShowNewPeriodForm(false);
      onFeedback(`✅ ${newPeriodKey.trim()} 정기 회비판(${count}명)을 생성했습니다.`);
    } catch (err) {
      onFeedback(getErrorMessage(err, "회비판 생성 중 오류가 발생했습니다."));
    }
  }

  async function handleApplyDuesMatches() {
    if (duesMatches.length === 0) return;
    const dueIds = duesMatches.map((m) => m.dueId);
    setApplyingDuesMatches(true);
    onFeedback(null);
    try {
      await applyDuesDepositMatches(slug, dueIds);
      setDuesDepositText("");
      setShowDuesMatcher(false);
      onFeedback(
        `✅ 회비 입금 내역과 매칭된 ${dueIds.length}건을 일괄 납부 완료 처리했습니다.`
      );
    } catch (err) {
      onFeedback(
        getErrorMessage(err, "일괄 회비 납부 처리 중 오류가 발생했습니다.")
      );
    } finally {
      setApplyingDuesMatches(false);
    }
  }

  async function handleSaveBulkAmount(e: FormEvent) {
    e.preventDefault();
    onFeedback(null);
    try {
      const updatedCount = await bulkUpdatePeriodDuesAmount(
        slug,
        currentPeriodKey,
        bulkAmountInput,
        bulkOnlyUnpaid
      );
      setShowBulkAmountForm(false);
      onFeedback(
        `✅ ${currentPeriodKey} 회비 ${updatedCount}건의 금액을 ${formatKRW(Math.floor(bulkAmountInput))}으로 수정했습니다.`
      );
    } catch (err) {
      onFeedback(getErrorMessage(err, "회비 금액 일괄 수정 중 오류가 발생했습니다."));
    }
  }

  async function handleAddDueMember(e: FormEvent) {
    e.preventDefault();
    const targetId = addDueMemberId || missingActiveMembers[0]?.id || 0;
    if (!targetId) return;
    onFeedback(null);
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
      onFeedback(`✅ ${currentPeriodKey} 회비판에 회원을 추가했습니다.`);
    } catch (err) {
      onFeedback(getErrorMessage(err, "회원 추가 중 오류가 발생했습니다."));
    }
  }

  async function handleSaveDueEdit(e: FormEvent, dueId: number) {
    e.preventDefault();
    onFeedback(null);
    try {
      await updateMembershipDue(slug, dueId, {
        amount: editDueAmount,
        note: editDueNote,
      });
      setEditingDueId(null);
      onFeedback("✅ 개별 회비 금액 및 메모가 저장되었습니다.");
    } catch (err) {
      onFeedback(getErrorMessage(err, "회비 수정 중 오류가 발생했습니다."));
    }
  }

  return (
    <>
      {/* All-Period Cumulative Unpaid Dues Summary */}
      <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <h3 className="whitespace-nowrap text-sm font-bold text-slate-900">전체 회비 미납 현황</h3>
          <span
            className={cn(
              "shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold",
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
                <p className="text-[10px] font-semibold text-amber-800">미납 인원</p>
                <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                  {allUnpaidSummary.unpaidMemberCount}명
                </p>
              </div>
              <div className="rounded-xl bg-amber-50/70 p-2.5">
                <p className="text-[10px] font-semibold text-amber-800">미납 건수</p>
                <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                  {allUnpaidSummary.totalUnpaidCount}건
                </p>
              </div>
              <div className="rounded-xl bg-amber-50/70 p-2.5">
                <p className="text-[10px] font-semibold text-amber-800">총 미납액</p>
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
                                onFeedback(
                                  `✅ ${row.memberName} 님의 ${up.periodKey} 회비를 납부 완료 처리했습니다.`
                                )
                              )
                              .catch((err) =>
                                onFeedback(
                                  getErrorMessage(
                                    err,
                                    "회비 상태 변경 중 오류가 발생했습니다."
                                  )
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
      <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
        <div className="border-b border-slate-100 pb-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="shrink-0 whitespace-nowrap text-sm font-bold text-slate-900">
              월별 정기 회비판
            </h3>
            <div className="flex shrink-0 items-center gap-2">
              {availablePeriods.length > 0 && (
                <select
                  aria-label="회비 기간 선택"
                  value={currentPeriodKey}
                  onChange={(e) => setSelectedPeriod(e.target.value)}
                  className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-800 outline-none"
                >
                  {availablePeriods.map((period) => (
                    <option key={period} value={period}>
                      {period}
                    </option>
                  ))}
                </select>
              )}
              <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-teal-700">
                {currentPeriodDues.filter((d) => d.isPaid).length}/
                {currentPeriodDues.length}명
              </span>
            </div>
          </div>

          {role === "admin" && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setShowNewPeriodForm((prev) => !prev);
                  setShowBulkAmountForm(false);
                  setShowAddDueMemberForm(false);
                }}
                className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3 w-3" />새 월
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
                  className="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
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
                  className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                >
                  <Plus className="h-3 w-3" />
                  회원 추가
                </button>
              )}
            </div>
          )}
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
            {club.kakaopayLink ? (
              <KakaoPaySendButton
                link={club.kakaopayLink}
                label="카카오페이 송금"
                className="mt-2 w-full"
              />
            ) : role === "admin" ? (
              <p className="mt-2 rounded-lg border border-dashed border-amber-300 bg-amber-50/70 px-2.5 py-1.5 text-[10px] font-medium text-amber-900">
                💛 &apos;클럽 · 회원&apos; 탭의 클럽 설정에서 카카오페이 송금 링크를 등록하면 회원에게 송금 버튼이 표시됩니다.
              </p>
            ) : null}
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
              <NumericInput
                aria-label="회비(원)"
                min={0}
                value={newPeriodAmount}
                onValueChange={setNewPeriodAmount}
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
                <NumericInput
                  aria-label="일괄 회비 금액(원)"
                  min={0}
                  value={bulkAmountInput}
                  onValueChange={setBulkAmountInput}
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

        {role === "admin" &&
          showAddDueMemberForm &&
          missingActiveMembers.length > 0 && (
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
                  <NumericInput
                    aria-label="추가 회원 회비 금액(원)"
                    min={0}
                    value={addDueAmount}
                    onValueChange={setAddDueAmount}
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
                                  onFeedback(
                                    getErrorMessage(
                                      err,
                                      "회비 상태 변경 중 오류가 발생했습니다."
                                    )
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
                                  onFeedback(
                                    `📩 ${due.periodKey} 회비 입금 확인 요청을 총무에게 전달했습니다.`
                                  )
                                )
                                .catch((err) =>
                                  onFeedback(
                                    getErrorMessage(
                                      err,
                                      "입금 확인 요청 중 오류가 발생했습니다."
                                    )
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
                            <NumericInput
                              aria-label="개별 회비 금액(원)"
                              min={0}
                              value={editDueAmount}
                              onValueChange={setEditDueAmount}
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
                                  onFeedback(
                                    `${due.memberName} 님을 ${due.periodKey} 회비판에서 제외했습니다.`
                                  );
                                })
                                .catch((err) =>
                                  onFeedback(
                                    getErrorMessage(
                                      err,
                                      "회비 제외 중 오류가 발생했습니다."
                                    )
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
    </>
  );
}
