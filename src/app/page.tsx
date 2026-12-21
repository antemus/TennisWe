import type { Metadata } from "next";
import { HomeHubClient } from "@/components/home/home-hub-client";
import { buildHomeJsonLd, serializeJsonLd } from "@/lib/seo";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(buildHomeJsonLd()),
        }}
      />
      <HomeHubClient supabaseConfigured={isSupabaseConfigured()} />
    </>
  );
}
