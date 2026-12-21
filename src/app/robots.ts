import type { MetadataRoute } from "next";
import { buildCanonicalUrl, getNormalizedSiteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/api/",
          "/auth/",
          "/my",
          "/offline",
          "/c/*/settlements",
          "/c/*/members/",
        ],
      },
    ],
    sitemap: buildCanonicalUrl("/sitemap.xml"),
    host: getNormalizedSiteUrl(),
  };
}
