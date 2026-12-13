"use client";

import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { useDemo } from "@/components/providers/demo-provider";
import { siteConfig } from "@/config/site";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { cn } from "@/lib/utils";

interface KakaoLoginButtonProps {
  nextPath?: string;
  className?: string;
}

export function KakaoLoginButton({
  nextPath = `/c/${siteConfig.defaultClubSlug}`,
  className,
}: KakaoLoginButtonProps) {
  const { role, setRole } = useDemo();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleKakaoLogin() {
    if (isSupabaseConfigured()) {
      const supabase = createBrowserSupabaseClient();
      if (supabase) {
        setLoading(true);
        setStatusMessage(null);
        const safeNext = nextPath.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : `/c/${siteConfig.defaultClubSlug}`;
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "kakao",
          options: {
            redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
              safeNext
            )}`,
          },
        });
        setLoading(false);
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

  return (
    <div className={cn("space-y-1.5", className)}>
      <button
        type="button"
        onClick={handleKakaoLogin}
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#FEE500] px-4 py-3 text-sm font-bold text-[#191919] shadow-xs transition hover:brightness-95 active:scale-[0.99] disabled:opacity-60"
      >
        <MessageCircle className="h-4 w-4 fill-[#191919]" />
        <span>{loading ? "카카오 연결 중..." : "카카오로 3초 시작하기"}</span>
      </button>
      {statusMessage && (
        <p className="rounded-xl bg-white/90 px-3 py-1.5 text-[11px] leading-relaxed text-slate-700">
          {statusMessage}
        </p>
      )}
    </div>
  );
}
