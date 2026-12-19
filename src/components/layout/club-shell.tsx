"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  Clock,
  Home,
  Lock,
  MapPin,
  Pencil,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Trophy,
  UserPlus,
  Wallet,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { KakaoLoginButton } from "@/components/auth/kakao-login-button";
import { FirstLoginProfileModal } from "@/components/profile/first-login-profile-modal";
import { NtrpGuideHelper } from "@/components/profile/ntrp-guide-helper";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { GuestApplyForm } from "@/components/session/guest-apply-form";
import { CareerStartInput } from "@/components/ui/career-start-input";
import { NumericInput } from "@/components/ui/numeric-input";
import { siteConfig } from "@/config/site";
import { buildClubInviteShareUrl } from "@/lib/community";
import { fetchPublicGuestSessionLive } from "@/lib/supabase/club-repository";
import {
  careerMonthsToStartYm,
  careerStartYmToMonths,
  cn,
  formatLoginIdentity,
  formatNtrp,
  formatSessionDate,
  formatSessionFeeSummary,
  formatSessionTypeLabel,
  formatTimeRange,
  getErrorMessage,
  resolveEffectiveCareerMonths,
} from "@/lib/utils";
import type {
  DemoRole,
  Gender,
  GuestRecruitSessionItem,
  Hand,
} from "@/types/domain";

interface ClubShellProps {
  slug: string;
  children: ReactNode;
}

const ROLE_OPTIONS: { value: DemoRole; label: string }[] = [
  { value: "admin", label: "운영진" },
  { value: "member", label: "정회원" },
  { value: "guest", label: "게스트" },
  { value: "anonymous", label: "비로그인" },
];

export function ClubShell({ slug, children }: ClubShellProps) {
  const pathname = usePathname();
  const {
    user,
    displayName: authDisplayName,
    isLiveAuth,
    isPlatformAdmin,
    userProfile,
    profileLoaded,
    profileRevision,
    openProfileModal,
    updateUserProfile,
  } = useAuth();
  const {
    role,
    setRole,
    resolveSnapshot,
    resetClubSnapshot,
    ensureClubLoaded,
    refreshClub,
    getClubMode,
    getClubGateInfo,
    getMyMember,
    getEffectiveRole,
    loadingClubSlug,
    joinClub,
    updateMemberProfile,
  } = useDemo();

  const [linkCopied, setLinkCopied] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  // Join club inline form state for live clubs (never auto-fill Kakao name as open-chat nickname)
  const [joinNickname, setJoinNickname] = useState("");
  const [joinInviteCode, setJoinInviteCode] = useState("");
  const [inviteCodePrefilled, setInviteCodePrefilled] = useState(false);
  const [joinDepositorName, setJoinDepositorName] = useState("");
  const [joinGender, setJoinGender] = useState<Gender>("M");
  const [joinNtrp, setJoinNtrp] = useState(3.0);
  const [joinAutoFilledFor, setJoinAutoFilledFor] = useState<string | null>(null);
  const [joiningClub, setJoiningClub] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // My profile editor state
  const [showProfileEdit, setShowProfileEdit] = useState(false);
  const [editNickname, setEditNickname] = useState("");
  const [editDepositorName, setEditDepositorName] = useState("");
  const [editGender, setEditGender] = useState<Gender>("M");
  const [editNtrp, setEditNtrp] = useState(3.0);
  const [editCareerMonths, setEditCareerMonths] = useState(24);
  const [editCareerStartYm, setEditCareerStartYm] = useState(() =>
    careerMonthsToStartYm(24)
  );
  const [editHand, setEditHand] = useState<Hand>("R");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);
  const lastSyncedRevisionRef = useRef(profileRevision);

  const snapshot = resolveSnapshot(slug);
  const gateInfo = getClubGateInfo(slug);
  const mode = getClubMode(slug);
  const myMember = getMyMember(slug);
  const isLoading = loadingClubSlug === slug && !snapshot && !gateInfo;
  const isClubMissing = !isLoading && !snapshot && !gateInfo;
  const clubName = snapshot?.club.name ?? gateInfo?.name ?? (isClubMissing ? "클럽 없음" : slug);
  const clubRegion = snapshot?.club.region || gateInfo?.region || "";
  const clubIsRecruiting = Boolean(
    snapshot?.club.isRecruitingMembers || gateInfo?.isRecruitingMembers
  );
  const clubDescription =
    snapshot?.club.description || gateInfo?.description || "";
  const clubIsPrivate = snapshot
    ? !snapshot.club.isPublic
    : gateInfo
      ? !gateInfo.isPublic
      : false;
  const isPrivateBlocked =
    mode === "live"
      ? Boolean(!snapshot && gateInfo && !gateInfo.isPublic && gateInfo.myStatus !== "active")
      : Boolean(snapshot && !snapshot.club.isPublic && (role === "anonymous" || role === "guest"));

  // When a private club exposes a specific session for guest recruitment, allow viewing/applying via direct session URL
  const [publicGuestSession, setPublicGuestSession] =
    useState<GuestRecruitSessionItem | null>(null);
  const [loadingPublicGuestSession, setLoadingPublicGuestSession] = useState(false);

  useEffect(() => {
    const match = pathname.match(/^\/c\/[^/]+\/sessions\/(\d+)$/);
    if (!isPrivateBlocked || mode !== "live" || !match) {
      setPublicGuestSession(null);
      return;
    }
    const targetSessionId = Number(match[1]);
    let cancelled = false;
    setLoadingPublicGuestSession(true);
    void fetchPublicGuestSessionLive(slug, targetSessionId)
      .then((item) => {
        if (!cancelled) {
          setPublicGuestSession(item);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPublicGuestSession(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingPublicGuestSession(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isPrivateBlocked, mode, pathname, slug]);

  useEffect(() => {
    const codeParam = new URLSearchParams(window.location.search).get("code");
    if (codeParam) {
      setJoinInviteCode(codeParam);
      setInviteCodePrefilled(true);
    }
  }, [slug]);

  useEffect(() => {
    void ensureClubLoaded(slug, { maxAgeMs: 2000 });
  }, [slug, pathname, user?.id, ensureClubLoaded]);

  useEffect(() => {
    if (profileRevision === lastSyncedRevisionRef.current) return;
    lastSyncedRevisionRef.current = profileRevision;
    if (mode === "live") {
      void refreshClub(slug, { silent: true });
    }
  }, [mode, profileRevision, refreshClub, slug]);

  useEffect(() => {
    if (!user || !profileLoaded) return;
    const syncKey = `${user.id}:${profileRevision}`;
    if (joinAutoFilledFor === syncKey) return;
    if (userProfile.gender === "M" || userProfile.gender === "F") {
      setJoinGender(userProfile.gender);
    }
    if (userProfile.ntrp != null) {
      setJoinNtrp(userProfile.ntrp);
    }
    setJoinAutoFilledFor(syncKey);
  }, [joinAutoFilledFor, profileLoaded, profileRevision, user, userProfile]);

  useEffect(() => {
    if (mode !== "live") return;

    const syncSilently = () => {
      if (document.visibilityState === "visible") {
        void refreshClub(slug, { silent: true });
      }
    };

    window.addEventListener("focus", syncSilently);
    document.addEventListener("visibilitychange", syncSilently);
    const intervalId = window.setInterval(syncSilently, 15000);

    return () => {
      window.removeEventListener("focus", syncSilently);
      document.removeEventListener("visibilitychange", syncSilently);
      window.clearInterval(intervalId);
    };
  }, [mode, slug, refreshClub]);

  useEffect(() => {
    if (authDisplayName && !joinDepositorName) {
      setJoinDepositorName(authDisplayName);
    }
  }, [authDisplayName, joinDepositorName]);

  useEffect(() => {
    if (typeof document !== "undefined" && clubName) {
      document.title = `${clubName} | ${siteConfig.name}`;
    }
  }, [clubName]);

  const base = `/c/${slug}`;
  const tabs = [
    { href: base, label: "홈", icon: Home, exact: true },
    { href: `${base}/sessions`, label: "모임", icon: CalendarDays, exact: false },
    { href: `${base}/bracket`, label: "대진표", icon: Trophy, exact: false },
    { href: `${base}/ranking`, label: "랭킹", icon: BarChart3, exact: false },
    { href: `${base}/settlements`, label: "회비/관리", icon: Wallet, exact: false },
  ];

  async function handleShareLink() {
    const origin =
      typeof window !== "undefined" ? window.location.origin : siteConfig.siteUrl;
    const effectiveRole = snapshot ? getEffectiveRole(slug) : role;
    const includeCode = Boolean(
      snapshot &&
        !snapshot.club.isPublic &&
        (effectiveRole === "admin" || effectiveRole === "member")
    );
    const shareUrl = buildClubInviteShareUrl(
      origin,
      slug,
      snapshot?.club.inviteCode,
      includeCode
    );

    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      setLinkCopied(false);
    }
  }

  async function handleJoinClubSubmit(e: FormEvent) {
    e.preventDefault();
    const canJoinWithoutCode = Boolean(gateInfo?.allowJoinWithoutInvite);
    if (isPrivateBlocked && !canJoinWithoutCode && !joinInviteCode.trim()) {
      setJoinError("비공개 클럽 초대코드를 입력해 주세요.");
      return;
    }
    if (!joinNickname.trim()) {
      setJoinError("오픈채팅방에서 사용하는 닉네임을 입력해 주세요.");
      return;
    }
    setJoiningClub(true);
    setJoinError(null);
    try {
      await joinClub(slug, {
        nickname: joinNickname.trim(),
        depositorName: joinDepositorName.trim() || authDisplayName || "",
        inviteCode: isPrivateBlocked ? joinInviteCode.trim() : undefined,
        gender: joinGender,
        ntrp: joinNtrp,
        careerMonths: resolveEffectiveCareerMonths(
          userProfile.careerMonths ?? 24,
          userProfile.careerStartYm
        ),
        hand: userProfile.hand ?? "R",
      });
      await updateUserProfile({
        gender: joinGender,
        ntrp: joinNtrp,
      });
    } catch (err) {
      setJoinError(getErrorMessage(err, "가입 중 오류가 발생했습니다."));
    } finally {
      setJoiningClub(false);
    }
  }

  function openMyProfileEditor() {
    if (!myMember) return;
    setEditNickname(myMember.nickname);
    setEditDepositorName(myMember.depositorName || authDisplayName || "");
    setEditGender(myMember.gender);
    setEditNtrp(myMember.ntrp);
    const ym =
      myMember.careerStartYm || careerMonthsToStartYm(myMember.careerMonths);
    setEditCareerStartYm(ym);
    setEditCareerMonths(careerStartYmToMonths(ym) ?? myMember.careerMonths);
    setEditHand(myMember.hand);
    setProfileFeedback(null);
    setShowProfileEdit((prev) => !prev);
  }

  async function handleSaveMyProfile(e: FormEvent) {
    e.preventDefault();
    if (!myMember) return;
    setSavingProfile(true);
    setProfileFeedback(null);
    const resolvedMonths =
      careerStartYmToMonths(editCareerStartYm) ?? editCareerMonths;
    try {
      await updateMemberProfile(slug, myMember.id, {
        nickname: editNickname.trim(),
        depositorName: editDepositorName.trim(),
        gender: editGender,
        ntrp: editNtrp,
        careerMonths: resolvedMonths,
        careerStartYm: editCareerStartYm,
        hand: editHand,
      });
      await updateUserProfile({
        gender: editGender,
        ntrp: editNtrp,
        careerMonths: resolvedMonths,
        careerStartYm: editCareerStartYm,
        hand: editHand,
      });
      setShowProfileEdit(false);
      setProfileFeedback(
        "✅ 내 프로필이 저장되었습니다. 성별·NTRP·구력·주손이 전체 클럽에도 자동 동기화되었습니다."
      );
    } catch (err) {
      setProfileFeedback(
        getErrorMessage(err, "프로필 수정 중 오류가 발생했습니다.")
      );
    } finally {
      setSavingProfile(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-slate-100 shadow-xl shadow-slate-300/60">
      <FirstLoginProfileModal />
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 pt-3 pb-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/"
              aria-label="전체 허브로 이동"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-lime-400 ring-2 ring-teal-700" />
              <span className="text-xs font-bold tracking-tight text-teal-700">
                {siteConfig.name}
              </span>
              {mode === "demo" && !isClubMissing && (
                <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200">
                  DEMO
                </span>
              )}
              {isPlatformAdmin && (
                <Link
                  href="/admin"
                  title="플랫폼 운영 모니터링"
                  aria-label="플랫폼 운영 모니터링"
                  className="inline-flex h-6 shrink-0 items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-1.5 text-[10px] font-bold text-teal-800 transition hover:bg-teal-100"
                >
                  <ShieldCheck className="h-3 w-3 shrink-0" />
                  <span className="hidden sm:inline">관리자</span>
                </Link>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isLiveAuth && (
              <KakaoLoginButton
                compact
                clubNickname={myMember?.nickname}
                nextPath={pathname || `/c/${slug}`}
              />
            )}
            {!isPrivateBlocked && !isClubMissing && (
              <button
                type="button"
                onClick={handleShareLink}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 active:scale-[0.98]"
              >
                <Share2 className="h-3.5 w-3.5 text-teal-700" />
                <span>{linkCopied ? "링크 복사됨" : "초대링크"}</span>
              </button>
            )}
          </div>
        </div>

        {!isClubMissing && (
          <div className="mt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="truncate text-lg font-extrabold tracking-tight text-slate-900">
                {clubName}
              </h1>
              {clubRegion && (
                <span className="shrink-0 rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 ring-1 ring-teal-200/80">
                  {clubRegion}
                </span>
              )}
              {clubIsRecruiting && (
                <span className="shrink-0 rounded-md bg-lime-100 px-2 py-0.5 text-[11px] font-bold text-teal-900 ring-1 ring-lime-300">
                  회원 모집중
                </span>
              )}
              {clubIsPrivate && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  <Lock className="h-3 w-3" />
                  비공개
                </span>
              )}
            </div>
            {clubDescription && (
              <p className="mt-1 line-clamp-1 text-xs text-slate-500">
                {clubDescription}
              </p>
            )}
          </div>
        )}

        {/* Live status bar OR Demo role switcher */}
        {isClubMissing ? null : mode === "live" ? (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/80 px-3 py-1.5 text-[11px]">
            <div className="min-w-0 truncate font-medium text-emerald-900">
              {isPrivateBlocked ? (
                <span className="inline-flex items-center gap-1 text-slate-700">
                  <Lock className="h-3 w-3 text-slate-500" />
                  {gateInfo?.myStatus === "pending"
                    ? "비공개 클럽 · 가입 승인 대기 중"
                    : publicGuestSession
                      ? "비공개 클럽 · 외부 게스트 모집중"
                      : "비공개 클럽 · 회원 전용"}
                </span>
              ) : myMember ? (
                myMember.status === "pending" ? (
                  <span className="text-amber-800">
                    가입 승인 대기 중 · 신청 닉네임: <strong>{myMember.nickname}</strong>
                  </span>
                ) : (
                  <span>
                    내 클럽 프로필:{" "}
                    <strong>
                      {formatLoginIdentity(myMember.nickname, authDisplayName)}
                    </strong>{" "}
                    (
                    {myMember.role === "owner"
                      ? "방장"
                      : myMember.role === "admin"
                        ? "운영진"
                        : "정회원"}{" "}
                    · NTRP {formatNtrp(myMember.ntrp)})
                  </span>
                )
              ) : user ? (
                <span>비회원(게스트) 상태로 열람 중</span>
              ) : (
                <span>비로그인 열람 중 · 로그인 후 가입 가능</span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {myMember && (
                <button
                  type="button"
                  onClick={openMyProfileEditor}
                  className="inline-flex items-center gap-0.5 rounded-lg bg-white px-2 py-0.5 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50"
                >
                  <Pencil className="h-2.5 w-2.5" />
                  내 정보
                </button>
              )}
              <button
                type="button"
                onClick={() => void refreshClub(slug)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100/50"
              >
                <RefreshCw
                  className={cn(
                    "h-2.5 w-2.5",
                    loadingClubSlug === slug && "animate-spin"
                  )}
                />
                동기화
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-slate-200/80 bg-slate-100 p-1">
            <div className="flex items-center gap-1.5 pl-1.5">
              <span className="text-[11px] font-medium text-slate-500">시점 체험</span>
              <button
                type="button"
                onClick={() => {
                  resetClubSnapshot(slug);
                  setResetDone(true);
                  window.setTimeout(() => setResetDone(false), 1500);
                }}
                title="데모 데이터 초기화"
                className="inline-flex items-center gap-0.5 rounded-md bg-white/70 px-2 py-1 text-[10px] font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>{resetDone ? "초기화됨" : "초기화"}</span>
              </button>
            </div>
            <div className="flex items-center gap-0.5 sm:gap-1">
              {ROLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRole(opt.value)}
                  className={cn(
                    "rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition sm:px-2.5",
                    role === opt.value
                      ? "bg-white text-teal-800 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 pt-4 pb-24">
        {profileFeedback && (
          <div className="mb-3 rounded-2xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs font-semibold text-teal-950">
            {profileFeedback}
          </div>
        )}

        {/* Inline My Profile Editor */}
        {mode === "live" && myMember && showProfileEdit && (
          <form
            onSubmit={handleSaveMyProfile}
            className="mb-4 space-y-2.5 rounded-2xl border border-teal-200 bg-white p-3.5 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-900">
                내 클럽 프로필 수정
              </h2>
              <button
                type="button"
                onClick={() => setShowProfileEdit(false)}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
              >
                닫기
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              오픈채팅 닉네임을 수정하면 예정된 모임 명단과 미정산 이름도 함께 바뀝니다.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-semibold text-slate-600">
                  오픈채팅 닉네임 *
                </label>
                <input aria-label="오픈채팅 닉네임"
                  type="text"
                  required
                  value={editNickname}
                  onChange={(e) => setEditNickname(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600">
                  실명 / 입금자명 (정산·표시용)
                </label>
                <input aria-label="실명 / 입금자명 (정산·표시용)"
                  type="text"
                  value={editDepositorName}
                  onChange={(e) => setEditDepositorName(e.target.value)}
                  placeholder="실명 또는 송금명"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block text-[10px] font-semibold text-slate-600">
                  성별
                </label>
                <select aria-label="성별"
                  value={editGender}
                  onChange={(e) => setEditGender(e.target.value as Gender)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold"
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
                <NumericInput
                  aria-label="NTRP"
                  allowDecimal
                  emptyWhenZero={false}
                  min={1.0}
                  max={7.0}
                  value={editNtrp}
                  onValueChange={setEditNtrp}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-1.5 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600">
                  주손
                </label>
                <select aria-label="주손"
                  value={editHand}
                  onChange={(e) => setEditHand(e.target.value as Hand)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold"
                >
                  <option value="R">오른손</option>
                  <option value="L">왼손</option>
                </select>
              </div>
            </div>
            <CareerStartInput
              compact
              label="테니스 시작 년월 (구력)"
              value={editCareerStartYm}
              onChange={(nextYm, months) => {
                setEditCareerStartYm(nextYm);
                setEditCareerMonths(months);
              }}
            />
            <div>
              <NtrpGuideHelper
                currentNtrp={editNtrp}
                onSelect={(val) => setEditNtrp(val)}
              />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <span>공통 닉네임·활동 지역·연락처 뒤4자리는 상단 내 프로필에서 변경할 수 있습니다.</span>
              <button
                type="button"
                onClick={openProfileModal}
                className="shrink-0 font-bold text-teal-700 underline underline-offset-2 hover:text-teal-900"
              >
                내 프로필 열기
              </button>
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="w-full rounded-xl bg-teal-700 py-2 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              {savingProfile ? "저장 중..." : "프로필 저장하기"}
            </button>
          </form>
        )}

        {/* Pending Approval Banner for Live Club */}
        {mode === "live" && myMember?.status === "pending" && !showProfileEdit && (
          <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
            <div className="flex items-center gap-1.5 font-bold">
              <Clock className="h-4 w-4 text-amber-700" />
              <span>정회원 가입 승인 대기 중</span>
            </div>
            <p className="mt-1 leading-relaxed text-amber-900">
              신청한 오픈채팅 닉네임: <strong>{myMember.nickname}</strong>. 운영진이
              오픈채팅방 멤버 확인 후 승인하면 정회원 참석 신청이 가능합니다.
            </p>
          </div>
        )}

        {/* Live Club Join Banner for signed-in non-members */}
        {mode === "live" && snapshot && user && !myMember && (
          <form
            onSubmit={handleJoinClubSubmit}
            className="mb-4 space-y-2.5 rounded-2xl border border-teal-300 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-teal-900">
                <UserPlus className="h-4 w-4 text-teal-700" />
                <span>이 클럽 정회원으로 가입하기</span>
              </div>
              {snapshot.club.requireJoinApproval && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-200">
                  가입 승인제
                </span>
              )}
            </div>
            {snapshot.club.nicknameRule && (
              <p className="rounded-xl bg-teal-50/70 px-2.5 py-1.5 text-[11px] font-medium text-teal-900">
                닉네임 양식 안내: <strong>{snapshot.club.nicknameRule}</strong>
              </p>
            )}
            <div className="grid grid-cols-[minmax(0,1fr)_68px_72px] gap-1.5">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-slate-600">
                  닉네임 *
                </label>
                <input
                  type="text"
                  required
                  value={joinNickname}
                  onChange={(e) => setJoinNickname(e.target.value)}
                  placeholder="오픈채팅방 닉네임 *"
                  className="mt-1 w-full min-w-0 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-slate-600">
                  성별
                </label>
                <select
                  aria-label="성별"
                  value={joinGender}
                  onChange={(e) => setJoinGender(e.target.value as Gender)}
                  className="mt-1 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold"
                >
                  <option value="M">남</option>
                  <option value="F">여</option>
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-slate-600">
                  NTRP
                </label>
                <NumericInput
                  allowDecimal
                  emptyWhenZero={false}
                  min={1.0}
                  max={6.0}
                  value={joinNtrp}
                  onValueChange={setJoinNtrp}
                  aria-label="NTRP"
                  placeholder="3.0"
                  className="mt-1 w-full min-w-0 rounded-xl border border-slate-200 px-2 py-1.5 text-xs font-semibold outline-none focus:border-teal-600"
                />
              </div>
            </div>
            <NtrpGuideHelper
              currentNtrp={joinNtrp}
              onSelect={(val) => setJoinNtrp(val)}
            />
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                실명 / 입금자명
              </label>
              <input
                type="text"
                value={joinDepositorName}
                onChange={(e) => setJoinDepositorName(e.target.value)}
                placeholder="실명 / 입금자명 (정산 확인 · 클럽 설정에 따라 공개)"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
            {joinError && (
              <p className="text-[11px] font-semibold text-rose-600">{joinError}</p>
            )}
            <button
              type="submit"
              disabled={joiningClub}
              className="w-full rounded-xl bg-teal-700 py-2 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              {joiningClub
                ? "가입 처리 중..."
                : snapshot.club.requireJoinApproval
                  ? "가입 신청하기 (운영진 승인 필요)"
                  : "정회원 가입 완료하기"}
            </button>
          </form>
        )}

        {isLoading ? (
          <div className="rounded-2xl border border-slate-300/80 bg-white p-8 text-center text-xs text-slate-500 shadow-sm">
            클럽 데이터를 불러오는 중...
          </div>
        ) : isPrivateBlocked ? (
          <div className="space-y-3">
            {loadingPublicGuestSession && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 text-center text-xs text-amber-800">
                게스트 모집 모임 정보를 확인하는 중...
              </div>
            )}

            {publicGuestSession && (
              <section className="space-y-3 rounded-2xl border border-amber-200 bg-white p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                      <UserPlus className="h-3 w-3" />
                      외부 게스트 모집중
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {publicGuestSession.clubRegion}
                    </span>
                    <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                      {formatSessionTypeLabel(publicGuestSession.type)}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-600">
                    확정 {publicGuestSession.confirmedCount}/{publicGuestSession.capacity}명
                    {publicGuestSession.guestSlots
                      ? ` · 게스트 ${publicGuestSession.guestSlots}명`
                      : ""}
                  </span>
                </div>

                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {publicGuestSession.title}
                  </h2>
                  <div className="mt-1 space-y-0.5 text-xs text-slate-600">
                    <p className="flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
                      {formatSessionDate(publicGuestSession.startsAt)} ·{" "}
                      {formatTimeRange(
                        publicGuestSession.startsAt,
                        publicGuestSession.endsAt
                      )}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-teal-700" />
                      {publicGuestSession.location}
                    </p>
                  </div>
                  <p className="mt-1.5 inline-block rounded-lg bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700">
                    {formatSessionFeeSummary({
                      feeType: publicGuestSession.feeType,
                      memberFee: publicGuestSession.memberFee,
                      guestFee: publicGuestSession.guestFee,
                    })}
                  </p>
                  {publicGuestSession.notice && (
                    <p className="mt-2 whitespace-pre-line rounded-xl bg-slate-50 p-2.5 text-xs leading-relaxed text-slate-600">
                      {publicGuestSession.notice}
                    </p>
                  )}
                </div>

                <GuestApplyForm
                  clubId={publicGuestSession.clubId}
                  sessionId={publicGuestSession.id}
                  feeType={publicGuestSession.feeType}
                  guestFee={publicGuestSession.guestFee}
                  nextPath={pathname || `/c/${slug}`}
                  onSuccess={() => {
                    void fetchPublicGuestSessionLive(slug, publicGuestSession.id)
                      .then((updated) => {
                        if (updated) setPublicGuestSession(updated);
                      })
                      .catch(() => {});
                  }}
                />
              </section>
            )}

            <section className="space-y-3 rounded-2xl border border-slate-300/80 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2 text-sm font-bold text-slate-900">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                    <Lock className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="text-sm font-bold text-slate-900">비공개 클럽입니다</h2>
                      {gateInfo?.region && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {gateInfo.region}
                        </span>
                      )}
                      {gateInfo?.isRecruitingMembers && (
                        <span className="rounded bg-lime-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-900 ring-1 ring-lime-300">
                          회원 모집중
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-normal text-slate-500">
                      {gateInfo?.allowJoinWithoutInvite
                        ? "회원 외 열람이 제한되며, 초대코드 또는 운영진 승인 신청으로 입장할 수 있습니다."
                        : "회원 외에는 클럽 내용을 열람하거나 입장할 수 없습니다."}
                    </p>
                  </div>
                </div>
              </div>
              {gateInfo?.description && (
                <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
                  {gateInfo.description}
                </p>
              )}
              {gateInfo?.isRecruitingMembers && gateInfo.recruitmentNote && (
                <p className="rounded-xl bg-lime-50/80 px-3 py-2 text-xs font-medium text-teal-900 ring-1 ring-lime-200">
                  모집 안내: {gateInfo.recruitmentNote}
                </p>
              )}

            {mode === "demo" ? (
              <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                현재 데모 모드에서 <strong>비로그인</strong> 시점으로 보고 있습니다. 상단{" "}
                <strong>시점 체험</strong>을 <strong>정회원</strong> 또는{" "}
                <strong>운영진</strong>으로 변경해 확인해 보세요.
              </p>
            ) : !user ? (
              <div className="space-y-3 pt-1">
                <p className="text-xs leading-relaxed text-slate-600">
                  {gateInfo?.allowJoinWithoutInvite
                    ? "이미 클럽 회원이거나 가입 신청을 하려면 먼저 카카오 로그인을 진행해 주세요."
                    : "이미 클럽 회원이거나 초대코드를 받으셨다면 먼저 카카오 로그인을 진행해 주세요."}
                </p>
                <KakaoLoginButton
                  nextPath={
                    joinInviteCode.trim()
                      ? `${pathname || `/c/${slug}`}?code=${encodeURIComponent(joinInviteCode.trim())}`
                      : pathname || `/c/${slug}`
                  }
                />
              </div>
            ) : gateInfo?.myStatus === "pending" ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                <p className="font-bold">가입 승인 대기 중입니다</p>
                <p className="mt-1 leading-relaxed text-amber-900">
                  운영진이 가입 신청을 승인하면 비공개 클럽에 입장할 수 있습니다.
                </p>
              </div>
            ) : (
              <form onSubmit={handleJoinClubSubmit} className="space-y-2.5 pt-1">
                {gateInfo?.nicknameRule && (
                  <p className="rounded-xl bg-teal-50/70 px-2.5 py-1.5 text-[11px] font-medium text-teal-900">
                    닉네임 양식 안내: <strong>{gateInfo.nicknameRule}</strong>
                  </p>
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">
                    {gateInfo?.allowJoinWithoutInvite
                      ? "초대코드 (선택 · 없으면 운영진 승인 후 입장)"
                      : "초대코드 *"}
                  </label>
                  <input aria-label="초대코드"
                    type="text"
                    required={!gateInfo?.allowJoinWithoutInvite}
                    value={joinInviteCode}
                    onChange={(e) => {
                      setJoinInviteCode(e.target.value);
                      if (inviteCodePrefilled) setInviteCodePrefilled(false);
                    }}
                    placeholder={
                      gateInfo?.allowJoinWithoutInvite
                        ? "초대코드가 없으면 비워두고 가입 신청 가능"
                        : "운영진에게 받은 초대코드 입력 (예: CLUB-JW8B)"
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs uppercase outline-none focus:border-teal-600"
                  />
                  {inviteCodePrefilled && joinInviteCode.trim() && (
                    <p className="mt-1 text-[11px] font-medium text-teal-700">
                      초대 링크에서 코드가 자동 입력되었습니다.
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_68px_72px] gap-1.5">
                  <div className="min-w-0">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      닉네임 *
                    </label>
                    <input
                      type="text"
                      required
                      value={joinNickname}
                      onChange={(e) => setJoinNickname(e.target.value)}
                      placeholder="오픈채팅방 닉네임 *"
                      className="mt-1 w-full min-w-0 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      성별
                    </label>
                    <select
                      aria-label="성별"
                      value={joinGender}
                      onChange={(e) => setJoinGender(e.target.value as Gender)}
                      className="mt-1 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold"
                    >
                      <option value="M">남</option>
                      <option value="F">여</option>
                    </select>
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      NTRP
                    </label>
                    <NumericInput
                      allowDecimal
                      emptyWhenZero={false}
                      min={1.0}
                      max={6.0}
                      value={joinNtrp}
                      onValueChange={setJoinNtrp}
                      aria-label="NTRP"
                      placeholder="3.0"
                      className="mt-1 w-full min-w-0 rounded-xl border border-slate-200 px-2 py-1.5 text-xs font-semibold outline-none focus:border-teal-600"
                    />
                  </div>
                </div>
                <NtrpGuideHelper
                  currentNtrp={joinNtrp}
                  onSelect={(val) => setJoinNtrp(val)}
                />
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    실명 / 입금자명
                  </label>
                  <input
                    type="text"
                    value={joinDepositorName}
                    onChange={(e) => setJoinDepositorName(e.target.value)}
                    placeholder="실명 / 입금자명 (정산 확인 · 클럽 설정에 따라 공개)"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                  />
                </div>
                {joinError && (
                  <p className="text-[11px] font-semibold text-rose-600">{joinError}</p>
                )}
                <button
                  type="submit"
                  disabled={joiningClub}
                  className="w-full rounded-xl bg-teal-700 py-2.5 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
                >
                  {joiningClub
                    ? "가입 확인 중..."
                    : gateInfo?.allowJoinWithoutInvite && !joinInviteCode.trim()
                      ? "초대코드 없이 가입 신청하기 (승인 필요)"
                      : gateInfo?.requireJoinApproval
                        ? "초대코드 확인 · 가입 신청"
                        : "초대코드 확인 · 클럽 입장"}
                </button>
              </form>
            )}
            </section>
          </div>
        ) : (
          children
        )}
      </main>

      {/* Fixed Mobile Bottom Navigation */}
      {!isPrivateBlocked && !isClubMissing && (
        <nav
          aria-label="클럽 하단 메뉴"
          className="pb-safe fixed bottom-0 left-1/2 z-30 w-full max-w-[480px] -translate-x-1/2 border-t border-slate-200 bg-white/95 px-2 pt-1.5 shadow-[0_-2px_10px_rgba(15,23,42,0.05)] backdrop-blur-md"
        >
          <ul className="grid grid-cols-5 gap-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = tab.exact
                ? pathname === tab.href
                : pathname.startsWith(tab.href);

              return (
                <li key={tab.href}>
                  <Link
                    href={tab.href}
                    className={cn(
                      "flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition",
                      active
                        ? "bg-teal-50/90 font-semibold text-teal-800"
                        : "text-slate-500 hover:text-slate-800"
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-5 w-5",
                        active ? "stroke-[2.3] text-teal-700" : "stroke-[1.8]"
                      )}
                    />
                    <span>{tab.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
