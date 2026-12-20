import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import {
  dispatchRecentUndispatchedForScope,
  isWebPushServerConfigured,
} from "@/lib/notifications/web-push-server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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

function toPositiveInt(value: unknown): number | undefined {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) return undefined;
  return num;
}

export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === "object") {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    body = {};
  }

  const webhookSecret = process.env.NOTIFICATION_WEBHOOK_SECRET;
  const headerSecret = request.headers.get("x-notification-secret");
  const isWebhookAuthorized = secretsMatch(headerSecret, webhookSecret);

  if (!isWebhookAuthorized) {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "supabase_not_configured",
      });
    }
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "admin_client_not_configured",
    });
  }

  if (!isWebPushServerConfigured()) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "vapid_not_configured",
    });
  }

  const notificationIds: number[] = [];
  if (isWebhookAuthorized) {
    if (Array.isArray(body.notificationIds)) {
      for (const id of body.notificationIds) {
        const parsed = toPositiveInt(id);
        if (parsed) notificationIds.push(parsed);
      }
    }
    const record = body.record as Record<string, unknown> | undefined;
    const recordId = record ? toPositiveInt(record.id) : undefined;
    if (recordId) notificationIds.push(recordId);
  }

  const sessionId = toPositiveInt(body.sessionId);
  const clubId = toPositiveInt(body.clubId);

  if (notificationIds.length === 0 && !sessionId && !clubId) {
    return NextResponse.json(
      { ok: true, skipped: true, reason: "empty_scope" },
      { status: 200 }
    );
  }

  try {
    const stats = await dispatchRecentUndispatchedForScope(adminClient, {
      notificationIds: notificationIds.length > 0 ? notificationIds : undefined,
      sessionId,
      clubId,
    });
    return NextResponse.json({ ok: true, ...stats });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Dispatch failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
