"use client";

import { LogOut, MessageCircle } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { cn, formatLoginIdentity } from "@/lib/utils";

interface KakaoLoginButtonProps {
  nextPath?: string;
  compact?: boolean;
  clubNickname?: string | null;
  className?: string;
}

export function KakaoLoginButton({
  nextPath = "/",
  compact = false,
  clubNickname,
  className,
}: KakaoLoginButtonProps) {
  const { user, displayName, userProfile, loading: authLoading, signOut } = useAuth();
  const { role, setRole } = useDemo();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const identityLabel = formatLoginIdentity(
    clubNickname || userProfile.nickname,
    displayName
  );

  async function handleKakaoLogin() {
    if (isSupabaseConfigured()) {
      const supabase = createBrowserSupabaseClient();
      if (supabase) {
        setSubmitting(true);
        setStatusMessage(null);
        const safeNext =
          nextPath.startsWith("/") && !nextPath.startsWith("//")
            ? nextPath
            : "/";

        const { error } = await supabase.auth.signInWithOAuth({
          provider: "kakao",
          options: {
            redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
              safeNext
            )}`,
          },
        });
        setSubmitting(false);
        if (error) {
          setStatusMessage(`카카오 로그인 오류: ${error.message}`);
        }
        return;
      }
    }

    if (role === "guest") {
      setRole("member");
    }
    setStatusMessage(
      "현재 로컬 데모 모드입니다(.env.local에 Supabase 키 연결 시 실 카카오 OAuth 활성화)."
    );
  }

  if (user) {
    if (compact) {
      return (
        <div
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900",
            className
          )}
        >
          <span className="max-w-[140px] truncate">{identityLabel}</span>
          <button
            type="button"
            onClick={() => void signOut()}
            title="로그아웃"
            className="text-emerald-700 hover:text-rose-600"
          >
            <LogOut className="h-3 w-3" />
          </button>
        </div>
      );
    }

    return (
      <div
        className={cn(
          "flex items-center justify-between gap-2 rounded-2xl border border-white/25 bg-white/15 px-4 py-2.5 text-white backdrop-blur-xs",
          className
        )}
      >
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-lime-300" />
          <span className="truncate font-bold">카카오 로그인됨: {identityLabel}</span>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
        >
          <LogOut className="h-3 w-3" />
          로그아웃
        </button>
      </div>
    );
  }

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleKakaoLogin}
        disabled={submitting || authLoading}
        className={cn(
          "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-[#FEE500] px-2.5 py-1.5 text-[11px] font-bold text-[#191919] shadow-2xs transition hover:brightness-95 disabled:opacity-60",
          className
        )}
      >
        <MessageCircle className="h-3 w-3 fill-[#191919]" />
        <span>{submitting ? "연결중" : "카카오 로그인"}</span>
      </button>
    );
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      <button
        type="button"
        onClick={handleKakaoLogin}
        disabled={submitting || authLoading}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#FEE500] px-4 py-3 text-sm font-bold text-[#191919] shadow-xs transition hover:brightness-95 active:scale-[0.99] disabled:opacity-60"
      >
        <MessageCircle className="h-4 w-4 fill-[#191919]" />
        <span>
          {submitting
            ? "카카오 연결 중..."
            : authLoading
              ? "로그인 상태 확인 중..."
              : "카카오로 3초 시작하기"}
        </span>
      </button>
      {statusMessage && (
        <p className="rounded-xl bg-white/90 px-3 py-1.5 text-[11px] leading-relaxed text-slate-700">
          {statusMessage}
        </p>
      )}
    </div>
  );
}
