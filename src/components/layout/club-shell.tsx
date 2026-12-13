"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  Home,
  RefreshCw,
  RotateCcw,
  Share2,
  Trophy,
  UserPlus,
  Wallet,
} from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { KakaoLoginButton } from "@/components/auth/kakao-login-button";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { siteConfig } from "@/config/site";
import { cn, formatNtrp } from "@/lib/utils";
import type { DemoRole, Gender } from "@/types/domain";

interface ClubShellProps {
  slug: string;
  children: ReactNode;
}

const ROLE_OPTIONS: { value: DemoRole; label: string }[] = [
  { value: "admin", label: "운영진" },
  { value: "member", label: "정회원" },
  { value: "guest", label: "비로그인" },
];

export function ClubShell({ slug, children }: ClubShellProps) {
  const pathname = usePathname();
  const { user, displayName: authDisplayName, isLiveAuth } = useAuth();
  const {
    role,
    setRole,
    resolveSnapshot,
    resetClubSnapshot,
    ensureClubLoaded,
    refreshClub,
    getClubMode,
    getMyMember,
    loadingClubSlug,
    joinClub,
  } = useDemo();

  const [linkCopied, setLinkCopied] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  // Join club inline form state for live clubs
  const [joinNickname, setJoinNickname] = useState("");
  const [joinGender, setJoinGender] = useState<Gender>("M");
  const [joinNtrp, setJoinNtrp] = useState(3.0);
  const [joiningClub, setJoiningClub] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    void ensureClubLoaded(slug);
  }, [slug, user?.id, ensureClubLoaded]);

  useEffect(() => {
    if (authDisplayName && !joinNickname) {
      setJoinNickname(authDisplayName);
    }
  }, [authDisplayName, joinNickname]);

  const snapshot = resolveSnapshot(slug);
  const mode = getClubMode(slug);
  const myMember = getMyMember(slug);
  const isLoading = loadingClubSlug === slug && !snapshot;
  const clubName = snapshot?.club.name ?? slug;

  const base = `/c/${slug}`;
  const tabs = [
    { href: base, label: "홈", icon: Home, exact: true },
    { href: `${base}/sessions`, label: "모임", icon: CalendarDays, exact: false },
    { href: `${base}/bracket`, label: "대진표", icon: Trophy, exact: false },
    { href: `${base}/ranking`, label: "랭킹", icon: BarChart3, exact: false },
    { href: `${base}/settlements`, label: "정산/관리", icon: Wallet, exact: false },
  ];

  async function handleShareLink() {
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/c/${slug}`
        : `${siteConfig.siteUrl}/c/${slug}`;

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
    setJoiningClub(true);
    setJoinError(null);
    try {
      await joinClub(slug, {
        nickname: joinNickname || authDisplayName || "회원",
        gender: joinGender,
        ntrp: joinNtrp,
        careerMonths: 24,
        hand: "R",
      });
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "가입 중 오류가 발생했습니다.");
    } finally {
      setJoiningClub(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-slate-50 shadow-xl shadow-slate-200/70">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 px-4 pt-3 pb-2.5 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/"
              aria-label="전체 허브로 이동"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-lime-400 ring-2 ring-teal-700" />
                <span className="text-[11px] font-semibold tracking-tight text-teal-700">
                  {siteConfig.name}
                </span>
                {mode === "live" ? (
                  <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                    LIVE DB
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200">
                    DEMO
                  </span>
                )}
              </div>
              <h1 className="truncate text-base font-bold tracking-tight text-slate-900">
                {clubName}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isLiveAuth && (
              <KakaoLoginButton compact nextPath={pathname || `/c/${slug}`} />
            )}
            <button
              type="button"
              onClick={handleShareLink}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 active:scale-[0.98]"
            >
              <Share2 className="h-3.5 w-3.5 text-teal-700" />
              <span>{linkCopied ? "링크 복사됨" : "초대링크"}</span>
            </button>
          </div>
        </div>

        {/* Live status bar OR Demo role switcher */}
        {mode === "live" ? (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-emerald-50/80 px-3 py-1.5 text-[11px]">
            <div className="min-w-0 truncate font-medium text-emerald-900">
              {myMember ? (
                <span>
                  내 클럽 프로필: <strong>{myMember.nickname}</strong> (
                  {myMember.role === "owner"
                    ? "방장"
                    : myMember.role === "admin"
                      ? "운영진"
                      : "정회원"}{" "}
                  · NTRP {formatNtrp(myMember.ntrp)})
                </span>
              ) : user ? (
                <span>비회원(게스트) 상태로 열람 중</span>
              ) : (
                <span>비로그인 열람 중 · 로그인 후 가입 가능</span>
              )}
            </div>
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
        ) : (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-slate-100 p-1">
            <div className="flex items-center gap-1.5 pl-2">
              <span className="text-[11px] font-medium text-slate-500">시점 체험</span>
              <button
                type="button"
                onClick={() => {
                  resetClubSnapshot(slug);
                  setResetDone(true);
                  window.setTimeout(() => setResetDone(false), 1500);
                }}
                title="데모 데이터 초기화"
                className="inline-flex items-center gap-0.5 rounded-md bg-white/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>{resetDone ? "초기화됨" : "초기화"}</span>
              </button>
            </div>
            <div className="flex items-center gap-1">
              {ROLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRole(opt.value)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-[11px] font-semibold transition",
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
        {/* Live Club Join Banner for signed-in non-members */}
        {mode === "live" && snapshot && user && !myMember && (
          <form
            onSubmit={handleJoinClubSubmit}
            className="mb-4 space-y-2.5 rounded-2xl border border-teal-200 bg-white p-3.5 shadow-2xs"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-teal-900">
              <UserPlus className="h-4 w-4 text-teal-700" />
              <span>이 클럽 정회원으로 가입하기</span>
            </div>
            <div className="grid grid-cols-[1fr_auto_auto] gap-1.5">
              <input
                type="text"
                required
                value={joinNickname}
                onChange={(e) => setJoinNickname(e.target.value)}
                placeholder="오픈채팅 닉네임"
                className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
              <select
                value={joinGender}
                onChange={(e) => setJoinGender(e.target.value as Gender)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold"
              >
                <option value="M">남</option>
                <option value="F">여</option>
              </select>
              <input
                type="number"
                step="0.5"
                min={1.0}
                max={6.0}
                value={joinNtrp}
                onChange={(e) => setJoinNtrp(Number(e.target.value))}
                aria-label="NTRP"
                className="w-16 rounded-xl border border-slate-200 px-2 py-1.5 text-xs font-semibold"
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
              {joiningClub ? "가입 처리 중..." : "정회원 가입 완료하기"}
            </button>
          </form>
        )}

        {isLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Supabase에서 클럽 데이터를 불러오는 중...
          </div>
        ) : (
          children
        )}
      </main>

      {/* Fixed Mobile Bottom Navigation */}
      <nav
        aria-label="클럽 하단 메뉴"
        className="pb-safe fixed bottom-0 left-1/2 z-30 w-full max-w-[480px] -translate-x-1/2 border-t border-slate-200 bg-white/95 px-2 pt-1.5 backdrop-blur-md"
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
    </div>
  );
}
