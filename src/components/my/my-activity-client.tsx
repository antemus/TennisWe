"use client";

import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Copy,
  CreditCard,
  MapPin,
  RefreshCw,
  Shield,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { KakaoLoginButton } from "@/components/auth/kakao-login-button";
import { FirstLoginProfileModal } from "@/components/profile/first-login-profile-modal";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { siteConfig } from "@/config/site";
import {
  buildDemoMyActivity,
  EMPTY_MY_ACTIVITY,
  splitUpcomingAndPastParticipations,
  summarizeMyActivityCounts,
} from "@/lib/my-activity";
import {
  requestMembershipDuePaymentDb,
  requestSettlementPaymentDb,
} from "@/lib/supabase/club-repository";
import { fetchMyActivityLive } from "@/lib/supabase/my-activity-repository";
import {
  cn,
  formatCareer,
  formatClubRoleLabel,
  formatGenderLabel,
  formatKRW,
  formatNtrp,
  formatSessionDate,
  formatSessionTypeLabel,
  formatTimeRange,
  getErrorMessage,
} from "@/lib/utils";
import type { MyActivitySummary } from "@/types/domain";

type ActivityTab = "sessions" | "payments" | "applications" | "clubs";

const TAB_OPTIONS: { key: ActivityTab; label: string }[] = [
  { key: "sessions", label: "참여 모임" },
  { key: "payments", label: "정산 · 회비" },
  { key: "applications", label: "신청 현황" },
  { key: "clubs", label: "내 클럽" },
];

export function MyActivityClient({
  supabaseConfigured,
}: {
  supabaseConfigured: boolean;
}) {
  const { user, userProfile, openProfileModal } = useAuth();
  const {
    role,
    activeMemberId,
    resolveSnapshot,
    requestSettlementPayment,
    requestMembershipDuePayment,
  } = useDemo();

  const [activeTab, setActiveTab] = useState<ActivityTab>("sessions");
  const [paymentFilter, setPaymentFilter] = useState<"unpaid" | "all">("unpaid");
  const [liveActivity, setLiveActivity] =
    useState<MyActivitySummary>(EMPTY_MY_ACTIVITY);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const tabParam = new URLSearchParams(window.location.search).get("tab");
    if (
      tabParam === "sessions" ||
      tabParam === "payments" ||
      tabParam === "applications" ||
      tabParam === "clubs"
    ) {
      setActiveTab(tabParam);
    }
  }, []);

  const loadLiveActivity = useCallback(async () => {
    if (!supabaseConfigured || !user?.id) {
      setLiveActivity(EMPTY_MY_ACTIVITY);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const result = await fetchMyActivityLive(user.id);
      setLiveActivity(result);
    } catch (err) {
      setErrorMsg(
        getErrorMessage(err, "활동 내역을 불러오는 중 오류가 발생했습니다.")
      );
    } finally {
      setLoading(false);
    }
  }, [supabaseConfigured, user?.id]);

  useEffect(() => {
    void loadLiveActivity();
  }, [loadLiveActivity]);

  const demoSnapshot = resolveSnapshot(siteConfig.defaultClubSlug);
  const activity = supabaseConfigured
    ? liveActivity
    : buildDemoMyActivity(demoSnapshot, role, activeMemberId);

  const counts = summarizeMyActivityCounts(activity);
  const { upcoming, past } = splitUpcomingAndPastParticipations(
    activity.participations
  );

  const activeClubs = activity.memberships.filter((m) => m.status === "active");
  const visibleSettlements =
    paymentFilter === "unpaid"
      ? activity.settlementItems.filter((item) => !item.isPaid)
      : activity.settlementItems;
  const visibleDues =
    paymentFilter === "unpaid"
      ? activity.membershipDues.filter((due) => !due.isPaid)
      : activity.membershipDues;

  async function handleCopyBank(key: string, bankInfo: string) {
    if (!bankInfo.trim()) return;
    try {
      await navigator.clipboard.writeText(bankInfo);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      setCopiedKey(null);
    }
  }

  async function handleRequestSettlementPayment(
    clubSlug: string,
    settlementId: number,
    itemId: number
  ) {
    const key = `settle:${itemId}`;
    setSubmittingId(key);
    setFeedback(null);
    setErrorMsg(null);
    try {
      if (supabaseConfigured) {
        await requestSettlementPaymentDb(itemId);
        await loadLiveActivity();
      } else {
        await requestSettlementPayment(clubSlug, settlementId, itemId);
      }
      setFeedback("✅ 모임 정산 입금 확인을 요청했습니다. 운영진이 확인 후 완료 처리합니다.");
    } catch (err) {
      setErrorMsg(
        getErrorMessage(err, "입금 확인 요청 처리 중 오류가 발생했습니다.")
      );
    } finally {
      setSubmittingId(null);
    }
  }

  async function handleRequestDuePayment(clubSlug: string, dueId: number) {
    const key = `due:${dueId}`;
    setSubmittingId(key);
    setFeedback(null);
    setErrorMsg(null);
    try {
      if (supabaseConfigured) {
        await requestMembershipDuePaymentDb(dueId);
        await loadLiveActivity();
      } else {
        await requestMembershipDuePayment(clubSlug, dueId);
      }
      setFeedback("✅ 정기 회비 입금 확인을 요청했습니다. 운영진이 확인 후 완료 처리합니다.");
    } catch (err) {
      setErrorMsg(
        getErrorMessage(err, "회비 확인 요청 처리 중 오류가 발생했습니다.")
      );
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[480px] bg-slate-100 shadow-xl shadow-slate-300/60">
      <FirstLoginProfileModal />

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 pt-3 pb-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link
              href="/"
              aria-label="홈으로 돌아가기"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-lime-400 ring-2 ring-teal-700" />
                <span className="text-[11px] font-bold text-teal-700">
                  {siteConfig.name}
                </span>
              </div>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900">
                내 활동 모아보기
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {user && (
              <button
                type="button"
                onClick={openProfileModal}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50"
              >
                내 프로필
              </button>
            )}
            {supabaseConfigured && user && (
              <button
                type="button"
                onClick={() => void loadLiveActivity()}
                disabled={loading}
                aria-label="활동 새로고침"
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
              >
                <RefreshCw
                  className={cn("h-3 w-3", loading && "animate-spin")}
                />
                <span>동기화</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="space-y-4 px-4 py-4 pb-10">
        {supabaseConfigured && !user ? (
          <section className="space-y-3 rounded-2xl border border-slate-300/80 bg-white p-5 text-center shadow-sm">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
              <UserCheck className="h-5 w-5" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              카카오 로그인 후 내 활동을 모아보세요
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              여러 클럽에 흩어진 정회원 가입 대기, 게스트 신청 결과, 참여 예정
              모임, 미입금 정산 및 회비 내역을 한 화면에서 확인할 수 있습니다.
            </p>
            <div className="pt-1">
              <KakaoLoginButton nextPath="/my" />
            </div>
            <div className="pt-1">
              <Link
                href={`/c/${siteConfig.defaultClubSlug}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
              >
                <Sparkles className="h-3.5 w-3.5" />
                강남 랠리방 데모 체험하기 →
              </Link>
            </div>
          </section>
        ) : (
          <>
            {/* Top Summary 4-Card Grid */}
            <section className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab("sessions")}
                className={cn(
                  "rounded-2xl border bg-white p-3.5 text-left shadow-sm transition hover:border-teal-400",
                  activeTab === "sessions"
                    ? "border-teal-400 ring-1 ring-teal-200"
                    : "border-slate-300/80"
                )}
              >
                <p className="text-[11px] font-semibold text-slate-500">
                  예정 모임
                </p>
                <p className="mt-1 text-lg font-extrabold text-teal-800">
                  {counts.upcomingParticipationCount}건
                </p>
                <p className="mt-0.5 text-[10px] text-slate-400">
                  지난 모임 {counts.pastParticipationCount}건
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("payments")}
                className={cn(
                  "rounded-2xl border bg-white p-3.5 text-left shadow-sm transition hover:border-amber-400",
                  counts.totalUnpaidCount > 0
                    ? activeTab === "payments"
                      ? "border-amber-400 bg-amber-50/40 ring-1 ring-amber-200"
                      : "border-amber-300 bg-amber-50/30"
                    : activeTab === "payments"
                      ? "border-teal-400 ring-1 ring-teal-200"
                      : "border-slate-300/80"
                )}
              >
                <p className="text-[11px] font-semibold text-slate-500">
                  미입금 · 미납
                </p>
                <p
                  className={cn(
                    "mt-1 text-lg font-extrabold",
                    counts.totalUnpaidCount > 0
                      ? "text-amber-700"
                      : "text-emerald-700"
                  )}
                >
                  {counts.totalUnpaidCount}건
                </p>
                <p className="mt-0.5 text-[10px] font-medium text-slate-500">
                  {counts.totalUnpaidAmount > 0
                    ? formatKRW(counts.totalUnpaidAmount)
                    : "미납 내역 없음"}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("applications")}
                className={cn(
                  "rounded-2xl border bg-white p-3.5 text-left shadow-sm transition hover:border-teal-400",
                  activeTab === "applications"
                    ? "border-teal-400 ring-1 ring-teal-200"
                    : "border-slate-300/80"
                )}
              >
                <p className="text-[11px] font-semibold text-slate-500">
                  신청 대기
                </p>
                <p className="mt-1 text-lg font-extrabold text-slate-900">
                  {counts.pendingApplicationCount}건
                </p>
                <p className="mt-0.5 text-[10px] text-slate-400">
                  클럽 {counts.pendingMembershipCount} · 게스트{" "}
                  {counts.pendingGuestRequestCount}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("clubs")}
                className={cn(
                  "rounded-2xl border bg-white p-3.5 text-left shadow-sm transition hover:border-teal-400",
                  activeTab === "clubs"
                    ? "border-teal-400 ring-1 ring-teal-200"
                    : "border-slate-300/80"
                )}
              >
                <p className="text-[11px] font-semibold text-slate-500">
                  활동 클럽
                </p>
                <p className="mt-1 text-lg font-extrabold text-slate-900">
                  {counts.activeClubCount}곳
                </p>
                <p className="mt-0.5 text-[10px] text-slate-400">
                  내 프로필 · 클럽 바로가기
                </p>
              </button>
            </section>

            {/* Tab Bar */}
            <div className="grid grid-cols-4 gap-1 rounded-2xl border border-slate-300/80 bg-white p-1 shadow-sm">
              {TAB_OPTIONS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    "rounded-xl py-2 text-[11px] font-bold transition",
                    activeTab === tab.key
                      ? "bg-teal-700 text-white shadow-2xs"
                      : "text-slate-600 hover:bg-slate-50"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {feedback && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-950">
                {feedback}
              </div>
            )}
            {errorMsg && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                {errorMsg}
              </div>
            )}

            {/* Tab 1: Participating Sessions */}
            {activeTab === "sessions" && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <CalendarDays className="h-4 w-4 text-teal-700" />
                      다가오는 참여 모임 ({upcoming.length})
                    </h2>
                  </div>

                  {loading ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      불러오는 중...
                    </p>
                  ) : upcoming.length === 0 ? (
                    <div className="mt-3 rounded-xl bg-slate-50 px-3 py-5 text-center text-xs text-slate-500">
                      <p>참여 예정인 모임이 없습니다.</p>
                      <Link
                        href="/"
                        className="mt-2 inline-flex items-center gap-1 font-bold text-teal-700 hover:underline"
                      >
                        게스트 모집 · 클럽 둘러보기 →
                      </Link>
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2.5">
                      {upcoming.map((item) => (
                        <Link
                          key={item.participantId}
                          href={`/c/${item.clubSlug}/sessions/${item.sessionId}`}
                          className="block rounded-xl border border-slate-200 bg-slate-50/70 p-3 transition hover:border-teal-300 hover:bg-teal-50/30"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200">
                                {item.clubName}
                              </span>
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                {formatSessionTypeLabel(item.sessionType)}
                              </span>
                              {item.isGuest && (
                                <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                  게스트
                                </span>
                              )}
                            </div>
                            <span
                              className={cn(
                                "rounded-md px-1.5 py-0.5 text-[10px] font-bold",
                                item.participantStatus === "confirmed"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              )}
                            >
                              {item.participantStatus === "confirmed"
                                ? "참석 확정"
                                : `대기 ${item.waitlistOrder ?? "-"}번`}
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm font-bold text-slate-900">
                            {item.sessionTitle}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-600">
                            🗓 {formatSessionDate(item.startsAt)}{" "}
                            {formatTimeRange(item.startsAt, item.endsAt)}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                            <MapPin className="h-3 w-3 shrink-0 text-teal-700" />
                            <span>
                              {item.location}
                              {item.courtInfo ? ` · ${item.courtInfo}` : ""}
                            </span>
                          </p>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>

                {past.length > 0 && (
                  <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                    <h2 className="border-b border-slate-100 pb-2.5 text-sm font-bold text-slate-700">
                      지난 참여 모임 ({past.length})
                    </h2>
                    <div className="mt-3 space-y-2">
                      {past.slice(0, 15).map((item) => (
                        <Link
                          key={item.participantId}
                          href={`/c/${item.clubSlug}/sessions/${item.sessionId}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs transition hover:border-slate-300"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-teal-800">
                                {item.clubName}
                              </span>
                              {item.isGuest && (
                                <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">
                                  게스트
                                </span>
                              )}
                            </div>
                            <p className="truncate font-semibold text-slate-800">
                              {item.sessionTitle}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {formatSessionDate(item.startsAt)} · {item.location}
                            </p>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        </Link>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* Tab 2: Settlements & Dues */}
            {activeTab === "payments" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-2xl border border-slate-300/80 bg-white px-4 py-2.5 shadow-sm">
                  <span className="text-xs font-bold text-slate-700">
                    표시 범위
                  </span>
                  <div className="flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setPaymentFilter("unpaid")}
                      className={cn(
                        "rounded-lg px-3 py-1 transition",
                        paymentFilter === "unpaid"
                          ? "bg-white text-amber-800 shadow-2xs"
                          : "text-slate-500"
                      )}
                    >
                      미입금만 ({counts.totalUnpaidCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentFilter("all")}
                      className={cn(
                        "rounded-lg px-3 py-1 transition",
                        paymentFilter === "all"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-500"
                      )}
                    >
                      전체 (
                      {activity.settlementItems.length +
                        activity.membershipDues.length}
                      )
                    </button>
                  </div>
                </div>

                {/* 1/N Session Settlements */}
                <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <CreditCard className="h-4 w-4 text-teal-700" />
                      모임 1/N 정산 ({visibleSettlements.length})
                    </h2>
                  </div>

                  {visibleSettlements.length === 0 ? (
                    <p className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-slate-50 px-3 py-4 text-xs text-slate-500">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      {paymentFilter === "unpaid"
                        ? "미입금 모임 정산이 없습니다."
                        : "모임 정산 내역이 없습니다."}
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2.5">
                      {visibleSettlements.map((item) => {
                        const copyId = `s-${item.itemId}`;
                        const reqKey = `settle:${item.itemId}`;
                        return (
                          <div
                            key={item.itemId}
                            className={cn(
                              "space-y-2 rounded-xl border p-3 text-xs",
                              item.isPaid
                                ? "border-slate-200 bg-slate-50/70"
                                : "border-amber-200 bg-amber-50/40"
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200">
                                    {item.clubName}
                                  </span>
                                  {item.isGuest && (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                      게스트
                                    </span>
                                  )}
                                  <span
                                    className={cn(
                                      "rounded px-1.5 py-0.5 text-[10px] font-bold",
                                      item.isPaid
                                        ? "bg-emerald-100 text-emerald-800"
                                        : item.paymentRequested
                                          ? "bg-sky-100 text-sky-800"
                                          : "bg-amber-100 text-amber-800"
                                    )}
                                  >
                                    {item.isPaid
                                      ? "입금완료"
                                      : item.paymentRequested
                                        ? "확인요청됨"
                                        : "미입금"}
                                  </span>
                                </div>
                                <p className="mt-1 font-bold text-slate-900">
                                  {item.sessionTitle}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {formatSessionDate(item.startsAt)}
                                </p>
                              </div>
                              <p className="shrink-0 text-sm font-extrabold text-slate-900">
                                {formatKRW(item.amount)}
                              </p>
                            </div>

                            {item.bankInfo && (
                              <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-slate-700 ring-1 ring-slate-200/80">
                                <span className="truncate">🏦 {item.bankInfo}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyBank(copyId, item.bankInfo)
                                  }
                                  className="inline-flex shrink-0 items-center gap-0.5 font-bold text-teal-700 hover:underline"
                                >
                                  {copiedKey === copyId ? (
                                    <>
                                      <Check className="h-3 w-3" />
                                      복사됨
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      계좌복사
                                    </>
                                  )}
                                </button>
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <Link
                                href={`/c/${item.clubSlug}/sessions/${item.sessionId}#settlement`}
                                className="text-[11px] font-semibold text-teal-700 hover:underline"
                              >
                                정산 상세 →
                              </Link>
                              {!item.isPaid && !item.paymentRequested && (
                                <button
                                  type="button"
                                  disabled={submittingId === reqKey}
                                  onClick={() =>
                                    void handleRequestSettlementPayment(
                                      item.clubSlug,
                                      item.settlementId,
                                      item.itemId
                                    )
                                  }
                                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-amber-700 disabled:opacity-50"
                                >
                                  {submittingId === reqKey
                                    ? "요청 중..."
                                    : "입금했어요 (확인요청)"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Monthly Membership Dues */}
                <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <CreditCard className="h-4 w-4 text-teal-700" />
                      클럽 정기 회비 ({visibleDues.length})
                    </h2>
                  </div>

                  {visibleDues.length === 0 ? (
                    <p className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-slate-50 px-3 py-4 text-xs text-slate-500">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      {paymentFilter === "unpaid"
                        ? "미납 회비가 없습니다."
                        : "등록된 정기 회비 내역이 없습니다."}
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2.5">
                      {visibleDues.map((due) => {
                        const copyId = `d-${due.dueId}`;
                        const reqKey = `due:${due.dueId}`;
                        return (
                          <div
                            key={due.dueId}
                            className={cn(
                              "space-y-2 rounded-xl border p-3 text-xs",
                              due.isPaid
                                ? "border-slate-200 bg-slate-50/70"
                                : "border-amber-200 bg-amber-50/40"
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200">
                                    {due.clubName}
                                  </span>
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                    {due.periodKey}
                                  </span>
                                  <span
                                    className={cn(
                                      "rounded px-1.5 py-0.5 text-[10px] font-bold",
                                      due.isPaid
                                        ? "bg-emerald-100 text-emerald-800"
                                        : due.paymentRequested
                                          ? "bg-sky-100 text-sky-800"
                                          : "bg-amber-100 text-amber-800"
                                    )}
                                  >
                                    {due.isPaid
                                      ? "완납"
                                      : due.paymentRequested
                                        ? "확인요청됨"
                                        : "미납"}
                                  </span>
                                </div>
                                {due.note && (
                                  <p className="mt-1 text-[11px] text-slate-600">
                                    {due.note}
                                  </p>
                                )}
                              </div>
                              <p className="shrink-0 text-sm font-extrabold text-slate-900">
                                {formatKRW(due.amount)}
                              </p>
                            </div>

                            {due.bankInfo && (
                              <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-slate-700 ring-1 ring-slate-200/80">
                                <span className="truncate">🏦 {due.bankInfo}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyBank(copyId, due.bankInfo)
                                  }
                                  className="inline-flex shrink-0 items-center gap-0.5 font-bold text-teal-700 hover:underline"
                                >
                                  {copiedKey === copyId ? (
                                    <>
                                      <Check className="h-3 w-3" />
                                      복사됨
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      계좌복사
                                    </>
                                  )}
                                </button>
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <Link
                                href={`/c/${due.clubSlug}/settlements`}
                                className="text-[11px] font-semibold text-teal-700 hover:underline"
                              >
                                회비판 보기 →
                              </Link>
                              {!due.isPaid && !due.paymentRequested && (
                                <button
                                  type="button"
                                  disabled={submittingId === reqKey}
                                  onClick={() =>
                                    void handleRequestDuePayment(
                                      due.clubSlug,
                                      due.dueId
                                    )
                                  }
                                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-amber-700 disabled:opacity-50"
                                >
                                  {submittingId === reqKey
                                    ? "요청 중..."
                                    : "입금했어요 (확인요청)"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* Tab 3: Applications (Club Joins & Guest Requests) */}
            {activeTab === "applications" && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <Clock className="h-4 w-4 text-amber-600" />
                      게스트 신청 내역 ({activity.guestRequests.length})
                    </h2>
                  </div>

                  {activity.guestRequests.length === 0 ? (
                    <p className="mt-3 rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                      신청한 게스트 모임 내역이 없습니다.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {activity.guestRequests.map((req) => (
                        <Link
                          key={req.id}
                          href={`/c/${req.clubSlug}/sessions/${req.sessionId}`}
                          className="block rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs transition hover:border-teal-300"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200">
                              {req.clubName}
                            </span>
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 text-[10px] font-bold",
                                req.status === "approved"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : req.status === "rejected"
                                    ? "bg-rose-100 text-rose-700"
                                    : "bg-amber-100 text-amber-800"
                              )}
                            >
                              {req.status === "approved"
                                ? "승인됨"
                                : req.status === "rejected"
                                  ? "거절됨"
                                  : "승인 대기"}
                            </span>
                          </div>
                          <p className="mt-1.5 font-bold text-slate-900">
                            {req.sessionTitle}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {formatSessionDate(req.sessionStartsAt)}{" "}
                            {formatTimeRange(req.sessionStartsAt, req.sessionEndsAt)}
                            {req.sessionLocation ? ` · ${req.sessionLocation}` : ""}
                          </p>
                          {req.note && (
                            <p className="mt-1 text-[11px] text-slate-600">
                              메모: {req.note}
                            </p>
                          )}
                        </Link>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <Users className="h-4 w-4 text-teal-700" />
                      클럽 가입 신청 · 상태 ({activity.memberships.length})
                    </h2>
                  </div>

                  {activity.memberships.length === 0 ? (
                    <p className="mt-3 rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                      가입하거나 신청한 클럽이 없습니다.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {activity.memberships.map((m) => (
                        <Link
                          key={m.memberId}
                          href={`/c/${m.clubSlug}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs transition hover:border-teal-300"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-900">
                                {m.clubName}
                              </span>
                              {m.clubRegion && (
                                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                                  {m.clubRegion}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              신청 닉네임: <strong>{m.nickname}</strong> · NTRP{" "}
                              {formatNtrp(m.ntrp)}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 rounded px-2 py-0.5 text-[10px] font-bold",
                              m.status === "active"
                                ? "bg-emerald-100 text-emerald-800"
                                : m.status === "pending"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-200 text-slate-600"
                            )}
                          >
                            {m.status === "active"
                              ? "가입 완료"
                              : m.status === "pending"
                                ? "승인 대기"
                                : "비활성"}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* Tab 4: My Clubs & Profile */}
            {activeTab === "clubs" && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                  <h2 className="border-b border-slate-100 pb-2.5 text-sm font-bold text-slate-900">
                    가입된 클럽 ({activeClubs.length})
                  </h2>
                  {activeClubs.length === 0 ? (
                    <p className="mt-3 rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                      현재 활동 중인 클럽이 없습니다.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {activeClubs.map((m) => (
                        <Link
                          key={m.memberId}
                          href={`/c/${m.clubSlug}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-teal-200/80 bg-teal-50/40 p-3 text-xs transition hover:border-teal-400"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-slate-900">
                                {m.clubName}
                              </span>
                              <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                                {formatClubRoleLabel(m.role)}
                              </span>
                              {m.clubRegion && (
                                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                                  {m.clubRegion}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-[11px] text-slate-600">
                              활동 닉네임: <strong>{m.nickname}</strong> · NTRP{" "}
                              {formatNtrp(m.ntrp)} · ELO {m.eloRating}
                            </p>
                          </div>
                          <ArrowRight className="h-4 w-4 shrink-0 text-teal-700" />
                        </Link>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <Shield className="h-4 w-4 text-teal-700" />내 기본 테니스 프로필
                    </h2>
                    {user && (
                      <button
                        type="button"
                        onClick={openProfileModal}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                      >
                        프로필 수정
                      </button>
                    )}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[10px] text-slate-500">기본 닉네임</p>
                      <p className="mt-0.5 font-bold text-slate-900">
                        {userProfile.nickname || "-"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[10px] text-slate-500">활동 지역</p>
                      <p className="mt-0.5 font-bold text-slate-900">
                        {userProfile.region || "-"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[10px] text-slate-500">성별 · 주손</p>
                      <p className="mt-0.5 font-bold text-slate-900">
                        {formatGenderLabel(userProfile.gender)} ·{" "}
                        {userProfile.hand === "L" ? "왼손" : "오른손"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[10px] text-slate-500">NTRP · 구력</p>
                      <p className="mt-0.5 font-bold text-slate-900">
                        {userProfile.ntrp != null
                          ? `NTRP ${formatNtrp(userProfile.ntrp)}`
                          : "미입력"}{" "}
                        ·{" "}
                        {userProfile.careerMonths != null
                          ? formatCareer(userProfile.careerMonths)
                          : "-"}
                      </p>
                    </div>
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
