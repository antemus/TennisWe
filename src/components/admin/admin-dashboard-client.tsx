"use client";

import Link from "next/link";
import {
  Activity,
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ExternalLink,
  Lock,
  Monitor,
  Radio,
  RefreshCw,
  Search,
  Smartphone,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  LIVE_PRESENCE_CHANNEL,
  filterAndSortAdminClubs,
  isClubActiveWithin30Days,
  isLivePresenceEnabled,
  summarizeLivePresence,
  type AdminClubFilter,
  type AdminClubSort,
  type LivePresenceSummary,
  type PlatformAdminDashboard,
} from "@/lib/admin-monitoring";
import { fetchPlatformAdminDashboardClient } from "@/lib/supabase/admin-repository";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  cn,
  formatKRW,
  formatSessionDate,
  formatSessionTypeLabel,
  getErrorMessage,
} from "@/lib/utils";

interface AdminDashboardClientProps {
  initialData: PlatformAdminDashboard;
}

type TrendMetric = "newUsers" | "newSessions" | "scoredMatches";

const EMPTY_PRESENCE: LivePresenceSummary = {
  totalUsers: 0,
  totalConnections: 0,
  authenticatedUsers: 0,
  anonymousUsers: 0,
  mobileUsers: 0,
  desktopUsers: 0,
  topPaths: [],
};

const TREND_TABS: { key: TrendMetric; label: string; unit: string }[] = [
  { key: "newUsers", label: "신규 가입", unit: "명" },
  { key: "newSessions", label: "모임 개설", unit: "건" },
  { key: "scoredMatches", label: "기록 경기", unit: "경기" },
];

const CLUB_FILTER_OPTIONS: { key: AdminClubFilter; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "active_30d", label: "30일 활성" },
  { key: "dormant", label: "휴면" },
  { key: "private", label: "비공개" },
];

function formatDateTimeKst(iso: string | null): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatShortDay(dateKey: string): string {
  const parts = dateKey.split("-");
  if (parts.length !== 3) return dateKey;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

export function AdminDashboardClient({ initialData }: AdminDashboardClientProps) {
  const [data, setData] = useState<PlatformAdminDashboard>(initialData);
  const [days, setDays] = useState<14 | 30>(
    initialData.days >= 30 ? 30 : 14
  );
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [trendMetric, setTrendMetric] = useState<TrendMetric>("newSessions");
  const [clubQuery, setClubQuery] = useState("");
  const [clubFilter, setClubFilter] = useState<AdminClubFilter>("all");
  const [clubSort, setClubSort] = useState<AdminClubSort>("recent");

  const presenceEnabled = isSupabaseConfigured() && isLivePresenceEnabled();
  const [presenceStatus, setPresenceStatus] = useState<
    "connecting" | "live" | "disabled" | "error"
  >(presenceEnabled ? "connecting" : "disabled");
  const [presence, setPresence] = useState<LivePresenceSummary>(EMPTY_PRESENCE);

  useEffect(() => {
    if (!presenceEnabled) {
      setPresenceStatus("disabled");
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setPresenceStatus("disabled");
      return;
    }

    setPresenceStatus("connecting");
    const channel = supabase.channel(LIVE_PRESENCE_CHANNEL, {
      config: {
        presence: { key: "admin-observer" },
      },
    });

    const syncState = () => {
      const state = channel.presenceState() as Record<string, unknown[]>;
      setPresence(summarizeLivePresence(state));
    };

    channel
      .on("presence", { event: "sync" }, syncState)
      .on("presence", { event: "join" }, syncState)
      .on("presence", { event: "leave" }, syncState)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setPresenceStatus("live");
          syncState();
        } else if (status === "CHANNEL_ERROR" || status === "CLOSED") {
          setPresenceStatus("error");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [presenceEnabled]);

  async function handleRefresh(nextDays = days) {
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const updated = await fetchPlatformAdminDashboardClient(nextDays);
      setData(updated);
      setDays(nextDays >= 30 ? 30 : 14);
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "데이터를 새로고침하지 못했습니다."));
    } finally {
      setRefreshing(false);
    }
  }

  const filteredClubs = useMemo(
    () =>
      filterAndSortAdminClubs(data.clubHealth, {
        query: clubQuery,
        filter: clubFilter,
        sort: clubSort,
      }),
    [clubFilter, clubQuery, clubSort, data.clubHealth]
  );

  const matchScoreRate =
    data.matches.total > 0
      ? Math.round((data.matches.scored / data.matches.total) * 100)
      : 0;
  const guestReviewedCount = data.guests.approved + data.guests.rejected;
  const guestApprovalRate =
    guestReviewedCount > 0
      ? Math.round((data.guests.approved / guestReviewedCount) * 100)
      : 0;

  const activeTrendTab =
    TREND_TABS.find((t) => t.key === trendMetric) ?? TREND_TABS[0];
  const trendValues = data.dailyTrend.map((point) => point[trendMetric]);
  const trendTotal = trendValues.reduce((sum, v) => sum + v, 0);
  const trendMax = Math.max(1, ...trendValues);
  const peakPoint = data.dailyTrend.reduce(
    (best, cur) => (cur[trendMetric] > (best?.[trendMetric] ?? -1) ? cur : best),
    data.dailyTrend[0] ?? null
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-5">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="space-y-1">
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-teal-700"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              홈으로 돌아가기
            </Link>
            <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
              <Activity className="h-5 w-5 text-teal-700" />
              TennisWe 운영 모니터링
            </h1>
            <p className="text-[11px] text-slate-500">
              마지막 갱신: {formatDateTimeKst(data.generatedAt)} KST · 읽기 전용 집계
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5">
              {([14, 30] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  disabled={refreshing}
                  onClick={() => void handleRefresh(option)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                    days === option
                      ? "bg-white text-teal-800 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  {option}일
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRefresh(days)}
              className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
              새로고침
            </button>
            <a
              href="https://vercel.com/dashboard"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Vercel Analytics
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </header>

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            {errorMsg}
          </div>
        )}

        {/* Real-time Online Presence (Supabase Realtime Presence · Zero DB writes) */}
        <section className="rounded-2xl border border-teal-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-teal-700" />
              <h2 className="text-sm font-bold text-slate-900">
                실시간 접속자 현황
              </h2>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-bold",
                  presenceStatus === "live"
                    ? "bg-emerald-100 text-emerald-800"
                    : presenceStatus === "connecting"
                      ? "bg-amber-100 text-amber-800"
                      : presenceStatus === "disabled"
                        ? "bg-slate-100 text-slate-600"
                        : "bg-rose-100 text-rose-700"
                )}
              >
                {presenceStatus === "live"
                  ? "LIVE"
                  : presenceStatus === "connecting"
                    ? "연결 중"
                    : presenceStatus === "disabled"
                      ? "비활성"
                      : "연결 오류"}
              </span>
            </div>
            <span className="text-[10px] font-medium text-slate-500">
              Realtime Presence 메모리 기반 · DB 쓰기 0 (관리자 페이지 제외)
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl bg-teal-50/70 p-3">
              <p className="text-[11px] font-semibold text-teal-800">현재 접속자</p>
              <p className="mt-1 text-2xl font-extrabold text-teal-950">
                {presence.totalUsers}
                <span className="ml-0.5 text-xs font-semibold">명</span>
              </p>
              <p className="mt-0.5 text-[10px] text-teal-800/80">
                활성 탭 {presence.totalConnections}개
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold text-slate-600">로그인 회원</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900">
                {presence.authenticatedUsers}
                <span className="ml-0.5 text-xs font-semibold">명</span>
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                비로그인 {presence.anonymousUsers}명
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                <Smartphone className="h-3.5 w-3.5" />
                모바일
              </p>
              <p className="mt-1 text-xl font-extrabold text-slate-900">
                {presence.mobileUsers}
                <span className="ml-0.5 text-xs font-semibold">명</span>
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                <Monitor className="h-3.5 w-3.5" />
                데스크톱
              </p>
              <p className="mt-1 text-xl font-extrabold text-slate-900">
                {presence.desktopUsers}
                <span className="ml-0.5 text-xs font-semibold">명</span>
              </p>
            </div>
          </div>

          {presence.topPaths.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {presence.topPaths.map((item) => (
                <span
                  key={item.path}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                >
                  <span>{item.label}</span>
                  <span className="rounded-full bg-teal-700 px-1.5 py-0.2 text-[10px] font-bold text-white">
                    {item.count}
                  </span>
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-2.5 text-[11px] text-slate-500">
              {presenceStatus === "disabled"
                ? "환경변수 NEXT_PUBLIC_ENABLE_LIVE_PRESENCE=false 로 비활성화되어 있습니다."
                : "현재 활성 상태인 다른 접속자가 없습니다."}
            </p>
          )}
        </section>

        {/* Users Signup & Login Activity */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Users className="h-4 w-4 text-teal-700" />
              가입 · 로그인 활성 현황
            </h2>
            <span className="text-[11px] font-semibold text-slate-500">
              전체 가입자 {data.users.total.toLocaleString("ko-KR")}명
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
              <p className="text-[11px] font-bold text-slate-700">
                최근 로그인 사용자 (KST 기준)
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/80">
                  <p className="text-[10px] text-slate-500">오늘</p>
                  <p className="mt-0.5 text-base font-extrabold text-teal-800">
                    {data.users.activeLoginToday}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/80">
                  <p className="text-[10px] text-slate-500">최근 7일</p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-900">
                    {data.users.activeLogin7d}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/80">
                  <p className="text-[10px] text-slate-500">최근 30일</p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-900">
                    {data.users.activeLogin30d}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
              <p className="text-[11px] font-bold text-slate-700">
                신규 가입자 (KST 기준)
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/80">
                  <p className="text-[10px] text-slate-500">오늘</p>
                  <p className="mt-0.5 text-base font-extrabold text-emerald-700">
                    {data.users.newToday}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/80">
                  <p className="text-[10px] text-slate-500">최근 7일</p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-900">
                    {data.users.new7d}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/80">
                  <p className="text-[10px] text-slate-500">최근 30일</p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-900">
                    {data.users.new30d}
                  </p>
                </div>
              </div>
            </div>
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            ※ 순 방문자(UV) · 페이지뷰(PV) · 체류 성능(LCP/CLS)은 상단 Vercel Analytics
            대시보드에서 확인하세요.
          </p>
        </section>

        {/* Core Domain KPIs */}
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Users className="h-3.5 w-3.5 text-teal-700" />
              클럽
            </p>
            <p className="mt-1.5 text-xl font-extrabold text-slate-900">
              {data.clubs.total}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
              활성 {data.clubs.active30d} · 휴면 {data.clubs.dormantCount}
              <br />
              공개 {data.clubs.publicCount} · 비공개 {data.clubs.privateCount}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
              모임
            </p>
            <p className="mt-1.5 text-xl font-extrabold text-slate-900">
              {data.sessions.total}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
              진행/예정 {data.sessions.upcomingActive} · 완료{" "}
              {data.sessions.completed}
              <br />
              평균 확정 {data.sessions.avgConfirmedPerSession}명
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Trophy className="h-3.5 w-3.5 text-amber-500" />
              경기 기록
            </p>
            <p className="mt-1.5 text-xl font-extrabold text-slate-900">
              {data.matches.scored}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
              전체 {data.matches.total}경기 ({matchScoreRate}%)
              <br />
              최근 7일 {data.matches.scored7d}경기
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <UserPlus className="h-3.5 w-3.5 text-sky-600" />
              게스트 신청
            </p>
            <p className="mt-1.5 text-xl font-extrabold text-slate-900">
              {data.guests.total}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
              승인율 {guestApprovalRate}% · 대기 {data.guests.pending}건
              <br />
              최근 30일 {data.guests.created30d}건
            </p>
          </div>

          <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:col-span-1">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Wallet className="h-3.5 w-3.5 text-emerald-600" />
              정산
            </p>
            <p className="mt-1.5 text-xl font-extrabold text-slate-900">
              {data.settlements.total}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
              완료 {data.settlements.settled} · 진행 {data.settlements.open}
              <br />
              누적 {formatKRW(data.settlements.totalAmount)}
            </p>
          </div>
        </section>

        {/* Daily Trend Bar Chart */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <BarChart3 className="h-4 w-4 text-teal-700" />
              일별 추이 (최근 {data.days}일)
            </h2>
            <div className="flex gap-1">
              {TREND_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTrendMetric(tab.key)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11px] font-bold transition",
                    trendMetric === tab.key
                      ? "bg-teal-700 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
            <span>
              기간 합계:{" "}
              <strong className="text-slate-900">
                {trendTotal}
                {activeTrendTab.unit}
              </strong>
            </span>
            {peakPoint && (
              <span>
                최고일:{" "}
                <strong className="text-teal-800">
                  {formatShortDay(peakPoint.date)} ({peakPoint[trendMetric]}
                  {activeTrendTab.unit})
                </strong>
              </span>
            )}
          </div>

          <div className="mt-3 overflow-x-auto pb-1">
            <div
              className={cn(
                "grid h-36 items-end gap-1",
                data.dailyTrend.length > 20 ? "min-w-[600px]" : "min-w-full"
              )}
              style={{
                gridTemplateColumns: `repeat(${Math.max(1, data.dailyTrend.length)}, minmax(0, 1fr))`,
              }}
            >
              {data.dailyTrend.map((point, idx) => {
                const value = point[trendMetric];
                const heightPct =
                  value === 0 ? 4 : Math.max(10, Math.round((value / trendMax) * 100));
                const showLabel =
                  data.dailyTrend.length <= 14 ||
                  idx % 3 === 0 ||
                  idx === data.dailyTrend.length - 1;
                return (
                  <div
                    key={point.date}
                    title={`${point.date}: ${value}${activeTrendTab.unit}`}
                    className="flex h-full flex-col items-center justify-end gap-1"
                  >
                    <span className="text-[9px] font-bold text-slate-500">
                      {value > 0 ? value : ""}
                    </span>
                    <div
                      className={cn(
                        "w-full max-w-[26px] rounded-t-md transition-all",
                        value > 0 ? "bg-teal-600 hover:bg-teal-700" : "bg-slate-200"
                      )}
                      style={{ height: `${heightPct}%` }}
                    />
                    <span className="h-3 text-[9px] text-slate-400">
                      {showLabel ? formatShortDay(point.date) : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Club Health Table */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <UserCheck className="h-4 w-4 text-teal-700" />
              클럽별 활성도 ({filteredClubs.length}/{data.clubHealth.length})
            </h2>
            <select
              aria-label="클럽 정렬 기준"
              value={clubSort}
              onChange={(e) => setClubSort(e.target.value as AdminClubSort)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 outline-none focus:border-teal-600"
            >
              <option value="recent">최근 활동순</option>
              <option value="members">회원 많은순</option>
              <option value="sessions">모임 많은순</option>
              <option value="matches">경기 많은순</option>
            </select>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                aria-label="클럽 검색"
                type="text"
                value={clubQuery}
                onChange={(e) => setClubQuery(e.target.value)}
                placeholder="클럽명 · 지역 · 방장 닉네임 검색"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs outline-none focus:border-teal-600 focus:bg-white"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {CLUB_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setClubFilter(opt.key)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11px] font-semibold transition",
                    clubFilter === opt.key
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredClubs.length === 0 ? (
            <p className="mt-4 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
              조건에 맞는 클럽이 없습니다.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                    <th className="py-2 pr-3 font-semibold">클럽</th>
                    <th className="px-2 py-2 text-right font-semibold">회원</th>
                    <th className="px-2 py-2 text-right font-semibold">모임</th>
                    <th className="px-2 py-2 text-right font-semibold">경기</th>
                    <th className="px-2 py-2 text-right font-semibold">최근 모임</th>
                    <th className="py-2 pl-2 text-right font-semibold">상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredClubs.map((club) => {
                    const isActive = isClubActiveWithin30Days(club);
                    return (
                      <tr key={club.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-1.5">
                            <Link
                              href={`/c/${club.slug}`}
                              className="font-bold text-slate-900 hover:text-teal-700 hover:underline"
                            >
                              {club.name}
                            </Link>
                            {!club.isPublic && (
                              <Lock className="h-3 w-3 shrink-0 text-slate-400" />
                            )}
                          </div>
                          <p className="mt-0.5 text-[10px] text-slate-500">
                            {club.region || "지역 미지정"}
                            {club.ownerNickname ? ` · 방장 ${club.ownerNickname}` : ""}
                          </p>
                        </td>
                        <td className="px-2 py-2.5 text-right font-semibold text-slate-800">
                          {club.activeMemberCount}명
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-700">
                          {club.totalSessionCount}
                          {club.upcomingSessionCount > 0 && (
                            <span className="ml-1 text-[10px] font-bold text-teal-700">
                              (예정 {club.upcomingSessionCount})
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-700">
                          {club.scoredMatchCount}
                        </td>
                        <td className="px-2 py-2.5 text-right text-[11px] text-slate-500">
                          {club.lastSessionAt
                            ? formatSessionDate(club.lastSessionAt)
                            : "-"}
                        </td>
                        <td className="py-2.5 pl-2 text-right">
                          <span
                            className={cn(
                              "inline-block rounded-full px-2 py-0.5 text-[10px] font-bold",
                              isActive
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                            )}
                          >
                            {isActive ? "활성" : "휴면"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Sessions */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <h2 className="border-b border-slate-100 pb-2.5 text-sm font-bold text-slate-900">
            최근 개설 모임 (최신 10건)
          </h2>
          {data.recentSessions.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">등록된 모임이 없습니다.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100">
              {data.recentSessions.map((sess) => {
                const statusBadge =
                  sess.status === "completed"
                    ? { label: "종료", cls: "bg-slate-100 text-slate-600" }
                    : sess.status === "closed"
                      ? { label: "마감", cls: "bg-amber-100 text-amber-800" }
                      : sess.status === "canceled"
                        ? { label: "취소", cls: "bg-rose-100 text-rose-700" }
                        : { label: "모집중", cls: "bg-emerald-100 text-emerald-800" };
                return (
                  <li
                    key={sess.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-teal-50 px-1.5 py-0.2 text-[10px] font-bold text-teal-800">
                          {formatSessionTypeLabel(sess.type)}
                        </span>
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.2 text-[10px] font-bold",
                            statusBadge.cls
                          )}
                        >
                          {statusBadge.label}
                        </span>
                        <Link
                          href={`/c/${sess.clubSlug}/sessions/${sess.id}`}
                          className="truncate font-bold text-slate-900 hover:text-teal-700 hover:underline"
                        >
                          {sess.title}
                        </Link>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {sess.clubName} · {formatSessionDate(sess.startsAt)} · 개설{" "}
                        {formatDateTimeKst(sess.createdAt)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700">
                      확정 {sess.confirmedCount}/{sess.capacity}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
