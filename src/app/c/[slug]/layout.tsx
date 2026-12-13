import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ClubShell } from "@/components/layout/club-shell";
import { siteConfig } from "@/config/site";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import { createServerSupabaseClient } from "@/lib/supabase/server";

async function resolveServerClubMeta(slug: string): Promise<{
  name: string;
  description: string;
}> {
  const demo = getDemoClubSnapshot(slug);
  if (demo) {
    return {
      name: demo.club.name,
      description: demo.club.description || siteConfig.description,
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const { data: clubRow } = await supabase
        .from("clubs")
        .select("name, description")
        .eq("slug", slug)
        .maybeSingle();

      const row = clubRow as { name?: string | null; description?: string | null } | null;
      if (row?.name?.trim()) {
        return {
          name: row.name.trim(),
          description: row.description?.trim() || siteConfig.description,
        };
      }

      const { data: gateData } = await supabase.rpc("get_club_gate_info", {
        p_slug_or_code: slug,
      });
      const gate = gateData as { name?: string | null } | null;
      if (gate?.name?.trim()) {
        return {
          name: gate.name.trim(),
          description: siteConfig.description,
        };
      }
    }
  } catch {
    // Fall back cleanly if Supabase is unreachable during metadata generation
  }

  return {
    name: slug,
    description: siteConfig.description,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { name: clubName, description } = await resolveServerClubMeta(slug);

  return {
    title: clubName,
    description,
    openGraph: {
      title: `${clubName} | ${siteConfig.name}`,
      description,
    },
  };
}

export default async function ClubLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <ClubShell slug={slug}>{children}</ClubShell>;
}
