import type { Metadata } from "next";
import { cache, type ReactNode } from "react";
import { ClubShell } from "@/components/layout/club-shell";
import { siteConfig } from "@/config/site";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import {
  buildCanonicalUrl,
  buildClubJsonLd,
  serializeJsonLd,
} from "@/lib/seo";
import { createServerSupabaseClient } from "@/lib/supabase/server";

interface ResolvedClubMeta {
  name: string;
  description: string;
  region: string;
  isPublic: boolean;
  found: boolean;
}

const resolveServerClubMeta = cache(async (slug: string): Promise<ResolvedClubMeta> => {
  const demo = getDemoClubSnapshot(slug);
  if (demo) {
    return {
      name: demo.club.name,
      description: demo.club.description || siteConfig.description,
      region: demo.club.region ?? "",
      isPublic: demo.club.isPublic,
      found: true,
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const { data: clubRow } = await supabase
        .from("clubs")
        .select("name, description, region, is_public")
        .eq("slug", slug)
        .maybeSingle();

      const row = clubRow as {
        name?: string | null;
        description?: string | null;
        region?: string | null;
        is_public?: boolean | null;
      } | null;
      if (row?.name?.trim()) {
        const isPublic = Boolean(row.is_public);
        return {
          name: row.name.trim(),
          description: isPublic
            ? row.description?.trim() || siteConfig.description
            : siteConfig.description,
          region: isPublic ? row.region?.trim() || "" : "",
          isPublic,
          found: true,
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
          region: "",
          isPublic: false,
          found: true,
        };
      }
    }
  } catch {
    // Fall back cleanly if Supabase is unreachable during metadata generation
  }

  return {
    name: slug,
    description: siteConfig.description,
    region: "",
    isPublic: false,
    found: false,
  };
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { name, description, region, isPublic, found } =
    await resolveServerClubMeta(slug);

  if (!found || !isPublic) {
    return {
      title: name,
      description: siteConfig.description,
      robots: {
        index: false,
        follow: false,
      },
      openGraph: {
        title: `${name} | ${siteConfig.name}`,
        description: siteConfig.description,
      },
    };
  }

  const pageTitle = region ? `${name} · ${region} 테니스 클럽` : name;
  const canonicalPath = `/c/${slug}`;

  return {
    title: pageTitle,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    robots: {
      index: true,
      follow: true,
    },
    openGraph: {
      type: "website",
      locale: "ko_KR",
      siteName: siteConfig.name,
      url: buildCanonicalUrl(canonicalPath),
      title: `${name} | ${siteConfig.name}`,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title: `${name} | ${siteConfig.name}`,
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
  const meta = await resolveServerClubMeta(slug);

  return (
    <>
      {meta.found && meta.isPublic && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(
              buildClubJsonLd({
                slug,
                name: meta.name,
                description: meta.description,
                region: meta.region,
              })
            ),
          }}
        />
      )}
      <ClubShell slug={slug}>{children}</ClubShell>
    </>
  );
}
