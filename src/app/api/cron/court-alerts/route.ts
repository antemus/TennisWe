import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import {
  buildGroupedCourtAlertDrafts,
  diffNewlyOpenedSlots,
  expandWatchedFacilityDates,
  isQuietCourtAlertCronWindowKst,
  makeCourtBaselineKey,
  makeCourtSnapshotKey,
  type NewlyOpenedCourtSlot,
} from "@/lib/courts/alerts";
import { getKstTodayStr } from "@/lib/courts/facilities";
import { fetchFacilityAvailability } from "@/lib/courts/fetchers";
import {
  dispatchNotificationsByIds,
  isWebPushServerConfigured,
} from "@/lib/notifications/web-push-server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { CourtAlertPeriod, CourtAlertSubscription } from "@/types/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function secretsMatch(provided: string | null, expected: string | undefined): boolean {
  const a = provided?.trim() ?? "";
  const b = expected?.trim() ?? "";
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

interface RawCourtAlertRow {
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

interface RawSnapshotRow {
  facility_id: string;
  target_date: string;
  court_id: string;
  session_num: number;
  is_available: boolean;
}

function mapRuleRow(row: RawCourtAlertRow): CourtAlertSubscription {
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

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const current = idx;
      idx += 1;
      results[current] = await worker(items[current]);
    }
  }
  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    () => next()
  );
  await Promise.all(workers);
  return results;
}

async function handleCourtAlertsCron(request: Request) {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured" },
      { status: 503 }
    );
  }

  const provided =
    extractBearerToken(request.headers.get("authorization")) ??
    request.headers.get("x-cron-secret");

  if (!secretsMatch(provided, expectedSecret)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const force = url.searchParams.get("force") === "1";
  const nowMs = Date.now();
  if (!force && isQuietCourtAlertCronWindowKst(nowMs)) {
    return NextResponse.json({ ok: true, skipped: "quiet_hours_kst" });
  }

  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    return NextResponse.json(
      { ok: false, error: "Supabase admin client is not configured" },
      { status: 503 }
    );
  }

  const [rulesRes, adminsRes, membersRes] = await Promise.all([
    adminClient
      .from("court_alert_subscriptions")
      .select("*")
      .eq("is_active", true),
    adminClient.from("platform_admins").select("user_id"),
    adminClient.from("court_availability_members").select("user_id"),
  ]);

  if (rulesRes.error) {
    return NextResponse.json(
      { ok: false, error: rulesRes.error.message },
      { status: 500 }
    );
  }

  const allowedUserIds = new Set<string>();
  for (const row of (adminsRes.data ?? []) as Array<{ user_id: string }>) {
    allowedUserIds.add(row.user_id);
  }
  for (const row of (membersRes.data ?? []) as Array<{ user_id: string }>) {
    allowedUserIds.add(row.user_id);
  }

  const rawRules = ((rulesRes.data ?? []) as RawCourtAlertRow[])
    .map(mapRuleRow)
    .filter((rule) => allowedUserIds.has(rule.userId));

  if (rawRules.length === 0) {
    return NextResponse.json({
      ok: true,
      activeRules: 0,
      checkedPairs: 0,
      newlyOpenedSlots: 0,
      enqueuedCount: 0,
    });
  }

  const ruleUserIds = Array.from(new Set(rawRules.map((r) => r.userId)));
  const prefsRes = await adminClient
    .from("notification_preferences")
    .select("user_id, notify_court_alerts")
    .in("user_id", ruleUserIds);

  const disabledUsers = new Set<string>();
  if (!prefsRes.error && Array.isArray(prefsRes.data)) {
    for (const row of prefsRes.data as Array<{
      user_id: string;
      notify_court_alerts?: boolean | null;
    }>) {
      if (row.notify_court_alerts === false) {
        disabledUsers.add(row.user_id);
      }
    }
  }

  const activeRules = rawRules.filter((r) => !disabledUsers.has(r.userId));
  if (activeRules.length === 0) {
    return NextResponse.json({
      ok: true,
      activeRules: 0,
      checkedPairs: 0,
      newlyOpenedSlots: 0,
      enqueuedCount: 0,
    });
  }

  const kstTodayStr = getKstTodayStr(nowMs);
  const pairs = expandWatchedFacilityDates(activeRules, kstTodayStr);
  if (pairs.length === 0) {
    return NextResponse.json({
      ok: true,
      activeRules: activeRules.length,
      checkedPairs: 0,
      newlyOpenedSlots: 0,
      enqueuedCount: 0,
    });
  }

  const uniqueDates = Array.from(new Set(pairs.map((p) => p.targetDate)));
  const uniqueFacilities = Array.from(new Set(pairs.map((p) => p.facilityId)));

  const { data: existingSnapData, error: snapReadErr } = await adminClient
    .from("court_availability_snapshots")
    .select("facility_id, target_date, court_id, session_num, is_available")
    .in("facility_id", uniqueFacilities)
    .in("target_date", uniqueDates);

  if (snapReadErr) {
    return NextResponse.json(
      { ok: false, error: snapReadErr.message },
      { status: 500 }
    );
  }

  const previousMap = new Map<string, boolean>();
  const baselineSet = new Set<string>();
  for (const row of (existingSnapData ?? []) as RawSnapshotRow[]) {
    previousMap.set(
      makeCourtSnapshotKey(
        row.facility_id,
        row.target_date,
        row.court_id,
        row.session_num
      ),
      Boolean(row.is_available)
    );
    baselineSet.add(makeCourtBaselineKey(row.facility_id, row.target_date));
  }

  const checkedAtIso = new Date(nowMs).toISOString();
  const openedSlots: NewlyOpenedCourtSlot[] = [];
  const snapshotsToUpsert: Array<{
    facility_id: string;
    target_date: string;
    court_id: string;
    session_num: number;
    is_available: boolean;
    checked_at: string;
  }> = [];

  await runWithConcurrency(pairs, 3, async (pair) => {
    try {
      const avail = await fetchFacilityAvailability(
        pair.facilityId,
        pair.targetDate,
        { bypassCache: true }
      );
      if (avail.error) return;

      const hasBaseline = baselineSet.has(
        makeCourtBaselineKey(pair.facilityId, pair.targetDate)
      );
      const opened = diffNewlyOpenedSlots(previousMap, avail, hasBaseline, nowMs);
      openedSlots.push(...opened);

      for (const court of avail.courts) {
        for (const [numStr, isAvail] of Object.entries(court.sessions)) {
          snapshotsToUpsert.push({
            facility_id: pair.facilityId,
            target_date: pair.targetDate,
            court_id: court.courtId,
            session_num: Number(numStr),
            is_available: Boolean(isAvail),
            checked_at: checkedAtIso,
          });
        }
      }
    } catch {
      // Skip failing upstream facility without losing other pairs
    }
  });

  // Upsert snapshots in chunks
  const CHUNK_SIZE = 500;
  for (let i = 0; i < snapshotsToUpsert.length; i += CHUNK_SIZE) {
    const chunk = snapshotsToUpsert.slice(i, i + CHUNK_SIZE);
    await adminClient
      .from("court_availability_snapshots")
      .upsert(chunk, {
        onConflict: "facility_id,target_date,court_id,session_num",
      });
  }

  // Prune past dates
  await adminClient
    .from("court_availability_snapshots")
    .delete()
    .lt("target_date", kstTodayStr);

  if (openedSlots.length === 0) {
    return NextResponse.json({
      ok: true,
      activeRules: activeRules.length,
      checkedPairs: pairs.length,
      newlyOpenedSlots: 0,
      enqueuedCount: 0,
    });
  }

  const drafts = buildGroupedCourtAlertDrafts(
    activeRules,
    openedSlots,
    kstTodayStr,
    nowMs
  );
  if (drafts.length === 0) {
    return NextResponse.json({
      ok: true,
      activeRules: activeRules.length,
      checkedPairs: pairs.length,
      newlyOpenedSlots: openedSlots.length,
      enqueuedCount: 0,
    });
  }

  const { data: idData, error: enqueueErr } = await adminClient.rpc(
    "enqueue_court_alert_notifications",
    { p_items: drafts }
  );
  if (enqueueErr) {
    return NextResponse.json(
      { ok: false, error: enqueueErr.message },
      { status: 500 }
    );
  }

  const notificationIds = Array.isArray(idData)
    ? idData.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
    : [];

  if (!isWebPushServerConfigured() || notificationIds.length === 0) {
    return NextResponse.json({
      ok: true,
      activeRules: activeRules.length,
      checkedPairs: pairs.length,
      newlyOpenedSlots: openedSlots.length,
      enqueuedCount: notificationIds.length,
      pushSkipped: !isWebPushServerConfigured(),
    });
  }

  const stats = await dispatchNotificationsByIds(adminClient, notificationIds);
  return NextResponse.json({
    ok: true,
    activeRules: activeRules.length,
    checkedPairs: pairs.length,
    newlyOpenedSlots: openedSlots.length,
    enqueuedCount: notificationIds.length,
    pushSkipped: false,
    ...stats,
  });
}

export async function GET(request: Request) {
  return handleCourtAlertsCron(request);
}

export async function POST(request: Request) {
  return handleCourtAlertsCron(request);
}
