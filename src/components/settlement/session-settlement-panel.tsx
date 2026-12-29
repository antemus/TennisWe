"use client";

import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Lock,
  Pencil,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { SettlementFeeFields } from "@/components/settlement/settlement-fee-fields";
import { CopyButton } from "@/components/ui/copy-button";
import { KakaoPaySendButton } from "@/components/ui/kakaopay-send-button";
import { KakaoShareButton } from "@/components/ui/kakao-share-button";
import { NumericInput } from "@/components/ui/numeric-input";
import { formatSettlementNotice } from "@/lib/kakao-template";
import {
  resolveEffectiveKakaoPayLink,
  validateKakaoPayLink,
} from "@/lib/kakaopay";
import {
  canViewRealName,
  canViewSessionPrivateData,
  formatMemberDisplayName,
  getGuestParticipationInfo,
  isClubMemberRole,
  resolveParticipantRealName,
} from "@/lib/privacy";
import {
  canManageSessionSettlement,
  getBlockingPaidSettlementItems,
  getSettlementAmountSummary,
  getSettlementTargetParticipants,
  isPostCanceledParticipant,
  matchBankDepositsFromText,
  type SettlementSplitMode,
} from "@/lib/settlement";
import {
  cn,
  formatClubBankInfo,
  formatKRW,
  formatSessionDate,
  getErrorMessage,
} from "@/lib/utils";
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
  const { user } = useAuth();
  const {
    activeMemberId,
    getClubMode,
    getMyMember,
    upsertSettlement,
    toggleSettlementItemPaid,
    deleteSettlementItem,
    updateSettlementItemAmount,
    requestSettlementPayment,
    applyDepositMatches,
  } = useDemo();
  const mode = getClubMode(slug);
  const myMember = getMyMember(slug);
  const canManageSettlement = canManageSessionSettlement(role, session, {
    mode,
    userId: user?.id,
    myMemberId: myMember?.id,
    activeMemberId,
  });

  const [showCalculator, setShowCalculator] = useState(false);
  const [courtFee, setCourtFee] = useState(64000);
  const [ballFee, setBallFee] = useState(16000);
  const [lightFee, setLightFee] = useState(0);
  const [extraFee, setExtraFee] = useState(0);
  const [splitMode, setSplitMode] = useState<SettlementSplitMode>("equal");
  const [roundingUnit, setRoundingUnit] = useState<10 | 100 | 1000>(100);
  const [guestFixedFee, setGuestFixedFee] = useState(0);
  const [bankInfoInput, setBankInfoInput] = useState("");
  const [kakaopayLinkInput, setKakaopayLinkInput] = useState("");
  const [weights, setWeights] = useState<Record<number, number>>({});
  const [includedPostCanceledIds, setIncludedPostCanceledIds] = useState<number[]>([]);

  const [showDepositMatcher, setShowDepositMatcher] = useState(false);
  const [depositText, setDepositText] = useState("");
  const [settlementFeedback, setSettlementFeedback] = useState<string | null>(null);
  const panelTopRef = useRef<HTMLDivElement>(null);
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [editItemAmount, setEditItemAmount] = useState<number>(0);

  useEffect(() => {
    setShowCalculator(false);
    setShowDepositMatcher(false);
    setDepositText("");
    setSettlementFeedback(null);
    setEditingItemId(null);
    setIncludedPostCanceledIds([]);
  }, [session.id]);

  const {
    club,
    members,
    participants,
    guestRequests,
    settlements,
    settlementItems,
  } = snapshot;

  const activeSettlement =
    settlements.find((s) => s.sessionId === session.id) ?? null;

  const items = activeSettlement
    ? settlementItems.filter((item) => item.settlementId === activeSettlement.id)
    : [];

  const confirmedForSession = getSettlementTargetParticipants(
    participants,
    session.id
  );
  const postCanceledForSession = participants.filter(
    (p) => p.sessionId === session.id && isPostCanceledParticipant(p)
  );
  const participantById = new Map(participants.map((p) => [p.id, p]));
  const postCanceledItems = items.filter((item) =>
    isPostCanceledParticipant(participantById.get(item.participantId))
  );
  const otherCanceledItems = items.filter((item) => {
    const participant = participantById.get(item.participantId);
    return (
      participant?.status === "canceled" &&
      !isPostCanceledParticipant(participant)
    );
  });
  const memberById = new Map(members.map((m) => [m.id, m]));
  const guestRequestById = new Map(guestRequests.map((g) => [g.id, g]));
  const depositorNameByParticipantId: Record<number, string> = {};
  for (const p of participants) {
    const dep = resolveParticipantRealName(
      p,
      memberById,
      guestRequestById
    )?.trim();
    if (dep) {
      depositorNameByParticipantId[p.id] = dep;
    }
  }

  const paidCount = items.filter((i) => i.isPaid).length;
  const amountSummary = activeSettlement
    ? getSettlementAmountSummary(activeSettlement, items)
    : null;
  const blockingPaidCount = activeSettlement
    ? getBlockingPaidSettlementItems(items, participants, activeSettlement.id)
        .length
    : 0;
  const unpaidItems = items.filter((i) => !i.isPaid);
  const depositMatches =
    unpaidItems.length > 0 && depositText.trim()
      ? matchBankDepositsFromText(depositText, items, depositorNameByParticipantId)
      : [];

  const { allowedSessionIds, myGuestParticipantIds } = getGuestParticipationInfo(
    snapshot,
    { mode, role, userId: user?.id }
  );
  const myUnpaidItem = unpaidItems.find((item) => {
    const p = participantById.get(item.participantId);
    if (!p) return false;
    if (myMember && p.memberId === myMember.id) return true;
    return myGuestParticipantIds.has(p.id);
  });
  const effectiveKakaoPayLink = activeSettlement
    ? resolveEffectiveKakaoPayLink(
        activeSettlement.kakaopayLink,
        club.kakaopayLink
      )
    : "";
  const canViewSettlement = canViewSessionPrivateData(
    role,
    session.id,
    allowedSessionIds
  );
  const showRealNames = canViewRealName(role, club);

  function openCalculatorForSession(options?: { scrollToTop?: boolean }) {
    if (!showCalculator && activeSettlement && blockingPaidCount > 0) {
      setSettlementFeedback(
        `⚠️ 사후 취소 외 입금 완료된 내역(${blockingPaidCount}명)이 있어 정산을 수정할 수 없습니다. 아래 목록에서 해당 항목을 '미입금'으로 변경하거나 삭제한 뒤 진행해 주세요.`
      );
      if (options?.scrollToTop) {
        panelTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }
    const defaultBank = formatClubBankInfo(club);
    if (activeSettlement) {
      const findAmt = (kw: string) =>
        activeSettlement.breakdown.find((b) => b.label.includes(kw))?.amount ?? 0;
      setCourtFee(findAmt("코트"));
      setBallFee(findAmt("볼"));
      setLightFee(findAmt("조명"));
      setExtraFee(findAmt("기타"));
      setSplitMode(
        activeSettlement.mode ?? (session.guestFee > 0 ? "guest_fixed" : "equal")
      );
      setRoundingUnit(
        activeSettlement.roundingUnit === 10 || activeSettlement.roundingUnit === 1000
          ? activeSettlement.roundingUnit
          : 100
      );
      setBankInfoInput(activeSettlement.bankInfo || defaultBank);
      setKakaopayLinkInput(
        activeSettlement.kakaopayLink || club.kakaopayLink || ""
      );
      setGuestFixedFee(
        activeSettlement.guestFixedFee ?? session.guestFee ?? 0
      );
      const nextWeights: Record<number, number> = {};
      const existingPostCancelIds: number[] = [];
      items.forEach((it) => {
        nextWeights[it.participantId] = it.weight;
        if (isPostCanceledParticipant(participantById.get(it.participantId))) {
          existingPostCancelIds.push(it.participantId);
        }
      });
      setWeights(nextWeights);
      setIncludedPostCanceledIds(existingPostCancelIds);
    } else {
      const cfg = session.settlementConfig;
      const hasCfg = Boolean(cfg && Object.keys(cfg).length > 0);
      setCourtFee(hasCfg ? (cfg?.courtFee ?? 0) : session.courtCount * 32000);
      setBallFee(hasCfg ? (cfg?.ballFee ?? 0) : session.courtCount * 8000);
      setLightFee(cfg?.lightFee ?? 0);
      setExtraFee(cfg?.extraFee ?? 0);
      setSplitMode(cfg?.splitMode ?? (session.guestFee > 0 ? "guest_fixed" : "equal"));
      setRoundingUnit(
        cfg?.roundingUnit === 10 || cfg?.roundingUnit === 1000
          ? cfg.roundingUnit
          : 100
      );
      setBankInfoInput(cfg?.bankInfo || defaultBank);
      setKakaopayLinkInput(cfg?.kakaopayLink || club.kakaopayLink || "");
      setGuestFixedFee(session.guestFee ?? 0);
      setWeights({});
      setIncludedPostCanceledIds([]);
    }
    setShowCalculator((prev) => !prev);
    if (options?.scrollToTop) {
      requestAnimationFrame(() => {
        panelTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }

  async function handleRecalculateFromSettlement() {
    if (!activeSettlement) return;
    setSettlementFeedback(null);
    try {
      const breakdown =
        activeSettlement.breakdown.length > 0
          ? activeSettlement.breakdown
          : [
              { label: `코트 대관비 (${session.courtCount}면)`, amount: session.courtCount * 32000 },
            ];
      const modeVal: SettlementSplitMode =
        activeSettlement.mode ?? (session.guestFee > 0 ? "guest_fixed" : "equal");
      const unitVal: 10 | 100 | 1000 =
        activeSettlement.roundingUnit === 10 || activeSettlement.roundingUnit === 1000
          ? activeSettlement.roundingUnit
          : 100;
      const res = await upsertSettlement(slug, {
        sessionId: session.id,
        breakdown,
        mode: modeVal,
        roundingUnit: unitVal,
        roundingMode: "ceil",
        bankInfo: activeSettlement.bankInfo || formatClubBankInfo(club),
        kakaopayLink:
          activeSettlement.kakaopayLink || club.kakaopayLink || "",
        guestFixedFee: activeSettlement.guestFixedFee ?? session.guestFee ?? 0,
      });
      setSettlementFeedback(
        `✅ ${session.title} 정산(${formatKRW(res.totalAmount)}, ${res.itemCount}명)이 배분되었습니다.`
      );
    } catch (err) {
      setSettlementFeedback(
        getErrorMessage(err, "정산 배분 중 오류가 발생했습니다.")
      );
    }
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

      if (activeSettlement && blockingPaidCount > 0) {
        setShowCalculator(false);
        setSettlementFeedback(
          `⚠️ 사후 취소 외 입금 완료된 내역(${blockingPaidCount}명)이 있어 정산을 수정할 수 없습니다. 아래 목록에서 해당 항목을 '미입금'으로 변경하거나 삭제한 뒤 진행해 주세요.`
        );
        return;
      }

      const kakaopayValidation = validateKakaoPayLink(kakaopayLinkInput);
      if (!kakaopayValidation.valid) {
        throw new Error(kakaopayValidation.error);
      }

      const res = await upsertSettlement(slug, {
        sessionId: session.id,
        breakdown,
        mode: splitMode,
        roundingUnit,
        roundingMode: "ceil",
        bankInfo: bankInfoInput.trim() || formatClubBankInfo(club),
        kakaopayLink: kakaopayValidation.normalized,
        participantWeights: weights,
        guestFixedFee: splitMode === "guest_fixed" ? guestFixedFee : 0,
        includedPostCanceledIds,
      });
      setShowCalculator(false);
      setSettlementFeedback(
        res.itemCount > 0
          ? `✅ ${session.title} 정산(${formatKRW(res.totalAmount)}, ${res.itemCount}명)이 저장되었습니다.`
          : `✅ ${session.title} 정산(${formatKRW(res.totalAmount)})이 저장되었습니다. 확정 참가자가 모이면 1/N 배분됩니다.`
      );
    } catch (err) {
      setSettlementFeedback(
        getErrorMessage(err, "정산 계산 중 오류가 발생했습니다.")
      );
    }
  }

  async function handleTogglePaid(settlementId: number, itemId: number) {
    setSettlementFeedback(null);
    try {
      await toggleSettlementItemPaid(slug, settlementId, itemId);
    } catch (err) {
      setSettlementFeedback(
        getErrorMessage(err, "입금 상태 변경 중 오류가 발생했습니다.")
      );
    }
  }

  async function handleSaveItemAmount(settlementId: number, itemId: number) {
    setSettlementFeedback(null);
    try {
      await updateSettlementItemAmount(
        slug,
        settlementId,
        itemId,
        Math.max(0, Math.floor(editItemAmount || 0))
      );
      setEditingItemId(null);
      setSettlementFeedback("✅ 정산 금액이 수정되었습니다.");
    } catch (err) {
      setSettlementFeedback(
        getErrorMessage(err, "정산 금액 수정 중 오류가 발생했습니다.")
      );
    }
  }

  async function handleDeleteItem(
    settlementId: number,
    itemId: number,
    displayName: string,
    isPaid: boolean
  ) {
    if (typeof window !== "undefined") {
      const msg = isPaid
        ? `⚠️ ${displayName} 님은 입금완료 상태입니다.\n환불 확인 후 정산 항목에서 삭제하시겠습니까?`
        : `${displayName} 님의 정산 항목을 삭제하시겠습니까?`;
      if (!window.confirm(msg)) return;
    }
    setSettlementFeedback(null);
    try {
      await deleteSettlementItem(slug, settlementId, itemId);
      if (editingItemId === itemId) setEditingItemId(null);
      setSettlementFeedback(`✅ ${displayName} 님의 정산 항목을 삭제했습니다.`);
    } catch (err) {
      setSettlementFeedback(
        getErrorMessage(err, "정산 항목 삭제 중 오류가 발생했습니다.")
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
        getErrorMessage(err, "일괄 입금 처리 중 오류가 발생했습니다.")
      );
    }
  }

  const isSessionCanceled = session.status === "canceled";
  if (isSessionCanceled && paidCount === 0) {
    return null;
  }

  if (!canViewSettlement) {
    return (
      <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2 text-slate-800">
          <Lock className="h-4 w-4 text-slate-500" />
          <h3 className="text-sm font-bold">
            {embedded ? "모임 비용 · 1/N 정산" : `${session.title} 정산`}
          </h3>
        </div>
        <p className="mt-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
          정산 상세 및 입금 계좌 정보는 클럽 정회원 또는 해당 모임 참여 게스트만 확인할 수 있습니다.
        </p>
      </section>
    );
  }

  return (
    <div ref={panelTopRef} className="space-y-3">
      {/* Header Control Bar */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-300/80 bg-white px-4 py-3 shadow-sm">
        <div className="min-w-0 flex-1 flex items-center gap-2">
          <Wallet className="h-4 w-4 shrink-0 text-teal-700" />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-slate-900">
              {embedded ? "모임 비용 · 1/N 정산" : `${session.title} 정산`}
            </h3>
            <p className="text-[11px] text-slate-500">
              {activeSettlement
                ? items.length > 0
                  ? `총 ${formatKRW(activeSettlement.totalAmount)} · 입금 ${paidCount}/${items.length}명`
                  : `예상 총액 ${formatKRW(activeSettlement.totalAmount)} · 배분 대기 (${confirmedForSession.length}명 확정)`
                : session.feeType === "free"
                  ? "비용 없음(무료) 모임"
                  : `확정 참가자 ${confirmedForSession.length}명 기준`}
            </p>
          </div>
        </div>
        {canManageSettlement && !isSessionCanceled && (
          <button
            type="button"
            onClick={() => openCalculatorForSession()}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-teal-800"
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
        <div
          className={cn(
            "rounded-2xl border p-3 text-xs font-semibold",
            settlementFeedback.startsWith("⚠️")
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-emerald-200 bg-emerald-50 text-emerald-950"
          )}
        >
          {settlementFeedback}
        </div>
      )}

      {/* 1/N Calculator Drawer */}
      {canManageSettlement && !isSessionCanceled && showCalculator && (
        <form
          onSubmit={handleSaveSettlement}
          className="space-y-3 rounded-2xl border border-teal-300/80 bg-white p-4 shadow-sm"
        >
          <SettlementFeeFields
            title="1/N 코트비 정산 계산기"
            values={{
              courtFee,
              ballFee,
              lightFee,
              extraFee,
              splitMode,
              guestFixedFee,
              roundingUnit,
              bankInfo: bankInfoInput,
              kakaopayLink: kakaopayLinkInput,
            }}
            onChange={(next) => {
              setCourtFee(next.courtFee);
              setBallFee(next.ballFee);
              setLightFee(next.lightFee);
              setExtraFee(next.extraFee);
              setSplitMode(next.splitMode);
              setGuestFixedFee(next.guestFixedFee);
              setRoundingUnit(next.roundingUnit);
              setBankInfoInput(next.bankInfo);
              setKakaopayLinkInput(next.kakaopayLink ?? "");
            }}
            bankPlaceholder="예: 카카오뱅크 3333-01-1234567 조영진"
          />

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
                        "flex items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition",
                        w === 0.5
                          ? "border-amber-300 bg-amber-50 text-amber-900"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      )}
                    >
                      <span className="truncate">
                        {formatMemberDisplayName(
                          p.displayName,
                          depositorNameByParticipantId[p.id],
                          showRealNames
                        )}
                      </span>
                      <span className="shrink-0">{w === 0.5 ? "0.5배" : "1.0배"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {postCanceledForSession.length > 0 && (
            <div className="rounded-xl border border-dashed border-rose-200 bg-rose-50/40 p-2.5">
              <p className="text-[11px] font-semibold text-rose-900">
                사후 취소자 정산 포함 (기본 0원 · 미포함)
              </p>
              <div className="mt-1.5 space-y-1.5">
                {postCanceledForSession.map((p) => {
                  const isIncluded = includedPostCanceledIds.includes(p.id);
                  const w = weights[p.id] ?? 1;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-rose-100 bg-white px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="flex min-w-0 items-center gap-1">
                        <span className="truncate font-semibold text-slate-800">
                          {formatMemberDisplayName(
                            p.displayName,
                            depositorNameByParticipantId[p.id],
                            showRealNames
                          )}
                        </span>
                        <span className="shrink-0 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-bold text-rose-700">
                          사후 취소
                        </span>
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        {isIncluded && (
                          <button
                            type="button"
                            onClick={() =>
                              setWeights((prev) => ({
                                ...prev,
                                [p.id]: w === 1 ? 0.5 : 1,
                              }))
                            }
                            className={cn(
                              "rounded-md border px-2 py-0.5 text-[10px] font-bold transition",
                              w === 0.5
                                ? "border-amber-300 bg-amber-50 text-amber-900"
                                : "border-slate-200 bg-slate-50 text-slate-700"
                            )}
                          >
                            {w === 0.5 ? "0.5배" : "1.0배"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setIncludedPostCanceledIds((prev) =>
                              prev.includes(p.id)
                                ? prev.filter((id) => id !== p.id)
                                : [...prev, p.id]
                            )
                          }
                          className={cn(
                            "rounded-md px-2 py-0.5 text-[10px] font-bold transition",
                            isIncluded
                              ? "bg-teal-700 text-white hover:bg-teal-800"
                              : "border border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
                          )}
                        >
                          {isIncluded ? "포함" : "미포함 (0원)"}
                        </button>
                      </div>
                    </div>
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
        <section
          className={cn(
            "rounded-2xl border bg-white p-4 shadow-sm",
            amountSummary?.isShortfall
              ? "border-rose-300/90"
              : amountSummary?.isSurplus
                ? "border-amber-300/90"
                : "border-slate-300/80"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                  1/N 모임 정산
                </span>
                {amountSummary?.isShortfall && (
                  <span className="rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                    금액 부족 {formatKRW(amountSummary.diffAmount)}
                  </span>
                )}
                {amountSummary?.isSurplus && (
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                    금액 초과 +{formatKRW(amountSummary.diffAmount)}
                  </span>
                )}
              </div>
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
                "shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold",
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

          {isSessionCanceled && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
              <span>
                취소된 모임입니다. 남아 있는 입금 내역은 환불 확인 후 삭제해 주세요.
              </span>
            </div>
          )}

          {/* Cost Breakdown */}
          <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs">
            {activeSettlement.breakdown.map((b) => (
              <div
                key={b.label}
                className="flex items-center justify-between gap-2 text-slate-700"
              >
                <span>{b.label}</span>
                <span className="shrink-0 whitespace-nowrap font-semibold">
                  {formatKRW(b.amount)}
                </span>
              </div>
            ))}
            {amountSummary && (
              <div className="mt-2 space-y-1 border-t border-slate-200/90 pt-2">
                <div className="flex items-center justify-between gap-2 font-bold text-slate-900">
                  <span>총 비용</span>
                  <span className="shrink-0 whitespace-nowrap">
                    {formatKRW(amountSummary.totalAmount)}
                  </span>
                </div>
                {items.length > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600">
                      정산 인원 합계 ({items.length}명)
                    </span>
                    <span
                      className={cn(
                        "shrink-0 whitespace-nowrap font-bold",
                        amountSummary.isShortfall
                          ? "text-rose-700"
                          : amountSummary.isSurplus
                            ? "text-amber-700"
                            : "text-emerald-700"
                      )}
                    >
                      {formatKRW(amountSummary.allocatedAmount)}
                      {amountSummary.hasMismatch
                        ? ` (${amountSummary.diffAmount > 0 ? "+" : ""}${formatKRW(amountSummary.diffAmount)})`
                        : " (일치)"}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {amountSummary?.hasMismatch && (
            <div
              className={cn(
                "mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px]",
                amountSummary.isShortfall
                  ? "border-rose-200 bg-rose-50 text-rose-900"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              )}
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <AlertTriangle
                  className={cn(
                    "mt-0.5 h-3.5 w-3.5 shrink-0",
                    amountSummary.isShortfall ? "text-rose-600" : "text-amber-600"
                  )}
                />
                <span>
                  총 비용({formatKRW(amountSummary.totalAmount)})과 정산 인원 합계(
                  {formatKRW(amountSummary.allocatedAmount)})가{" "}
                  <strong>
                    {amountSummary.isShortfall
                      ? `${formatKRW(Math.abs(amountSummary.diffAmount))} 부족`
                      : `${formatKRW(amountSummary.diffAmount)} 초과`}
                  </strong>
                  합니다.
                  {amountSummary.isShortfall
                    ? " 인원 변경이나 개별 금액 수정을 확인해 주세요."
                    : " 올림 단위로 인한 차액인지, 개별 금액 수정이 필요한지 확인해 주세요."}
                </span>
              </div>
              {canManageSettlement && !showCalculator && (
                <button
                  type="button"
                  onClick={() => openCalculatorForSession({ scrollToTop: true })}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-bold text-white transition",
                    amountSummary.isShortfall
                      ? "bg-rose-600 hover:bg-rose-700"
                      : "bg-amber-600 hover:bg-amber-700"
                  )}
                >
                  <Calculator className="h-3 w-3" />
                  <span>정산 수정</span>
                </button>
              )}
            </div>
          )}

          {/* Bank Copy & Unpaid Notice Copy */}
          <div className="mt-3 rounded-xl border border-teal-100 bg-teal-50/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-teal-800">입금 계좌</p>
                <p className="break-all text-xs font-bold text-slate-900">
                  {activeSettlement.bankInfo}
                </p>
              </div>
              <CopyButton text={activeSettlement.bankInfo} label="계좌 복사" />
            </div>
            {effectiveKakaoPayLink ? (
              <KakaoPaySendButton
                link={effectiveKakaoPayLink}
                amount={myUnpaidItem?.amount}
                label={
                  myUnpaidItem
                    ? `카카오페이 송금 (${formatKRW(myUnpaidItem.amount)} 자동 복사)`
                    : "카카오페이 송금"
                }
                className="mt-2 w-full"
              />
            ) : canManageSettlement ? (
              <button
                type="button"
                onClick={() => openCalculatorForSession({ scrollToTop: true })}
                className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-amber-300 bg-amber-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100/80"
              >
                💛 카카오페이 송금 링크 미등록 · 정산 수정에서 등록하기
              </button>
            ) : null}
          </div>

          <div className="mt-3 flex flex-col gap-2">
            {isClubMemberRole(role) && !isSessionCanceled && (
              <KakaoShareButton
                title={`[${club.name}] ${session.title} 정산 안내`}
                description={`${formatSessionDate(session.startsAt)} · 총비용 ${formatKRW(activeSettlement.totalAmount)}`}
                text={formatSettlementNotice(
                  club,
                  session,
                  activeSettlement,
                  items
                )}
                url={`/c/${slug}/sessions/${session.id}#settlement`}
                imageUrl={`/c/${slug}/opengraph-image`}
                label="정산·미입금자 카톡 공유"
                variant="kakao"
                size="md"
                className="w-full"
              />
            )}

            {canManageSettlement && !isSessionCanceled && unpaidItems.length > 0 && (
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
          {canManageSettlement && !isSessionCanceled && showDepositMatcher && unpaidItems.length > 0 && (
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
                {canManageSettlement
                  ? "입금 확인 · 금액 수정 · 삭제 가능"
                  : role === "member" || role === "guest"
                    ? "이체 후 입금했어요 클릭"
                    : "읽기 전용"}
              </span>
            </div>
            {postCanceledItems.length > 0 && (
              <div className="mt-2 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  사후 취소 참가자 <strong>{postCanceledItems.length}명</strong>이 정산
                  내역에 포함되어 있습니다.
                  {canManageSettlement
                    ? " 정원이 충족되어 정산에서 제외하려면 항목별 삭제 버튼으로 정리해 주세요."
                    : " 정원 미충족 시 정산 대상에 포함될 수 있습니다."}
                </span>
              </div>
            )}
            {otherCanceledItems.length > 0 && (
              <div className="mt-2 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  참석 취소된 참가자 <strong>{otherCanceledItems.length}명</strong>의
                  입금 내역이 남아 있습니다.
                  {canManageSettlement
                    ? " 환불 확인 후 항목별 삭제 버튼으로 정리해 주세요."
                    : " 운영진 또는 모임 등록자가 환불/정리 예정입니다."}
                </span>
              </div>
            )}
            {items.length === 0 ? (
              <div className="mt-2 space-y-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3 text-center text-xs text-slate-600">
                <p>
                  {confirmedForSession.length > 0
                    ? `확정 참가자 ${confirmedForSession.length}명 기준으로 1/N 배분할 수 있습니다.`
                    : "확정 참가자가 등록되면 1/N 금액을 배분할 수 있습니다."}
                </p>
                {canManageSettlement && confirmedForSession.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleRecalculateFromSettlement()}
                    className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
                  >
                    <Calculator className="h-3.5 w-3.5" />
                    확정 인원({confirmedForSession.length}명)으로 1/N 배분 계산
                  </button>
                )}
              </div>
            ) : (
            <ul className="mt-2 divide-y divide-slate-100">
              {items.map((item) => {
                const participant = participantById.get(item.participantId);
                const isParticipantCanceled = participant?.status === "canceled";
                const isPostCanceled = isPostCanceledParticipant(participant);
                const isOtherCanceled = isParticipantCanceled && !isPostCanceled;
                const isEditingThisItem = editingItemId === item.id;
                const displayLabel = formatMemberDisplayName(
                  item.displayName,
                  depositorNameByParticipantId[item.participantId],
                  showRealNames
                );
                const canRequestPayment =
                  !isSessionCanceled &&
                  !item.isPaid &&
                  (!isParticipantCanceled || isPostCanceled) &&
                  (role === "member" ||
                    (role === "guest" && myGuestParticipantIds.has(item.participantId)));
                return (
                <li
                  key={item.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs",
                    isOtherCanceled && "opacity-85"
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {item.isPaid ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <Clock className="h-4 w-4 shrink-0 text-amber-500" />
                    )}
                    <div className="min-w-0">
                      <span
                        className={cn(
                          "font-semibold text-slate-900",
                          isOtherCanceled && "line-through decoration-rose-400"
                        )}
                      >
                        {displayLabel}
                      </span>
                      {isPostCanceled ? (
                        <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                          사후 취소
                        </span>
                      ) : isOtherCanceled ? (
                        <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                          참석취소
                        </span>
                      ) : null}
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

                  <div className="flex shrink-0 items-center gap-1.5">
                    {isEditingThisItem && canManageSettlement ? (
                      <div className="flex items-center gap-1">
                        <NumericInput
                          aria-label={`${displayLabel} 정산 금액`}
                          min={0}
                          emptyWhenZero={false}
                          value={editItemAmount}
                          onValueChange={setEditItemAmount}
                          className="w-24 rounded-lg border border-teal-400 bg-white px-2 py-1 text-right text-xs font-bold outline-none"
                        />
                        <button
                          type="button"
                          aria-label="금액 저장"
                          onClick={() =>
                            void handleSaveItemAmount(activeSettlement.id, item.id)
                          }
                          className="rounded-md bg-teal-700 p-1 text-white hover:bg-teal-800"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="금액 수정 취소"
                          onClick={() => setEditingItemId(null)}
                          className="rounded-md border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-bold text-slate-800">
                          {formatKRW(item.amount)}
                        </span>
                        {canManageSettlement ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void handleTogglePaid(activeSettlement.id, item.id)
                              }
                              className={cn(
                                "rounded-lg px-2 py-1 text-[11px] font-bold transition",
                                item.isPaid
                                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
                                  : "bg-amber-50 text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                              )}
                            >
                              {item.isPaid ? "입금완료" : "미입금"}
                            </button>
                            <button
                              type="button"
                              title="정산 금액 수정"
                              aria-label={`${displayLabel} 정산 금액 수정`}
                              onClick={() => {
                                setEditItemAmount(item.amount);
                                setEditingItemId(item.id);
                              }}
                              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-teal-700"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="정산 항목 삭제"
                              aria-label={`${displayLabel} 정산 항목 삭제`}
                              onClick={() =>
                                void handleDeleteItem(
                                  activeSettlement.id,
                                  item.id,
                                  displayLabel,
                                  item.isPaid
                                )
                              }
                              className="rounded-md p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : canRequestPayment ? (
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
                                  getErrorMessage(
                                    err,
                                    "확인 요청 중 오류가 발생했습니다."
                                  )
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
                      </>
                    )}
                  </div>
                </li>
                );
              })}
            </ul>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-xs text-slate-500">
          {session.feeType === "free"
            ? "비용 없음(무료)으로 설정된 모임입니다. 추가 비용이 생겼다면 운영진 또는 모임 등록자가 1/N 정산을 등록할 수 있습니다."
            : "아직 등록된 정산 내역이 없습니다."}
          {canManageSettlement &&
            " 상단 '1/N 정산 만들기' 버튼을 눌러 바로 계산해 보세요."}
        </section>
      )}
    </div>
  );
}
