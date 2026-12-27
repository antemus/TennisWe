"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarDays,
  CalendarSearch,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Lock,
  List,
  Map as MapIcon,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { KakaoLoginButton } from "@/components/auth/kakao-login-button";
import {
  FeatureGuideModal,
  TENNISWE_FEATURES,
} from "@/components/home/feature-guide-modal";
import { MyActivityBoard } from "@/components/my/my-activity-board";
import { NotificationBellButton } from "@/components/notifications/notification-bell-button";
import { FirstLoginProfileModal } from "@/components/profile/first-login-profile-modal";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { GuestApplyForm } from "@/components/session/guest-apply-form";
import { LoadMoreFooter } from "@/components/ui/load-more-footer";

const GuestAlertManagerModal = dynamic(
  () =>
    import("@/components/notifications/guest-alert-manager-modal").then(
      (mod) => mod.GuestAlertManagerModal
    ),
  { ssr: false }
);

const GuestRecruitMapView = dynamic(
  () =>
    import("@/components/map/guest-recruit-map-view").then(
      (mod) => mod.GuestRecruitMapView
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
        지도를 불러오는 중입니다...
      </div>
    ),
  }
);
import { getNextVisibleCount, sliceVisibleItems } from "@/lib/list-pagination";
import { siteConfig } from "@/config/site";
import {
  MAX_OWNED_CLUBS_PER_USER,
  countOwnedClubs,
  isClubDirectoryHidden,
  sortDirectoryClubs,
} from "@/lib/club-directory";
import {
  buildDemoMyActivity,
  EMPTY_MY_ACTIVITY,
  summarizeMyActivityCounts,
} from "@/lib/my-activity";
import {
  extractCourtEnvironmentTag,
  formatGuestNtrpRange,
  matchesGuestSessionFilters,
  type GuestDayFilter,
  type GuestFeeFilter,
  type GuestNtrpFilter,
} from "@/lib/guest-recruit";
import { canViewClubMemberCount } from "@/lib/privacy";
import {
  fetchClubGateInfoLive,
  fetchGuestRecruitSessionsLive,
} from "@/lib/supabase/club-repository";
import { fetchMyActivityLive } from "@/lib/supabase/my-activity-repository";
import { fetchMyGuestAlertSubscriptionsLive } from "@/lib/supabase/notification-repository";
import {
  cn,
  formatSessionDate,
  formatSessionFeeSummary,
  formatSessionTypeLabel,
  formatTimeRange,
  getErrorMessage,
  KOREA_REGIONS,
} from "@/lib/utils";
import type { Club, GuestRecruitSessionItem, MyActivitySummary } from "@/types/domain";

const PENDING_CLUB_DRAFT_KEY = "tenniswe_pending_club_draft_v1";

interface HomeHubClientProps {
  supabaseConfigured: boolean;
  initialTab?: HomeTab;
}

type HomeTab = "my" | "guests" | "clubs";

export function HomeHubClient({
  supabaseConfigured,
  initialTab,
}: HomeHubClientProps) {
  const router = useRouter();
  const basePath = initialTab === "guests" ? "/guests" : "/";
  const {
    user,
    loading: authLoading,
    displayName: authDisplayName,
    isPlatformAdmin,
    hasCourtAccess,
    profileRegion,
    profileRegionLoaded,
  } = useAuth();
  const {
    customClubs,
    liveClubs,
    refreshLiveClubs,
    ensureLiveClubsLoaded,
    createClub,
    role,
    activeMemberId,
    resolveSnapshot,
  } = useDemo();

  const [showCreate, setShowCreate] = useState(false);
  const [clubName, setClubName] = useState("");
  const [clubRegion, setClubRegion] = useState("");
  const [ownerNickname, setOwnerNickname] = useState("");
  const [nicknameRule, setNicknameRule] = useState("");
  const [requireJoinApproval, setRequireJoinApproval] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [allowJoinWithoutInvite, setAllowJoinWithoutInvite] = useState(false);
  const [isRecruitingMembers, setIsRecruitingMembers] = useState(false);
  const [recruitmentNote, setRecruitmentNote] = useState("");
  const [showRealName, setShowRealName] = useState(false);
  const [clubDesc, setClubDesc] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [inviteInput, setInviteInput] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Directory filters
  const [searchQuery, setSearchQuery] = useState("");
  const [regionFilter, setRegionFilter] = useState<string>("all");
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | "public">("all");
  const [recruitingOnly, setRecruitingOnly] = useState(false);

  // Guest recruitment feed
  const [guestSessions, setGuestSessions] = useState<GuestRecruitSessionItem[]>([]);
  const [loadingGuestSessions, setLoadingGuestSessions] = useState(false);
  const [activeGuestSessionId, setActiveGuestSessionId] = useState<number | null>(null);
  const [guestAppliedIds, setGuestAppliedIds] = useState<Record<number, string>>({});
  const [guestRegionFilter, setGuestRegionFilter] = useState<string>("all");
  const [guestDayFilter, setGuestDayFilter] = useState<GuestDayFilter>("all");
  const [guestNtrpFilter, setGuestNtrpFilter] = useState<GuestNtrpFilter>("all");
  const [guestFeeFilter, setGuestFeeFilter] = useState<GuestFeeFilter>("all");
  const [guestViewMode, setGuestViewMode] = useState<"list" | "map">("list");
  const [guestListVisibleCount, setGuestListVisibleCount] = useState(10);
  const [clubListVisibleCount, setClubListVisibleCount] = useState(12);
  const [guestRegionManual, setGuestRegionManual] = useState<boolean>(false);
  const [guestRegionSource, setGuestRegionSource] = useState<
    "none" | "profile" | "club" | "manual"
  >("none");
  const [myActivity, setMyActivity] = useState<MyActivitySummary>(EMPTY_MY_ACTIVITY);
  const [loadingMyActivity, setLoadingMyActivity] = useState(false);
  const [activeTab, setActiveTab] = useState<HomeTab>(initialTab ?? "clubs");
  const [tabManuallySet, setTabManuallySet] = useState(Boolean(initialTab));
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(null);
  const [guestAlertModalOpen, setGuestAlertModalOpen] = useState(false);
  const [showGuestAlertLoginHint, setShowGuestAlertLoginHint] = useState(false);
  const [pendingOpenGuestAlerts, setPendingOpenGuestAlerts] = useState(false);
  const [activeGuestAlertCount, setActiveGuestAlertCount] = useState(0);

  useEffect(() => {
    if (!supabaseConfigured || !user?.id) {
      setActiveGuestAlertCount(0);
      return;
    }
    let cancelled = false;
    void fetchMyGuestAlertSubscriptionsLive()
      .then((res) => {
        if (!cancelled) {
          setActiveGuestAlertCount(res.items.filter((r) => r.isActive).length);
        }
      })
      .catch(() => {
        // Ignore if migration isn't applied yet
      });
    return () => {
      cancelled = true;
    };
  }, [supabaseConfigured, user?.id]);

  const loadMyActivity = useCallback(async () => {
    if (!supabaseConfigured || !user?.id) {
      setMyActivity(EMPTY_MY_ACTIVITY);
      return;
    }
    setLoadingMyActivity(true);
    try {
      const result = await fetchMyActivityLive(user.id);
      setMyActivity(result);
    } catch {
      // Keep Home Hub usable even if My Activity fetch fails
    } finally {
      setLoadingMyActivity(false);
    }
  }, [supabaseConfigured, user?.id]);

  async function loadGuestSessions() {
    if (!supabaseConfigured) return;
    setLoadingGuestSessions(true);
    try {
      const items = await fetchGuestRecruitSessionsLive();
      setGuestSessions(items);
    } catch {
      // Keep directory usable if DB migration is not yet applied
    } finally {
      setLoadingGuestSessions(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get("auth_error");
    if (err) {
      setAuthError(err);
    }
    if (params.get("create") === "1") {
      setShowCreate(true);
    }
    const tabParam = params.get("tab");
    if (tabParam === "my" || tabParam === "guests" || tabParam === "clubs") {
      setActiveTab(tabParam);
      setTabManuallySet(true);
    }
    if (params.get("guest_alerts") === "1") {
      setActiveTab("guests");
      setTabManuallySet(true);
      setPendingOpenGuestAlerts(true);
    }
  }, []);

  useEffect(() => {
    if (!pendingOpenGuestAlerts || authLoading) return;
    if (user) {
      setGuestAlertModalOpen(true);
      setShowGuestAlertLoginHint(false);
    }
    setPendingOpenGuestAlerts(false);
  }, [authLoading, pendingOpenGuestAlerts, user]);

  useEffect(() => {
    if (!showCreate || !user || typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(PENDING_CLUB_DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as {
        name?: string;
        region?: string;
        isPrivate?: boolean;
      };
      if (typeof draft.name === "string" && draft.name.trim()) {
        setClubName((prev) => prev || draft.name!.trim());
      }
      if (typeof draft.region === "string" && draft.region.trim()) {
        setClubRegion((prev) => prev || draft.region!.trim());
      }
      if (typeof draft.isPrivate === "boolean") {
        setIsPrivate(draft.isPrivate);
      }
      window.sessionStorage.removeItem(PENDING_CLUB_DRAFT_KEY);
    } catch {
      // Ignore malformed draft
    }
  }, [showCreate, user]);

  function savePendingClubDraft() {
    if (typeof window === "undefined") return;
    try {
      if (!clubName.trim() && !clubRegion.trim() && !isPrivate) return;
      window.sessionStorage.setItem(
        PENDING_CLUB_DRAFT_KEY,
        JSON.stringify({
          name: clubName.trim(),
          region: clubRegion,
          isPrivate,
        })
      );
    } catch {
      // Ignore storage quota/privacy mode errors
    }
  }

  useEffect(() => {
    if (tabManuallySet) return;
    setActiveTab(supabaseConfigured && user ? "my" : "clubs");
  }, [supabaseConfigured, tabManuallySet, user]);

  useEffect(() => {
    void loadGuestSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabaseConfigured]);

  useEffect(() => {
    if (authLoading) return;
    void ensureLiveClubsLoaded();
  }, [authLoading, ensureLiveClubsLoaded, user?.id]);

  useEffect(() => {
    if (authLoading) return;
    void loadMyActivity();
  }, [authLoading, loadMyActivity]);

  useEffect(() => {
    setGuestRegionManual(false);
  }, [user?.id]);

  useEffect(() => {
    if (!showCreate) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setShowCreate(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showCreate]);

  useEffect(() => {
    if (guestRegionManual || !profileRegionLoaded) return;
    if (profileRegion) {
      setGuestRegionFilter(profileRegion);
      setGuestRegionSource("profile");
      return;
    }
    if (user) {
      const joinedClubRegion = liveClubs
        .find((c) => c.myMemberStatus === "active" && c.region?.trim())
        ?.region?.trim();
      if (joinedClubRegion) {
        setGuestRegionFilter(joinedClubRegion);
        setGuestRegionSource("club");
        return;
      }
    }
    setGuestRegionFilter("all");
    setGuestRegionSource("none");
  }, [guestRegionManual, liveClubs, profileRegion, profileRegionLoaded, user]);

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!clubName.trim() || !ownerNickname.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const { club } = await createClub({
        name: clubName,
        description: clubDesc,
        region: clubRegion,
        isPublic: !isPrivate,
        ownerNickname: ownerNickname.trim(),
        nicknameRule: nicknameRule.trim(),
        requireJoinApproval,
        allowJoinWithoutInvite: isPrivate ? allowJoinWithoutInvite : false,
        isRecruitingMembers,
        recruitmentNote: isRecruitingMembers ? recruitmentNote.trim() : "",
        showRealName,
        bankAccount,
      });
      setClubName("");
      setClubRegion("");
      setOwnerNickname("");
      setNicknameRule("");
      setRequireJoinApproval(false);
      setIsPrivate(false);
      setAllowJoinWithoutInvite(false);
      setIsRecruitingMembers(false);
      setRecruitmentNote("");
      setShowRealName(false);
      setClubDesc("");
      setBankAccount("");
      setShowCreate(false);
      router.push(`/c/${club.slug}`);
    } catch (err) {
      setCreateError(
        getErrorMessage(err, "클럽 생성 중 오류가 발생했습니다.")
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleInviteGo(e: FormEvent) {
    e.preventDefault();
    setInviteError(null);
    const rawCode = inviteInput.trim();
    const code = rawCode.toLowerCase();
    if (!code) {
      setInviteError("초대코드 또는 클럽 슬러그를 입력해 주세요.");
      return;
    }
    const matchedLive = liveClubs.find(
      (c) => c.slug.toLowerCase() === code || c.inviteCode.toLowerCase() === code
    );
    if (matchedLive) {
      router.push(`/c/${matchedLive.slug}`);
      return;
    }
    if (code === "gn-rally" || code === "gangnam-rally") {
      router.push("/c/gangnam-rally");
      return;
    }
    const matched = customClubs.find(
      (c) => c.slug.toLowerCase() === code || c.inviteCode.toLowerCase() === code
    );
    if (matched) {
      router.push(`/c/${matched.slug}`);
      return;
    }
    if (supabaseConfigured) {
      setInviteLoading(true);
      try {
        const gate = await fetchClubGateInfoLive(rawCode);
        if (gate) {
          const suffix =
            gate.slug.toLowerCase() !== code
              ? `?code=${encodeURIComponent(rawCode.toUpperCase())}`
              : "";
          router.push(`/c/${gate.slug}${suffix}`);
          return;
        }
      } finally {
        setInviteLoading(false);
      }
    }
    setInviteError("일치하는 초대코드 또는 클럽을 찾을 수 없습니다. 코드를 다시 확인해 주세요.");
  }

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const visibleDirectoryClubs = sortDirectoryClubs(
    liveClubs.filter((club) => !isClubDirectoryHidden(club))
  );
  const myJoinedClubs = liveClubs.filter(
    (c) => c.myMemberStatus === "active" || c.myMemberStatus === "pending"
  );
  const resolvedMyActivity = supabaseConfigured
    ? myActivity
    : buildDemoMyActivity(
        resolveSnapshot(siteConfig.defaultClubSlug),
        role,
        activeMemberId
      );
  const activityCounts = summarizeMyActivityCounts(resolvedMyActivity);
  const myAttentionCount =
    activityCounts.totalUnpaidCount + activityCounts.pendingApplicationCount;

  const filteredGuestSessions = guestSessions.filter((item) =>
    matchesGuestSessionFilters(item, {
      region: guestRegionFilter,
      query: searchQuery,
      day: guestDayFilter,
      ntrp: guestNtrpFilter,
      fee: guestFeeFilter,
    })
  );
  const hasActiveGuestSubFilter =
    guestDayFilter !== "all" ||
    guestNtrpFilter !== "all" ||
    guestFeeFilter !== "all";

  const filteredClubs = visibleDirectoryClubs.filter((club) => {
    if (visibilityFilter === "public" && !club.isPublic) return false;
    if (recruitingOnly && !club.isRecruitingMembers) return false;
    if (regionFilter !== "all" && (club.region || "") !== regionFilter) {
      return false;
    }
    if (trimmedQuery) {
      const haystack = `${club.name} ${club.region ?? ""} ${club.description} ${club.recruitmentNote ?? ""}`.toLowerCase();
      if (!haystack.includes(trimmedQuery)) return false;
    }
    return true;
  });

  function selectTab(nextTab: HomeTab) {
    setActiveTab(nextTab);
    setTabManuallySet(true);
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[480px] bg-slate-100 shadow-xl shadow-slate-300/60">
      <FirstLoginProfileModal />
      {/* Compact Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-900 via-teal-800 to-emerald-800 px-4 pt-3.5 pb-4 text-white">
        <div className="absolute -top-10 -right-10 h-32 w-32 rounded-full bg-lime-300/15 blur-2xl" />
        <div className="relative flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-xs">
            <span className="h-2 w-2 rounded-full bg-lime-300" />
            <span>{siteConfig.name}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {isPlatformAdmin && (
              <Link
                href="/admin"
                title="플랫폼 운영 모니터링"
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-lime-300/45 bg-lime-300/20 px-2.5 py-1.5 text-[11px] font-bold text-lime-200 backdrop-blur-xs transition hover:bg-lime-300/30"
              >
                <ShieldCheck className="h-3 w-3 shrink-0" />
                <span>관리자</span>
              </Link>
            )}
            <NotificationBellButton variant="dark" />
            <KakaoLoginButton compact nextPath="/" />
          </div>
        </div>

        <div className="relative mt-2.5">
          <h1 className="flex flex-wrap items-baseline gap-x-2 text-lg leading-tight font-extrabold tracking-tight">
            <span>테니스We</span>
            <span className="text-xs font-semibold text-lime-300">
              테니스 게스트 모집 · 클럽 운영 올인원
            </span>
          </h1>
          {!user && (
            <p className="mt-1 text-[11px] leading-relaxed text-teal-50/90">
              가입 없이 주변 게스트 모임 신청부터 클럽 대진표·랭킹·1/N 정산까지 한 번에.
            </p>
          )}
        </div>

        <div className="relative mt-3 grid grid-cols-2 gap-2">
          <Link
            href={`/c/${siteConfig.defaultClubSlug}`}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-lime-300 px-3 py-2.5 text-xs font-bold text-teal-950 shadow-sm shadow-teal-950/20 transition hover:bg-lime-200 active:scale-[0.99]"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">데모 클럽 체험</span>
          </Link>

          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/15"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">새 클럽 만들기</span>
          </button>
        </div>

        {supabaseConfigured && activeTab !== "guests" && (
          <button
            type="button"
            onClick={() => selectTab("guests")}
            className="relative mt-2 flex w-full items-center justify-between gap-2 rounded-xl border border-amber-200/40 bg-amber-300/15 px-3 py-2 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-amber-300/25"
          >
            <span className="flex min-w-0 items-center gap-2">
              <UserPlus className="h-3.5 w-3.5 shrink-0 text-amber-200" />
              <span className="truncate font-bold">게스트 모집 바로 보기</span>
              <span className="hidden truncate text-[10px] font-medium text-amber-100/90 sm:inline">
                클럽 가입 불필요
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5">
              {guestSessions.length > 0 && (
                <span className="rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-extrabold text-teal-950">
                  {guestSessions.length}건
                </span>
              )}
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-amber-100" />
            </span>
          </button>
        )}

        {hasCourtAccess && (
          <Link
            href="/courts"
            className="relative mt-2 flex w-full items-center justify-between gap-2 rounded-xl border border-emerald-200/35 bg-white/12 px-3 py-2 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/20"
          >
            <span className="flex min-w-0 items-center gap-2">
              <CalendarSearch className="h-3.5 w-3.5 shrink-0 text-lime-300" />
              <span className="truncate font-bold">울산 테니스장 빈자리 조회</span>
              <span className="hidden truncate text-[10px] font-medium text-teal-100/90 sm:inline">
                울주 · 두왕·남산 · 야음 · 문수
              </span>
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-lime-200" />
          </Link>
        )}
      </section>

      {/* Sticky 3-Tab Navigation */}
      <nav
        aria-label="홈 메뉴"
        className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-3 py-2 shadow-2xs backdrop-blur-md"
      >
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => selectTab("my")}
            className={cn(
              "inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition",
              activeTab === "my"
                ? "bg-white text-teal-800 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            <span className="truncate">내 활동·클럽</span>
            {supabaseConfigured && user && myAttentionCount > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.2 text-[10px] font-extrabold text-amber-800">
                {myAttentionCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => selectTab("guests")}
            className={cn(
              "inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition",
              activeTab === "guests"
                ? "bg-white text-teal-800 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            <span className="truncate">게스트 모집</span>
            {supabaseConfigured && guestSessions.length > 0 && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 text-[10px] font-bold",
                  activeTab === "guests"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-slate-200/80 text-slate-600"
                )}
              >
                {guestSessions.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => selectTab("clubs")}
            className={cn(
              "inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition",
              activeTab === "clubs"
                ? "bg-white text-teal-800 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            <span className="truncate">클럽 찾기</span>
            {supabaseConfigured && visibleDirectoryClubs.length > 0 && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 text-[10px] font-bold",
                  activeTab === "clubs"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-200/80 text-slate-600"
                )}
              >
                {visibleDirectoryClubs.length}
              </span>
            )}
          </button>
        </div>
      </nav>

      <div className="space-y-4 px-4 py-4">
        {authError && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              <span>카카오 로그인 확인 필요</span>
            </div>
            <p className="mt-1 leading-relaxed text-rose-800">{authError}</p>
            <p className="mt-1 text-[11px] text-rose-700">
              로그인 처리 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.
            </p>
          </div>
        )}

        {/* Create Club Form (gated behind Kakao login when Supabase is configured) */}
        {showCreate &&
          (supabaseConfigured && !user ? (
            <section className="space-y-3 rounded-2xl border border-teal-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    새 클럽 · 오픈채팅방 만들기
                  </h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    만들고 싶은 클럽 정보를 미리 입력해 두면 로그인 후 바로 이어집니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  aria-label="새 클럽 안내 닫기"
                  className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  닫기
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-800 ring-1 ring-emerald-200">
                  100% 무료
                </span>
                <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-teal-800 ring-1 ring-teal-200">
                  30초 생성
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700 ring-1 ring-slate-200">
                  비공개 가능
                </span>
              </div>

              <ul className="space-y-1.5 rounded-xl bg-slate-50/90 p-3 text-[11px] text-slate-700">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                  <span>카톡 링크 하나로 모임 모집 · 대기열 자동 승격</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                  <span>KDK · 한울 · 밸런스 자동 대진표 & 랭킹/ELO 기록</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                  <span>1/N 코트비 정산 · 입금 자동 매칭 · 정기 회비 장부</span>
                </li>
              </ul>

              <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      클럽 / 오픈채팅방 이름 (선택 선입력)
                    </label>
                    <input
                      aria-label="선입력 클럽 이름"
                      type="text"
                      value={clubName}
                      onChange={(e) => setClubName(e.target.value)}
                      placeholder="예: 서초 주말 랠리방"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      주 활동 지역
                    </label>
                    <select
                      aria-label="선입력 주 활동 지역"
                      value={clubRegion}
                      onChange={(e) => setClubRegion(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                    >
                      <option value="">선택 안 함</option>
                      {KOREA_REGIONS.map((reg) => (
                        <option key={reg} value={reg}>
                          {reg}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setIsPrivate(false)}
                    className={cn(
                      "rounded-xl border py-1.5 transition",
                      !isPrivate
                        ? "border-teal-600 bg-teal-50 text-teal-900"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                    )}
                  >
                    공개 클럽
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPrivate(true)}
                    className={cn(
                      "inline-flex items-center justify-center gap-1 rounded-xl border py-1.5 transition",
                      isPrivate
                        ? "border-slate-700 bg-slate-800 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                    )}
                  >
                    <Lock className="h-3 w-3" />
                    비공개 (초대링크)
                  </button>
                </div>
              </div>

              <KakaoLoginButton
                nextPath="/?create=1"
                label="카카오로 시작하고 클럽 만들기"
                onBeforeLogin={savePendingClubDraft}
              />

              <p className="text-center text-[10px] leading-relaxed text-slate-500">
                카카오 로그인은 방장 본인 확인용으로만 사용되며, 원치 않으면 비공개 클럽으로 운영할 수 있습니다.
              </p>

              <Link
                href={`/c/${siteConfig.defaultClubSlug}`}
                className="flex w-full items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                <Sparkles className="h-3.5 w-3.5 text-teal-700" />
                <span>로그인 없이 데모 클럽 먼저 둘러보기</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </section>
          ) : (
            <form
              onSubmit={handleCreateSubmit}
              className="rounded-2xl border border-teal-300/80 bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">새 클럽 생성</h2>
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                    방장 클럽{" "}
                    {supabaseConfigured
                      ? countOwnedClubs(liveClubs)
                      : customClubs.length}
                    /{MAX_OWNED_CLUBS_PER_USER}개
                  </span>
                  {!supabaseConfigured && (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      로컬 체험
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {supabaseConfigured
                  ? "카카오 로그인 계정으로 새 클럽을 생성하고 방장으로 입장합니다. (기능 테스트는 강남 랠리방 DEMO를 먼저 이용해 보세요)"
                  : "체험 환경에서 브라우저 저장소로 새 클럽을 생성합니다."}
              </p>
              {(supabaseConfigured
                ? countOwnedClubs(liveClubs)
                : customClubs.length) >= MAX_OWNED_CLUBS_PER_USER && (
                <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    한 계정당 방장으로 운영 가능한 클럽은 최대 {MAX_OWNED_CLUBS_PER_USER}개입니다.
                    새 클럽을 만들려면 기존 클럽의 <strong>회비/관리 → 클럽 · 회원</strong> 탭에서 사용하지 않는 클럽을 삭제하거나 방장을 위임해 주세요.
                  </span>
                </div>
              )}
              <div className="mt-3 space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    클럽 / 오픈채팅방 이름 *
                  </label>
                  <input aria-label="클럽 / 오픈채팅방 이름"
                    type="text"
                    required
                    value={clubName}
                    onChange={(e) => setClubName(e.target.value)}
                    placeholder="예: 서초 주말 랠리방"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    방장 오픈채팅방 닉네임 *
                  </label>
                  <input aria-label="방장 오픈채팅방 닉네임"
                    type="text"
                    required
                    value={ownerNickname}
                    onChange={(e) => setOwnerNickname(e.target.value)}
                    placeholder="예: 영진/90/남 (오픈채팅방에서 쓰는 이름)"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                  />
                  {supabaseConfigured && authDisplayName && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      카카오 로그인 이름(<strong>{authDisplayName}</strong>)은 정산 확인용 입금자명으로
                      자동 등록됩니다.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    회원 닉네임 양식 안내 (선택)
                  </label>
                  <input aria-label="회원 닉네임 양식 안내 (선택)"
                    type="text"
                    value={nicknameRule}
                    onChange={(e) => setNicknameRule(e.target.value)}
                    placeholder="예: 이름/출생연도/성별 (민수/90/남)"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">한 줄 소개</label>
                  <input aria-label="한 줄 소개"
                    type="text"
                    value={clubDesc}
                    onChange={(e) => setClubDesc(e.target.value)}
                    placeholder="예: NTRP 2.5~3.5 매주 토요일 오전 복식"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    활동 지역 (선택)
                  </label>
                  <select aria-label="활동 지역 (선택)"
                    value={clubRegion}
                    onChange={(e) => setClubRegion(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                  >
                    <option value="">지역 선택 (선택)</option>
                    {KOREA_REGIONS.map((reg) => (
                      <option key={reg} value={reg}>
                        {reg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    총무 정산 계좌 (선택)
                  </label>
                  <input aria-label="총무 정산 계좌 (선택)"
                    type="text"
                    value={bankAccount}
                    onChange={(e) => setBankAccount(e.target.value)}
                    placeholder="예: 3333-01-1234567"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={requireJoinApproval}
                    onChange={(e) => setRequireJoinApproval(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700"
                  />
                  <span>
                    <strong>가입 승인제</strong> 사용 (신규 가입 시 운영진 승인 후 정회원 전환)
                  </span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={isPrivate}
                    onChange={(e) => setIsPrivate(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700"
                  />
                  <span>
                    <strong>비공개 클럽</strong>으로 만들기 (회원 외 입장 불가 · 초대코드 가입)
                  </span>
                </label>
                {isPrivate && (
                  <label className="ml-3 flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={allowJoinWithoutInvite}
                      onChange={(e) => setAllowJoinWithoutInvite(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-teal-700"
                    />
                    <span>
                      <strong>초대코드 없이 가입 신청 허용</strong> (운영진 승인 후 입장)
                    </span>
                  </label>
                )}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isRecruitingMembers}
                      onChange={(e) => setIsRecruitingMembers(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-teal-700"
                    />
                    <span>
                      <strong>신규 회원 모집중</strong> 배지 표시 (홈 목록에 노출)
                    </span>
                  </label>
                  {isRecruitingMembers && (
                    <input
                      type="text"
                      aria-label="회원 모집 안내 문구"
                      value={recruitmentNote}
                      onChange={(e) => setRecruitmentNote(e.target.value)}
                      placeholder="예: NTRP 2.5~4.0 남녀 환영 · 주말 오전 정기모임"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                    />
                  )}
                </div>
                <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={showRealName}
                    onChange={(e) => setShowRealName(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700"
                  />
                  <span>
                    <strong>회원 실명(입금자명) 공개</strong>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      회원 목록·입금 현황·랭킹에 &apos;닉네임(실명)&apos;을 표시합니다 (비공개 시 운영진만 열람).
                    </span>
                  </span>
                </label>
                {createError && (
                  <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                    {createError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={
                    creating ||
                    (supabaseConfigured
                      ? countOwnedClubs(liveClubs)
                      : customClubs.length) >= MAX_OWNED_CLUBS_PER_USER
                  }
                  className="w-full rounded-xl bg-teal-700 py-2.5 text-sm font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
                >
                  {creating ? "클럽 생성 중..." : "클럽 만들고 입장하기"}
                </button>
              </div>
            </form>
          ))}

        {/* TAB 1: My Activity & Joined Clubs */}
        {activeTab === "my" && (
          <div className="space-y-4">
            {supabaseConfigured && !user ? (
              <section className="space-y-3 rounded-2xl border border-slate-300/80 bg-white p-5 text-center shadow-sm">
                <h2 className="text-sm font-bold text-slate-900">
                  카카오 로그인 후 내 활동 · 클럽을 모아보세요
                </h2>
                <p className="text-xs leading-relaxed text-slate-600">
                  가입한 클럽 바로가기, 참여 예정 모임, 미입금 정산·회비, 게스트
                  신청 현황을 한눈에 확인할 수 있습니다.
                </p>
                <div className="pt-1">
                  <KakaoLoginButton nextPath="/?tab=my" />
                </div>
              </section>
            ) : (
              <>
                {/* My Activity Card (Inline Tabs) */}
                <MyActivityBoard
                  embedded
                  activity={resolvedMyActivity}
                  supabaseConfigured={supabaseConfigured}
                  loading={loadingMyActivity}
                  onRefresh={supabaseConfigured ? loadMyActivity : undefined}
                />

                {/* My Joined Clubs */}
                {supabaseConfigured && (
                  <section className="rounded-2xl border border-teal-300/80 bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                      <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-teal-900">
                        <span className="h-2 w-2 rounded-full bg-teal-600" />
                        내 가입 클럽 ({myJoinedClubs.length})
                      </h2>
                    </div>
                    {myJoinedClubs.length === 0 ? (
                      <div className="mt-2.5 space-y-2.5 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                        <p>아직 가입하거나 신청한 클럽이 없습니다.</p>
                        <div className="flex flex-wrap justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => selectTab("clubs")}
                            className="rounded-xl bg-teal-700 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-teal-800"
                          >
                            클럽 찾아보기
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowCreate(true)}
                            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100"
                          >
                            새 클럽 만들기
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2.5 space-y-2">
                        {myJoinedClubs.map((club) => (
                          <ClubDirectoryCard
                            key={`my-${club.id}`}
                            club={club}
                            highlight
                            isAuthenticated={Boolean(user)}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* My Custom Clubs (local demo) */}
                {customClubs.length > 0 && (
                  <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                    <h2 className="border-b border-slate-100 pb-2 text-xs font-bold tracking-wide text-slate-600 uppercase">
                      로컬 데모 클럽
                    </h2>
                    <div className="mt-2.5 space-y-2">
                      {customClubs.map((club) => (
                        <Link
                          key={club.slug}
                          href={`/c/${club.slug}`}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 transition hover:border-teal-200 hover:bg-teal-50/40"
                        >
                          <div>
                            <p className="text-sm font-bold text-slate-900">{club.name}</p>
                            <p className="text-xs text-slate-500">/c/{club.slug}</p>
                          </div>
                          <ArrowRight className="h-4 w-4 text-teal-700" />
                        </Link>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 2: Guest Recruiting Sessions Feed */}
        {activeTab === "guests" &&
          (supabaseConfigured ? (
            <section className="rounded-2xl border border-amber-300/80 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2 border-b border-amber-100 pb-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-amber-900">
                    <UserPlus className="h-3.5 w-3.5 text-amber-600" />
                    게스트 모집 모임 ({filteredGuestSessions.length})
                  </h2>
                  {guestRegionFilter !== "all" && guestRegionSource === "profile" && (
                    <span className="rounded-md bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                      내 지역 자동 적용
                    </span>
                  )}
                  {guestRegionFilter !== "all" && guestRegionSource === "club" && (
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      가입 클럽 지역 적용
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (user) {
                        setGuestAlertModalOpen(true);
                      } else {
                        setShowGuestAlertLoginHint((prev) => !prev);
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100"
                  >
                    <BellRing className="h-3 w-3 text-amber-600" />
                    <span>맞춤 알림</span>
                    {user && activeGuestAlertCount > 0 && (
                      <span className="rounded-full bg-amber-600 px-1.5 py-0.2 text-[9px] leading-tight font-extrabold text-white">
                        {activeGuestAlertCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadGuestSessions()}
                    disabled={loadingGuestSessions}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${loadingGuestSessions ? "animate-spin" : ""}`}
                    />
                    새로고침
                  </button>
                </div>
              </div>

              {!user && (
                <div className="mt-2.5 rounded-xl border border-teal-100 bg-teal-50/70 px-3 py-2 text-[11px] text-teal-950">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-bold">클럽 가입 없이 바로 참여</span>
                    <span className="text-[10px] font-medium text-teal-700">
                      ① 지역·NTRP 신청 → ② 승인 알림 → ③ 코트·정산 확인
                    </span>
                  </div>
                </div>
              )}

              {!user && showGuestAlertLoginHint && (
                <div className="mt-2.5 space-y-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs">
                  <p className="font-bold text-amber-950">
                    내 지역·NTRP 게스트 모집이 올라오면 바로 알려드려요
                  </p>
                  <p className="text-[11px] leading-relaxed text-amber-900/90">
                    카카오 로그인 후 지역·실력·요일 조건을 저장하면 새 게스트 모임 등록 시 맞춤 알림을 받을 수 있습니다.
                  </p>
                  <KakaoLoginButton
                    nextPath={`${basePath}?tab=guests&guest_alerts=1`}
                    label="카카오 로그인하고 게스트 알림 받기"
                  />
                </div>
              )}

              <div className="mt-2.5 flex items-center gap-1.5">
                <select
                  aria-label="게스트 모집 지역 필터"
                  value={guestRegionFilter}
                  onChange={(e) => {
                    setGuestRegionFilter(e.target.value);
                    setGuestListVisibleCount(10);
                    setGuestRegionManual(true);
                    setGuestRegionSource("manual");
                  }}
                  className="min-w-0 flex-1 rounded-xl border border-amber-200 bg-amber-50/40 px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-teal-600"
                >
                  <option value="all">전체 지역</option>
                  {KOREA_REGIONS.map((reg) => (
                    <option key={reg} value={reg}>
                      {reg}
                    </option>
                  ))}
                </select>
                <div className="flex shrink-0 rounded-xl bg-slate-100 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setGuestViewMode("list")}
                    aria-pressed={guestViewMode === "list"}
                    className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 transition ${
                      guestViewMode === "list" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                    }`}
                  >
                    <List className="h-3 w-3" />
                    목록
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuestViewMode("map")}
                    aria-pressed={guestViewMode === "map"}
                    className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 transition ${
                      guestViewMode === "map" ? "bg-white text-teal-800 shadow-2xs" : "text-slate-500"
                    }`}
                  >
                    <MapIcon className="h-3 w-3" />
                    지도
                  </button>
                </div>
                {guestRegionFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => {
                      setGuestRegionFilter("all");
                      setGuestRegionManual(true);
                      setGuestRegionSource("manual");
                    }}
                    className="shrink-0 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    전체 보기
                  </button>
                )}
              </div>

              <div className="mt-2 flex items-center gap-1.5">
                <div className="relative min-w-0 flex-1">
                  <select
                    aria-label="게스트 요일 필터"
                    value={guestDayFilter}
                    onChange={(e) => {
                      setGuestDayFilter(e.target.value as GuestDayFilter);
                      setGuestListVisibleCount(10);
                    }}
                    className={cn(
                      "w-full appearance-none truncate rounded-xl border py-1.5 pl-2.5 pr-6 text-[11px] font-semibold outline-none transition",
                      guestDayFilter !== "all"
                        ? "border-teal-200 bg-teal-50/70 text-teal-800"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    )}
                  >
                    <option value="all">요일 · 전체</option>
                    <option value="weekday">요일 · 평일</option>
                    <option value="weekend">요일 · 주말</option>
                  </select>
                  <ChevronDown
                    className={cn(
                      "pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2",
                      guestDayFilter !== "all" ? "text-teal-700" : "text-slate-400"
                    )}
                  />
                </div>

                <div className="relative min-w-0 flex-1">
                  <select
                    aria-label="게스트 NTRP 필터"
                    value={guestNtrpFilter}
                    onChange={(e) => {
                      setGuestNtrpFilter(e.target.value as GuestNtrpFilter);
                      setGuestListVisibleCount(10);
                    }}
                    className={cn(
                      "w-full appearance-none truncate rounded-xl border py-1.5 pl-2.5 pr-6 text-[11px] font-semibold outline-none transition",
                      guestNtrpFilter !== "all"
                        ? "border-teal-200 bg-teal-50/70 text-teal-800"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    )}
                  >
                    <option value="all">NTRP · 전체</option>
                    <option value="under_2_5">NTRP · ~2.5</option>
                    <option value="2_5_to_3_5">NTRP · 2.5~3.5</option>
                    <option value="over_3_5">NTRP · 3.5+</option>
                  </select>
                  <ChevronDown
                    className={cn(
                      "pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2",
                      guestNtrpFilter !== "all" ? "text-teal-700" : "text-slate-400"
                    )}
                  />
                </div>

                <div className="relative min-w-0 flex-1">
                  <select
                    aria-label="게스트 비용 필터"
                    value={guestFeeFilter}
                    onChange={(e) => {
                      setGuestFeeFilter(e.target.value as GuestFeeFilter);
                      setGuestListVisibleCount(10);
                    }}
                    className={cn(
                      "w-full appearance-none truncate rounded-xl border py-1.5 pl-2.5 pr-6 text-[11px] font-semibold outline-none transition",
                      guestFeeFilter !== "all"
                        ? "border-teal-200 bg-teal-50/70 text-teal-800"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    )}
                  >
                    <option value="all">비용 · 전체</option>
                    <option value="free">비용 · 무료</option>
                    <option value="under_15000">비용 · 1.5만 이하</option>
                    <option value="split_n">비용 · 1/N 정산</option>
                  </select>
                  <ChevronDown
                    className={cn(
                      "pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2",
                      guestFeeFilter !== "all" ? "text-teal-700" : "text-slate-400"
                    )}
                  />
                </div>

                {hasActiveGuestSubFilter && (
                  <button
                    type="button"
                    aria-label="게스트 세부 필터 초기화"
                    onClick={() => {
                      setGuestDayFilter("all");
                      setGuestNtrpFilter("all");
                      setGuestFeeFilter("all");
                      setGuestListVisibleCount(10);
                    }}
                    className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {filteredGuestSessions.length === 0 ? (
                <div className="mt-2.5 space-y-2 rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                  <p>
                    {guestRegionFilter !== "all"
                      ? `${guestRegionFilter} 지역의 게스트 모집 모임이 없습니다.`
                      : "현재 외부 게스트를 모집 중인 모임이 없습니다."}
                  </p>
                  {guestRegionFilter !== "all" && guestSessions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setGuestRegionFilter("all");
                        setGuestRegionManual(true);
                        setGuestRegionSource("manual");
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-amber-700"
                    >
                      전체 지역 보기 ({guestSessions.length})
                    </button>
                  )}
                  {user ? (
                    <button
                      type="button"
                      onClick={() => setGuestAlertModalOpen(true)}
                      className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100"
                    >
                      <BellRing className="h-3.5 w-3.5 text-amber-600" />
                      이 조건으로 새 게스트 모집 알림 받기
                    </button>
                  ) : (
                    <div className="mx-auto max-w-xs space-y-1.5 pt-1">
                      <p className="text-[11px] font-semibold text-slate-600">
                        새 게스트 모집이 열리면 놓치지 말고 알림 받아보세요
                      </p>
                      <KakaoLoginButton
                        nextPath={`${basePath}?tab=guests&guest_alerts=1`}
                        label="카카오 로그인하고 게스트 알림 받기"
                      />
                    </div>
                  )}
                </div>
              ) : guestViewMode === "map" ? (
                <GuestRecruitMapView
                  sessions={filteredGuestSessions}
                  regionFilter={guestRegionFilter}
                  myGuestRequests={myActivity.guestRequests}
                  guestAppliedIds={guestAppliedIds}
                  onGuestApplied={(sessionId, applicantName) => {
                    setGuestAppliedIds((prev) => ({
                      ...prev,
                      [sessionId]: applicantName,
                    }));
                    void loadMyActivity();
                  }}
                />
              ) : (
                <div className="mt-2.5 space-y-2.5">
                  {sliceVisibleItems(filteredGuestSessions, guestListVisibleCount).visibleItems.map((item) => {
                    const isOpen = activeGuestSessionId === item.id;
                    const existingGuestReq = myActivity.guestRequests.find(
                      (req) =>
                        req.sessionId === item.id &&
                        (req.status === "pending" || req.status === "approved")
                    );
                    const appliedName =
                      guestAppliedIds[item.id] ?? existingGuestReq?.name;
                    const appliedStatus = existingGuestReq?.status ?? "pending";
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-amber-100 bg-amber-50/35 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200">
                                {item.clubName}
                              </span>
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                {item.clubRegion}
                              </span>
                              {!item.clubIsPublic && (
                                <span className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                  <Lock className="h-2.5 w-2.5" />
                                  비공개 클럽
                                </span>
                              )}
                              <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                {formatSessionTypeLabel(item.type)}
                              </span>
                            </div>
                            <h3 className="mt-1.5 truncate text-sm font-bold text-slate-900">
                              {item.title}
                            </h3>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                              <span className="inline-flex items-center gap-1">
                                <CalendarDays className="h-3 w-3 text-slate-400" />
                                {formatSessionDate(item.startsAt)} ·{" "}
                                {formatTimeRange(item.startsAt, item.endsAt)}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3 text-slate-400" />
                                {item.location}
                                {item.courtInfo ? ` · ${item.courtInfo}` : ""}
                              </span>
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                              <span className="rounded-md bg-teal-50 px-1.5 py-0.5 text-teal-800 ring-1 ring-teal-200/80">
                                {formatGuestNtrpRange(item.minNtrp, item.maxNtrp)}
                              </span>
                              {(() => {
                                const envTag = extractCourtEnvironmentTag(
                                  item.courtInfo,
                                  item.title
                                );
                                if (!envTag) return null;
                                return (
                                  <span
                                    className={cn(
                                      "rounded-md px-1.5 py-0.5 ring-1",
                                      envTag === "실내"
                                        ? "bg-sky-50 text-sky-800 ring-sky-200"
                                        : "bg-emerald-50 text-emerald-800 ring-emerald-200"
                                    )}
                                  >
                                    {envTag}
                                  </span>
                                );
                              })()}
                              <span className="rounded-md bg-white px-1.5 py-0.5 text-slate-700 ring-1 ring-slate-200">
                                {formatSessionFeeSummary({
                                  feeType: item.feeType,
                                  memberFee: item.memberFee,
                                  guestFee: item.guestFee,
                                })}
                              </span>
                              <span className="rounded-md bg-white px-1.5 py-0.5 text-slate-600 ring-1 ring-slate-200">
                                확정 {item.confirmedCount}/{item.capacity}명
                              </span>
                              {item.guestSlots && (
                                <span className="rounded-md bg-amber-100/80 px-1.5 py-0.5 text-amber-900">
                                  게스트 {item.guestSlots}명 모집
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="mt-2.5 flex items-center gap-2">
                          {appliedName ? (
                            <span
                              className={cn(
                                "flex-1 rounded-xl px-3 py-1.5 text-center text-[11px] font-bold ring-1",
                                appliedStatus === "approved"
                                  ? "bg-teal-50 text-teal-800 ring-teal-200"
                                  : "bg-emerald-50 text-emerald-800 ring-emerald-200"
                              )}
                            >
                              {appliedStatus === "approved"
                                ? `${appliedName}님 게스트 승인 완료`
                                : `${appliedName}님 신청 완료 (운영진 확인 대기)`}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setActiveGuestSessionId((prev) =>
                                  prev === item.id ? null : item.id
                                )
                              }
                              className="flex-1 rounded-xl bg-amber-600 py-1.5 text-xs font-bold text-white transition hover:bg-amber-700"
                            >
                              {isOpen ? "신청서 닫기" : "게스트 신청하기"}
                            </button>
                          )}
                          <Link
                            href={`/c/${item.clubSlug}/sessions/${item.id}`}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            상세
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        </div>

                        {isOpen && !appliedName && (
                          <div className="mt-2.5">
                            <GuestApplyForm
                              clubId={item.clubId}
                              sessionId={item.id}
                              feeType={item.feeType}
                              guestFee={item.guestFee}
                              nextPath={basePath}
                              onSuccess={(applicantName) => {
                                setGuestAppliedIds((prev) => ({
                                  ...prev,
                                  [item.id]: applicantName,
                                }));
                                setActiveGuestSessionId(null);
                                void loadMyActivity();
                              }}
                              onCancel={() => setActiveGuestSessionId(null)}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <LoadMoreFooter
                    totalCount={filteredGuestSessions.length}
                    visibleCount={guestListVisibleCount}
                    initialCount={10}
                    step={10}
                    onLoadMore={() =>
                      setGuestListVisibleCount((c) =>
                        getNextVisibleCount(c, 10, filteredGuestSessions.length)
                      )
                    }
                    onCollapse={() => setGuestListVisibleCount(10)}
                  />
                </div>
              )}
            </section>
          ) : (
            <section className="rounded-2xl border border-amber-300/80 bg-white p-5 text-center shadow-sm">
              <p className="text-sm font-bold text-slate-900">
                실시간 게스트 모집 피드는 DB 연결 후 표시됩니다
              </p>
              <p className="mt-1 text-xs text-slate-600">
                지금은 강남 랠리방 데모에서 게스트 모집 및 신청 흐름을 체험해 보실 수
                있습니다.
              </p>
              <Link
                href={`/c/${siteConfig.defaultClubSlug}/sessions`}
                className="mt-3 inline-flex items-center gap-1 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-amber-700"
              >
                데모 클럽 모임 보러가기
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </section>
          ))}

        {/* TAB 3: Active Clubs Directory & Invite Code */}
        {activeTab === "clubs" && (
          <div className="space-y-4">
            {supabaseConfigured && (
              <section className="rounded-2xl border border-emerald-300/80 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between border-b border-emerald-100 pb-2.5">
                  <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-emerald-800">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    운영 중인 클럽 ({filteredClubs.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      void refreshLiveClubs();
                      void loadGuestSessions();
                      void loadMyActivity();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    <RefreshCw className="h-3 w-3" />
                    새로고침
                  </button>
                </div>

                {visibleDirectoryClubs.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        aria-label="클럽명 지역 소개 검색"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setClubListVisibleCount(12);
                        }}
                        placeholder="클럽명 · 지역 · 소개 검색"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-1.5 pr-3 pl-8 text-xs outline-none focus:border-teal-600 focus:bg-white"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="지역 필터"
                        value={regionFilter}
                        onChange={(e) => {
                          setRegionFilter(e.target.value);
                          setClubListVisibleCount(12);
                        }}
                        className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-teal-600"
                      >
                        <option value="all">전체 지역</option>
                        {KOREA_REGIONS.map((reg) => (
                          <option key={reg} value={reg}>
                            {reg}
                          </option>
                        ))}
                      </select>
                      <div className="flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => {
                            setVisibilityFilter("all");
                            setClubListVisibleCount(12);
                          }}
                          className={`rounded-lg px-2.5 py-1 transition ${
                            visibilityFilter === "all"
                              ? "bg-white text-slate-900 shadow-2xs"
                              : "text-slate-500"
                          }`}
                        >
                          전체
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVisibilityFilter("public");
                            setClubListVisibleCount(12);
                          }}
                          className={`rounded-lg px-2.5 py-1 transition ${
                            visibilityFilter === "public"
                              ? "bg-white text-slate-900 shadow-2xs"
                              : "text-slate-500"
                          }`}
                        >
                          공개만
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setRecruitingOnly((v) => !v);
                          setClubListVisibleCount(12);
                        }}
                        className={`shrink-0 rounded-xl px-2.5 py-1.5 text-[11px] font-bold ring-1 transition ${
                          recruitingOnly
                            ? "bg-lime-100 text-teal-900 ring-lime-300"
                            : "bg-slate-50 text-slate-600 ring-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        회원 모집중
                      </button>
                    </div>
                  </div>
                )}

                {visibleDirectoryClubs.length === 0 ? (
                  <p className="mt-2 text-xs leading-relaxed text-slate-500">
                    현재 홈 목록에 표시 중인 클럽이 없습니다. 위{" "}
                    <strong>새 클럽 / 오픈채팅방 만들기</strong>로 첫 클럽을 만들거나 초대 코드로 입장해 보세요!
                  </p>
                ) : filteredClubs.length === 0 ? (
                  <p className="mt-3 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                    조건에 맞는 클럽이 없습니다.
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {sliceVisibleItems(filteredClubs, clubListVisibleCount).visibleItems.map((club) => (
                      <ClubDirectoryCard
                        key={club.id}
                        club={club}
                        isAuthenticated={Boolean(user)}
                      />
                    ))}
                    <LoadMoreFooter
                      totalCount={filteredClubs.length}
                      visibleCount={clubListVisibleCount}
                      initialCount={12}
                      step={12}
                      unitLabel="개"
                      onLoadMore={() =>
                        setClubListVisibleCount((c) =>
                          getNextVisibleCount(c, 12, filteredClubs.length)
                        )
                      }
                      onCollapse={() => setClubListVisibleCount(12)}
                    />
                  </div>
                )}
              </section>
            )}

            {/* My Custom Clubs (if created in local demo) */}
            {customClubs.length > 0 && (
              <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
                <h2 className="border-b border-slate-100 pb-2 text-xs font-bold tracking-wide text-slate-600 uppercase">
                  로컬 데모 클럽
                </h2>
                <div className="mt-2.5 space-y-2">
                  {customClubs.map((club) => (
                    <Link
                      key={club.slug}
                      href={`/c/${club.slug}`}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 transition hover:border-teal-200 hover:bg-teal-50/40"
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-900">{club.name}</p>
                        <p className="text-xs text-slate-500">/c/{club.slug}</p>
                      </div>
                      <ArrowRight className="h-4 w-4 text-teal-700" />
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Invite code quick join */}
            <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
              <h2 className="border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">
                초대 코드로 바로 이동
              </h2>
              <form onSubmit={handleInviteGo} className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  aria-label="초대 코드 또는 슬러그"
                  value={inviteInput}
                  onChange={(e) => {
                    setInviteInput(e.target.value);
                    if (inviteError) setInviteError(null);
                  }}
                  placeholder="예: GN-RALLY 또는 슬러그"
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
                <button
                  type="submit"
                  disabled={inviteLoading}
                  className="shrink-0 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                >
                  {inviteLoading ? "확인 중..." : "입장"}
                </button>
              </form>
              {inviteError && (
                <p
                  role="alert"
                  className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
                >
                  {inviteError}
                </p>
              )}
            </section>
          </div>
        )}

        {/* Core Features Grid (collapsible for signed-in returning users) */}
        {user ? (
          <details className="rounded-2xl border border-slate-300/80 bg-white shadow-sm">
            <summary className="cursor-pointer px-4 py-3 text-xs font-bold text-slate-700 hover:text-teal-800">
              TennisWe 주요 기능 안내 보기
            </summary>
            <div className="divide-y divide-slate-100 border-t border-slate-100 px-2 pb-2">
              {TENNISWE_FEATURES.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedFeatureId(item.id)}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-teal-50/50"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-100">
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        {item.desc}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[11px] font-bold text-teal-700">
                      상세
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          </details>
        ) : (
          <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h2 className="text-sm font-bold text-slate-900">
                클럽·오픈채팅방 맞춤 5대 기능
              </h2>
              <span className="text-[11px] font-semibold text-teal-700">
                항목 선택 시 상세 보기
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {TENNISWE_FEATURES.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedFeatureId(item.id)}
                    className="flex w-full items-center gap-3 rounded-xl px-1 py-3 text-left transition first:pt-3 hover:bg-teal-50/50"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-100">
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        {item.desc}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[11px] font-bold text-teal-700">
                      상세
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <FeatureGuideModal
          featureId={selectedFeatureId}
          onClose={() => setSelectedFeatureId(null)}
          onSelectFeature={(id) => setSelectedFeatureId(id)}
        />

        {guestAlertModalOpen && (
          <GuestAlertManagerModal
            open={guestAlertModalOpen}
            onClose={() => setGuestAlertModalOpen(false)}
            initialRegion={guestRegionFilter}
            openGuestSessions={guestSessions}
            onCountChange={setActiveGuestAlertCount}
          />
        )}

        <footer className="border-t border-slate-200/80 pt-4 pb-2 text-center text-[11px] text-slate-500">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link href="/privacy" className="font-semibold hover:text-slate-800 hover:underline">
              개인정보처리방침
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/terms" className="hover:text-slate-800 hover:underline">
              이용약관
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/account-deletion" className="hover:text-slate-800 hover:underline">
              계정 삭제 안내
            </Link>
          </div>
          <p className="mt-1.5 text-[10px] text-slate-400">
            © {siteConfig.name} · {siteConfig.contactEmail}
          </p>
        </footer>
      </div>
    </div>
  );
}

function ClubDirectoryCard({
  club,
  highlight = false,
  isAuthenticated,
}: {
  club: Club;
  highlight?: boolean;
  isAuthenticated: boolean;
}) {
  const showMemberCount = canViewClubMemberCount({
    isAuthenticated,
    isPublic: club.isPublic,
    isJoinedMember: club.myMemberStatus === "active",
  });
  const memberBadge =
    club.myMemberStatus === "pending"
      ? { label: "승인대기", cls: "bg-amber-100 text-amber-800" }
      : club.myMemberStatus === "active"
        ? club.myRole === "owner"
          ? { label: "방장", cls: "bg-teal-100 text-teal-800" }
          : club.myRole === "admin"
            ? { label: "운영진", cls: "bg-teal-100 text-teal-800" }
            : { label: "가입됨", cls: "bg-emerald-100 text-emerald-800" }
        : null;

  const directoryHidden = isClubDirectoryHidden(club);

  return (
    <Link
      href={`/c/${club.slug}`}
      className={
        highlight
          ? "flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50/50 px-3.5 py-2.5 transition hover:border-teal-400 hover:bg-teal-50"
          : "flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50/40 px-3.5 py-2.5 transition hover:border-emerald-300 hover:bg-emerald-50"
      }
    >
      <div className="min-w-0 pr-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="truncate text-sm font-bold text-slate-900">{club.name}</p>
          {club.region && (
            <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
              {club.region}
            </span>
          )}
          {!club.isPublic && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
              <Lock className="h-2.5 w-2.5" />
              비공개
            </span>
          )}
          {club.isRecruitingMembers && (
            <span className="shrink-0 rounded bg-lime-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-900 ring-1 ring-lime-300">
              회원 모집중
            </span>
          )}
          {directoryHidden && (
            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200">
              홈 미노출
            </span>
          )}
          {memberBadge && (
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${memberBadge.cls}`}
            >
              {memberBadge.label}
            </span>
          )}
        </div>
        <p className="mt-0.5 truncate text-xs text-slate-500">
          {club.isRecruitingMembers && club.recruitmentNote
            ? club.recruitmentNote
            : club.description || "오픈채팅방 테니스 클럽"}
          {showMemberCount &&
          typeof club.memberCount === "number" &&
          club.memberCount > 0
            ? ` · 회원 ${club.memberCount}명`
            : ""}
          {directoryHidden ? " · 모임 등록 시 홈 목록 복귀" : ""}
        </p>
      </div>
      <ArrowRight className="h-4 w-4 shrink-0 text-emerald-700" />
    </Link>
  );
}
