import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export type BrowserSupabaseClient = NonNullable<
  ReturnType<typeof createBrowserSupabaseClient>
>;

/** Returns a configured browser Supabase client or throws a clear Korean error. */
export function getSupabaseClientOrThrow(): BrowserSupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase 환경변수가 설정되지 않았습니다.");
  }
  const client = createBrowserSupabaseClient();
  if (!client) {
    throw new Error("Supabase 클라이언트를 초기화할 수 없습니다.");
  }
  return client;
}

const MISSING_SCHEMA_CODES = new Set([
  "PGRST202", // RPC not found in schema cache
  "PGRST205", // Table not found in schema cache
  "42883", // Postgres undefined function
  "42P01", // Postgres undefined table
  "42703", // Postgres undefined column
]);

/** Detects missing table/column/RPC errors so live queries degrade gracefully before SQL migrations run. */
export function isMissingSchemaError(
  error: { code?: string | null; message?: string | null } | null | undefined,
  identifier?: string
): boolean {
  if (!error) return false;
  if (error.code && MISSING_SCHEMA_CODES.has(error.code)) {
    return true;
  }
  if (identifier && error.message?.includes(identifier)) {
    return true;
  }
  return false;
}
