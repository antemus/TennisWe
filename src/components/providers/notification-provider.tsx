"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { useAuth } from "@/components/providers/auth-provider";

const NotificationDrawer = dynamic(
  () =>
    import("@/components/notifications/notification-drawer").then(
      (mod) => mod.NotificationDrawer
    ),
  { ssr: false }
);
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  detectPushEnvironment,
  getDeniedPushPermissionCopy,
  urlBase64ToUint8Array,
} from "@/lib/notifications/logic";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  deactivatePushSubscriptionLive,
  fetchMyNotificationsLive,
  fetchNotificationPreferencesLive,
  markAllNotificationsReadLive,
  markNotificationReadLive,
  upsertNotificationPreferencesLive,
  upsertPushSubscriptionLive,
} from "@/lib/supabase/notification-repository";
import { getErrorMessage } from "@/lib/utils";
import type {
  AppNotification,
  NotificationPreferences,
  PushEnvironment,
} from "@/types/domain";

interface NotificationContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  schemaMissing: boolean;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  refreshNotifications: () => Promise<void>;
  markAsRead: (notificationId: number) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  preferences: NotificationPreferences;
  savingPreferences: boolean;
  updatePreferences: (patch: Partial<NotificationPreferences>) => Promise<void>;
  pushEnv: PushEnvironment;
  pushPermission: NotificationPermission | "unsupported";
  isStandaloneApp: boolean;
  isPushSubscribed: boolean;
  vapidConfigured: boolean;
  pushBusy: boolean;
  pushError: string | null;
  testPushBusy: boolean;
  testPushMessage: string | null;
  enableWebPush: () => Promise<boolean>;
  disableWebPush: () => Promise<void>;
  sendTestPush: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

function encodeArrayBufferBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function extractSubscriptionKeys(subscription: PushSubscription): {
  p256dh: string;
  auth: string;
} {
  const json = subscription.toJSON();
  const rawP256dh =
    json.keys?.p256dh || encodeArrayBufferBase64Url(subscription.getKey("p256dh"));
  const rawAuth =
    json.keys?.auth || encodeArrayBufferBase64Url(subscription.getKey("auth"));
  return {
    p256dh: rawP256dh.trim().replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
    auth: rawAuth.trim().replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  };
}

function detectIsStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches === true ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function resolvePushEnvironment(isStandalone = detectIsStandalone()): PushEnvironment {
  if (typeof window === "undefined") return "unsupported";
  return detectPushEnvironment({
    userAgent: navigator.userAgent || "",
    isStandalone,
    hasNotificationApi: "Notification" in window,
    hasPushManager: "PushManager" in window,
    hasServiceWorker: "serviceWorker" in navigator,
  });
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const supabaseConfigured = isSupabaseConfigured();
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const vapidConfigured = Boolean(vapidPublicKey);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [preferences, setPreferences] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES
  );
  const [savingPreferences, setSavingPreferences] = useState(false);

  const [pushEnv, setPushEnv] = useState<PushEnvironment>("unsupported");
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");
  const [isStandaloneApp, setIsStandaloneApp] = useState(false);
  const [isPushSubscribed, setIsPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [testPushBusy, setTestPushBusy] = useState(false);
  const [testPushMessage, setTestPushMessage] = useState<string | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const syncedSubKeyRef = useRef<string>("");
  const lastNotifFetchedAtRef = useRef<number>(0);
  const prefsLoadedForUserRef = useRef<string | null>(null);

  const refreshNotifications = useCallback(async () => {
    if (!supabaseConfigured || !user?.id) {
      setNotifications([]);
      setSchemaMissing(false);
      lastNotifFetchedAtRef.current = 0;
      return;
    }
    setLoading(true);
    try {
      const res = await fetchMyNotificationsLive(40);
      lastNotifFetchedAtRef.current = Date.now();
      setNotifications(res.items);
      setSchemaMissing(res.schemaMissing);
    } catch {
      // Keep UI usable on transient network failures
    } finally {
      setLoading(false);
    }
  }, [supabaseConfigured, user?.id]);

  const syncPushSubscriptionState = useCallback(async () => {
    if (typeof window === "undefined") return;
    const standalone = detectIsStandalone();
    setIsStandaloneApp(standalone);
    const env = resolvePushEnvironment(standalone);
    setPushEnv(env);
    if ("Notification" in window) {
      setPushPermission(Notification.permission);
    } else {
      setPushPermission("unsupported");
    }

    if (env !== "supported") {
      setIsPushSubscribed(false);
      return;
    }

    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      if (!reg || !reg.pushManager) {
        setIsPushSubscribed(false);
        return;
      }
      const sub = await reg.pushManager.getSubscription();
      setIsPushSubscribed(Boolean(sub));

      // Keep DB ownership synced when users switch accounts on the same browser
      if (sub && user?.id && Notification.permission === "granted") {
        const syncKey = `${user.id}:${sub.endpoint}`;
        if (syncedSubKeyRef.current !== syncKey) {
          const { p256dh, auth } = extractSubscriptionKeys(sub);
          if (p256dh && auth) {
            syncedSubKeyRef.current = syncKey;
            void upsertPushSubscriptionLive({
              endpoint: sub.endpoint,
              p256dh,
              auth,
              userAgent: navigator.userAgent || "",
            }).catch(() => {
              syncedSubKeyRef.current = "";
            });
          }
        }
      }
    } catch {
      setIsPushSubscribed(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void syncPushSubscriptionState();
  }, [syncPushSubscriptionState]);

  useEffect(() => {
    if (!supabaseConfigured || !user?.id) {
      setNotifications([]);
      setPreferences(DEFAULT_NOTIFICATION_PREFERENCES);
      setSchemaMissing(false);
      prefsLoadedForUserRef.current = null;
      lastNotifFetchedAtRef.current = 0;
      return;
    }

    void refreshNotifications();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastNotifFetchedAtRef.current >= 15_000) {
          void refreshNotifications();
        }
        void syncPushSubscriptionState();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refreshNotifications, supabaseConfigured, syncPushSubscriptionState, user?.id]);

  useEffect(() => {
    if (!drawerOpen || !supabaseConfigured || !user?.id) return;
    if (prefsLoadedForUserRef.current === user.id) return;
    prefsLoadedForUserRef.current = user.id;
    let cancelled = false;
    void fetchNotificationPreferencesLive(user.id)
      .then((pref) => {
        if (!cancelled) setPreferences(pref);
      })
      .catch(() => {
        if (!cancelled) prefsLoadedForUserRef.current = null;
      });
    return () => {
      cancelled = true;
    };
  }, [drawerOpen, supabaseConfigured, user?.id]);

  useEffect(() => {
    if (!supabaseConfigured || !user?.id || schemaMissing) return;
    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`notifications:${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void refreshNotifications();
        }
      )
      .subscribe();

    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [refreshNotifications, schemaMissing, supabaseConfigured, user?.id]);

  const markAsRead = useCallback(
    async (notificationId: number) => {
      const target = notifications.find((n) => n.id === notificationId);
      if (!target || target.readAt) return;
      const optimisticReadAt = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === notificationId ? { ...n, readAt: optimisticReadAt } : n
        )
      );
      try {
        await markNotificationReadLive(notificationId);
      } catch {
        // Roll back only if fetch refresh is needed
        void refreshNotifications();
      }
    },
    [notifications, refreshNotifications]
  );

  const markAllAsRead = useCallback(async () => {
    if (!user?.id || notifications.every((n) => n.readAt)) return;
    const nowIso = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso }))
    );
    try {
      await markAllNotificationsReadLive();
    } catch {
      void refreshNotifications();
    }
  }, [notifications, refreshNotifications, user?.id]);

  const updatePreferences = useCallback(
    async (patch: Partial<NotificationPreferences>) => {
      if (!user?.id) return;
      const prev = preferences;
      const next: NotificationPreferences = { ...prev, ...patch };
      setPreferences(next);
      setSavingPreferences(true);
      setPushError(null);
      try {
        const saved = await upsertNotificationPreferencesLive(user.id, next);
        setPreferences(saved);
      } catch (err) {
        setPreferences(prev);
        setPushError(getErrorMessage(err, "알림 설정 저장에 실패했습니다."));
      } finally {
        setSavingPreferences(false);
      }
    },
    [preferences, user?.id]
  );

  const enableWebPush = useCallback(async (): Promise<boolean> => {
    if (!user?.id) {
      setPushError("로그인 후 푸시 알림을 켤 수 있습니다.");
      return false;
    }
    if (!vapidConfigured) {
      setPushError("푸시 서버 키(VAPID)가 아직 설정되지 않았습니다.");
      return false;
    }
    const standalone = detectIsStandalone();
    setIsStandaloneApp(standalone);
    const env = resolvePushEnvironment(standalone);
    setPushEnv(env);
    if (env !== "supported") {
      setPushError(
        env === "kakao_inapp"
          ? "카카오톡 인앱 브라우저에서는 푸시 알림을 지원하지 않습니다. 외부 브라우저로 열어주세요."
          : env === "ios_safari_tab"
            ? "iPhone/iPad에서는 '공유 → 홈 화면에 추가' 후 홈 화면 아이콘으로 열어야 알림을 받을 수 있습니다."
            : "현재 브라우저는 웹 푸시 알림을 지원하지 않습니다."
      );
      return false;
    }

    setPushBusy(true);
    setPushError(null);
    try {
      const permission = await Notification.requestPermission();
      setPushPermission(permission);
      if (permission !== "granted") {
        setPushError(
          permission === "denied"
            ? getDeniedPushPermissionCopy(standalone).errorMessage
            : "알림 권한이 허용되지 않았습니다."
        );
        return false;
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const { p256dh, auth } = extractSubscriptionKeys(subscription);
      if (!subscription.endpoint || !p256dh || !auth) {
        throw new Error("푸시 구독 정보를 생성하지 못했습니다.");
      }

      await upsertPushSubscriptionLive({
        endpoint: subscription.endpoint,
        p256dh,
        auth,
        userAgent: navigator.userAgent || "",
      });
      syncedSubKeyRef.current = `${user.id}:${subscription.endpoint}`;

      setIsPushSubscribed(true);
      if (!preferences.pushEnabled) {
        await updatePreferences({ pushEnabled: true });
      }
      return true;
    } catch (err) {
      setPushError(getErrorMessage(err, "푸시 알림 설정 중 오류가 발생했습니다."));
      return false;
    } finally {
      setPushBusy(false);
    }
  }, [preferences.pushEnabled, updatePreferences, user?.id, vapidConfigured, vapidPublicKey]);

  const disableWebPush = useCallback(async () => {
    setPushBusy(true);
    setPushError(null);
    try {
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const sub = await reg?.pushManager?.getSubscription();
        if (sub) {
          const endpoint = sub.endpoint;
          await deactivatePushSubscriptionLive(endpoint);
          await sub.unsubscribe().catch(() => {});
        }
      }
      setIsPushSubscribed(false);
      syncedSubKeyRef.current = "";
      setTestPushMessage(null);
    } catch (err) {
      setPushError(getErrorMessage(err, "푸시 알림 해제 중 오류가 발생했습니다."));
    } finally {
      setPushBusy(false);
    }
  }, []);

  const sendTestPush = useCallback(async () => {
    setTestPushBusy(true);
    setTestPushMessage(null);
    try {
      const res = await fetch("/api/notifications/test", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        sentCount?: number;
        failedCount?: number;
        subscriptionCount?: number;
        error?: string;
        errors?: string[];
      };
      if (!res.ok || !data.ok) {
        const detail = data.error || data.errors?.[0] || "테스트 발송에 실패했습니다.";
        setTestPushMessage(`발송 실패: ${detail}`);
        return;
      }
      setTestPushMessage(
        `테스트 푸시를 ${data.sentCount ?? 1}개 기기로 발송했습니다. (실패 ${data.failedCount ?? 0})`
      );
    } catch (err) {
      setTestPushMessage(
        `발송 실패: ${getErrorMessage(err, "네트워크 오류가 발생했습니다.")}`
      );
    } finally {
      setTestPushBusy(false);
    }
  }, []);

  const unreadCount = useMemo(
    () => notifications.reduce((acc, n) => acc + (n.readAt ? 0 : 1), 0),
    [notifications]
  );

  const openDrawer = useCallback(() => {
    setDrawerOpen(true);
    void refreshNotifications();
    void syncPushSubscriptionState();
  }, [refreshNotifications, syncPushSubscriptionState]);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      loading,
      schemaMissing,
      drawerOpen,
      openDrawer,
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
    }),
    [
      notifications,
      unreadCount,
      loading,
      schemaMissing,
      drawerOpen,
      openDrawer,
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
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
      {drawerOpen && <NotificationDrawer />}
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within NotificationProvider");
  }
  return ctx;
}
