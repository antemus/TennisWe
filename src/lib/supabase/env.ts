export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    "";

  return {
    url,
    publishableKey,
    configured: Boolean(url && publishableKey),
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig().configured;
}
