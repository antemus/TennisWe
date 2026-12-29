import type { CourtAlertRuleInput } from "@/lib/courts/alerts";
import type { GuestAlertRuleInput } from "@/lib/notifications/guest-alerts";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "@/lib/notifications/logic";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  getSupabaseClientOrThrow,
  isMissingSchemaError,
} from "@/lib/supabase/client-helper";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type {
  AppNotification,
  CourtAlertPeriod,
  CourtAlertSubscription,
  GuestAlertSubscription,
  GuestAlertTimeSlot,
  NotificationPreferences,
  NotificationType,
} from "@/types/domain";

interface DbNotificationRow {
  id: number;
  user_id: string;
  club_id: number | null;
  session_id: number | null;
  type: NotificationType;
  title: string;
  body: string;
  url: string;
  payload: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
}

interface DbNotificationPrefRow {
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

export function mapDbNotificationRow(row: DbNotificationRow): AppNotification {
  return {
    id: row.id,
    userId: row.user_id,
    clubId: row.club_id ?? null,
    sessionId: row.session_id ?? null,
    type: row.type,
    title: row.title,
    body: row.body,
    url: row.url || "/",
    payload: row.payload && typeof row.payload === "object" ? row.payload : {},
    readAt: row.read_at ?? null,
    createdAt: row.created_at,
  };
}

function mapDbNotificationPrefRow(
  row: DbNotificationPrefRow | null | undefined
): NotificationPreferences {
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

export async function fetchMyNotificationsLive(limit = 40): Promise<{
  items: AppNotification[];
  schemaMissing: boolean;
}> {
  if (!isSupabaseConfigured()) return { items: [], schemaMissing: false };
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { items: [], schemaMissing: false };

  const { data, error } = await supabase
    .from("notifications")
    .select(
      "id, user_id, club_id, session_id, type, title, body, url, payload, read_at, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingSchemaError(error, "notifications")) {
      return { items: [], schemaMissing: true };
    }
    throw new Error(error.message);
  }

  return {
    items: ((data ?? []) as DbNotificationRow[]).map(mapDbNotificationRow),
    schemaMissing: false,
  };
}

export async function markNotificationReadLive(
  notificationId: number
): Promise<string> {
  const supabase = getSupabaseClientOrThrow();
  const readAt = new Date().toISOString();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: readAt })
    .eq("id", notificationId)
    .is("read_at", null);

  if (error && !isMissingSchemaError(error, "notifications")) {
    throw new Error(error.message);
  }
  return readAt;
}

export async function markAllNotificationsReadLive(): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const { error: rpcErr } = await supabase.rpc("mark_all_notifications_read");
  if (!rpcErr) return;

  if (!isMissingSchemaError(rpcErr, "mark_all_notifications_read")) {
    throw new Error(rpcErr.message);
  }

  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);

  if (error && !isMissingSchemaError(error, "notifications")) {
    throw new Error(error.message);
  }
}

export async function fetchNotificationPreferencesLive(
  userId: string
): Promise<NotificationPreferences> {
  if (!isSupabaseConfigured() || !userId) return DEFAULT_NOTIFICATION_PREFERENCES;
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return DEFAULT_NOTIFICATION_PREFERENCES;

  let { data, error } = await supabase
    .from("notification_preferences")
    .select(
      "user_id, push_enabled, notify_guest_events, notify_waitlist_promoted, notify_session_changes, notify_session_reminders, notify_session_created, notify_guest_recruit_alerts, notify_court_alerts, quiet_hours_enabled, quiet_hours_start, quiet_hours_end"
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error && isMissingSchemaError(error, "notify_court_alerts")) {
    const retry = await supabase
      .from("notification_preferences")
      .select(
        "user_id, push_enabled, notify_guest_events, notify_waitlist_promoted, notify_session_changes, notify_session_reminders, notify_session_created, notify_guest_recruit_alerts, quiet_hours_enabled, quiet_hours_start, quiet_hours_end"
      )
      .eq("user_id", userId)
      .maybeSingle();
    data = retry.data as typeof data;
    error = retry.error;
  }

  if (error && isMissingSchemaError(error, "notify_guest_recruit_alerts")) {
    const retry = await supabase
      .from("notification_preferences")
      .select(
        "user_id, push_enabled, notify_guest_events, notify_waitlist_promoted, notify_session_changes, notify_session_reminders, notify_session_created, quiet_hours_enabled, quiet_hours_start, quiet_hours_end"
      )
      .eq("user_id", userId)
      .maybeSingle();
    data = retry.data as typeof data;
    error = retry.error;
  }

  if (error) {
    if (isMissingSchemaError(error, "notification_preferences")) {
      return DEFAULT_NOTIFICATION_PREFERENCES;
    }
    throw new Error(error.message);
  }

  return mapDbNotificationPrefRow(data as DbNotificationPrefRow | null);
}

export async function upsertNotificationPreferencesLive(
  userId: string,
  next: NotificationPreferences
): Promise<NotificationPreferences> {
  const supabase = getSupabaseClientOrThrow();
  const basePayload = {
    user_id: userId,
    push_enabled: next.pushEnabled,
    notify_guest_events: next.notifyGuestEvents,
    notify_waitlist_promoted: next.notifyWaitlistPromoted,
    notify_session_changes: next.notifySessionChanges,
    notify_session_reminders: next.notifySessionReminders,
    notify_session_created: next.notifySessionCreated,
    quiet_hours_enabled: next.quietHoursEnabled,
    quiet_hours_start: next.quietHoursStart,
    quiet_hours_end: next.quietHoursEnd,
    updated_at: new Date().toISOString(),
  };

  let { data, error } = await supabase
    .from("notification_preferences")
    .upsert(
      {
        ...basePayload,
        notify_guest_recruit_alerts: next.notifyGuestRecruitAlerts,
        notify_court_alerts: next.notifyCourtAlerts,
      },
      { onConflict: "user_id" }
    )
    .select(
      "user_id, push_enabled, notify_guest_events, notify_waitlist_promoted, notify_session_changes, notify_session_reminders, notify_session_created, notify_guest_recruit_alerts, notify_court_alerts, quiet_hours_enabled, quiet_hours_start, quiet_hours_end"
    )
    .single();

  if (error && isMissingSchemaError(error, "notify_court_alerts")) {
    const retry = await supabase
      .from("notification_preferences")
      .upsert(
        { ...basePayload, notify_guest_recruit_alerts: next.notifyGuestRecruitAlerts },
        { onConflict: "user_id" }
      )
      .select(
        "user_id, push_enabled, notify_guest_events, notify_waitlist_promoted, notify_session_changes, notify_session_reminders, notify_session_created, notify_guest_recruit_alerts, quiet_hours_enabled, quiet_hours_start, quiet_hours_end"
      )
      .single();
    data = retry.data as typeof data;
    error = retry.error;
  }

  if (error && isMissingSchemaError(error, "notify_guest_recruit_alerts")) {
    const retry = await supabase
      .from("notification_preferences")
      .upsert(basePayload, { onConflict: "user_id" })
      .select(
        "user_id, push_enabled, notify_guest_events, notify_waitlist_promoted, notify_session_changes, notify_session_reminders, notify_session_created, quiet_hours_enabled, quiet_hours_start, quiet_hours_end"
      )
      .single();
    data = retry.data as typeof data;
    error = retry.error;
  }

  if (error) {
    if (isMissingSchemaError(error, "notification_preferences")) {
      throw new Error(
        "알림 설정 테이블이 아직 없습니다. 202612200001_notifications_and_web_push.sql을 실행해 주세요."
      );
    }
    throw new Error(error.message);
  }

  return mapDbNotificationPrefRow(data as DbNotificationPrefRow);
}

export async function upsertPushSubscriptionLive(sub: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
}): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const { error: rpcErr } = await supabase.rpc("upsert_push_subscription", {
    p_endpoint: sub.endpoint,
    p_p256dh: sub.p256dh,
    p_auth: sub.auth,
    p_user_agent: sub.userAgent.slice(0, 500),
  });
  if (!rpcErr) return;

  if (!isMissingSchemaError(rpcErr, "upsert_push_subscription")) {
    throw new Error(rpcErr.message);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("로그인이 필요합니다.");

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      user_agent: sub.userAgent.slice(0, 500),
      is_active: true,
      last_used_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" }
  );

  if (error) {
    throw new Error(error.message);
  }
}

export async function deactivatePushSubscriptionLive(
  endpoint: string
): Promise<void> {
  if (!isSupabaseConfigured() || !endpoint) return;
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase
    .from("push_subscriptions")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("endpoint", endpoint);

  if (error && !isMissingSchemaError(error, "push_subscriptions")) {
    throw new Error(error.message);
  }
}

/**
 * Non-blocking fire-and-forget trigger for asynchronous Web Push delivery.
 */
export function triggerNotificationDispatch(scope: {
  sessionId?: number;
  clubId?: number;
}): void {
  if (typeof window === "undefined") return;
  if (!scope.sessionId && !scope.clubId) return;

  void fetch("/api/notifications/dispatch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(scope),
    keepalive: true,
  }).catch(() => {
    // Ignore transient push dispatch failures; in-app notifications are already persisted in DB.
  });
}

// ---------------------------------------------------------------------------
// Custom Guest Recruitment Alert Subscriptions
// ---------------------------------------------------------------------------

interface DbGuestAlertRow {
  id: number;
  user_id: string;
  label: string | null;
  is_active: boolean;
  region: string | null;
  court_keyword: string | null;
  center_name: string | null;
  center_address: string | null;
  center_lat: number | null;
  center_lng: number | null;
  radius_km: number;
  days_of_week: number[] | null;
  time_slots: string[] | null;
  match_my_ntrp: boolean;
  created_at: string;
  updated_at: string;
}

const VALID_TIME_SLOTS = new Set<GuestAlertTimeSlot>(["am", "pm", "eve"]);

function mapDbGuestAlertRow(row: DbGuestAlertRow): GuestAlertSubscription {
  return {
    id: row.id,
    userId: row.user_id,
    label: row.label ?? "",
    isActive: Boolean(row.is_active),
    region: row.region ?? "",
    courtKeyword: row.court_keyword ?? "",
    centerName: row.center_name ?? "",
    centerAddress: row.center_address ?? "",
    centerLat: row.center_lat ?? null,
    centerLng: row.center_lng ?? null,
    radiusKm: Number(row.radius_km ?? 5),
    daysOfWeek: Array.isArray(row.days_of_week) ? row.days_of_week.map(Number) : [0, 1, 2, 3, 4, 5, 6],
    timeSlots: Array.isArray(row.time_slots)
      ? row.time_slots.filter((s): s is GuestAlertTimeSlot =>
          VALID_TIME_SLOTS.has(s as GuestAlertTimeSlot)
        )
      : ["am", "pm", "eve"],
    matchMyNtrp: Boolean(row.match_my_ntrp),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function fetchMyGuestAlertSubscriptionsLive(): Promise<{
  items: GuestAlertSubscription[];
  schemaMissing: boolean;
}> {
  if (!isSupabaseConfigured()) return { items: [], schemaMissing: false };
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { items: [], schemaMissing: false };

  const { data, error } = await supabase
    .from("guest_alert_subscriptions")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingSchemaError(error, "guest_alert_subscriptions")) {
      return { items: [], schemaMissing: true };
    }
    throw new Error(error.message);
  }

  return {
    items: ((data ?? []) as DbGuestAlertRow[]).map(mapDbGuestAlertRow),
    schemaMissing: false,
  };
}

export async function createGuestAlertSubscriptionLive(
  userId: string,
  input: GuestAlertRuleInput
): Promise<GuestAlertSubscription> {
  const supabase = getSupabaseClientOrThrow();
  const { data, error } = await supabase
    .from("guest_alert_subscriptions")
    .insert({
      user_id: userId,
      label: (input.label ?? "").trim(),
      is_active: true,
      region: input.region.trim(),
      court_keyword: input.courtKeyword.trim(),
      center_name: input.centerName.trim(),
      center_address: input.centerAddress.trim(),
      center_lat: input.centerLat,
      center_lng: input.centerLng,
      radius_km: Math.max(1, Math.min(50, Math.round(input.radiusKm || 5))),
      days_of_week: input.daysOfWeek,
      time_slots: input.timeSlots,
      match_my_ntrp: Boolean(input.matchMyNtrp),
    })
    .select("*")
    .single();

  if (error || !data) {
    if (isMissingSchemaError(error, "guest_alert_subscriptions")) {
      throw new Error(
        "맞춤 게스트 알림 테이블이 아직 없습니다. 202612200002_guest_recruit_alerts.sql을 실행해 주세요."
      );
    }
    throw new Error(error?.message ?? "알림 조건 저장에 실패했습니다.");
  }

  return mapDbGuestAlertRow(data as DbGuestAlertRow);
}

export async function updateGuestAlertSubscriptionLive(
  id: number,
  patch: Partial<GuestAlertRuleInput> & { isActive?: boolean }
): Promise<GuestAlertSubscription> {
  const supabase = getSupabaseClientOrThrow();
  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (patch.label !== undefined) updatePayload.label = patch.label.trim();
  if (patch.isActive !== undefined) updatePayload.is_active = patch.isActive;
  if (patch.region !== undefined) updatePayload.region = patch.region.trim();
  if (patch.courtKeyword !== undefined) {
    updatePayload.court_keyword = patch.courtKeyword.trim();
  }
  if (patch.centerName !== undefined) {
    updatePayload.center_name = patch.centerName.trim();
  }
  if (patch.centerAddress !== undefined) {
    updatePayload.center_address = patch.centerAddress.trim();
  }
  if (patch.centerLat !== undefined) updatePayload.center_lat = patch.centerLat;
  if (patch.centerLng !== undefined) updatePayload.center_lng = patch.centerLng;
  if (patch.radiusKm !== undefined) {
    updatePayload.radius_km = Math.max(1, Math.min(50, Math.round(patch.radiusKm)));
  }
  if (patch.daysOfWeek !== undefined) updatePayload.days_of_week = patch.daysOfWeek;
  if (patch.timeSlots !== undefined) updatePayload.time_slots = patch.timeSlots;
  if (patch.matchMyNtrp !== undefined) {
    updatePayload.match_my_ntrp = Boolean(patch.matchMyNtrp);
  }

  const { data, error } = await supabase
    .from("guest_alert_subscriptions")
    .update(updatePayload)
    .eq("id", id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "알림 조건 수정에 실패했습니다.");
  }

  return mapDbGuestAlertRow(data as DbGuestAlertRow);
}

export async function deleteGuestAlertSubscriptionLive(id: number): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const { error } = await supabase
    .from("guest_alert_subscriptions")
    .delete()
    .eq("id", id);

  if (error) {
    throw new Error(error.message);
  }
}

// ---------------------------------------------------------------------------
// Court vacancy (cancellation) alert subscriptions
// ---------------------------------------------------------------------------

interface DbCourtAlertRow {
  id: number;
  user_id: string;
  label: string | null;
  is_active: boolean;
  facility_ids: string[] | null;
  indoor_only: boolean;
  target_dates: string[] | null;
  days_of_week: number[] | null;
  lookahead_days: number;
  periods: CourtAlertPeriod[] | null;
  created_at: string;
  updated_at: string;
}

function mapDbCourtAlertRow(row: DbCourtAlertRow): CourtAlertSubscription {
  return {
    id: row.id,
    userId: row.user_id,
    label: row.label ?? "",
    isActive: Boolean(row.is_active),
    facilityIds: Array.isArray(row.facility_ids) ? row.facility_ids : [],
    indoorOnly: Boolean(row.indoor_only),
    targetDates: Array.isArray(row.target_dates) ? row.target_dates : [],
    daysOfWeek: Array.isArray(row.days_of_week) ? row.days_of_week : [],
    lookaheadDays: Number(row.lookahead_days ?? 7),
    periods:
      Array.isArray(row.periods) && row.periods.length > 0
        ? row.periods
        : ["morning", "afternoon", "evening"],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function fetchMyCourtAlertSubscriptionsLive(): Promise<{
  items: CourtAlertSubscription[];
  schemaMissing: boolean;
}> {
  if (!isSupabaseConfigured()) return { items: [], schemaMissing: false };
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { items: [], schemaMissing: false };

  const { data, error } = await supabase
    .from("court_alert_subscriptions")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingSchemaError(error, "court_alert_subscriptions")) {
      return { items: [], schemaMissing: true };
    }
    throw new Error(error.message);
  }

  return {
    items: ((data ?? []) as DbCourtAlertRow[]).map(mapDbCourtAlertRow),
    schemaMissing: false,
  };
}

export async function createCourtAlertSubscriptionLive(
  userId: string,
  input: CourtAlertRuleInput
): Promise<CourtAlertSubscription> {
  const supabase = getSupabaseClientOrThrow();
  const { data, error } = await supabase
    .from("court_alert_subscriptions")
    .insert({
      user_id: userId,
      label: input.label.trim(),
      is_active: Boolean(input.isActive),
      facility_ids: input.facilityIds,
      indoor_only: Boolean(input.indoorOnly),
      target_dates: input.targetDates,
      days_of_week: input.daysOfWeek,
      lookahead_days: Math.max(1, Math.min(14, Math.round(input.lookaheadDays))),
      periods: input.periods,
    })
    .select("*")
    .single();

  if (error || !data) {
    if (isMissingSchemaError(error, "court_alert_subscriptions")) {
      throw new Error(
        "코트 빈자리 알림 테이블이 아직 없습니다. 202612300002_court_availability_alerts.sql을 실행해 주세요."
      );
    }
    throw new Error(error?.message ?? "코트 빈자리 알림 조건 등록에 실패했습니다.");
  }

  return mapDbCourtAlertRow(data as DbCourtAlertRow);
}

export async function updateCourtAlertSubscriptionLive(
  id: number,
  patch: Partial<CourtAlertRuleInput>
): Promise<CourtAlertSubscription> {
  const supabase = getSupabaseClientOrThrow();
  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (patch.label !== undefined) updatePayload.label = patch.label.trim();
  if (patch.isActive !== undefined) updatePayload.is_active = Boolean(patch.isActive);
  if (patch.facilityIds !== undefined) updatePayload.facility_ids = patch.facilityIds;
  if (patch.indoorOnly !== undefined) updatePayload.indoor_only = Boolean(patch.indoorOnly);
  if (patch.targetDates !== undefined) updatePayload.target_dates = patch.targetDates;
  if (patch.daysOfWeek !== undefined) updatePayload.days_of_week = patch.daysOfWeek;
  if (patch.lookaheadDays !== undefined) {
    updatePayload.lookahead_days = Math.max(
      1,
      Math.min(14, Math.round(patch.lookaheadDays))
    );
  }
  if (patch.periods !== undefined) updatePayload.periods = patch.periods;

  const { data, error } = await supabase
    .from("court_alert_subscriptions")
    .update(updatePayload)
    .eq("id", id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "코트 빈자리 알림 조건 수정에 실패했습니다.");
  }

  return mapDbCourtAlertRow(data as DbCourtAlertRow);
}

export async function deleteCourtAlertSubscriptionLive(id: number): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const { error } = await supabase
    .from("court_alert_subscriptions")
    .delete()
    .eq("id", id);

  if (error) {
    throw new Error(error.message);
  }
}
