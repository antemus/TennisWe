import { NextResponse, type NextRequest } from "next/server";
import { siteConfig } from "@/config/site";
import { createServerSupabaseClient } from "@/lib/supabase/server";

function sanitizeRedirectPath(rawNext: string | null): string {
  const fallback = `/c/${siteConfig.defaultClubSlug}`;
  if (!rawNext) return fallback;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return fallback;
  }
  return trimmed;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextPath = sanitizeRedirectPath(searchParams.get("next"));

  if (code) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        return NextResponse.redirect(
          `${origin}/?auth_error=${encodeURIComponent(error.message)}`
        );
      }
    }
  }

  return NextResponse.redirect(`${origin}${nextPath}`);
}
