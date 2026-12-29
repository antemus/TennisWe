"use client";

import { useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  CheckCheck,
  RefreshCw,
  Settings,
  X,
} from "lucide-react";
import { useState } from "react";
import { PushOptInBanner } from "@/components/notifications/push-opt-in-banner";
import { useNotifications } from "@/components/providers/notification-provider";
import {
  formatRelativeNotificationTime,
  getDeniedPushPermissionCopy,
  getNotificationMeta,
} from "@/lib/notifications/logic";
import { cn } from "@/lib/utils";
import type { NotificationPreferences } from "@/types/domain";

const PREF_TOGGLES: {
  key: keyof Pick<
    NotificationPreferences,
    | "notifyGuestEvents"
    | "notifyGuestRecruitAlerts"
    | "notifyCourtAlerts"
    | "notifyWaitlistPromoted"
    | "notifySessionChanges"
    | "notifySessionReminders"
    | "notifySessionCreated"
  >;
  label: string;
  description: string;
}[] = [
  {
    key: "notifyGuestEvents",
    label: "게스트 신청 · 승인 · 반려",
    description: "내 신청 결과, 대리 초대 결과, 운영진 접수 알림",
  },
  {
    key: "notifyGuestRecruitAlerts",
    label: "맞춤 게스트 모집",
    description: "설정한 반경 · 지역 · 시간대에 맞는 게스트 모집 오픈 시",
  },
  {
    key: "notifyCourtAlerts",
    label: "코트 빈자리(취소표)",
    description: "등록한 공공 코트에 취소표·빈자리가 열릴 때 (권한자 전용)",
  },
  {
    key: "notifyWaitlistPromoted",
    label: "대기열 자동 승격",
    description: "빈자리 발생으로 참석 확정 시 즉시 알림 (긴급)",
  },
  {
    key: "notifySessionChanges",
    label: "모임 취소 · 일정/코트 변경",
    description: "시간·장소 변경 및 마감 후 취소 통보",
  },
  {
    key: "notifySessionReminders",
    label: "사전취소 마감 1시간 전",
    description: "클럽 오전/오후 사전취소 기준 마감 1시간 전 리마인더",
  },
  {
    key: "notifySessionCreated",
    label: "새 모임 오픈",
    description: "가입한 클럽에 새 정기모임/번개가 열렸을 때",
  },
];

const HOURS = Array.from({ length: 24 }, (_, i) => i);

export function NotificationDrawer() {
  const router = useRouter();
  const {
    notifications,
    unreadCount,
    loading,
    schemaMissing,
    drawerOpen,
    closeDrawer,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
    preferences,
    savingPreferences,
    updatePreferences,
    pushEnv,
    pushPermission,
    isStandaloneApp,
    isPushSubscribed,
    vapidConfigured,
    pushBusy,
    pushError,
    testPushBusy,
    testPushMessage,
    enableWebPush,
    disableWebPush,
    sendTestPush,
  } = useNotifications();
  const [activeTab, setActiveTab] = useState<"inbox" | "settings">("inbox");

  if (!drawerOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="알림 센터"
      onClick={closeDrawer}
    >
      <div
        className="flex max-h-[85dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-teal-800" />
            <h2 className="text-sm font-extrabold text-slate-900">알림</h2>
            {unreadCount > 0 && (
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                안 읽음 {unreadCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {activeTab === "inbox" && (
              <>
                <button
                  type="button"
                  onClick={() => void refreshNotifications()}
                  aria-label="알림 새로고침"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
                </button>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllAsRead()}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-50"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    모두 읽음
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={closeDrawer}
              aria-label="알림 창 닫기"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Sub tabs */}
        <div className="grid grid-cols-2 gap-1 border-b border-slate-100 bg-slate-50 px-3 py-2">
          <button
            type="button"
            onClick={() => setActiveTab("inbox")}
            className={cn(
              "inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition",
              activeTab === "inbox"
                ? "bg-white text-teal-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            <Bell className="h-3.5 w-3.5" />
            알림함
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className={cn(
              "inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition",
              activeTab === "settings"
                ? "bg-white text-teal-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            <Settings className="h-3.5 w-3.5" />
            알림 설정
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {schemaMissing ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <p className="font-bold">알림 DB 마이그레이션이 필요합니다</p>
              <p className="mt-1 text-[11px] leading-relaxed text-amber-900">
                Supabase SQL Editor에서{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[10px]">
                  202612200001_notifications_and_web_push.sql
                </code>
                을 실행하면 알림함과 웹 푸시 설정이 활성화됩니다.
              </p>
            </div>
          ) : activeTab === "inbox" ? (
            <div className="space-y-2.5">
              <PushOptInBanner context="default" />

              {loading && notifications.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  알림을 불러오는 중...
                </p>
              ) : notifications.length === 0 ? (
                <div className="py-12 text-center">
                  <BellOff className="mx-auto h-7 w-7 text-slate-300" />
                  <p className="mt-2 text-xs font-semibold text-slate-600">
                    아직 도착한 알림이 없습니다.
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    게스트 승인, 대기 승격, 사전취소 마감 1시간 전 소식이 여기에 표시됩니다.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {notifications.map((item) => {
                    const meta = getNotificationMeta(item.type);
                    const isUnread = !item.readAt;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            void markAsRead(item.id);
                            closeDrawer();
                            router.push(item.url || "/");
                          }}
                          className={cn(
                            "w-full rounded-xl border p-3 text-left transition active:scale-[0.99]",
                            isUnread
                              ? "border-teal-200 bg-teal-50/60 hover:bg-teal-50"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold",
                                meta.badgeClassName
                              )}
                            >
                              {isUnread && (
                                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                              )}
                              {meta.label}
                            </span>
                            <span className="text-[10px] font-medium text-slate-400">
                              {formatRelativeNotificationTime(item.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs font-bold text-slate-900">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                            {item.body}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              {/* Device Web Push Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">이 기기 웹 푸시 알림</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {!vapidConfigured
                        ? "서버 VAPID 키 설정 후 사용할 수 있습니다."
                        : isPushSubscribed
                          ? "현재 이 기기에서 푸시 알림을 받고 있습니다."
                          : pushEnv === "kakao_inapp"
                            ? "카카오톡 인앱 브라우저에서는 지원되지 않습니다."
                            : pushEnv === "ios_safari_tab"
                              ? "iOS는 '홈 화면에 추가' 후 실행해야 켜집니다."
                              : pushPermission === "denied"
                                ? getDeniedPushPermissionCopy(isStandaloneApp).shortLabel
                                : "앱을 닫아도 중요한 소식을 즉시 받아볼 수 있어요."}
                    </p>
                  </div>
                  {vapidConfigured && pushEnv === "supported" && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isPushSubscribed && (
                        <button
                          type="button"
                          disabled={testPushBusy || pushBusy}
                          onClick={() => void sendTestPush()}
                          className="rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-[11px] font-bold text-teal-800 transition hover:bg-teal-100 disabled:opacity-50"
                        >
                          {testPushBusy ? "발송중..." : "테스트 발송"}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={pushBusy}
                        onClick={() => {
                          if (isPushSubscribed) {
                            void disableWebPush();
                          } else {
                            void enableWebPush();
                          }
                        }}
                        className={cn(
                          "shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold transition disabled:opacity-50",
                          isPushSubscribed
                            ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                            : "bg-teal-800 text-white hover:bg-teal-900"
                        )}
                      >
                        {pushBusy
                          ? "처리중..."
                          : isPushSubscribed
                            ? "해제"
                            : "켜기"}
                      </button>
                    </div>
                  )}
                </div>
                {testPushMessage && (
                  <p
                    className={cn(
                      "mt-2 rounded-lg px-2.5 py-1.5 text-[11px] font-medium",
                      testPushMessage.startsWith("발송 실패")
                        ? "bg-rose-50 text-rose-700"
                        : "bg-emerald-50 text-emerald-800"
                    )}
                  >
                    {testPushMessage}
                  </p>
                )}
                {pushError && (
                  <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700">
                    {pushError}
                  </p>
                )}
              </div>

              {/* Master push toggle */}
              <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                <div>
                  <p className="font-bold text-slate-900">전체 푸시 수신</p>
                  <p className="text-[11px] text-slate-500">
                    끄면 인앱 알림함에만 기록됩니다.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.pushEnabled}
                  disabled={savingPreferences}
                  onChange={(e) =>
                    void updatePreferences({ pushEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-teal-800"
                />
              </label>

              {/* Category toggles */}
              <div className="space-y-2">
                <p className="px-1 text-[11px] font-bold text-slate-500">
                  알림 유형별 수신
                </p>
                {PREF_TOGGLES.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">{item.label}</p>
                      <p className="text-[11px] text-slate-500">{item.description}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={preferences[item.key]}
                      disabled={savingPreferences}
                      onChange={(e) =>
                        void updatePreferences({ [item.key]: e.target.checked })
                      }
                      className="h-4 w-4 shrink-0 accent-teal-800"
                    />
                  </label>
                ))}
              </div>

              {/* Quiet hours */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                <label className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900">야간 방해금지 (KST)</p>
                    <p className="text-[11px] text-slate-500">
                      모임 취소 · 대기 승격 등 긴급 알림은 예외로 발송됩니다.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.quietHoursEnabled}
                    disabled={savingPreferences}
                    onChange={(e) =>
                      void updatePreferences({
                        quietHoursEnabled: e.target.checked,
                      })
                    }
                    className="h-4 w-4 shrink-0 accent-teal-800"
                  />
                </label>

                {preferences.quietHoursEnabled && (
                  <div className="mt-2 flex items-center gap-2 border-t border-slate-100 pt-2 text-[11px]">
                    <select
                      aria-label="방해금지 시작 시각"
                      value={preferences.quietHoursStart}
                      disabled={savingPreferences}
                      onChange={(e) =>
                        void updatePreferences({
                          quietHoursStart: Number(e.target.value),
                        })
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-slate-900"
                    >
                      {HOURS.map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, "0")}:00
                        </option>
                      ))}
                    </select>
                    <span className="text-slate-500">~</span>
                    <select
                      aria-label="방해금지 종료 시각"
                      value={preferences.quietHoursEnd}
                      disabled={savingPreferences}
                      onChange={(e) =>
                        void updatePreferences({
                          quietHoursEnd: Number(e.target.value),
                        })
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-slate-900"
                    >
                      {HOURS.map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, "0")}:00
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
