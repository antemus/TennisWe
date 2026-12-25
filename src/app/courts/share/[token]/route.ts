import { NextResponse, type NextRequest } from "next/server";
import { verifyCourtShareTokenServer } from "@/lib/courts/auth";
import { COURT_SHARE_COOKIE_NAME } from "@/lib/courts/share-links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const result = await verifyCourtShareTokenServer(token, true);

  if (result.valid) {
    const response = NextResponse.redirect(new URL("/courts", request.url), {
      status: 302,
    });
    response.headers.set("Cache-Control", "private, no-store");
    response.cookies.set(COURT_SHARE_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: new Date(result.expiresAt),
    });
    return response;
  }

  const invalidResponse = NextResponse.redirect(
    new URL("/courts/share-invalid", request.url),
    { status: 302 }
  );
  invalidResponse.headers.set("Cache-Control", "private, no-store");
  invalidResponse.cookies.set(COURT_SHARE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return invalidResponse;
}
