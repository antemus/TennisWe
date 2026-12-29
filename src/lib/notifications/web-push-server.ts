import { sendNotification, setVapidDetails } from "web-push";
import { siteConfig } from "@/config/site";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  shouldSendPushForPreference,
} from "@/lib/notifications/logic";
import type { AdminSupabaseClient } from "@/lib/supabase/admin";
import type { NotificationPreferences, NotificationType } from "@/types/domain";

let vapidInitialized = false;

function getVapidConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject =
    process.env.VAPID_SUBJECT?.trim() || `mailto:${siteConfig.contactEmail}`;

  return {
    publicKey,
    privateKey,
    subject,
    configured: Boolean(publicKey && privateKey),
  };
}

export function isWebPushServerConfigured(): boolean {
  return getVapidConfig().configured;
}

function ensureVapidConfigured(): boolean {
  const cfg = getVapidConfig();
  if (!cfg.configured) return false;
  if (!vapidInitialized) {
    setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
    vapidInitialized = true;
  }
  return true;
}

interface RawNotificationRow {
  id: number;
  user_id: string;
  club_id: number | null;
  session_id: number | null;
  type: NotificationType;
  title: string;
  body: string;
  url: string;
}

interface RawPrefRow {
  user_id: string;
  push_enabled: boolean;
  notify_guest_events: boolean;
  notify_waitlist_promoted: boolean;
  notify_session_changes: boolean;
  notify_session_reminders: boolean;
  notify_session_created: boolean;
  notify_guest_recruit_alerts?: boolean | null;
  notify_court_alerts?: boolean | null;
  quiet_hours_enabled: boolean;
  quiet_hours_start: number;
  quiet_hours_end: number;
}

interface RawSubRow {
  id: number;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface DispatchStats {
  claimedCount: number;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  deactivatedCount: number;
}

const EMPTY_STATS: DispatchStats = {
  claimedCount: 0,
  sentCount: 0,
  skippedCount: 0,
  failedCount: 0,
  deactivatedCount: 0,
};

function toBase64Url(value: string): string {
  return value.trim().replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function mapPrefRow(row?: RawPrefRow): NotificationPreferences {
  if (!row) return DEFAULT_NOTIFICATION_PREFERENCES;
  return {
    pushEnabled: Boolean(row.push_enabled),
    notifyGuestEvents: Boolean(row.notify_guest_events),
    notifyWaitlistPromoted: Boolean(row.notify_waitlist_promoted),
    notifySessionChanges: Boolean(row.notify_session_changes),
    notifySessionReminders: Boolean(row.notify_session_reminders),
    notifySessionCreated: Boolean(row.notify_session_created),
    notifyGuestRecruitAlerts: Boolean(row.notify_guest_recruit_alerts ?? true),
    notifyCourtAlerts: Boolean(row.notify_court_alerts ?? true),
    quietHoursEnabled: Boolean(row.quiet_hours_enabled),
    quietHoursStart: Number(row.quiet_hours_start ?? 22),
    quietHoursEnd: Number(row.quiet_hours_end ?? 8),
  };
}

export async function dispatchNotificationsByIds(
  adminClient: AdminSupabaseClient,
  notificationIds: number[]
): Promise<DispatchStats> {
  const uniqueIds = Array.from(
    new Set(
      notificationIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  );
  if (uniqueIds.length === 0) return EMPTY_STATS;

  if (!ensureVapidConfigured()) {
    return EMPTY_STATS;
  }

  const nowIso = new Date().toISOString();
  const nowMs = Date.parse(nowIso);

  // Atomically claim undispatched rows so concurrent triggers/webhooks cannot duplicate sends
  const { data: claimedData, error: claimErr } = await adminClient
    .from("notifications")
    .update({ push_dispatched_at: nowIso })
    .in("id", uniqueIds)
    .is("push_dispatched_at", null)
    .select("id, user_id, club_id, session_id, type, title, body, url");

  if (claimErr || !claimedData || claimedData.length === 0) {
    return EMPTY_STATS;
  }

  const notifications = claimedData as RawNotificationRow[];
  const userIds = Array.from(new Set(notifications.map((n) => n.user_id)));

  const [initialPrefsRes, subsRes] = await Promise.all([
    adminClient
      .from("notification_preferences")
      .select(
        "user_id, push_enabled, notify_guest_events, notify_waitlist_promoted, notify_session_changes, notify_session_reminders, notify_session_created, notify_guest_recruit_alerts, notify_court_alerts, quiet_hours_enabled, quiet_hours_start, quiet_hours_end"
      )
      .in("user_id", userIds),
    adminClient
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .in("user_id", userIds)
      .eq("is_active", true),
  ]);

  let prefsRes = initialPrefsRes;
  if (
    prefsRes.error &&
    (prefsRes.error.code === "42703" ||
      prefsRes.error.message?.includes("notify_court_alerts"))
  ) {
    prefsRes = (await adminClient
      .from("notification_preferences")
      .select(
        "user_id, push_enabled, notify_guest_events, notify_waitlist_promoted, notify_session_changes, notify_session_reminders, notify_session_created, notify_guest_recruit_alerts, quiet_hours_enabled, quiet_hours_start, quiet_hours_end"
      )
      .in("user_id", userIds)) as typeof initialPrefsRes;
  }
  if (
    prefsRes.error &&
    (prefsRes.error.code === "42703" ||
      prefsRes.error.message?.includes("notify_guest_recruit_alerts"))
  ) {
    prefsRes = (await adminClient
      .from("notification_preferences")
      .select(
        "user_id, push_enabled, notify_guest_events, notify_waitlist_promoted, notify_session_changes, notify_session_reminders, notify_session_created, quiet_hours_enabled, quiet_hours_start, quiet_hours_end"
      )
      .in("user_id", userIds)) as typeof initialPrefsRes;
  }

  const prefsByUser = new Map<string, NotificationPreferences>();
  if (!prefsRes.error && Array.isArray(prefsRes.data)) {
    for (const row of prefsRes.data as RawPrefRow[]) {
      prefsByUser.set(row.user_id, mapPrefRow(row));
    }
  }

  const subsByUser = new Map<string, RawSubRow[]>();
  if (!subsRes.error && Array.isArray(subsRes.data)) {
    for (const row of subsRes.data as RawSubRow[]) {
      const list = subsByUser.get(row.user_id) ?? [];
      list.push(row);
      subsByUser.set(row.user_id, list);
    }
  }

  let skippedCount = 0;
  const tasks: Promise<{ ok: boolean; subId: number; dead: boolean }>[] = [];

  for (const notif of notifications) {
    const pref = prefsByUser.get(notif.user_id) ?? DEFAULT_NOTIFICATION_PREFERENCES;
    if (!shouldSendPushForPreference(notif.type, pref, nowMs)) {
      skippedCount += 1;
      continue;
    }

    const userSubs = subsByUser.get(notif.user_id) ?? [];
    if (userSubs.length === 0) {
      skippedCount += 1;
      continue;
    }

    const payload = JSON.stringify({
      notificationId: notif.id,
      type: notif.type,
      title: notif.title,
      body: notif.body,
      url: notif.url || "/",
      tag: notif.session_id ? `session-${notif.session_id}` : `notif-${notif.id}`,
    });

    for (const sub of userSubs) {
      tasks.push(
        sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: toBase64Url(sub.p256dh),
              auth: toBase64Url(sub.auth),
            },
          },
          payload,
          { TTL: 3600 }
        )
          .then(() => ({ ok: true, subId: sub.id, dead: false }))
          .catch((err: unknown) => {
            const e =
              typeof err === "object" && err !== null
                ? (err as { statusCode?: unknown; message?: unknown; body?: unknown })
                : {};
            const statusCode = Number(e.statusCode ?? 0);
            console.error("[web-push] sendNotification failed", {
              notificationId: notif.id,
              subId: sub.id,
              statusCode,
              message: String(e.message ?? err),
              body: e.body ? String(e.body).slice(0, 200) : undefined,
            });
            const dead = statusCode === 404 || statusCode === 410;
            return { ok: false, subId: sub.id, dead };
          })
      );
    }
  }

  const results = await Promise.allSettled(tasks);
  let sentCount = 0;
  let failedCount = 0;
  const deadSubIds: number[] = [];

  for (const res of results) {
    if (res.status === "fulfilled") {
      if (res.value.ok) {
        sentCount += 1;
      } else {
        failedCount += 1;
        if (res.value.dead) {
          deadSubIds.push(res.value.subId);
        }
      }
    } else {
      failedCount += 1;
    }
  }

  const uniqueDeadSubIds = Array.from(new Set(deadSubIds));
  if (uniqueDeadSubIds.length > 0) {
    await adminClient
      .from("push_subscriptions")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in("id", uniqueDeadSubIds);
  }

  return {
    claimedCount: notifications.length,
    sentCount,
    skippedCount,
    failedCount,
    deactivatedCount: uniqueDeadSubIds.length,
  };
}

export async function dispatchRecentUndispatchedForScope(
  adminClient: AdminSupabaseClient,
  scope: {
    notificationIds?: number[];
    sessionId?: number;
    clubId?: number;
  }
): Promise<DispatchStats> {
  if (scope.notificationIds && scope.notificationIds.length > 0) {
    return dispatchNotificationsByIds(adminClient, scope.notificationIds);
  }

  const sinceIso = new Date(Date.now() - 3 * 60 * 1000).toISOString();
  let query = adminClient
    .from("notifications")
    .select("id")
    .is("push_dispatched_at", null)
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(100);

  if (scope.sessionId && Number.isInteger(scope.sessionId) && scope.sessionId > 0) {
    query = query.eq("session_id", scope.sessionId);
  } else if (scope.clubId && Number.isInteger(scope.clubId) && scope.clubId > 0) {
    query = query.eq("club_id", scope.clubId);
  } else {
    return EMPTY_STATS;
  }

  const { data, error } = await query;
  if (error || !Array.isArray(data) || data.length === 0) {
    return EMPTY_STATS;
  }

  const ids = (data as { id: number }[]).map((row) => row.id);
  return dispatchNotificationsByIds(adminClient, ids);
}

export interface TestPushResult {
  subscriptionCount: number;
  sentCount: number;
  failedCount: number;
  deactivatedCount: number;
  errors: string[];
}

export async function sendTestPushToUser(
  adminClient: AdminSupabaseClient,
  userId: string
): Promise<TestPushResult> {
  if (!ensureVapidConfigured()) {
    return {
      subscriptionCount: 0,
      sentCount: 0,
      failedCount: 0,
      deactivatedCount: 0,
      errors: ["VAPID 키가 설정되지 않았습니다."],
    };
  }

  const { data, error } = await adminClient
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth")
    .eq("user_id", userId)
    .eq("is_active", true);

  if (error) {
    return {
      subscriptionCount: 0,
      sentCount: 0,
      failedCount: 0,
      deactivatedCount: 0,
      errors: [error.message],
    };
  }

  const subs = (data ?? []) as RawSubRow[];
  if (subs.length === 0) {
    return {
      subscriptionCount: 0,
      sentCount: 0,
      failedCount: 0,
      deactivatedCount: 0,
      errors: ["현재 계정에 활성화된 푸시 구독 기기가 없습니다."],
    };
  }

  const payload = JSON.stringify({
    notificationId: null,
    type: "test",
    title: "TennisWe 테스트 알림",
    body: "이 기기에서 웹 푸시 알림이 정상 동작합니다!",
    url: "/",
    tag: "tenniswe-test",
  });

  const settled = await Promise.allSettled(
    subs.map((sub) =>
      sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: toBase64Url(sub.p256dh),
            auth: toBase64Url(sub.auth),
          },
        },
        payload,
        { TTL: 300 }
      )
        .then(() => ({ ok: true as const, subId: sub.id, dead: false, errorMsg: "" }))
        .catch((err: unknown) => {
          const e =
            typeof err === "object" && err !== null
              ? (err as { statusCode?: unknown; message?: unknown; body?: unknown })
              : {};
          const statusCode = Number(e.statusCode ?? 0);
          const errorMsg = `HTTP ${statusCode || "?"}: ${String(e.message ?? err)}`;
          console.error("[web-push] test sendNotification failed", {
            userId,
            subId: sub.id,
            statusCode,
            message: String(e.message ?? err),
            body: e.body ? String(e.body).slice(0, 200) : undefined,
          });
          return {
            ok: false as const,
            subId: sub.id,
            dead: statusCode === 404 || statusCode === 410,
            errorMsg,
          };
        })
    )
  );

  let sentCount = 0;
  let failedCount = 0;
  const deadSubIds: number[] = [];
  const errors: string[] = [];

  for (const res of settled) {
    if (res.status === "fulfilled") {
      if (res.value.ok) {
        sentCount += 1;
      } else {
        failedCount += 1;
        errors.push(res.value.errorMsg);
        if (res.value.dead) deadSubIds.push(res.value.subId);
      }
    } else {
      failedCount += 1;
      errors.push(String(res.reason));
    }
  }

  const uniqueDeadSubIds = Array.from(new Set(deadSubIds));
  if (uniqueDeadSubIds.length > 0) {
    await adminClient
      .from("push_subscriptions")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in("id", uniqueDeadSubIds);
  }

  return {
    subscriptionCount: subs.length,
    sentCount,
    failedCount,
    deactivatedCount: uniqueDeadSubIds.length,
    errors,
  };
}
