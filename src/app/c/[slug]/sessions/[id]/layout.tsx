import type { Metadata } from "next";
import type { ReactNode } from "react";
import { siteConfig } from "@/config/site";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import { buildCanonicalUrl } from "@/lib/seo";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { formatSessionDate, formatTimeRange } from "@/lib/utils";

interface ResolvedSessionMeta {
  clubName: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  courtInfo: string;
}

async function resolvePublicSessionMeta(
  slug: string,
  idParam: string
): Promise<ResolvedSessionMeta | null> {
  const sessionId = Number(idParam);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return null;
  }

  const demo = getDemoClubSnapshot(slug);
  if (demo) {
    if (!demo.club.isPublic) return null;
    const sess = demo.sessions.find((s) => s.id === sessionId);
    if (!sess) return null;
    return {
      clubName: demo.club.name,
      title: sess.title,
      startsAt: sess.startsAt,
      endsAt: sess.endsAt,
      location: sess.location,
      courtInfo: sess.courtInfo,
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return null;

    const { data: clubRow } = await supabase
      .from("clubs")
      .select("id, name, is_public")
      .eq("slug", slug)
      .maybeSingle();

    const club = clubRow as {
      id?: number;
      name?: string | null;
      is_public?: boolean | null;
    } | null;

    if (!club?.id || !club.is_public || !club.name?.trim()) {
      return null;
    }

    const { data: sessionRow } = await supabase
      .from("sessions")
      .select("id, title, starts_at, ends_at, location, court_info, status")
      .eq("club_id", club.id)
      .eq("id", sessionId)
      .maybeSingle();

    const sess = sessionRow as {
      id?: number;
      title?: string | null;
      starts_at?: string | null;
      ends_at?: string | null;
      location?: string | null;
      court_info?: string | null;
    } | null;

    if (!sess?.id || !sess.title?.trim() || !sess.starts_at || !sess.ends_at) {
      return null;
    }

    return {
      clubName: club.name.trim(),
      title: sess.title.trim(),
      startsAt: sess.starts_at,
      endsAt: sess.ends_at,
      location: sess.location?.trim() || "",
      courtInfo: sess.court_info?.trim() || "",
    };
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; id: string }>;
}): Promise<Metadata> {
  const { slug, id } = await params;
  const meta = await resolvePublicSessionMeta(slug, id);

  if (!meta) {
    return {
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const pageTitle = `${meta.title} · ${meta.clubName}`;
  const schedule = `${formatSessionDate(meta.startsAt)} ${formatTimeRange(
    meta.startsAt,
    meta.endsAt
  )}`;
  const place = meta.location
    ? `${meta.location}${meta.courtInfo ? ` (${meta.courtInfo})` : ""}`
    : meta.courtInfo;
  const description = [schedule, place, meta.clubName].filter(Boolean).join(" · ");
  const canonicalPath = `/c/${slug}/sessions/${id}`;
  const ogImageUrl = `/c/${slug}/opengraph-image`;

  return {
    title: pageTitle,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: "website",
      locale: "ko_KR",
      siteName: siteConfig.name,
      url: buildCanonicalUrl(canonicalPath),
      title: `${pageTitle} | ${siteConfig.name}`,
      description,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: meta.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${pageTitle} | ${siteConfig.name}`,
      description,
      images: [ogImageUrl],
    },
  };
}

export default function SessionDetailLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
