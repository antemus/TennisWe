"use client";

import { BellRing, ExternalLink, Smartphone, X } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useNotifications } from "@/components/providers/notification-provider";
import { getDeniedPushPermissionCopy } from "@/lib/notifications/logic";
import { cn } from "@/lib/utils";

type OptInContext = "guest_applied" | "waitlisted" | "session_created" | "default";

const COPY_BY_CONTEXT: Record<OptInContext, { title: string; body: string }> = {
  guest_applied: {
    title: "승인되면 바로 푸시 알림으로 알려드릴까요?",
    body: "운영진 승인·반려, 일정 변경 소식을 놓치지 않도록 받아보세요.",
  },
  waitlisted: {
    title: "빈자리 자동 승격 시 즉시 알림 받기",
    body: "취소자가 발생해 참석 확정되면 바로 푸시로 알려드립니다.",
  },
  session_created: {
    title: "게스트 신청 · 마감 후 취소 알림 켜기",
    body: "모임 운영에 꼭 필요한 변동 사항을 실시간으로 받아보세요.",
  },
  default: {
    title: "모임 · 게스트 알림을 켜보세요",
    body: "사전취소 마감 1시간 전, 대기 승격, 게스트 승인 소식을 알려드립니다.",
  },
};

interface PushOptInBannerProps {
  context?: OptInContext;
  className?: string;
}

export function PushOptInBanner({
  context = "default",
  className,
}: PushOptInBannerProps) {
  const { user } = useAuth();
  const {
    pushEnv,
    pushPermission,
    isStandaloneApp,
    isPushSubscribed,
    vapidConfigured,
    pushBusy,
    pushError,
    enableWebPush,
  } = useNotifications();
  const [dismissed, setDismissed] = useState(false);

  if (!user || !vapidConfigured || isPushSubscribed || dismissed) {
    return null;
  }

  const copy = COPY_BY_CONTEXT[context];

  if (pushEnv === "kakao_inapp") {
    return (
      <div
        className={cn(
          "relative rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-[11px] text-amber-950",
          className
        )}
      >
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="알림 안내 닫기"
          className="absolute top-2 right-2 rounded p-0.5 text-amber-700 hover:bg-amber-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <p className="flex items-center gap-1 pr-5 font-bold">
          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-amber-700" />
          외부 브라우저에서 푸시 알림을 켤 수 있어요
        </p>
        <p className="mt-1 leading-relaxed text-amber-900">
          카카오톡 인앱 브라우저에서는 푸시가 제한됩니다. 우측 하단 메뉴에서{" "}
          <strong>다른 브라우저로 열기</strong> 후 알림을 켜주세요.
        </p>
      </div>
    );
  }

  if (pushEnv === "ios_safari_tab") {
    return (
      <div
        className={cn(
          "relative rounded-xl border border-sky-200 bg-sky-50/90 p-3 text-[11px] text-sky-950",
          className
        )}
      >
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="알림 안내 닫기"
          className="absolute top-2 right-2 rounded p-0.5 text-sky-700 hover:bg-sky-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <p className="flex items-center gap-1 pr-5 font-bold">
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-sky-700" />
          iPhone 푸시 알림 받기 (2단계)
        </p>
        <p className="mt-1 leading-relaxed text-sky-900">
          Safari 하단 <strong>공유(↑) → 홈 화면에 추가</strong> 후 홈 화면
          아이콘으로 앱을 열면 알림을 받을 수 있습니다.
        </p>
      </div>
    );
  }

  if (pushEnv === "unsupported") {
    return null;
  }

  if (pushPermission === "denied") {
    const deniedCopy = getDeniedPushPermissionCopy(isStandaloneApp);
    return (
      <div
        className={cn(
          "relative rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-700",
          className
        )}
      >
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="알림 안내 닫기"
          className="absolute top-2 right-2 rounded p-0.5 text-slate-500 hover:bg-slate-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <p className="pr-5 font-bold text-slate-900">{deniedCopy.bannerTitle}</p>
        <p className="mt-1 leading-relaxed text-slate-600">{deniedCopy.bannerBody}</p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative rounded-xl border border-teal-200 bg-teal-50/90 p-3 text-[11px] text-teal-950",
        className
      )}
    >
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="알림 안내 닫기"
        className="absolute top-2 right-2 rounded p-0.5 text-teal-700 hover:bg-teal-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <div className="flex items-start gap-2 pr-5">
        <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
        <div className="min-w-0 flex-1">
          <p className="font-bold text-teal-950">{copy.title}</p>
          <p className="mt-0.5 leading-relaxed text-teal-900/90">{copy.body}</p>
          {pushError && (
            <p className="mt-1 font-medium text-rose-700">{pushError}</p>
          )}
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              disabled={pushBusy}
              onClick={() => {
                void enableWebPush();
              }}
              className="rounded-lg bg-teal-800 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-teal-900 disabled:opacity-50"
            >
              {pushBusy ? "설정 중..." : "알림 켜기"}
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="rounded-lg px-2 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
            >
              나중에
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
