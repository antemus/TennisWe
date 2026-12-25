"use client";

import Link from "next/link";
import {
  Activity,
  BarChart3,
  CalendarDays,
  CalendarSearch,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  ExternalLink,
  Link2,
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
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ADMIN_USER_FILTER_OPTIONS,
  LIVE_PRESENCE_CHANNEL,
  filterAndSortAdminClubs,
  isClubActiveWithin30Days,
  isLivePresenceEnabled,
  summarizeLivePresence,
  type AdminClubFilter,
  type AdminClubSort,
  type AdminUserFilter,
  type AdminUsersPageResult,
  type LivePresenceSummary,
  type PlatformAdminDashboard,
} from "@/lib/admin-monitoring";
import {
  COURT_SHARE_EXPIRY_OPTIONS,
  buildCourtShareUrl,
  getCourtShareLinkStatus,
  type CourtShareLinkRow,
} from "@/lib/courts/share-links";
import {
  createCourtShareLinkClient,
  fetchCourtShareLinksClient,
  fetchPlatformAdminDashboardClient,
  fetchPlatformAdminUsersClient,
  revokeCourtShareLinkClient,
  setCourtAvailabilityAccessClient,
} from "@/lib/supabase/admin-repository";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  cn,
  formatKRW,
  formatNtrp,
  formatSessionDate,
  formatSessionTypeLabel,
  getErrorMessage,
} from "@/lib/utils";

interface AdminDashboardClientProps {
  initialData: PlatformAdminDashboard;
  initialUsers?: AdminUsersPageResult | null;
}

const USERS_PAGE_SIZE = 30;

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

export function AdminDashboardClient({
  initialData,
  initialUsers = null,
}: AdminDashboardClientProps) {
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

  const [userFilter, setUserFilter] = useState<AdminUserFilter>("all");
  const [userQueryInput, setUserQueryInput] = useState("");
  const [appliedUserQuery, setAppliedUserQuery] = useState("");
  const [usersPage, setUsersPage] = useState<AdminUsersPageResult | null>(
    initialUsers
  );
  const [usersLoading, setUsersLoading] = useState<boolean>(!initialUsers);
  const [usersLoadingMore, setUsersLoadingMore] = useState<boolean>(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [updatingCourtUserIds, setUpdatingCourtUserIds] = useState<
    Record<string, boolean>
  >({});
  const [courtToggleError, setCourtToggleError] = useState<string | null>(null);
  const [shareLinks, setShareLinks] = useState<CourtShareLinkRow[]>([]);
  const [shareLinksExpanded, setShareLinksExpanded] = useState<boolean>(false);
  const [shareLinksLoading, setShareLinksLoading] = useState<boolean>(true);
  const [shareLinksError, setShareLinksError] = useState<string | null>(null);
  const [shareLabelInput, setShareLabelInput] = useState<string>("");
  const [shareExpiryHours, setShareExpiryHours] = useState<number>(24);
  const [creatingShareLink, setCreatingShareLink] = useState<boolean>(false);
  const [createdShareUrl, setCreatedShareUrl] = useState<{
    url: string;
    expiresAt: string;
  } | null>(null);
  const [copiedShareUrl, setCopiedShareUrl] = useState<boolean>(false);
  const [copiedShareLinkId, setCopiedShareLinkId] = useState<number | null>(
    null
  );
  const [revokingShareIds, setRevokingShareIds] = useState<
    Record<number, boolean>
  >({});
  const usersSectionRef = useRef<HTMLElement | null>(null);
  const usersRequestSeqRef = useRef(0);
  const skipNextSearchEffectRef = useRef(true);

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

  const loadUsers = useCallback(
    async (options: {
      filter: AdminUserFilter;
      query: string;
      offset: number;
      append: boolean;
    }) => {
      const requestId = ++usersRequestSeqRef.current;
      if (options.append) {
        setUsersLoadingMore(true);
      } else {
        setUsersLoading(true);
      }
      setUsersError(null);

      try {
        const result = await fetchPlatformAdminUsersClient({
          filter: options.filter,
          query: options.query,
          limit: USERS_PAGE_SIZE,
          offset: options.offset,
        });
        if (requestId !== usersRequestSeqRef.current) return;
        setUsersPage((prev) =>
          options.append && prev
            ? { ...result, items: [...prev.items, ...result.items] }
            : result
        );
      } catch (err) {
        if (requestId !== usersRequestSeqRef.current) return;
        setUsersError(
          getErrorMessage(err, "가입 회원 목록을 불러오지 못했습니다.")
        );
      } finally {
        if (requestId === usersRequestSeqRef.current) {
          setUsersLoading(false);
          setUsersLoadingMore(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (initialUsers) return;
    void loadUsers({ filter: "all", query: "", offset: 0, append: false });
  }, [initialUsers, loadUsers]);

  useEffect(() => {
    if (skipNextSearchEffectRef.current) {
      skipNextSearchEffectRef.current = false;
      return;
    }
    const trimmed = userQueryInput.trim();
    if (trimmed === appliedUserQuery) return;
    const timerId = window.setTimeout(() => {
      setAppliedUserQuery(trimmed);
      void loadUsers({
        filter: userFilter,
        query: trimmed,
        offset: 0,
        append: false,
      });
    }, 300);
    return () => window.clearTimeout(timerId);
  }, [appliedUserQuery, loadUsers, userFilter, userQueryInput]);

  const loadShareLinks = useCallback(async () => {
    setShareLinksLoading(true);
    setShareLinksError(null);
    try {
      const items = await fetchCourtShareLinksClient(50);
      setShareLinks(items);
    } catch (err) {
      setShareLinksError(
        getErrorMessage(err, "임시 공유 링크 목록을 불러오지 못했습니다.")
      );
    } finally {
      setShareLinksLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadShareLinks();
  }, [loadShareLinks]);

  async function handleRefresh(nextDays = days) {
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const updated = await fetchPlatformAdminDashboardClient(nextDays);
      setData(updated);
      setDays(nextDays >= 30 ? 30 : 14);
      await Promise.all([
        loadUsers({
          filter: userFilter,
          query: appliedUserQuery,
          offset: 0,
          append: false,
        }),
        loadShareLinks(),
      ]);
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "데이터를 새로고침하지 못했습니다."));
    } finally {
      setRefreshing(false);
    }
  }

  function handleSelectUserFilter(nextFilter: AdminUserFilter, scrollToList = false) {
    skipNextSearchEffectRef.current = true;
    const nextQuery = scrollToList ? "" : userQueryInput.trim();
    setUserFilter(nextFilter);
    if (scrollToList) {
      setUserQueryInput("");
    }
    setAppliedUserQuery(nextQuery);
    void loadUsers({
      filter: nextFilter,
      query: nextQuery,
      offset: 0,
      append: false,
    });
    if (scrollToList && usersSectionRef.current) {
      usersSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function handleClearUserQuery() {
    skipNextSearchEffectRef.current = true;
    setUserQueryInput("");
    setAppliedUserQuery("");
    void loadUsers({
      filter: userFilter,
      query: "",
      offset: 0,
      append: false,
    });
  }

  async function handleToggleCourtAccess(
    targetUserId: string,
    nextEnabled: boolean
  ) {
    setCourtToggleError(null);
    setUpdatingCourtUserIds((prev) => ({ ...prev, [targetUserId]: true }));
    try {
      const updated = await setCourtAvailabilityAccessClient(
        targetUserId,
        nextEnabled
      );
      setUsersPage((prev) => {
        if (!prev) return prev;
        if (userFilter === "court_access" && !updated.hasCourtAccess) {
          return {
            ...prev,
            totalCount: Math.max(0, prev.totalCount - 1),
            items: prev.items.filter((item) => item.id !== targetUserId),
          };
        }
        return {
          ...prev,
          items: prev.items.map((item) =>
            item.id === targetUserId
              ? {
                  ...item,
                  courtAccessGranted: updated.courtAccessGranted,
                  hasCourtAccess: updated.hasCourtAccess,
                }
              : item
          ),
        };
      });
    } catch (err) {
      setCourtToggleError(
        getErrorMessage(err, "코트 빈자리 조회 권한을 변경하지 못했습니다.")
      );
    } finally {
      setUpdatingCourtUserIds((prev) => {
        const next = { ...prev };
        delete next[targetUserId];
        return next;
      });
    }
  }

  async function handleCreateShareLink() {
    setCreatingShareLink(true);
    setShareLinksError(null);
    setCopiedShareUrl(false);
    try {
      const created = await createCourtShareLinkClient({
        label: shareLabelInput.trim(),
        expiresInHours: shareExpiryHours,
      });
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      setCreatedShareUrl({
        url: `${origin}${created.sharePath}`,
        expiresAt: created.link.expiresAt,
      });
      setShareLabelInput("");
      setShareLinks((prev) => [created.link, ...prev]);
    } catch (err) {
      setShareLinksError(
        getErrorMessage(err, "임시 공유 링크를 생성하지 못했습니다.")
      );
    } finally {
      setCreatingShareLink(false);
    }
  }

  async function handleCopyShareUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShareUrl(true);
      window.setTimeout(() => setCopiedShareUrl(false), 2000);
    } catch {
      setShareLinksError("클립보드 복사에 실패했습니다. 링크를 직접 복사해 주세요.");
    }
  }

  async function handleCopyExistingShareLink(link: CourtShareLinkRow) {
    if (!link.shareToken) return;
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const url = buildCourtShareUrl(origin, link.shareToken);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShareLinkId(link.id);
      window.setTimeout(() => {
        setCopiedShareLinkId((prev) => (prev === link.id ? null : prev));
      }, 2000);
    } catch {
      setShareLinksError("클립보드 복사에 실패했습니다. 다시 시도해 주세요.");
    }
  }

  async function handleRevokeShareLink(linkId: number) {
    setShareLinksError(null);
    setRevokingShareIds((prev) => ({ ...prev, [linkId]: true }));
    try {
      const revoked = await revokeCourtShareLinkClient(linkId);
      setShareLinks((prev) =>
        prev.map((item) =>
          item.id === revoked.id
            ? { ...item, revokedAt: revoked.revokedAt }
            : item
        )
      );
    } catch (err) {
      setShareLinksError(
        getErrorMessage(err, "임시 공유 링크를 폐기하지 못했습니다.")
      );
    } finally {
      setRevokingShareIds((prev) => {
        const next = { ...prev };
        delete next[linkId];
        return next;
      });
    }
  }

  const activeUserFilterOption =
    ADMIN_USER_FILTER_OPTIONS.find((opt) => opt.key === userFilter) ??
    ADMIN_USER_FILTER_OPTIONS[0];

  const filteredClubs = useMemo(
    () =>
      filterAndSortAdminClubs(data.clubHealth, {
        query: clubQuery,
        filter: clubFilter,
        sort: clubSort,
      }),
    [clubFilter, clubQuery, clubSort, data.clubHealth]
  );

  const activeShareLinkCount = useMemo(
    () =>
      shareLinks.filter((link) => getCourtShareLinkStatus(link) === "active")
        .length,
    [shareLinks]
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
            <Link
              href="/courts"
              className="inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 transition hover:bg-teal-100"
            >
              <CalendarSearch className="h-3.5 w-3.5" />
              코트 빈자리
            </Link>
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

        {/* Temporary Court Share Links (Collapsible, default collapsed) */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          <button
            type="button"
            aria-expanded={shareLinksExpanded}
            onClick={() => setShareLinksExpanded((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 rounded-2xl px-4 py-3 text-left transition hover:bg-slate-50/80"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Link2 className="h-4 w-4 shrink-0 text-teal-700" />
              <h2 className="text-sm font-bold text-slate-900">
                코트 빈자리 임시 공유 링크
              </h2>
              {activeShareLinkCount > 0 && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  사용중 {activeShareLinkCount}개
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <span>{shareLinksExpanded ? "접기" : "펼쳐서 발급·관리"}</span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform duration-200",
                  shareLinksExpanded && "rotate-180"
                )}
              />
            </div>
          </button>

          {shareLinksExpanded && (
            <div className="border-t border-slate-100 px-4 pt-3 pb-4">
              <p className="text-[11px] font-medium text-slate-500">
                로그인 없이 만료 전까지 조회 허용 · 즉시 폐기 가능
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <input
                  aria-label="임시 공유 링크 메모"
                  type="text"
                  maxLength={80}
                  value={shareLabelInput}
                  onChange={(e) => setShareLabelInput(e.target.value)}
                  placeholder="예: 주말 번개방 공유 (선택)"
                  className="min-w-[180px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-teal-600 focus:bg-white"
                />
                <select
                  aria-label="공유 링크 유효기간"
                  value={shareExpiryHours}
                  onChange={(e) =>
                    setShareExpiryHours(Number(e.target.value) || 24)
                  }
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-teal-600"
                >
                  {COURT_SHARE_EXPIRY_OPTIONS.map((opt) => (
                    <option key={opt.hours} value={opt.hours}>
                      유효기간 {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={creatingShareLink}
                  onClick={() => void handleCreateShareLink()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  {creatingShareLink ? "생성 중..." : "임시 링크 생성"}
                </button>
              </div>

              {createdShareUrl && (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-bold text-emerald-900">
                      새 임시 공유 링크가 생성되었습니다 · 만료{" "}
                      {formatDateTimeKst(createdShareUrl.expiresAt)} KST
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyShareUrl(createdShareUrl.url)
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-800"
                    >
                      {copiedShareUrl ? (
                        <>
                          <Check className="h-3 w-3" />
                          복사됨
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          링크 복사
                        </>
                      )}
                    </button>
                  </div>
                  <input
                    type="text"
                    readOnly
                    aria-label="생성된 임시 공유 링크"
                    value={createdShareUrl.url}
                    onFocus={(e) => e.currentTarget.select()}
                    className="mt-2 w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none"
                  />
                  <p className="mt-1.5 text-[10px] text-emerald-800">
                    사용 중인 링크는 아래 목록에서도 언제든 다시 복사할 수 있습니다.
                  </p>
                </div>
              )}

              {shareLinksError && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                  {shareLinksError}
                </div>
              )}

              {shareLinksLoading ? (
                <p className="mt-3 rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-500">
                  공유 링크 목록을 불러오는 중입니다...
                </p>
              ) : shareLinks.length === 0 ? (
                <p className="mt-3 rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-500">
                  발급된 임시 공유 링크가 없습니다.
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                        <th className="py-2 pr-2 font-semibold">상태</th>
                        <th className="px-2 py-2 font-semibold">메모</th>
                        <th className="px-2 py-2 font-semibold">토큰</th>
                        <th className="px-2 py-2 text-right font-semibold">
                          만료시각
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          조회
                        </th>
                        <th className="py-2 pl-2 text-right font-semibold">
                          관리
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {shareLinks.map((link) => {
                        const status = getCourtShareLinkStatus(link);
                        return (
                          <tr key={link.id} className="hover:bg-slate-50/80">
                            <td className="py-2 pr-2 whitespace-nowrap">
                              <span
                                className={cn(
                                  "inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold",
                                  status === "active"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : status === "revoked"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-slate-100 text-slate-600"
                                )}
                              >
                                {status === "active"
                                  ? "사용중"
                                  : status === "revoked"
                                    ? "폐기됨"
                                    : "만료"}
                              </span>
                            </td>
                            <td className="px-2 py-2 font-semibold text-slate-800">
                              {link.label || (
                                <span className="font-normal text-slate-400">
                                  메모 없음
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-2 font-mono text-[11px] text-slate-500">
                              {link.tokenPrefix}…
                            </td>
                            <td className="px-2 py-2 text-right text-[11px] whitespace-nowrap text-slate-600">
                              {formatDateTimeKst(link.expiresAt)}
                            </td>
                            <td className="px-2 py-2 text-right text-[11px] whitespace-nowrap text-slate-600">
                              {link.useCount}회
                            </td>
                            <td className="py-2 pl-2 text-right whitespace-nowrap">
                              {status === "active" ? (
                                <div className="flex items-center justify-end gap-1.5">
                                  {link.shareToken && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyExistingShareLink(link)
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800 transition hover:bg-teal-100"
                                    >
                                      {copiedShareLinkId === link.id ? (
                                        <>
                                          <Check className="h-3 w-3" />
                                          복사됨
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3 w-3" />
                                          복사
                                        </>
                                      )}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={Boolean(revokingShareIds[link.id])}
                                    onClick={() =>
                                      void handleRevokeShareLink(link.id)
                                    }
                                    className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                                  >
                                    {revokingShareIds[link.id]
                                      ? "처리 중..."
                                      : "즉시 폐기"}
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[10px] text-slate-400">
                                  -
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>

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
              가입 · 접속 활성 현황
            </h2>
            <button
              type="button"
              onClick={() => handleSelectUserFilter("all", true)}
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[11px] font-bold transition",
                userFilter === "all"
                  ? "bg-teal-100 text-teal-900 ring-1 ring-teal-300"
                  : "bg-slate-100 text-slate-600 hover:bg-teal-50 hover:text-teal-800"
              )}
            >
              전체 가입자 {data.users.total.toLocaleString("ko-KR")}명
            </button>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
              <p className="text-[11px] font-bold text-slate-700">
                최근 접속 사용자 (KST 기준)
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <button
                  type="button"
                  onClick={() => handleSelectUserFilter("login_today", true)}
                  className={cn(
                    "cursor-pointer rounded-lg bg-white p-2 ring-1 transition hover:bg-teal-50/60 hover:ring-teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600",
                    userFilter === "login_today"
                      ? "bg-teal-50/70 ring-2 ring-teal-600"
                      : "ring-slate-200/80"
                  )}
                >
                  <p className="text-[10px] text-slate-500">오늘</p>
                  <p className="mt-0.5 text-base font-extrabold text-teal-800">
                    {data.users.activeLoginToday}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectUserFilter("login_7d", true)}
                  className={cn(
                    "cursor-pointer rounded-lg bg-white p-2 ring-1 transition hover:bg-teal-50/60 hover:ring-teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600",
                    userFilter === "login_7d"
                      ? "bg-teal-50/70 ring-2 ring-teal-600"
                      : "ring-slate-200/80"
                  )}
                >
                  <p className="text-[10px] text-slate-500">최근 7일</p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-900">
                    {data.users.activeLogin7d}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectUserFilter("login_30d", true)}
                  className={cn(
                    "cursor-pointer rounded-lg bg-white p-2 ring-1 transition hover:bg-teal-50/60 hover:ring-teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600",
                    userFilter === "login_30d"
                      ? "bg-teal-50/70 ring-2 ring-teal-600"
                      : "ring-slate-200/80"
                  )}
                >
                  <p className="text-[10px] text-slate-500">최근 30일</p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-900">
                    {data.users.activeLogin30d}
                  </p>
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
              <p className="text-[11px] font-bold text-slate-700">
                신규 가입자 (KST 기준)
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <button
                  type="button"
                  onClick={() => handleSelectUserFilter("new_today", true)}
                  className={cn(
                    "cursor-pointer rounded-lg bg-white p-2 ring-1 transition hover:bg-emerald-50/70 hover:ring-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600",
                    userFilter === "new_today"
                      ? "bg-emerald-50/70 ring-2 ring-emerald-600"
                      : "ring-slate-200/80"
                  )}
                >
                  <p className="text-[10px] text-slate-500">오늘</p>
                  <p className="mt-0.5 text-base font-extrabold text-emerald-700">
                    {data.users.newToday}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectUserFilter("new_7d", true)}
                  className={cn(
                    "cursor-pointer rounded-lg bg-white p-2 ring-1 transition hover:bg-emerald-50/70 hover:ring-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600",
                    userFilter === "new_7d"
                      ? "bg-emerald-50/70 ring-2 ring-emerald-600"
                      : "ring-slate-200/80"
                  )}
                >
                  <p className="text-[10px] text-slate-500">최근 7일</p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-900">
                    {data.users.new7d}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectUserFilter("new_30d", true)}
                  className={cn(
                    "cursor-pointer rounded-lg bg-white p-2 ring-1 transition hover:bg-emerald-50/70 hover:ring-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600",
                    userFilter === "new_30d"
                      ? "bg-emerald-50/70 ring-2 ring-emerald-600"
                      : "ring-slate-200/80"
                  )}
                >
                  <p className="text-[10px] text-slate-500">최근 30일</p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-900">
                    {data.users.new30d}
                  </p>
                </button>
              </div>
            </div>
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            숫자를 누르면 아래 가입 회원 리스트에서 해당 명단을 바로 확인할 수 있습니다. ·
            최근 접속일시는 10분 간격으로 경량 갱신됩니다. · 순 방문자(UV)/페이지뷰(PV)는 상단 Vercel Analytics에서 확인하세요.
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

        {/* Registered Users Directory */}
        <section
          ref={usersSectionRef}
          className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Users className="h-4 w-4 text-teal-700" />
                가입 회원 리스트
              </h2>
              <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200/80">
                {activeUserFilterOption.label}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              {usersPage
                ? `${usersPage.totalCount.toLocaleString("ko-KR")}명`
                : usersLoading
                  ? "불러오는 중..."
                  : "-"}
            </span>
          </div>

          <div className="mt-3 space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                aria-label="가입 회원 검색"
                type="text"
                value={userQueryInput}
                onChange={(e) => setUserQueryInput(e.target.value)}
                placeholder="닉네임 · 카카오명 · 이메일 · 지역 · 클럽명 검색"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-8 pl-8 text-xs outline-none focus:border-teal-600 focus:bg-white"
              />
              {userQueryInput && (
                <button
                  type="button"
                  aria-label="회원 검색어 지우기"
                  onClick={handleClearUserQuery}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1">
              {ADMIN_USER_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => handleSelectUserFilter(opt.key, false)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11px] font-semibold transition",
                    userFilter === opt.key
                      ? opt.key.startsWith("new_")
                        ? "bg-emerald-700 text-white"
                        : "bg-teal-700 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                  )}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>
          </div>

          {courtToggleError && (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
              {courtToggleError}
            </div>
          )}

          {usersError ? (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="font-semibold">회원 목록을 불러오지 못했습니다.</p>
              <p className="mt-0.5 text-[11px] text-amber-800">{usersError}</p>
            </div>
          ) : usersLoading && !usersPage ? (
            <p className="mt-4 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
              가입 회원 목록을 불러오는 중입니다...
            </p>
          ) : !usersPage || usersPage.items.length === 0 ? (
            <p className="mt-4 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
              조건에 맞는 회원이 없습니다.
            </p>
          ) : (
            <div
              className={cn(
                "mt-3 space-y-3 transition-opacity",
                usersLoading && "opacity-60"
              )}
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                      <th className="py-2 pr-3 font-semibold">회원</th>
                      <th className="px-2 py-2 font-semibold">프로필</th>
                      <th className="px-2 py-2 font-semibold">소속 클럽</th>
                      <th className="px-2 py-2 text-center font-semibold">
                        코트 권한
                      </th>
                      <th className="px-2 py-2 text-right font-semibold">가입일</th>
                      <th className="py-2 pl-2 text-right font-semibold">
                        최근 접속
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usersPage.items.map((member) => {
                      const genderLabel =
                        member.gender === "M"
                          ? "남"
                          : member.gender === "F"
                            ? "여"
                            : member.gender === "O"
                              ? "기타"
                              : "";
                      const visibleClubs = member.clubs.slice(0, 3);
                      const extraClubCount = Math.max(
                        0,
                        member.clubs.length - visibleClubs.length
                      );
                      const showKakaoName =
                        member.kakaoName &&
                        member.kakaoName !== member.nickname;
                      return (
                        <tr key={member.id} className="hover:bg-slate-50/80">
                          <td className="py-2.5 pr-3 align-top">
                            <p className="font-bold text-slate-900">
                              {member.nickname}
                              {showKakaoName && (
                                <span className="ml-1 text-[10px] font-medium text-slate-500">
                                  ({member.kakaoName})
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 text-[10px] text-slate-500">
                              {member.email || "이메일 없음"}
                            </p>
                          </td>
                          <td className="px-2 py-2.5 align-top text-[11px] text-slate-700">
                            <p>
                              {genderLabel || "-"} ·{" "}
                              {member.ntrp != null
                                ? `NTRP ${formatNtrp(member.ntrp)}`
                                : "NTRP 미설정"}
                            </p>
                            <p className="mt-0.5 text-[10px] text-slate-500">
                              {member.region || "지역 미설정"}
                            </p>
                          </td>
                          <td className="px-2 py-2.5 align-top">
                            {member.clubs.length === 0 ? (
                              <span className="text-[11px] text-slate-400">
                                미가입
                              </span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {visibleClubs.map((club) => {
                                  const roleLabel =
                                    club.role === "owner"
                                      ? "방장"
                                      : club.role === "admin"
                                        ? "운영진"
                                        : "";
                                  return (
                                    <Link
                                      key={`${member.id}-${club.slug}`}
                                      href={`/c/${club.slug}`}
                                      className={cn(
                                        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition hover:underline",
                                        club.role === "owner" ||
                                          club.role === "admin"
                                          ? "bg-teal-50 text-teal-800 ring-1 ring-teal-200/80"
                                          : "bg-slate-100 text-slate-700"
                                      )}
                                    >
                                      <span>{club.name}</span>
                                      {roleLabel && (
                                        <span className="text-[9px] opacity-80">
                                          {roleLabel}
                                        </span>
                                      )}
                                    </Link>
                                  );
                                })}
                                {extraClubCount > 0 && (
                                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                                    +{extraClubCount}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2.5 text-center align-top whitespace-nowrap">
                            {member.isPlatformAdmin ? (
                              <span className="inline-flex items-center rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200">
                                관리자(자동)
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(updatingCourtUserIds[member.id])}
                                onClick={() =>
                                  void handleToggleCourtAccess(
                                    member.id,
                                    !member.courtAccessGranted
                                  )
                                }
                                className={cn(
                                  "inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold transition disabled:opacity-50",
                                  member.courtAccessGranted
                                    ? "bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-200"
                                    : "border border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
                                )}
                              >
                                {updatingCourtUserIds[member.id]
                                  ? "변경 중..."
                                  : member.courtAccessGranted
                                    ? "허용됨"
                                    : "권한 부여"}
                              </button>
                            )}
                          </td>
                          <td
                            className={cn(
                              "px-2 py-2.5 text-right align-top text-[11px] whitespace-nowrap",
                              userFilter.startsWith("new_")
                                ? "font-bold text-emerald-700"
                                : "text-slate-600"
                            )}
                          >
                            {formatDateTimeKst(member.createdAt)}
                          </td>
                          <td
                            className={cn(
                              "py-2.5 pl-2 text-right align-top text-[11px] whitespace-nowrap",
                              userFilter.startsWith("login_")
                                ? "font-bold text-teal-800"
                                : "text-slate-600"
                            )}
                          >
                            {formatDateTimeKst(member.lastSignInAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {usersPage.hasMore && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    disabled={usersLoadingMore || usersLoading}
                    onClick={() =>
                      void loadUsers({
                        filter: userFilter,
                        query: appliedUserQuery,
                        offset: usersPage.items.length,
                        append: true,
                      })
                    }
                    className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
                  >
                    {usersLoadingMore
                      ? "불러오는 중..."
                      : `더 보기 (${usersPage.items.length}/${usersPage.totalCount.toLocaleString("ko-KR")}명)`}
                  </button>
                </div>
              )}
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
                        {sess.creatorName ? ` · 등록 ${sess.creatorName}` : ""}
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
