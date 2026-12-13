"use client";

import {
  Calculator,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Sparkles,
  Wallet,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useDemo } from "@/components/providers/demo-provider";
import { CopyButton } from "@/components/ui/copy-button";
import { formatSettlementNotice } from "@/lib/kakao-template";
import {
  matchBankDepositsFromText,
  type SettlementSplitMode,
} from "@/lib/settlement";
import { cn, formatKRW, formatSessionDate } from "@/lib/utils";
import type { ClubSnapshot, DemoRole, TennisSession } from "@/types/domain";

interface SessionSettlementPanelProps {
  slug: string;
  session: TennisSession;
  snapshot: ClubSnapshot;
  role: DemoRole;
  embedded?: boolean;
}

export function SessionSettlementPanel({
  slug,
  session,
  snapshot,
  role,
  embedded = false,
}: SessionSettlementPanelProps) {
  const {
    upsertSettlement,
    toggleSettlementItemPaid,
    requestSettlementPayment,
    applyDepositMatches,
  } = useDemo();

  const [showCalculator, setShowCalculator] = useState(false);
  const [courtFee, setCourtFee] = useState(64000);
  const [ballFee, setBallFee] = useState(16000);
  const [lightFee, setLightFee] = useState(0);
  const [extraFee, setExtraFee] = useState(0);
  const [splitMode, setSplitMode] = useState<SettlementSplitMode>("equal");
  const [roundingUnit, setRoundingUnit] = useState<100 | 1000>(100);
  const [guestFixedFee, setGuestFixedFee] = useState(0);
  const [bankInfoInput, setBankInfoInput] = useState("");
  const [weights, setWeights] = useState<Record<number, number>>({});

  const [showDepositMatcher, setShowDepositMatcher] = useState(false);
  const [depositText, setDepositText] = useState("");
  const [settlementFeedback, setSettlementFeedback] = useState<string | null>(null);

  useEffect(() => {
    setShowCalculator(false);
    setShowDepositMatcher(false);
    setDepositText("");
    setSettlementFeedback(null);
  }, [session.id]);

  const { club, members, participants, settlements, settlementItems } = snapshot;

  const activeSettlement =
    settlements.find((s) => s.sessionId === session.id) ?? null;

  const items = activeSettlement
    ? settlementItems.filter((item) => item.settlementId === activeSettlement.id)
    : [];

  const confirmedForSession = participants.filter(
    (p) => p.sessionId === session.id && p.status === "confirmed"
  );

  const memberById = new Map(members.map((m) => [m.id, m]));
  const depositorNameByParticipantId: Record<number, string> = {};
  for (const p of participants) {
    if (p.memberId != null) {
      const dep = memberById.get(p.memberId)?.depositorName?.trim();
      if (dep) {
        depositorNameByParticipantId[p.id] = dep;
      }
    }
  }

  const paidCount = items.filter((i) => i.isPaid).length;
  const unpaidItems = items.filter((i) => !i.isPaid);
  const depositMatches =
    unpaidItems.length > 0 && depositText.trim()
      ? matchBankDepositsFromText(depositText, items, depositorNameByParticipantId)
      : [];

  const calcTotal =
    Math.max(0, courtFee) +
    Math.max(0, ballFee) +
    Math.max(0, lightFee) +
    Math.max(0, extraFee);

  function openCalculatorForSession() {
    const defaultBank = `${club.bankName} ${club.bankAccount} ${club.bankHolder}`.trim();
    if (activeSettlement) {
      const findAmt = (kw: string) =>
        activeSettlement.breakdown.find((b) => b.label.includes(kw))?.amount ?? 0;
      setCourtFee(findAmt("코트"));
      setBallFee(findAmt("볼"));
      setLightFee(findAmt("조명"));
      setExtraFee(findAmt("기타"));
      setSplitMode(activeSettlement.mode ?? (session.guestFee > 0 ? "guest_fixed" : "equal"));
      setRoundingUnit(activeSettlement.roundingUnit === 1000 ? 1000 : 100);
      setBankInfoInput(activeSettlement.bankInfo || defaultBank);
      const nextWeights: Record<number, number> = {};
      items.forEach((it) => {
        nextWeights[it.participantId] = it.weight;
      });
      setWeights(nextWeights);
    } else {
      const cfg = session.settlementConfig;
      setCourtFee(cfg?.courtFee ?? session.courtCount * 32000);
      setBallFee(cfg?.ballFee ?? session.courtCount * 8000);
      setLightFee(cfg?.lightFee ?? 0);
      setExtraFee(cfg?.extraFee ?? 0);
      setSplitMode(session.guestFee > 0 ? "guest_fixed" : "equal");
      setRoundingUnit(cfg?.roundingUnit === 1000 ? 1000 : 100);
      setBankInfoInput(cfg?.bankInfo || defaultBank);
      setWeights({});
    }
    setGuestFixedFee(session.guestFee ?? 0);
    setShowCalculator((prev) => !prev);
  }

  async function handleSaveSettlement(e: FormEvent) {
    e.preventDefault();
    setSettlementFeedback(null);
    try {
      const breakdown = [
        { label: `코트 대관비 (${session.courtCount}면)`, amount: courtFee },
        { label: "새 테니스볼", amount: ballFee },
        { label: "야간 조명료", amount: lightFee },
        { label: "기타 비용", amount: extraFee },
      ].filter((b) => b.amount > 0);

      if (breakdown.length === 0) {
        throw new Error("최소 1개 이상의 비용 항목을 입력해 주세요.");
      }

      const res = await upsertSettlement(slug, {
        sessionId: session.id,
        breakdown,
        mode: splitMode,
        roundingUnit,
        roundingMode: "ceil",
        bankInfo:
          bankInfoInput.trim() ||
          `${club.bankName} ${club.bankAccount} ${club.bankHolder}`.trim(),
        participantWeights: weights,
        guestFixedFee,
      });
      setShowCalculator(false);
      setSettlementFeedback(
        `✅ ${session.title} 정산(${formatKRW(res.totalAmount)}, ${res.itemCount}명)이 저장되었습니다.`
      );
    } catch (err) {
      setSettlementFeedback(
        err instanceof Error ? err.message : "정산 계산 중 오류가 발생했습니다."
      );
    }
  }

  async function handleTogglePaid(settlementId: number, itemId: number) {
    setSettlementFeedback(null);
    try {
      await toggleSettlementItemPaid(slug, settlementId, itemId);
    } catch (err) {
      setSettlementFeedback(
        err instanceof Error ? err.message : "입금 상태 변경 중 오류가 발생했습니다."
      );
    }
  }

  async function handleApplyDepositMatches() {
    if (!activeSettlement || depositMatches.length === 0) return;
    const validIds = depositMatches.map((m) => m.itemId);
    setSettlementFeedback(null);
    try {
      await applyDepositMatches(slug, activeSettlement.id, validIds);
      setDepositText("");
      setShowDepositMatcher(false);
      setSettlementFeedback(
        `✅ 입금 내역과 매칭된 ${validIds.length}명을 일괄 입금완료 처리했습니다.`
      );
    } catch (err) {
      setSettlementFeedback(
        err instanceof Error ? err.message : "일괄 입금 처리 중 오류가 발생했습니다."
      );
    }
  }

  return (
    <div className="space-y-3">
      {/* Header Control Bar */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-teal-700" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {embedded ? "모임 비용 · 1/N 정산" : `${session.title} 정산`}
            </h3>
            <p className="text-[11px] text-slate-500">
              {activeSettlement
                ? `총 ${formatKRW(activeSettlement.totalAmount)} · 입금 ${paidCount}/${items.length}명`
                : session.feeType === "free"
                  ? "비용 없음(무료) 모임"
                  : `확정 참가자 ${confirmedForSession.length}명 기준`}
            </p>
          </div>
        </div>
        {role === "admin" && (
          <button
            type="button"
            onClick={openCalculatorForSession}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-teal-800"
          >
            <Calculator className="h-3.5 w-3.5" />
            <span>
              {showCalculator
                ? "계산기 닫기"
                : activeSettlement
                  ? "정산 수정"
                  : "1/N 정산 만들기"}
            </span>
          </button>
        )}
      </div>

      {settlementFeedback && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-950">
          {settlementFeedback}
        </div>
      )}

      {/* 1/N Calculator Drawer */}
      {role === "admin" && showCalculator && (
        <form
          onSubmit={handleSaveSettlement}
          className="space-y-3 rounded-2xl border border-teal-200 bg-white p-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900">1/N 코트비 정산 계산기</h4>
            <span className="text-xs font-extrabold text-teal-700">
              합계 {formatKRW(calcTotal)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                코트 대관비
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={courtFee}
                onChange={(e) => setCourtFee(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                캔볼비
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={ballFee}
                onChange={(e) => setBallFee(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                조명료
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={lightFee}
                onChange={(e) => setLightFee(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                기타 비용
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={extraFee}
                onChange={(e) => setExtraFee(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                분배 방식
              </label>
              <select
                value={splitMode}
                onChange={(e) => setSplitMode(e.target.value as SettlementSplitMode)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold outline-none"
              >
                <option value="guest_fixed">게스트 고정 + 회원 1/N</option>
                <option value="equal">전체 균등 1/N</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                단위 올림
              </label>
              <select
                value={roundingUnit}
                onChange={(e) =>
                  setRoundingUnit(Number(e.target.value) as 100 | 1000)
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold outline-none"
              >
                <option value={100}>100원 단위 올림</option>
                <option value={1000}>1,000원 단위 올림</option>
              </select>
            </div>
          </div>

          {splitMode === "guest_fixed" && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                게스트 고정 참가비(원)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={guestFixedFee}
                onChange={(e) => setGuestFixedFee(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              입금 계좌 안내
            </label>
            <input
              type="text"
              value={bankInfoInput}
              onChange={(e) => setBankInfoInput(e.target.value)}
              placeholder="예: 카카오뱅크 3333-01-1234567 조영진"
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
            />
          </div>

          {confirmedForSession.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-slate-600">
                참가자 가중치 ({confirmedForSession.length}명)
              </p>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {confirmedForSession.map((p) => {
                  const w = weights[p.id] ?? 1;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setWeights((prev) => ({
                          ...prev,
                          [p.id]: w === 1 ? 0.5 : 1,
                        }))
                      }
                      className={cn(
                        "flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition",
                        w === 0.5
                          ? "border-amber-300 bg-amber-50 text-amber-900"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      )}
                    >
                      <span className="truncate">{p.displayName}</span>
                      <span>{w === 0.5 ? "0.5배" : "1.0배"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCalculator(false)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"
            >
              취소
            </button>
            <button
              type="submit"
              className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
            >
              1/N 정산 산출 및 저장
            </button>
          </div>
        </form>
      )}

      {/* Active Settlement Card */}
      {activeSettlement ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                1/N 모임 정산
              </span>
              <h4 className="mt-1.5 text-base font-bold text-slate-900">
                {session.title}
              </h4>
              <p className="text-xs text-slate-500">
                {formatSessionDate(session.startsAt)} · 총{" "}
                {formatKRW(activeSettlement.totalAmount)}
              </p>
            </div>
            <span
              className={cn(
                "rounded-full px-2.5 py-1 text-[11px] font-bold",
                activeSettlement.status === "settled"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              )}
            >
              {activeSettlement.status === "settled"
                ? "정산 완료"
                : `입금 ${paidCount}/${items.length}`}
            </span>
          </div>

          {/* Cost Breakdown */}
          <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs">
            {activeSettlement.breakdown.map((b) => (
              <div
                key={b.label}
                className="flex items-center justify-between text-slate-700"
              >
                <span>{b.label}</span>
                <span className="font-semibold">{formatKRW(b.amount)}</span>
              </div>
            ))}
          </div>

          {/* Bank Copy & Unpaid Notice Copy */}
          <div className="mt-3 rounded-xl border border-teal-100 bg-teal-50/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-teal-800">입금 계좌</p>
                <p className="truncate text-xs font-bold text-slate-900">
                  {activeSettlement.bankInfo}
                </p>
              </div>
              <CopyButton text={activeSettlement.bankInfo} label="계좌 복사" />
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2">
            <CopyButton
              text={formatSettlementNotice(
                club,
                session,
                activeSettlement,
                items
              )}
              label="정산·미입금자 안내 카톡 복사"
              variant="primary"
              size="md"
              className="w-full"
            />

            {role === "admin" && unpaidItems.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDepositMatcher((prev) => !prev)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
              >
                <ClipboardPaste className="h-3.5 w-3.5 text-teal-700" />
                <span>
                  {showDepositMatcher
                    ? "입금 내역 자동 매칭 닫기"
                    : "입금 내역 붙여넣기 자동 매칭"}
                </span>
              </button>
            )}
          </div>

          {/* Deposit Text Auto-Matcher Drawer */}
          {role === "admin" && showDepositMatcher && unpaidItems.length > 0 && (
            <div className="mt-3 space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/50 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-teal-950">
                  은행 입금 알림 텍스트 붙여넣기
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDepositText(
                      unpaidItems
                        .map((u) => {
                          const sampleName =
                            depositorNameByParticipantId[u.participantId] ||
                            u.displayName.replace(/\(.*\)/, "");
                          return `12/13 ${sampleName} ${u.amount.toLocaleString()}원 입금`;
                        })
                        .join("\n")
                    )
                  }
                  className="rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50"
                >
                  예시 넣기
                </button>
              </div>
              <textarea
                rows={3}
                value={depositText}
                onChange={(e) => setDepositText(e.target.value)}
                placeholder="예: 12/13 조영진 11,000원 입금 (오픈채팅 닉네임·입금자명 모두 매칭)"
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs outline-none focus:border-teal-600"
              />
              {depositMatches.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {depositMatches.map((m) => (
                      <span
                        key={m.itemId}
                        className={cn(
                          "rounded-lg px-2 py-1 text-[11px] font-bold",
                          m.amountMatched
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        )}
                      >
                        {m.displayName}
                        {m.matchedBy === "depositor" && m.depositorName
                          ? ` (입금자: ${m.depositorName})`
                          : ""}{" "}
                        · {formatKRW(m.expectedAmount)}{" "}
                        {m.amountMatched ? "일치" : "금액확인"}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyDepositMatches}
                    className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-teal-700 py-2 text-xs font-bold text-white hover:bg-teal-800"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>매칭 {depositMatches.length}건 일괄 입금완료</span>
                  </button>
                </div>
              ) : (
                depositText.trim().length > 0 && (
                  <p className="text-[11px] text-slate-500">
                    미입금자 이름과 일치하는 내역이 아직 없습니다.
                  </p>
                )
              )}
            </div>
          )}

          {/* Interactive Participant Payment Checklist */}
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-700">참가자별 입금 현황</h4>
              <span className="text-[11px] text-slate-400">
                {role === "admin"
                  ? "상태 버튼을 눌러 입금 확인"
                  : role === "member"
                    ? "이체 후 입금했어요 클릭"
                    : "읽기 전용"}
              </span>
            </div>
            <ul className="mt-2 divide-y divide-slate-100">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    {item.isPaid ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Clock className="h-4 w-4 text-amber-500" />
                    )}
                    <div>
                      <span className="font-semibold text-slate-900">
                        {item.displayName}
                      </span>
                      {role === "admin" &&
                        depositorNameByParticipantId[item.participantId] &&
                        depositorNameByParticipantId[item.participantId] !==
                          item.displayName && (
                          <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            입금: {depositorNameByParticipantId[item.participantId]}
                          </span>
                        )}
                      {item.weight !== 1 && (
                        <span className="ml-1 rounded bg-slate-100 px-1 py-0.5 text-[10px] text-slate-600">
                          {item.weight}배
                        </span>
                      )}
                      {!item.isPaid && item.paymentRequested && (
                        <span className="ml-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                          확인요청
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800">
                      {formatKRW(item.amount)}
                    </span>
                    {role === "admin" ? (
                      <button
                        type="button"
                        onClick={() =>
                          void handleTogglePaid(activeSettlement.id, item.id)
                        }
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                          item.isPaid
                            ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
                            : "bg-amber-50 text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                        )}
                      >
                        {item.isPaid ? "입금완료" : "미입금"}
                      </button>
                    ) : role === "member" && !item.isPaid ? (
                      <button
                        type="button"
                        disabled={Boolean(item.paymentRequested)}
                        onClick={() =>
                          void requestSettlementPayment(
                            slug,
                            activeSettlement.id,
                            item.id
                          ).catch((err) =>
                            setSettlementFeedback(
                              err instanceof Error
                                ? err.message
                                : "확인 요청 중 오류가 발생했습니다."
                            )
                          )
                        }
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                          item.paymentRequested
                            ? "bg-sky-50 text-sky-700"
                            : "bg-teal-700 text-white hover:bg-teal-800"
                        )}
                      >
                        {item.paymentRequested ? "확인요청됨" : "입금했어요"}
                      </button>
                    ) : (
                      <span
                        className={cn(
                          "rounded-md px-2 py-0.5 text-[10px] font-bold",
                          item.isPaid
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
                        )}
                      >
                        {item.isPaid ? "입금완료" : "미입금"}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-xs text-slate-500">
          {session.feeType === "free"
            ? "비용 없음(무료)으로 설정된 모임입니다. 추가 비용이 생겼다면 운영진이 1/N 정산을 등록할 수 있습니다."
            : "아직 등록된 정산 내역이 없습니다."}
          {role === "admin" &&
            " 상단 '1/N 정산 만들기' 버튼을 눌러 바로 계산해 보세요."}
        </section>
      )}
    </div>
  );
}
