import { NextResponse } from "next/server";
import { siteConfig } from "@/config/site";
import {
  formatOwnedClubsBlockingMessage,
  isAccountDeleteConfirmed,
  type OwnedClubBlocker,
} from "@/lib/account-deletion";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PrepareDeletionRpcResult {
  ok?: boolean;
  code?: string;
  owned_clubs?: OwnedClubBlocker[];
  deleted_solo_clubs?: number;
}

function isMissingRpcError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === "42883" || err.code === "PGRST202") return true;
  const msg = (err.message ?? "").toLowerCase();
  return msg.includes("prepare_user_account_deletion") && msg.includes("could not find");
}

export async function POST(request: Request) {
  let body: { confirm?: unknown } | null = null;
  try {
    body = (await request.json()) as { confirm?: unknown };
  } catch {
    body = null;
  }

  if (!isAccountDeleteConfirmed(body?.confirm)) {
    return NextResponse.json(
      { ok: false, error: '계정 삭제를 진행하려면 "회원탈퇴"를 정확히 입력해 주세요.' },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Supabase가 설정되지 않았습니다." },
      { status: 503 }
    );
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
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
        error: `즉시 삭제 서버 설정이 준비되지 않았습니다. ${siteConfig.contactEmail}로 삭제를 요청해 주세요.`,
      },
      { status: 503 }
    );
  }

  const { data: prepRaw, error: prepError } = await adminClient.rpc(
    "prepare_user_account_deletion",
    { p_user_id: user.id }
  );

  if (prepError) {
    if (isMissingRpcError(prepError)) {
      return NextResponse.json(
        {
          ok: false,
          error: `계정 삭제 DB 마이그레이션이 아직 적용되지 않았습니다. ${siteConfig.contactEmail}로 삭제를 요청해 주세요.`,
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { ok: false, error: prepError.message || "계정 데이터 정리 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }

  const prep = (prepRaw ?? {}) as PrepareDeletionRpcResult;
  if (prep.ok === false && prep.code === "OWNED_CLUBS_HAVE_MEMBERS") {
    const ownedClubs = Array.isArray(prep.owned_clubs) ? prep.owned_clubs : [];
    return NextResponse.json(
      {
        ok: false,
        code: "OWNED_CLUBS_HAVE_MEMBERS",
        error: formatOwnedClubsBlockingMessage(ownedClubs),
        ownedClubs,
      },
      { status: 409 }
    );
  }

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);
  if (deleteError) {
    return NextResponse.json(
      { ok: false, error: deleteError.message || "계정 삭제 처리에 실패했습니다." },
      { status: 500 }
    );
  }

  try {
    await supabase.auth.signOut();
  } catch {
    // Ignore sign-out errors after auth user deletion
  }

  return NextResponse.json({
    ok: true,
    deletedSoloClubs: Number(prep.deleted_solo_clubs ?? 0),
  });
}
