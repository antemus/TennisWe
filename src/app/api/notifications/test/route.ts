import { NextResponse } from "next/server";
import {
  isWebPushServerConfigured,
  sendTestPushToUser,
} from "@/lib/notifications/web-push-server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Supabase가 설정되지 않았습니다." },
      { status: 503 }
    );
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json(
      { ok: false, error: "로그인이 필요합니다." },
      { status: 401 }
    );
  }

  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    return NextResponse.json(
      {
        ok: false,
        error: "서버 SUPABASE_SERVICE_ROLE_KEY 환경변수가 설정되지 않았습니다.",
      },
      { status: 503 }
    );
  }

  if (!isWebPushServerConfigured()) {
    return NextResponse.json(
      { ok: false, error: "서버 VAPID 키 환경변수가 설정되지 않았습니다." },
      { status: 503 }
    );
  }

  try {
    const stats = await sendTestPushToUser(adminClient, user.id);
    return NextResponse.json({
      ok: stats.sentCount > 0,
      ...stats,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "테스트 발송 실패";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
