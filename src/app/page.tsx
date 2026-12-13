import { HomeHubClient } from "@/components/home/home-hub-client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export default function HomePage() {
  return <HomeHubClient supabaseConfigured={isSupabaseConfigured()} />;
}
