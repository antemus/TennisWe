"use client";

import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  MapPin,
  RefreshCw,
  Shield,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useDemo } from "@/components/providers/demo-provider";
import { KakaoPaySendButton } from "@/components/ui/kakaopay-send-button";
import { LoadMoreFooter } from "@/components/ui/load-more-footer";
import { SessionWeatherBadge } from "@/components/weather/session-weather-badge";
import {
  getNextVisibleCount,
  sliceVisibleItems,
} from "@/lib/list-pagination";
import {
  splitUpcomingAndPastCreatedSessions,
  splitUpcomingAndPastParticipations,
  summarizeMyActivityCounts,
} from "@/lib/my-activity";
import {
  requestMembershipDuePaymentDb,
  requestSettlementPaymentDb,
} from "@/lib/supabase/club-repository";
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
  resolveEffectiveCareerMonths,
} from "@/lib/utils";
import type {
  MyActivitySummary,
  SessionStatus,
  UserProfile,
} from "@/types/domain";

export type ActivityTab = "sessions" | "payments" | "applications" | "clubs";

const FULL_TAB_OPTIONS: { key: ActivityTab; label: string }[] = [
  { key: "sessions", label: "내 모임" },
  { key: "payments", label: "정산 · 회비" },
  { key: "applications", label: "신청 현황" },
  { key: "clubs", label: "내 클럽" },
];

const EMBEDDED_TAB_OPTIONS: { key: Exclude<ActivityTab, "clubs">; label: string }[] =
  [
    { key: "sessions", label: "내 모임" },
    { key: "payments", label: "정산 · 회비" },
    { key: "applications", label: "신청 현황" },
  ];

function formatCreatedSessionStatusBadge(status: SessionStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "open":
      return { label: "모집중", className: "bg-emerald-100 text-emerald-800" };
    case "closed":
      return { label: "마감", className: "bg-amber-100 text-amber-800" };
    case "completed":
      return { label: "종료", className: "bg-slate-200 text-slate-700" };
    case "canceled":
      return { label: "취소", className: "bg-rose-100 text-rose-700" };
  }
}

export interface MyActivityBoardProps {
  activity: MyActivitySummary;
  supabaseConfigured: boolean;
  loading?: boolean;
  onRefresh?: () => Promise<void> | void;
  embedded?: boolean;
  initialTab?: ActivityTab;
  showProfileCard?: boolean;
  onEditProfile?: () => void;
  userProfile?: UserProfile;
}

export function MyActivityBoard({
  activity,
  supabaseConfigured,
  loading = false,
  onRefresh,
  embedded = false,
  initialTab = "sessions",
  showProfileCard = false,
  onEditProfile,
  userProfile,
}: MyActivityBoardProps) {
  const { requestSettlementPayment, requestMembershipDuePayment } = useDemo();

  const [activeTab, setActiveTab] = useState<ActivityTab>(initialTab);
  const [sessionFilter, setSessionFilter] = useState<
    "participating" | "created" | "all"
  >("participating");
  const [paymentFilter, setPaymentFilter] = useState<"unpaid" | "all">("unpaid");
  const [showPastSessions, setShowPastSessions] = useState(false);
  const [showPastCreated, setShowPastCreated] = useState(false);
  const [upcomingVisibleCount, setUpcomingVisibleCount] = useState(10);
  const [upcomingCreatedVisibleCount, setUpcomingCreatedVisibleCount] = useState(10);
  const [pastVisibleCount, setPastVisibleCount] = useState(5);
  const [pastCreatedVisibleCount, setPastCreatedVisibleCount] = useState(5);
  const [settlementsVisibleCount, setSettlementsVisibleCount] = useState(10);
  const [duesVisibleCount, setDuesVisibleCount] = useState(10);
  const [requestStatusFilter, setRequestStatusFilter] = useState<
    "all" | "pending" | "resolved"
  >("pending");
  const [guestReqVisibleCount, setGuestReqVisibleCount] = useState(10);
  const [clubReqVisibleCount, setClubReqVisibleCount] = useState(10);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const counts = summarizeMyActivityCounts(activity);
  const { upcoming, past } = splitUpcomingAndPastParticipations(
    activity.participations
  );
  const { upcoming: upcomingCreated, past: pastCreated } =
    splitUpcomingAndPastCreatedSessions(activity.createdSessions);
  const createdSessionIds = new Set(
    activity.createdSessions.map((s) => s.sessionId)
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

  const filteredGuestRequests =
    requestStatusFilter === "pending"
      ? activity.guestRequests.filter((req) => req.status === "pending")
      : requestStatusFilter === "resolved"
        ? activity.guestRequests.filter((req) => req.status !== "pending")
        : activity.guestRequests;
  const filteredMemberships =
    requestStatusFilter === "pending"
      ? activity.memberships.filter((m) => m.status === "pending")
      : requestStatusFilter === "resolved"
        ? activity.memberships.filter((m) => m.status !== "pending")
        : activity.memberships;
  const pendingRequestsTotal =
    activity.guestRequests.filter((req) => req.status === "pending").length +
    activity.memberships.filter((m) => m.status === "pending").length;
  const allRequestsTotal =
    activity.guestRequests.length + activity.memberships.length;
  const resolvedRequestsTotal = Math.max(
    0,
    allRequestsTotal - pendingRequestsTotal
  );

  const upcomingCreatedSlice = sliceVisibleItems(
    upcomingCreated,
    upcomingCreatedVisibleCount
  );
  const pastCreatedSlice = sliceVisibleItems(
    pastCreated,
    pastCreatedVisibleCount
  );
  const upcomingSlice = sliceVisibleItems(upcoming, upcomingVisibleCount);
  const pastSlice = sliceVisibleItems(past, pastVisibleCount);
  const settlementsSlice = sliceVisibleItems(
    visibleSettlements,
    settlementsVisibleCount
  );
  const duesSlice = sliceVisibleItems(visibleDues, duesVisibleCount);
  const guestRequestsSlice = sliceVisibleItems(
    filteredGuestRequests,
    guestReqVisibleCount
  );
  const membershipsSlice = sliceVisibleItems(
    filteredMemberships,
    clubReqVisibleCount
  );

  function handleSelectSessionFilter(
    nextFilter: "participating" | "created" | "all"
  ) {
    setSessionFilter(nextFilter);
    setUpcomingVisibleCount(10);
    setUpcomingCreatedVisibleCount(10);
    setPastVisibleCount(5);
    setPastCreatedVisibleCount(5);
  }

  function handleSelectPaymentFilter(nextFilter: "unpaid" | "all") {
    setPaymentFilter(nextFilter);
    setSettlementsVisibleCount(10);
    setDuesVisibleCount(10);
  }

  function handleSelectRequestStatusFilter(
    nextFilter: "all" | "pending" | "resolved"
  ) {
    setRequestStatusFilter(nextFilter);
    setGuestReqVisibleCount(10);
    setClubReqVisibleCount(10);
  }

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
        await onRefresh?.();
      } else {
        await requestSettlementPayment(clubSlug, settlementId, itemId);
      }
      setFeedback(
        "✅ 모임 정산 입금 확인을 요청했습니다. 운영진이 확인 후 완료 처리합니다."
      );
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
        await onRefresh?.();
      } else {
        await requestMembershipDuePayment(clubSlug, dueId);
      }
      setFeedback(
        "✅ 정기 회비 입금 확인을 요청했습니다. 운영진이 확인 후 완료 처리합니다."
      );
    } catch (err) {
      setErrorMsg(
        getErrorMessage(err, "회비 확인 요청 처리 중 오류가 발생했습니다.")
      );
    } finally {
      setSubmittingId(null);
    }
  }

  const showCreatedSection =
    sessionFilter === "created" ||
    (sessionFilter === "all" && activity.createdSessions.length > 0);
  const showParticipatingSection =
    sessionFilter === "all" || sessionFilter === "participating";

  const sessionsContent = (
    <div className={cn("space-y-3", !embedded && "space-y-4")}>
      <div
        className={cn(
          "flex items-center justify-between gap-2",
          embedded
            ? "rounded-xl bg-slate-50 px-3 py-2"
            : "rounded-2xl border border-slate-300/80 bg-white px-4 py-2.5 shadow-sm"
        )}
      >
        <span className="shrink-0 text-xs font-bold text-slate-700">
          모임 구분
        </span>
        <div className="flex shrink-0 rounded-xl bg-slate-200/70 p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => handleSelectSessionFilter("participating")}
            className={cn(
              "whitespace-nowrap rounded-lg px-2.5 py-1 transition",
              sessionFilter === "participating"
                ? "bg-white text-teal-800 shadow-2xs"
                : "text-slate-500"
            )}
          >
            참여 ({upcoming.length})
          </button>
          <button
            type="button"
            onClick={() => handleSelectSessionFilter("created")}
            className={cn(
              "whitespace-nowrap rounded-lg px-2.5 py-1 transition",
              sessionFilter === "created"
                ? "bg-white text-teal-800 shadow-2xs"
                : "text-slate-500"
            )}
          >
            내가 등록 ({upcomingCreated.length})
          </button>
          <button
            type="button"
            onClick={() => handleSelectSessionFilter("all")}
            className={cn(
              "whitespace-nowrap rounded-lg px-2.5 py-1 transition",
              sessionFilter === "all"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-500"
            )}
          >
            전체
          </button>
        </div>
      </div>

      {showCreatedSection && (
        <>
          <section
            className={cn(
              embedded
                ? "space-y-2.5"
                : "rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm"
            )}
          >
            <div
              className={cn(
                "flex items-center justify-between",
                !embedded && "border-b border-slate-100 pb-2.5"
              )}
            >
              <h3
                className={cn(
                  "flex items-center gap-1.5 font-bold text-slate-900",
                  embedded ? "text-xs" : "text-sm"
                )}
              >
                <CalendarDays className="h-4 w-4 text-teal-700" />
                내가 등록한 모임 ({upcomingCreated.length})
              </h3>
            </div>

            {loading && upcomingCreated.length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-500">
                불러오는 중...
              </p>
            ) : upcomingCreated.length === 0 ? (
              <div
                className={cn(
                  "rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500",
                  !embedded && "mt-3 py-5"
                )}
              >
                <p>
                  {pastCreated.length > 0
                    ? "진행 예정인 등록 모임이 없습니다."
                    : "아직 등록한 모임이 없습니다."}
                </p>
              </div>
            ) : (
              <div className={cn("space-y-2", !embedded && "mt-3 space-y-2.5")}>
                {upcomingCreatedSlice.visibleItems.map((item) => {
                  const statusBadge = formatCreatedSessionStatusBadge(
                    item.sessionStatus
                  );
                  return (
                    <Link
                      key={`created-${item.sessionId}`}
                      href={`/c/${item.clubSlug}/sessions/${item.sessionId}`}
                      className="block rounded-xl border border-teal-200/80 bg-teal-50/30 p-3 transition hover:border-teal-400 hover:bg-teal-50/60"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200">
                            {item.clubName}
                          </span>
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {formatSessionTypeLabel(item.sessionType)}
                          </span>
                          <span className="rounded-md bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                            내가 등록
                          </span>
                          {item.guestRecruit && (
                            <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              게스트 모집
                            </span>
                          )}
                        </div>
                        <span
                          className={cn(
                            "rounded-md px-1.5 py-0.5 text-[10px] font-bold",
                            statusBadge.className
                          )}
                        >
                          {statusBadge.label}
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
                      <div className="mt-1">
                        <SessionWeatherBadge
                          compact
                          location={item.location}
                          courtInfo={item.courtInfo}
                          title={item.sessionTitle}
                          locationLat={item.locationLat}
                          locationLng={item.locationLng}
                          startsAt={item.startsAt}
                          endsAt={item.endsAt}
                          status={item.sessionStatus}
                        />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-teal-200/50 pt-1.5 text-[11px]">
                        <span className="font-semibold text-slate-700">
                          참석 확정 {item.confirmedCount}/{item.capacity}명
                          {item.waitlistedCount > 0
                            ? ` · 대기 ${item.waitlistedCount}명`
                            : ""}
                        </span>
                        {item.pendingGuestCount > 0 && (
                          <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            게스트 승인대기 {item.pendingGuestCount}건
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
                <LoadMoreFooter
                  totalCount={upcomingCreated.length}
                  visibleCount={upcomingCreatedVisibleCount}
                  initialCount={10}
                  step={10}
                  onLoadMore={() =>
                    setUpcomingCreatedVisibleCount((c) =>
                      getNextVisibleCount(c, 10, upcomingCreated.length)
                    )
                  }
                  onCollapse={() => setUpcomingCreatedVisibleCount(10)}
                />
              </div>
            )}
          </section>

          {pastCreated.length > 0 &&
            (embedded ? (
              <div className="border-t border-slate-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => setShowPastCreated((prev) => !prev)}
                  className="flex w-full items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-100"
                >
                  <span>지난 등록 모임 ({pastCreated.length})</span>
                  <span className="text-[11px] font-semibold text-teal-700">
                    {showPastCreated ? "접기" : "펼쳐보기"}
                  </span>
                </button>
                {showPastCreated && (
                  <div className="mt-2 space-y-2">
                    {pastCreatedSlice.visibleItems.map((item) => {
                      const statusBadge = formatCreatedSessionStatusBadge(
                        item.sessionStatus
                      );
                      return (
                        <Link
                          key={`past-created-${item.sessionId}`}
                          href={`/c/${item.clubSlug}/sessions/${item.sessionId}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs transition hover:border-slate-300"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-teal-800">
                                {item.clubName}
                              </span>
                              <span className="rounded bg-teal-100 px-1 py-0.5 text-[9px] font-bold text-teal-800">
                                내가 등록
                              </span>
                              <span
                                className={cn(
                                  "rounded px-1 py-0.5 text-[9px] font-bold",
                                  statusBadge.className
                                )}
                              >
                                {statusBadge.label}
                              </span>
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
                      );
                    })}
                    <LoadMoreFooter
                      totalCount={pastCreated.length}
                      visibleCount={pastCreatedVisibleCount}
                      initialCount={5}
                      step={10}
                      onLoadMore={() =>
                        setPastCreatedVisibleCount((c) =>
                          getNextVisibleCount(c, 10, pastCreated.length)
                        )
                      }
                      onCollapse={() => setPastCreatedVisibleCount(5)}
                    />
                  </div>
                )}
              </div>
            ) : (
              <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                <h2 className="border-b border-slate-100 pb-2.5 text-sm font-bold text-slate-700">
                  지난 등록 모임 ({pastCreated.length})
                </h2>
                <div className="mt-3 space-y-2">
                  {pastCreatedSlice.visibleItems.map((item) => {
                    const statusBadge = formatCreatedSessionStatusBadge(
                      item.sessionStatus
                    );
                    return (
                      <Link
                        key={`past-created-${item.sessionId}`}
                        href={`/c/${item.clubSlug}/sessions/${item.sessionId}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs transition hover:border-slate-300"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-teal-800">
                              {item.clubName}
                            </span>
                            <span className="rounded bg-teal-100 px-1 py-0.5 text-[9px] font-bold text-teal-800">
                              내가 등록
                            </span>
                            <span
                              className={cn(
                                "rounded px-1 py-0.5 text-[9px] font-bold",
                                statusBadge.className
                              )}
                            >
                              {statusBadge.label}
                            </span>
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
                    );
                  })}
                  <LoadMoreFooter
                    totalCount={pastCreated.length}
                    visibleCount={pastCreatedVisibleCount}
                    initialCount={5}
                    step={10}
                    onLoadMore={() =>
                      setPastCreatedVisibleCount((c) =>
                        getNextVisibleCount(c, 10, pastCreated.length)
                      )
                    }
                    onCollapse={() => setPastCreatedVisibleCount(5)}
                  />
                </div>
              </section>
            ))}
        </>
      )}

      {showParticipatingSection && (
        <>
          <section
            className={cn(
              embedded
                ? showCreatedSection
                  ? "space-y-2.5 border-t border-slate-100 pt-2.5"
                  : "space-y-2.5"
                : "rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm"
            )}
          >
            <div
              className={cn(
                "flex items-center justify-between",
                !embedded && "border-b border-slate-100 pb-2.5"
              )}
            >
              <h3
                className={cn(
                  "flex items-center gap-1.5 font-bold text-slate-900",
                  embedded ? "text-xs" : "text-sm"
                )}
              >
                <CalendarDays className="h-4 w-4 text-teal-700" />
                다가오는 참여 모임 ({upcoming.length})
              </h3>
            </div>

            {loading && upcoming.length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-500">
                불러오는 중...
              </p>
            ) : upcoming.length === 0 ? (
              <div
                className={cn(
                  "rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500",
                  !embedded && "mt-3 py-5"
                )}
              >
                <p>참여 예정인 모임이 없습니다.</p>
                {!embedded && (
                  <Link
                    href="/"
                    className="mt-2 inline-flex items-center gap-1 font-bold text-teal-700 hover:underline"
                  >
                    게스트 모집 · 클럽 둘러보기 →
                  </Link>
                )}
              </div>
            ) : (
              <div className={cn("space-y-2", !embedded && "mt-3 space-y-2.5")}>
                {upcomingSlice.visibleItems.map((item) => (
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
                        {createdSessionIds.has(item.sessionId) && (
                          <span className="rounded-md bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                            내가 등록
                          </span>
                        )}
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
                    <div className="mt-1">
                      <SessionWeatherBadge
                        compact
                        location={item.location}
                        courtInfo={item.courtInfo}
                        title={item.sessionTitle}
                        locationLat={item.locationLat}
                        locationLng={item.locationLng}
                        startsAt={item.startsAt}
                        endsAt={item.endsAt}
                        status={item.sessionStatus}
                      />
                    </div>
                  </Link>
                ))}
                <LoadMoreFooter
                  totalCount={upcoming.length}
                  visibleCount={upcomingVisibleCount}
                  initialCount={10}
                  step={10}
                  onLoadMore={() =>
                    setUpcomingVisibleCount((c) =>
                      getNextVisibleCount(c, 10, upcoming.length)
                    )
                  }
                  onCollapse={() => setUpcomingVisibleCount(10)}
                />
              </div>
            )}
          </section>

          {past.length > 0 &&
            (embedded ? (
              <div className="border-t border-slate-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => setShowPastSessions((prev) => !prev)}
                  className="flex w-full items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-100"
                >
                  <span>지난 참여 모임 ({past.length})</span>
                  <span className="text-[11px] font-semibold text-teal-700">
                    {showPastSessions ? "접기" : "펼쳐보기"}
                  </span>
                </button>
                {showPastSessions && (
                  <div className="mt-2 space-y-2">
                    {pastSlice.visibleItems.map((item) => (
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
                            {createdSessionIds.has(item.sessionId) && (
                              <span className="rounded bg-teal-100 px-1 py-0.5 text-[9px] font-bold text-teal-800">
                                내가 등록
                              </span>
                            )}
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
                    <LoadMoreFooter
                      totalCount={past.length}
                      visibleCount={pastVisibleCount}
                      initialCount={5}
                      step={10}
                      onLoadMore={() =>
                        setPastVisibleCount((c) =>
                          getNextVisibleCount(c, 10, past.length)
                        )
                      }
                      onCollapse={() => setPastVisibleCount(5)}
                    />
                  </div>
                )}
              </div>
            ) : (
              <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                <h2 className="border-b border-slate-100 pb-2.5 text-sm font-bold text-slate-700">
                  지난 참여 모임 ({past.length})
                </h2>
                <div className="mt-3 space-y-2">
                  {pastSlice.visibleItems.map((item) => (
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
                          {createdSessionIds.has(item.sessionId) && (
                            <span className="rounded bg-teal-100 px-1 py-0.5 text-[9px] font-bold text-teal-800">
                              내가 등록
                            </span>
                          )}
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
                  <LoadMoreFooter
                    totalCount={past.length}
                    visibleCount={pastVisibleCount}
                    initialCount={5}
                    step={10}
                    onLoadMore={() =>
                      setPastVisibleCount((c) =>
                        getNextVisibleCount(c, 10, past.length)
                      )
                    }
                    onCollapse={() => setPastVisibleCount(5)}
                  />
                </div>
              </section>
            ))}
        </>
      )}
    </div>
  );

  const paymentsContent = (
    <div className={cn("space-y-3", !embedded && "space-y-4")}>
      <div
        className={cn(
          "flex items-center justify-between",
          embedded
            ? "rounded-xl bg-slate-50 px-3 py-2"
            : "rounded-2xl border border-slate-300/80 bg-white px-4 py-2.5 shadow-sm"
        )}
      >
        <span className="text-xs font-bold text-slate-700">표시 범위</span>
        <div className="flex rounded-xl bg-slate-200/70 p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => handleSelectPaymentFilter("unpaid")}
            className={cn(
              "whitespace-nowrap rounded-lg px-2.5 py-1 transition",
              paymentFilter === "unpaid"
                ? "bg-white text-amber-800 shadow-2xs"
                : "text-slate-500"
            )}
          >
            미입금만 ({counts.totalUnpaidCount})
          </button>
          <button
            type="button"
            onClick={() => handleSelectPaymentFilter("all")}
            className={cn(
              "whitespace-nowrap rounded-lg px-2.5 py-1 transition",
              paymentFilter === "all"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-500"
            )}
          >
            전체 (
            {activity.settlementItems.length + activity.membershipDues.length})
          </button>
        </div>
      </div>

      {/* 1/N Session Settlements */}
      <section
        className={cn(
          embedded
            ? "space-y-2"
            : "rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm"
        )}
      >
        <div
          className={cn(
            "flex items-center justify-between",
            !embedded && "border-b border-slate-100 pb-2.5"
          )}
        >
          <h3
            className={cn(
              "flex items-center gap-1.5 font-bold text-slate-900",
              embedded ? "text-xs" : "text-sm"
            )}
          >
            <CreditCard className="h-4 w-4 text-teal-700" />
            모임 1/N 정산 ({visibleSettlements.length})
          </h3>
        </div>

        {visibleSettlements.length === 0 ? (
          <p
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-xl bg-slate-50 px-3 py-4 text-xs text-slate-500",
              !embedded && "mt-3"
            )}
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {paymentFilter === "unpaid"
              ? "미입금 모임 정산이 없습니다."
              : "모임 정산 내역이 없습니다."}
          </p>
        ) : (
          <div className={cn("space-y-2", !embedded && "mt-3 space-y-2.5")}>
            {settlementsSlice.visibleItems.map((item) => {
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
                        onClick={() => void handleCopyBank(copyId, item.bankInfo)}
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
                  {!item.isPaid && item.kakaopayLink && (
                    <KakaoPaySendButton
                      link={item.kakaopayLink}
                      amount={item.amount}
                      label="카카오페이 송금 (금액 자동 복사)"
                      className="w-full"
                    />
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
            <LoadMoreFooter
              totalCount={visibleSettlements.length}
              visibleCount={settlementsVisibleCount}
              initialCount={10}
              step={10}
              onLoadMore={() =>
                setSettlementsVisibleCount((c) =>
                  getNextVisibleCount(c, 10, visibleSettlements.length)
                )
              }
              onCollapse={() => setSettlementsVisibleCount(10)}
            />
          </div>
        )}
      </section>

      {/* Monthly Membership Dues */}
      <section
        className={cn(
          embedded
            ? "space-y-2 border-t border-slate-100 pt-2.5"
            : "rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm"
        )}
      >
        <div
          className={cn(
            "flex items-center justify-between",
            !embedded && "border-b border-slate-100 pb-2.5"
          )}
        >
          <h3
            className={cn(
              "flex items-center gap-1.5 font-bold text-slate-900",
              embedded ? "text-xs" : "text-sm"
            )}
          >
            <CreditCard className="h-4 w-4 text-teal-700" />
            클럽 정기 회비 ({visibleDues.length})
          </h3>
        </div>

        {visibleDues.length === 0 ? (
          <p
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-xl bg-slate-50 px-3 py-4 text-xs text-slate-500",
              !embedded && "mt-3"
            )}
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {paymentFilter === "unpaid"
              ? "미납 회비가 없습니다."
              : "등록된 정기 회비 내역이 없습니다."}
          </p>
        ) : (
          <div className={cn("space-y-2", !embedded && "mt-3 space-y-2.5")}>
            {duesSlice.visibleItems.map((due) => {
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
                        onClick={() => void handleCopyBank(copyId, due.bankInfo)}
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
                  {!due.isPaid && due.kakaopayLink && (
                    <KakaoPaySendButton
                      link={due.kakaopayLink}
                      amount={due.amount}
                      label="카카오페이 송금 (금액 자동 복사)"
                      className="w-full"
                    />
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
                          void handleRequestDuePayment(due.clubSlug, due.dueId)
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
            <LoadMoreFooter
              totalCount={visibleDues.length}
              visibleCount={duesVisibleCount}
              initialCount={10}
              step={10}
              onLoadMore={() =>
                setDuesVisibleCount((c) =>
                  getNextVisibleCount(c, 10, visibleDues.length)
                )
              }
              onCollapse={() => setDuesVisibleCount(10)}
            />
          </div>
        )}
      </section>
    </div>
  );

  const applicationsContent = (
    <div className={cn("space-y-3", !embedded && "space-y-4")}>
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2",
          embedded
            ? "rounded-xl bg-slate-50 px-3 py-2"
            : "rounded-2xl border border-slate-300/80 bg-white px-4 py-2.5 shadow-sm"
        )}
      >
        <span className="shrink-0 text-xs font-bold text-slate-700">
          신청 상태
        </span>
        <div className="flex shrink-0 rounded-xl bg-slate-200/70 p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => handleSelectRequestStatusFilter("pending")}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 transition",
              requestStatusFilter === "pending"
                ? "bg-white text-amber-800 shadow-2xs"
                : "text-slate-500"
            )}
          >
            대기중 ({pendingRequestsTotal})
          </button>
          <button
            type="button"
            onClick={() => handleSelectRequestStatusFilter("resolved")}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 transition",
              requestStatusFilter === "resolved"
                ? "bg-white text-teal-800 shadow-2xs"
                : "text-slate-500"
            )}
          >
            처리완료 ({resolvedRequestsTotal})
          </button>
          <button
            type="button"
            onClick={() => handleSelectRequestStatusFilter("all")}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 transition",
              requestStatusFilter === "all"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-500"
            )}
          >
            전체 ({allRequestsTotal})
          </button>
        </div>
      </div>

      <section
        className={cn(
          embedded
            ? "space-y-2"
            : "rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm"
        )}
      >
        <div
          className={cn(
            "flex items-center justify-between",
            !embedded && "border-b border-slate-100 pb-2.5"
          )}
        >
          <h3
            className={cn(
              "flex items-center gap-1.5 font-bold text-slate-900",
              embedded ? "text-xs" : "text-sm"
            )}
          >
            <Clock className="h-4 w-4 text-amber-600" />
            게스트 신청 내역 ({filteredGuestRequests.length})
          </h3>
        </div>

        {filteredGuestRequests.length === 0 ? (
          <p
            className={cn(
              "rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500",
              !embedded && "mt-3"
            )}
          >
            {requestStatusFilter === "pending"
              ? "승인 대기 중인 게스트 신청이 없습니다."
              : requestStatusFilter === "resolved"
                ? "처리 완료된 게스트 신청 내역이 없습니다."
                : "신청한 게스트 모임 내역이 없습니다."}
          </p>
        ) : (
          <div className={cn("space-y-2", !embedded && "mt-3")}>
            {guestRequestsSlice.visibleItems.map((req) => (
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
            <LoadMoreFooter
              totalCount={filteredGuestRequests.length}
              visibleCount={guestReqVisibleCount}
              initialCount={10}
              step={10}
              onLoadMore={() =>
                setGuestReqVisibleCount((c) =>
                  getNextVisibleCount(c, 10, filteredGuestRequests.length)
                )
              }
              onCollapse={() => setGuestReqVisibleCount(10)}
            />
          </div>
        )}
      </section>

      <section
        className={cn(
          embedded
            ? "space-y-2 border-t border-slate-100 pt-2.5"
            : "rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm"
        )}
      >
        <div
          className={cn(
            "flex items-center justify-between",
            !embedded && "border-b border-slate-100 pb-2.5"
          )}
        >
          <h3
            className={cn(
              "flex items-center gap-1.5 font-bold text-slate-900",
              embedded ? "text-xs" : "text-sm"
            )}
          >
            <Users className="h-4 w-4 text-teal-700" />
            클럽 가입 신청 · 상태 ({filteredMemberships.length})
          </h3>
        </div>

        {filteredMemberships.length === 0 ? (
          <p
            className={cn(
              "rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500",
              !embedded && "mt-3"
            )}
          >
            {requestStatusFilter === "pending"
              ? "승인 대기 중인 클럽 가입 신청이 없습니다."
              : requestStatusFilter === "resolved"
                ? "처리 완료된 클럽 가입 내역이 없습니다."
                : "가입하거나 신청한 클럽이 없습니다."}
          </p>
        ) : (
          <div className={cn("space-y-2", !embedded && "mt-3")}>
            {membershipsSlice.visibleItems.map((m) => (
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
            <LoadMoreFooter
              totalCount={filteredMemberships.length}
              visibleCount={clubReqVisibleCount}
              initialCount={10}
              step={10}
              onLoadMore={() =>
                setClubReqVisibleCount((c) =>
                  getNextVisibleCount(c, 10, filteredMemberships.length)
                )
              }
              onCollapse={() => setClubReqVisibleCount(10)}
            />
          </div>
        )}
      </section>
    </div>
  );

  const feedbackBanners = (
    <>
      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-950">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {errorMsg}
        </div>
      )}
    </>
  );

  if (embedded) {
    const resolvedEmbeddedTab: Exclude<ActivityTab, "clubs"> =
      activeTab === "clubs" ? "sessions" : activeTab;

    return (
      <section className="space-y-3 rounded-2xl border border-teal-300/80 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-teal-900">
            <span className="h-2 w-2 rounded-full bg-teal-600" />
            내 활동 모아보기
          </h2>
          {onRefresh && (
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              aria-label="내 활동 새로고침"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw
                className={cn("h-3 w-3", loading && "animate-spin")}
              />
              <span>새로고침</span>
            </button>
          )}
        </div>

        {/* Inline 3-Tab Bar */}
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
          {EMBEDDED_TAB_OPTIONS.map((tab) => {
            const countValue =
              tab.key === "sessions"
                ? counts.upcomingMySessionCount
                : tab.key === "payments"
                  ? counts.totalUnpaidCount
                  : counts.pendingApplicationCount;
            const isSelected = resolvedEmbeddedTab === tab.key;
            const highlightUnpaid =
              tab.key === "payments" && counts.totalUnpaidCount > 0;

            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  "flex items-center justify-center gap-1 rounded-lg px-1.5 py-2 text-[11px] font-bold transition",
                  isSelected
                    ? "bg-teal-700 text-white shadow-2xs"
                    : "text-slate-600 hover:bg-white/70"
                )}
              >
                <span className="truncate">{tab.label}</span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-1.5 py-0.2 text-[10px] font-extrabold",
                    isSelected
                      ? "bg-white/20 text-white"
                      : highlightUnpaid
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-200/80 text-slate-700"
                  )}
                >
                  {countValue}
                </span>
              </button>
            );
          })}
        </div>

        {feedbackBanners}

        {resolvedEmbeddedTab === "sessions" && sessionsContent}
        {resolvedEmbeddedTab === "payments" && paymentsContent}
        {resolvedEmbeddedTab === "applications" && applicationsContent}
      </section>
    );
  }

  return (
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
          <p className="text-[11px] font-semibold text-slate-500">예정 모임</p>
          <p className="mt-1 text-lg font-extrabold text-teal-800">
            {counts.upcomingMySessionCount}건
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">
            참여 {counts.upcomingParticipationCount} · 등록{" "}
            {counts.upcomingCreatedSessionCount}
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
          <p className="text-[11px] font-semibold text-slate-500">신청 대기</p>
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
          <p className="text-[11px] font-semibold text-slate-500">활동 클럽</p>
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
        {FULL_TAB_OPTIONS.map((tab) => (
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

      {feedbackBanners}

      {activeTab === "sessions" && sessionsContent}
      {activeTab === "payments" && paymentsContent}
      {activeTab === "applications" && applicationsContent}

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

          {showProfileCard && userProfile && (
            <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Shield className="h-4 w-4 text-teal-700" />내 기본 테니스 프로필
                </h2>
                {onEditProfile && (
                  <button
                    type="button"
                    onClick={onEditProfile}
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
                    {userProfile.careerStartYm || userProfile.careerMonths != null
                      ? formatCareer(
                          resolveEffectiveCareerMonths(
                            userProfile.careerMonths,
                            userProfile.careerStartYm
                          )
                        )
                      : "-"}
                  </p>
                </div>
                <div className="col-span-2 rounded-xl bg-slate-50 p-2.5">
                  <p className="text-[10px] text-slate-500">
                    내 입금 계좌 (번개·친선전 기본값)
                  </p>
                  <p className="mt-0.5 font-bold text-slate-900">
                    {userProfile.bankInfo?.trim() || "미등록"}
                  </p>
                </div>
                <div className="col-span-2 rounded-xl bg-slate-50 p-2.5">
                  <p className="text-[10px] text-slate-500">
                    내 카카오페이 송금 링크
                  </p>
                  <p className="mt-0.5 break-all font-bold text-slate-900">
                    {userProfile.kakaopayLink?.trim() || "미등록"}
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
