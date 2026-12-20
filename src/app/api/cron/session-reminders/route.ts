import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import {
  dispatchNotificationsByIds,
  isWebPushServerConfigured,
} from "@/lib/notifications/web-push-server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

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

async function handleReminderCron(request: Request) {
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

  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    return NextResponse.json(
      { ok: false, error: "Supabase admin client is not configured" },
      { status: 503 }
    );
  }

  const { data, error } = await adminClient.rpc("enqueue_pre_cancel_reminders");
  if (error) {
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: 500 }
    );
  }

  const raw = (data ?? {}) as {
    enqueued_count?: number;
    notification_ids?: number[];
  };
  const enqueuedCount = Number(raw.enqueued_count ?? 0);
  const notificationIds = Array.isArray(raw.notification_ids)
    ? raw.notification_ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
    : [];

  if (!isWebPushServerConfigured() || notificationIds.length === 0) {
    return NextResponse.json({
      ok: true,
      enqueuedCount,
      pushSkipped: !isWebPushServerConfigured(),
      claimedCount: 0,
      sentCount: 0,
      skippedCount: 0,
      failedCount: 0,
      deactivatedCount: 0,
    });
  }

  const stats = await dispatchNotificationsByIds(adminClient, notificationIds);
  return NextResponse.json({
    ok: true,
    enqueuedCount,
    pushSkipped: false,
    ...stats,
  });
}

export async function GET(request: Request) {
  return handleReminderCron(request);
}

export async function POST(request: Request) {
  return handleReminderCron(request);
}
