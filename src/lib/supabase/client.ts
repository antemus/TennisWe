import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig } from "./env";

export function createBrowserSupabaseClient() {
  const { url, publishableKey, configured } = getSupabaseConfig();
  if (!configured) {
    return null;
  }
  return createBrowserClient(url, publishableKey);
}
