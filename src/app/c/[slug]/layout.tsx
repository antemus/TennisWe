import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ClubShell } from "@/components/layout/club-shell";
import { siteConfig } from "@/config/site";
import { getDemoClubSnapshot } from "@/lib/demo-data";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const snapshot = getDemoClubSnapshot(slug);
  const clubName = snapshot?.club.name ?? slug;

  return {
    title: clubName,
    description: snapshot?.club.description ?? siteConfig.description,
    openGraph: {
      title: `${clubName} | ${siteConfig.name}`,
      description: snapshot?.club.description ?? siteConfig.description,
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
