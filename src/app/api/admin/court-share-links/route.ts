import { NextResponse, type NextRequest } from "next/server";
import {
  clampShareExpiryHours,
  mapRawCourtShareLink,
} from "@/lib/courts/share-links";
import {
  generateCourtShareToken,
  hashCourtShareToken,
} from "@/lib/courts/share-token-server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase가 설정되지 않았습니다." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "로그인이 필요합니다." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  let body: { label?: unknown; expiresInHours?: unknown } = {};
  try {
    body = (await request.json()) as {
      label?: unknown;
      expiresInHours?: unknown;
    };
  } catch {
    body = {};
  }

  const label = typeof body.label === "string" ? body.label.trim().slice(0, 80) : "";
  const expiresInHours = clampShareExpiryHours(body.expiresInHours);
  const rawToken = generateCourtShareToken();
  const tokenHash = hashCourtShareToken(rawToken);
  const tokenPrefix = rawToken.slice(0, 6);

  let { data, error } = await supabase.rpc("create_court_share_link", {
    p_token_hash: tokenHash,
    p_token_prefix: tokenPrefix,
    p_label: label,
    p_expires_in_hours: expiresInHours,
    p_share_token: rawToken,
  });

  if (
    error &&
    (error.code === "PGRST202" ||
      error.message.includes("p_share_token") ||
      error.message.includes("Could not find the function"))
  ) {
    const retry = await supabase.rpc("create_court_share_link", {
      p_token_hash: tokenHash,
      p_token_prefix: tokenPrefix,
      p_label: label,
      p_expires_in_hours: expiresInHours,
    });
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    const message = error?.message ?? "임시 공유 링크를 생성하지 못했습니다.";
    const status = message.includes("Platform admin permission required")
      ? 403
      : 500;
    return NextResponse.json(
      { error: message },
      { status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      link: {
        ...mapRawCourtShareLink(data),
        shareToken: rawToken,
      },
      token: rawToken,
      sharePath: `/courts/share/${rawToken}`,
    },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}
