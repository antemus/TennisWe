import { describe, expect, it } from "vitest";
import {
  buildCanonicalUrl,
  buildClubJsonLd,
  buildGuestsPageJsonLd,
  buildHomeJsonLd,
  buildSitemapEntries,
  getNormalizedSiteUrl,
  serializeJsonLd,
} from "@/lib/seo";

describe("seo helpers", () => {
  it("normalizes base site URLs and builds canonical URLs cleanly", () => {
    expect(getNormalizedSiteUrl("https://tenniswe.irunda.co.kr///")).toBe(
      "https://tenniswe.irunda.co.kr"
    );
    expect(getNormalizedSiteUrl("   ")).toMatch(/^https?:\/\//);
    expect(buildCanonicalUrl("/", "https://tenniswe.irunda.co.kr/")).toBe(
      "https://tenniswe.irunda.co.kr/"
    );
    expect(
      buildCanonicalUrl("/c/gangnam-rally", "https://tenniswe.irunda.co.kr/")
    ).toBe("https://tenniswe.irunda.co.kr/c/gangnam-rally");
    expect(
      buildCanonicalUrl("sitemap.xml", "https://tenniswe.irunda.co.kr")
    ).toBe("https://tenniswe.irunda.co.kr/sitemap.xml");
  });

  it("escapes '<' characters when serializing JSON-LD", () => {
    const serialized = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(serialized).not.toContain("<");
    expect(serialized).toContain("\\u003c/script>");
  });

  it("builds home JSON-LD with WebSite, WebApplication, and Organization nodes", () => {
    const doc = buildHomeJsonLd("https://tenniswe.irunda.co.kr");
    expect(doc["@context"]).toBe("https://schema.org");
    const types = doc["@graph"].map((node) => node["@type"]);
    expect(types).toEqual(["WebSite", "WebApplication", "Organization"]);
    expect(doc["@graph"][0].alternateName).toContain("테니스위");
  });

  it("builds SportsClub JSON-LD with optional areaServed", () => {
    const withRegion = buildClubJsonLd(
      {
        slug: "ulsan-tennis",
        name: "울산 테니스",
        description: "울산 주말 모임",
        region: "울산",
      },
      "https://tenniswe.irunda.co.kr"
    );
    expect(withRegion["@type"]).toBe("SportsClub");
    expect(withRegion.sport).toBe("Tennis");
    expect(withRegion.url).toBe("https://tenniswe.irunda.co.kr/c/ulsan-tennis");
    expect(withRegion.areaServed).toEqual({ "@type": "Place", name: "울산" });

    const withoutRegion = buildClubJsonLd(
      {
        slug: "simple-club",
        name: "심플 클럽",
      },
      "https://tenniswe.irunda.co.kr"
    );
    expect(withoutRegion.areaServed).toBeUndefined();
  });

  it("builds deduplicated sitemap entries for static pages and public clubs", () => {
    const entries = buildSitemapEntries(
      [
        { slug: "gangnam-rally", updatedAt: "2026-12-20T00:00:00Z" },
        { slug: "   " },
        { slug: "ulsan-tennis", updatedAt: "2026-12-21T01:00:00Z" },
        { slug: "ulsan-tennis", updatedAt: "2026-12-19T01:00:00Z" },
      ],
      "https://tenniswe.irunda.co.kr"
    );
    const urls = entries.map((e) => e.url);
    expect(urls).toEqual([
      "https://tenniswe.irunda.co.kr/",
      "https://tenniswe.irunda.co.kr/guests",
      "https://tenniswe.irunda.co.kr/c/gangnam-rally",
      "https://tenniswe.irunda.co.kr/privacy",
      "https://tenniswe.irunda.co.kr/terms",
      "https://tenniswe.irunda.co.kr/account-deletion",
      "https://tenniswe.irunda.co.kr/c/ulsan-tennis",
    ]);
    expect(entries[6].lastModified).toBeInstanceOf(Date);
  });

  it("builds CollectionPage JSON-LD for /guests", () => {
    const doc = buildGuestsPageJsonLd("https://tenniswe.irunda.co.kr");
    expect(doc["@type"]).toBe("CollectionPage");
    expect(doc.url).toBe("https://tenniswe.irunda.co.kr/guests");
    expect(doc.inLanguage).toBe("ko-KR");
  });
});
