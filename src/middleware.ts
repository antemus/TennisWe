import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/env";
import { shouldRefreshSupabaseSessionInMiddleware } from "@/lib/supabase/middleware-auth";

export async function middleware(request: NextRequest) {
  const { url, publishableKey, configured } = getSupabaseConfig();
  if (!configured) {
    return NextResponse.next();
  }

  if (
    !shouldRefreshSupabaseSessionInMiddleware(
      request.nextUrl.pathname,
      request.cookies.getAll()
    )
  ) {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: { name: string; value: string; options: CookieOptions }[]
      ) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  // Refresh session cookies if expired; ignore network/auth errors safely.
  await supabase.auth.getUser();

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|_vercel/|favicon.ico|icon.svg|manifest.webmanifest|robots\\.txt|sitemap\\.xml|sw\\.js|offline|api/assetlinks|\\.well-known/|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
