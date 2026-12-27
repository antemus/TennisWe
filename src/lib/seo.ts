import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

export function getNormalizedSiteUrl(rawUrl: string = siteConfig.siteUrl): string {
  const trimmed = rawUrl.trim();
  const base = trimmed || siteConfig.siteUrl;
  return base.replace(/\/+$/, "");
}

export function buildCanonicalUrl(
  pathname: string,
  baseUrl: string = siteConfig.siteUrl
): string {
  const normalizedBase = getNormalizedSiteUrl(baseUrl);
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return path === "/" ? `${normalizedBase}/` : `${normalizedBase}${path}`;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function buildHomeJsonLd(baseUrl: string = siteConfig.siteUrl) {
  const url = getNormalizedSiteUrl(baseUrl);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${url}/#website`,
        url: `${url}/`,
        name: siteConfig.name,
        alternateName: [siteConfig.koreanName, "테니스We"],
        description: siteConfig.description,
        inLanguage: "ko-KR",
      },
      {
        "@type": "WebApplication",
        "@id": `${url}/#app`,
        name: siteConfig.name,
        alternateName: siteConfig.koreanName,
        url: `${url}/`,
        description: siteConfig.description,
        applicationCategory: "SportsApplication",
        operatingSystem: "Web, Android, iOS",
        inLanguage: "ko-KR",
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "KRW",
        },
        featureList: [
          "번개·정기모임 모집 및 대기열 자동 승격",
          "KDK·한울·밸런스 자동 대진표 생성",
          "클럽 랭킹 및 ELO·파트너 궁합 통계",
          "게스트 모집 및 승인 관리",
          "1/N 모임 정산 및 회비·장부 관리",
        ],
      },
      {
        "@type": "Organization",
        "@id": `${url}/#organization`,
        name: siteConfig.name,
        alternateName: siteConfig.koreanName,
        url: `${url}/`,
        logo: buildCanonicalUrl("/icons/icon-512.png", url),
        email: siteConfig.contactEmail,
      },
    ],
  };
}

export function buildGuestsPageJsonLd(baseUrl: string = siteConfig.siteUrl) {
  const url = buildCanonicalUrl("/guests", baseUrl);

  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${siteConfig.name} 테니스 게스트 모집 · 번개 참여`,
    url,
    description:
      "클럽 가입 없이 전국 지역별 테니스 게스트 모집 모임을 확인하고 바로 신청하세요. NTRP·요일·비용 필터, 지도 보기, 맞춤 알림까지 지원합니다.",
    inLanguage: "ko-KR",
    isPartOf: {
      "@id": `${getNormalizedSiteUrl(baseUrl)}/#website`,
    },
  };
}

export function buildClubJsonLd(
  club: {
    slug: string;
    name: string;
    description?: string;
    region?: string;
  },
  baseUrl: string = siteConfig.siteUrl
) {
  const url = buildCanonicalUrl(`/c/${club.slug}`, baseUrl);
  const region = club.region?.trim();

  return {
    "@context": "https://schema.org",
    "@type": "SportsClub",
    name: club.name,
    sport: "Tennis",
    url,
    description: club.description?.trim() || siteConfig.description,
    ...(region
      ? {
          areaServed: {
            "@type": "Place",
            name: region,
          },
        }
      : {}),
  };
}

export function buildSitemapEntries(
  publicClubs: readonly { slug: string; updatedAt?: string | null }[],
  baseUrl: string = siteConfig.siteUrl
): MetadataRoute.Sitemap {
  const normalizedBase = getNormalizedSiteUrl(baseUrl);
  const seen = new Set<string>();
  const entries: MetadataRoute.Sitemap = [];

  const pushEntry = (entry: {
    path: string;
    lastModified?: Date;
    changeFrequency?: MetadataRoute.Sitemap[number]["changeFrequency"];
    priority?: number;
  }) => {
    const url = buildCanonicalUrl(entry.path, normalizedBase);
    if (seen.has(url)) return;
    seen.add(url);
    entries.push({
      url,
      ...(entry.lastModified ? { lastModified: entry.lastModified } : {}),
      ...(entry.changeFrequency ? { changeFrequency: entry.changeFrequency } : {}),
      ...(entry.priority !== undefined ? { priority: entry.priority } : {}),
    });
  };

  pushEntry({
    path: "/",
    changeFrequency: "daily",
    priority: 1.0,
  });
  pushEntry({
    path: "/guests",
    changeFrequency: "daily",
    priority: 0.9,
  });
  pushEntry({
    path: `/c/${siteConfig.defaultClubSlug}`,
    changeFrequency: "daily",
    priority: 0.8,
  });
  pushEntry({
    path: "/privacy",
    changeFrequency: "yearly",
    priority: 0.3,
  });
  pushEntry({
    path: "/terms",
    changeFrequency: "yearly",
    priority: 0.3,
  });
  pushEntry({
    path: "/account-deletion",
    changeFrequency: "yearly",
    priority: 0.2,
  });

  for (const club of publicClubs) {
    const slug = club.slug.trim();
    if (!slug) continue;
    let lastModified: Date | undefined;
    if (club.updatedAt) {
      const parsed = new Date(club.updatedAt);
      if (!Number.isNaN(parsed.getTime())) {
        lastModified = parsed;
      }
    }
    pushEntry({
      path: `/c/${slug}`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.7,
    });
  }

  return entries;
}
