import { describe, expect, it } from "vitest";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  computePreCancelReminderWindow,
  detectPushEnvironment,
  formatRelativeNotificationTime,
  getDeniedPushPermissionCopy,
  getNotificationMeta,
  isInPreCancelReminderWindow,
  isWithinQuietHoursKst,
  shouldSendPushForPreference,
  urlBase64ToUint8Array,
} from "./logic";

describe("notifications logic", () => {
  describe("pre-cancel reminder window", () => {
    it("computes morning (AM) cutoff window in KST", () => {
      // 2026-12-25 09:00 KST (00:00 UTC)
      const startsAt = "2026-12-25T00:00:00.000Z";
      const win = computePreCancelReminderWindow(startsAt, 12, 2);
      expect(win).not.toBeNull();
      expect(win?.period).toBe("am");
      expect(win?.cutoffHours).toBe(12);
      // Deadline: 2026-12-24 21:00 KST (12:00 UTC)
      // Remind at: 2026-12-24 20:00 KST (11:00 UTC)
      expect(win?.deadlineMs).toBe(Date.parse("2026-12-24T12:00:00.000Z"));
      expect(win?.remindAtMs).toBe(Date.parse("2026-12-24T11:00:00.000Z"));

      expect(
        isInPreCancelReminderWindow(
          startsAt,
          12,
          2,
          Date.parse("2026-12-24T10:59:59.000Z")
        )
      ).toBe(false);
      expect(
        isInPreCancelReminderWindow(
          startsAt,
          12,
          2,
          Date.parse("2026-12-24T11:00:00.000Z")
        )
      ).toBe(true);
      expect(
        isInPreCancelReminderWindow(
          startsAt,
          12,
          2,
          Date.parse("2026-12-24T11:59:59.000Z")
        )
      ).toBe(true);
      expect(
        isInPreCancelReminderWindow(
          startsAt,
          12,
          2,
          Date.parse("2026-12-24T12:00:00.000Z")
        )
      ).toBe(false);
    });

    it("computes afternoon/evening (PM) cutoff window with custom hours", () => {
      // 2026-12-25 19:00 KST (10:00 UTC), pm cutoff = 3h -> deadline 16:00 KST, remind 15:00 KST
      const startsAt = "2026-12-25T10:00:00.000Z";
      const win = computePreCancelReminderWindow(startsAt, 12, 3);
      expect(win?.period).toBe("pm");
      expect(win?.cutoffHours).toBe(3);
      expect(win?.deadlineMs).toBe(Date.parse("2026-12-25T07:00:00.000Z"));
      expect(win?.remindAtMs).toBe(Date.parse("2026-12-25T06:00:00.000Z"));
    });

    it("clamps invalid or out-of-range cutoff hours and rejects invalid dates", () => {
      expect(computePreCancelReminderWindow("not-a-date", 12, 2)).toBeNull();
      const clamped = computePreCancelReminderWindow(
        "2026-12-25T00:00:00.000Z",
        99,
        -5
      );
      expect(clamped?.cutoffHours).toBe(48);
    });
  });

  describe("quiet hours and preference gating", () => {
    it("handles overnight and same-day quiet hours in KST", () => {
      // 2026-12-20 23:30 KST (14:30 UTC)
      const lateNight = Date.parse("2026-12-20T14:30:00.000Z");
      // 2026-12-21 07:59 KST (22:59 UTC prev day)
      const earlyMorning = Date.parse("2026-12-20T22:59:00.000Z");
      // 2026-12-21 08:00 KST (23:00 UTC prev day)
      const morning = Date.parse("2026-12-20T23:00:00.000Z");

      expect(isWithinQuietHoursKst(lateNight, 22, 8)).toBe(true);
      expect(isWithinQuietHoursKst(earlyMorning, 22, 8)).toBe(true);
      expect(isWithinQuietHoursKst(morning, 22, 8)).toBe(false);

      // Same-day window 13:00 - 15:00 KST
      const noon = Date.parse("2026-12-21T03:00:00.000Z"); // 12:00 KST
      const twoPm = Date.parse("2026-12-21T05:00:00.000Z"); // 14:00 KST
      expect(isWithinQuietHoursKst(noon, 13, 15)).toBe(false);
      expect(isWithinQuietHoursKst(twoPm, 13, 15)).toBe(true);
      expect(isWithinQuietHoursKst(twoPm, 22, 22)).toBe(false);
    });

    it("bypasses quiet hours only for urgent notifications", () => {
      const lateNight = Date.parse("2026-12-20T14:30:00.000Z"); // 23:30 KST
      const pref = {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        quietHoursEnabled: true,
        quietHoursStart: 22,
        quietHoursEnd: 8,
      };

      expect(shouldSendPushForPreference("session_created", pref, lateNight)).toBe(false);
      expect(
        shouldSendPushForPreference("session_pre_cancel_reminder", pref, lateNight)
      ).toBe(false);
      expect(shouldSendPushForPreference("session_canceled", pref, lateNight)).toBe(true);
      expect(shouldSendPushForPreference("waitlist_promoted", pref, lateNight)).toBe(true);

      const disabledAll = { ...pref, pushEnabled: false };
      expect(
        shouldSendPushForPreference("session_canceled", disabledAll, lateNight)
      ).toBe(false);

      const disabledWaitlist = { ...pref, notifyWaitlistPromoted: false };
      expect(
        shouldSendPushForPreference("waitlist_promoted", disabledWaitlist, lateNight)
      ).toBe(false);
    });
  });

  describe("push environment detection", () => {
    it("detects KakaoTalk in-app browser", () => {
      expect(
        detectPushEnvironment({
          userAgent:
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) KAKAOTALK 10.0.0",
          isStandalone: false,
          hasNotificationApi: false,
          hasPushManager: false,
          hasServiceWorker: true,
        })
      ).toBe("kakao_inapp");
    });

    it("detects iOS Safari tab vs standalone PWA", () => {
      const iosUa =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1";
      expect(
        detectPushEnvironment({
          userAgent: iosUa,
          isStandalone: false,
          hasNotificationApi: false,
          hasPushManager: false,
          hasServiceWorker: true,
        })
      ).toBe("ios_safari_tab");

      expect(
        detectPushEnvironment({
          userAgent: iosUa,
          isStandalone: true,
          hasNotificationApi: true,
          hasPushManager: true,
          hasServiceWorker: true,
        })
      ).toBe("supported");
    });

    it("returns unsupported when APIs are missing on desktop/android", () => {
      expect(
        detectPushEnvironment({
          userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8)",
          isStandalone: false,
          hasNotificationApi: true,
          hasPushManager: false,
          hasServiceWorker: true,
        })
      ).toBe("unsupported");
    });
  });

  describe("helpers", () => {
    it("converts base64url VAPID key to Uint8Array", () => {
      // "hello" in base64url is "aGVsbG8"
      const bytes = urlBase64ToUint8Array("aGVsbG8");
      expect(Array.from(bytes)).toEqual([104, 101, 108, 108, 111]);
    });

    it("formats relative notification times in Korean", () => {
      const now = Date.parse("2026-12-20T12:00:00.000Z"); // 21:00 KST
      expect(formatRelativeNotificationTime("2026-12-20T11:59:30.000Z", now)).toBe(
        "방금 전"
      );
      expect(formatRelativeNotificationTime("2026-12-20T11:45:00.000Z", now)).toBe(
        "15분 전"
      );
      expect(formatRelativeNotificationTime("2026-12-20T09:00:00.000Z", now)).toBe(
        "3시간 전"
      );
      expect(formatRelativeNotificationTime("2026-12-18T10:00:00.000Z", now)).toBe(
        "12/18"
      );
    });

    it("returns metadata for notification types", () => {
      expect(getNotificationMeta("session_pre_cancel_reminder").label).toBe(
        "마감 1시간 전"
      );
      expect(getNotificationMeta("waitlist_promoted").label).toBe("대기 승격");
      expect(getNotificationMeta("guest_recruit_match").label).toBe("맞춤 게스트");
    });

    it("gates guest_recruit_match by category toggle and quiet hours", () => {
      const lateNight = Date.parse("2026-12-20T14:30:00.000Z"); // 23:30 KST
      const daytime = Date.parse("2026-12-21T03:00:00.000Z"); // 12:00 KST
      const pref = {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        quietHoursEnabled: true,
        quietHoursStart: 22,
        quietHoursEnd: 8,
      };

      expect(shouldSendPushForPreference("guest_recruit_match", pref, daytime)).toBe(
        true
      );
      expect(shouldSendPushForPreference("guest_recruit_match", pref, lateNight)).toBe(
        false
      );
      expect(
        shouldSendPushForPreference(
          "guest_recruit_match",
          { ...pref, notifyGuestRecruitAlerts: false },
          daytime
        )
      ).toBe(false);
    });

    it("returns standalone app vs browser copy for denied push permission", () => {
      const appCopy = getDeniedPushPermissionCopy(true);
      expect(appCopy.shortLabel).toContain("기기 앱 설정");
      expect(appCopy.bannerTitle).toContain("앱 알림");
      expect(appCopy.bannerBody).toContain("기기 설정 > 애플리케이션 > TennisWe > 알림");
      expect(appCopy.errorMessage).toContain("기기 설정 > 애플리케이션 > TennisWe > 알림");

      const browserCopy = getDeniedPushPermissionCopy(false);
      expect(browserCopy.shortLabel).toContain("브라우저 사이트 설정");
      expect(browserCopy.bannerTitle).toContain("브라우저 알림");
      expect(browserCopy.bannerBody).toContain("주소창 왼쪽 사이트 설정");
      expect(browserCopy.errorMessage).toContain("사이트 설정");
    });
  });
});
