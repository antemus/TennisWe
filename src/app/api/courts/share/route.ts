import { NextResponse, type NextRequest } from "next/server";
import { verifyCourtShareTokenServer } from "@/lib/courts/auth";
import { COURT_SHARE_COOKIE_NAME } from "@/lib/courts/share-links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export async function POST(request: NextRequest) {
  let token = "";
  try {
    const body = (await request.json()) as { token?: unknown };
    token = typeof body.token === "string" ? body.token.trim() : "";
  } catch {
    token = "";
  }

  const result = await verifyCourtShareTokenServer(token, true);
  if (result.valid) {
    const response = NextResponse.json(
      { ok: true, expiresAt: result.expiresAt },
      { headers: NO_STORE_HEADERS }
    );
    response.cookies.set(COURT_SHARE_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: new Date(result.expiresAt),
    });
    return response;
  }

  const invalidResponse = NextResponse.json(
    { ok: false, error: "임시 공유 링크가 만료되었거나 취소되었습니다." },
    { status: 403, headers: NO_STORE_HEADERS }
  );
  invalidResponse.cookies.set(COURT_SHARE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return invalidResponse;
}
