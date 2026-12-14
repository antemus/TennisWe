"use client";

import Link from "next/link";
import { ChevronLeft, RefreshCw, Sparkles, UserCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { KakaoLoginButton } from "@/components/auth/kakao-login-button";
import {
  MyActivityBoard,
  type ActivityTab,
} from "@/components/my/my-activity-board";
import { FirstLoginProfileModal } from "@/components/profile/first-login-profile-modal";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { siteConfig } from "@/config/site";
import { buildDemoMyActivity, EMPTY_MY_ACTIVITY } from "@/lib/my-activity";
import { fetchMyActivityLive } from "@/lib/supabase/my-activity-repository";
import { cn, getErrorMessage } from "@/lib/utils";
import type { MyActivitySummary } from "@/types/domain";

export function MyActivityClient({
  supabaseConfigured,
}: {
  supabaseConfigured: boolean;
}) {
  const { user, userProfile, openProfileModal } = useAuth();
  const { role, activeMemberId, resolveSnapshot } = useDemo();

  const [initialTab, setInitialTab] = useState<ActivityTab>("sessions");
  const [liveActivity, setLiveActivity] =
    useState<MyActivitySummary>(EMPTY_MY_ACTIVITY);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const tabParam = new URLSearchParams(window.location.search).get("tab");
    if (
      tabParam === "sessions" ||
      tabParam === "payments" ||
      tabParam === "applications" ||
      tabParam === "clubs"
    ) {
      setInitialTab(tabParam);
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
            {errorMsg && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                {errorMsg}
              </div>
            )}
            <MyActivityBoard
              activity={activity}
              supabaseConfigured={supabaseConfigured}
              loading={loading}
              onRefresh={supabaseConfigured ? loadLiveActivity : undefined}
              initialTab={initialTab}
              showProfileCard
              onEditProfile={user ? openProfileModal : undefined}
              userProfile={userProfile}
            />
          </>
        )}
      </main>
    </div>
  );
}
