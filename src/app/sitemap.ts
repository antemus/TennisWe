import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { buildSitemapEntries } from "@/lib/seo";
import { getSupabaseConfig } from "@/lib/supabase/env";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { url, publishableKey, configured } = getSupabaseConfig();
  const publicClubs: { slug: string; updatedAt?: string | null }[] = [];

  if (configured) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    try {
      const supabase = createClient(url, publishableKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: {
          fetch: (input, init) =>
            fetch(input, {
              ...init,
              signal: init?.signal ?? controller.signal,
            }),
        },
      });

      const { data, error } = await supabase
        .from("clubs")
        .select("slug, updated_at")
        .eq("is_public", true)
        .limit(500);

      if (!error && Array.isArray(data)) {
        for (const row of data as { slug?: string | null; updated_at?: string | null }[]) {
          if (row.slug?.trim()) {
            publicClubs.push({
              slug: row.slug.trim(),
              updatedAt: row.updated_at ?? null,
            });
          }
        }
      }
    } catch {
      // Offline build or transient Supabase outage: fall back to static entries.
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return buildSitemapEntries(publicClubs);
}
