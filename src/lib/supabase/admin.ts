import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type AdminSupabaseClient = SupabaseClient;

/**
 * Creates a server-only Supabase client using the service role / secret key.
 * Never import this module from a "use client" component.
 */
export function createAdminSupabaseClient(): AdminSupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    "";

  if (!url || !serviceKey) {
    return null;
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
