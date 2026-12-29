import type {
  NotificationPreferences,
  NotificationType,
  PushEnvironment,
} from "@/types/domain";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DEFAULT_PRE_NOTICE_AM_HOURS = 12;
const DEFAULT_PRE_NOTICE_PM_HOURS = 2;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  pushEnabled: true,
  notifyGuestEvents: true,
  notifyWaitlistPromoted: true,
  notifySessionChanges: true,
  notifySessionReminders: true,
  notifySessionCreated: true,
  notifyGuestRecruitAlerts: true,
  notifyCourtAlerts: true,
  quietHoursEnabled: false,
  quietHoursStart: 22,
  quietHoursEnd: 8,
};

function clampCutoffHours(value: number | null | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(48, Math.floor(value)));
}

export interface PreCancelReminderWindow {
  period: "am" | "pm";
  cutoffHours: number;
  deadlineMs: number;
  remindAtMs: number;
}

export function computePreCancelReminderWindow(
  startsAt: string,
  preNoticeAmHours?: number | null,
  preNoticePmHours?: number | null
): PreCancelReminderWindow | null {
  const startsMs = Date.parse(startsAt);
  if (!Number.isFinite(startsMs)) return null;

  const kstHour = new Date(startsMs + KST_OFFSET_MS).getUTCHours();
  const period: "am" | "pm" = kstHour < 12 ? "am" : "pm";
  const cutoffHours =
    period === "am"
      ? clampCutoffHours(preNoticeAmHours, DEFAULT_PRE_NOTICE_AM_HOURS)
      : clampCutoffHours(preNoticePmHours, DEFAULT_PRE_NOTICE_PM_HOURS);

  const deadlineMs = startsMs - cutoffHours * HOUR_MS;
  const remindAtMs = deadlineMs - HOUR_MS;

  return {
    period,
    cutoffHours,
    deadlineMs,
    remindAtMs,
  };
}

export function isInPreCancelReminderWindow(
  startsAt: string,
  preNoticeAmHours: number | null | undefined,
  preNoticePmHours: number | null | undefined,
  nowMs: number
): boolean {
  const win = computePreCancelReminderWindow(
    startsAt,
    preNoticeAmHours,
    preNoticePmHours
  );
  if (!win) return false;
  return nowMs >= win.remindAtMs && nowMs < win.deadlineMs;
}

export function isWithinQuietHoursKst(
  nowMs: number,
  startHour: number,
  endHour: number
): boolean {
  const start = ((Math.floor(startHour) % 24) + 24) % 24;
  const end = ((Math.floor(endHour) % 24) + 24) % 24;
  if (start === end) return false;

  const kstHour = new Date(nowMs + KST_OFFSET_MS).getUTCHours();
  if (start < end) {
    return kstHour >= start && kstHour < end;
  }
  return kstHour >= start || kstHour < end;
}

export function shouldSendPushForPreference(
  type: NotificationType,
  pref: NotificationPreferences,
  nowMs: number
): boolean {
  if (!pref.pushEnabled) return false;

  let categoryEnabled = true;
  switch (type) {
    case "guest_request_created":
    case "guest_request_approved":
    case "guest_request_rejected":
      categoryEnabled = pref.notifyGuestEvents;
      break;
    case "waitlist_promoted":
      categoryEnabled = pref.notifyWaitlistPromoted;
      break;
    case "session_canceled":
    case "session_updated":
    case "post_cancel_notice":
      categoryEnabled = pref.notifySessionChanges;
      break;
    case "session_pre_cancel_reminder":
      categoryEnabled = pref.notifySessionReminders;
      break;
    case "session_created":
      categoryEnabled = pref.notifySessionCreated;
      break;
    case "guest_recruit_match":
      categoryEnabled = pref.notifyGuestRecruitAlerts;
      break;
    case "court_slot_opened":
      categoryEnabled = pref.notifyCourtAlerts;
      break;
  }

  if (!categoryEnabled) return false;

  const isUrgent = type === "session_canceled" || type === "waitlist_promoted";
  if (
    !isUrgent &&
    pref.quietHoursEnabled &&
    isWithinQuietHoursKst(nowMs, pref.quietHoursStart, pref.quietHoursEnd)
  ) {
    return false;
  }

  return true;
}

export interface DetectPushEnvironmentInput {
  userAgent: string;
  isStandalone: boolean;
  hasNotificationApi: boolean;
  hasPushManager: boolean;
  hasServiceWorker: boolean;
}

export function detectPushEnvironment(
  input: DetectPushEnvironmentInput
): PushEnvironment {
  const ua = input.userAgent || "";
  if (/KAKAOTALK/i.test(ua)) {
    return "kakao_inapp";
  }

  const isIos =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && /Mobile/i.test(ua));
  if (isIos && !input.isStandalone) {
    return "ios_safari_tab";
  }

  if (
    input.hasNotificationApi &&
    input.hasPushManager &&
    input.hasServiceWorker
  ) {
    return "supported";
  }

  return "unsupported";
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData =
    typeof atob === "function"
      ? atob(base64)
      : Buffer.from(base64, "base64").toString("binary");
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function formatRelativeNotificationTime(
  iso: string,
  nowMs = Date.now()
): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";

  const diffMs = Math.max(0, nowMs - ts);
  if (diffMs < MINUTE_MS) return "방금 전";
  if (diffMs < HOUR_MS) return `${Math.floor(diffMs / MINUTE_MS)}분 전`;
  if (diffMs < 24 * HOUR_MS) return `${Math.floor(diffMs / HOUR_MS)}시간 전`;

  const kstDate = new Date(ts + KST_OFFSET_MS);
  return `${kstDate.getUTCMonth() + 1}/${kstDate.getUTCDate()}`;
}

export interface NotificationMeta {
  label: string;
  badgeClassName: string;
}

export function getNotificationMeta(type: NotificationType): NotificationMeta {
  switch (type) {
    case "guest_request_created":
      return {
        label: "게스트 신청",
        badgeClassName: "bg-amber-100 text-amber-800",
      };
    case "guest_request_approved":
      return {
        label: "게스트 승인",
        badgeClassName: "bg-emerald-100 text-emerald-800",
      };
    case "guest_request_rejected":
      return {
        label: "게스트 반려",
        badgeClassName: "bg-slate-200 text-slate-700",
      };
    case "waitlist_promoted":
      return {
        label: "대기 승격",
        badgeClassName: "bg-teal-100 text-teal-800",
      };
    case "session_canceled":
      return {
        label: "모임 취소",
        badgeClassName: "bg-rose-100 text-rose-700",
      };
    case "session_updated":
      return {
        label: "일정 변경",
        badgeClassName: "bg-sky-100 text-sky-800",
      };
    case "session_created":
      return {
        label: "새 모임",
        badgeClassName: "bg-lime-100 text-teal-900",
      };
    case "session_pre_cancel_reminder":
      return {
        label: "마감 1시간 전",
        badgeClassName: "bg-orange-100 text-orange-800",
      };
    case "post_cancel_notice":
      return {
        label: "마감 후 취소",
        badgeClassName: "bg-rose-100 text-rose-800",
      };
    case "guest_recruit_match":
      return {
        label: "맞춤 게스트",
        badgeClassName: "bg-amber-100 text-amber-900",
      };
    case "court_slot_opened":
      return {
        label: "코트 빈자리",
        badgeClassName: "bg-emerald-100 text-emerald-900",
      };
  }
}

export interface DeniedPushPermissionCopy {
  shortLabel: string;
  bannerTitle: string;
  bannerBody: string;
  errorMessage: string;
}

export function getDeniedPushPermissionCopy(
  isStandalone: boolean
): DeniedPushPermissionCopy {
  if (isStandalone) {
    return {
      shortLabel: "기기 앱 설정에서 알림 권한이 차단됨",
      bannerTitle: "앱 알림이 차단되어 있습니다",
      bannerBody:
        "기기 설정 > 애플리케이션 > TennisWe > 알림에서 권한을 허용하면 게스트 승인·대기 승격 알림을 받을 수 있어요.",
      errorMessage:
        "앱 알림 권한이 차단되어 있습니다. 기기 설정 > 애플리케이션 > TennisWe > 알림에서 허용해 주세요.",
    };
  }

  return {
    shortLabel: "브라우저 사이트 설정에서 알림 권한이 차단됨",
    bannerTitle: "브라우저 알림이 차단되어 있습니다",
    bannerBody:
      "주소창 왼쪽 사이트 설정에서 알림 권한을 허용으로 변경하면 게스트 승인·대기 승격 알림을 받을 수 있어요.",
    errorMessage:
      "브라우저 알림 권한이 차단되어 있습니다. 사이트 설정에서 알림을 허용해 주세요.",
  };
}
