import type { TennisSession } from "@/types/domain";

export interface SelectedCourtLocation {
  location: string;
  locationAddress: string;
  locationLat: number | null;
  locationLng: number | null;
  locationMapUrl: string;
}

export interface ClubRecentLocation extends SelectedCourtLocation {
  courtInfo: string;
}

export function extractRecentClubLocations(
  sessions: TennisSession[],
  limit = 6
): ClubRecentLocation[] {
  const byKey = new Map<string, ClubRecentLocation>();
  const sorted = [...sessions].sort(
    (a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)
  );

  for (const session of sorted) {
    const cleanName = session.location.trim();
    if (!cleanName) continue;
    const key = cleanName.replace(/\s+/g, "").toLowerCase();
    const candidate: ClubRecentLocation = {
      location: cleanName,
      locationAddress: session.locationAddress?.trim() || "",
      locationLat: session.locationLat ?? null,
      locationLng: session.locationLng ?? null,
      locationMapUrl: session.locationMapUrl?.trim() || "",
      courtInfo: session.courtInfo?.trim() || "",
    };

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, candidate);
      continue;
    }

    const existingHasCoords =
      existing.locationLat != null && existing.locationLng != null;
    const candidateHasCoords =
      candidate.locationLat != null && candidate.locationLng != null;
    if (!existingHasCoords && candidateHasCoords) {
      byKey.set(key, {
        ...candidate,
        courtInfo: candidate.courtInfo || existing.courtInfo,
      });
    } else if (!existing.locationAddress && candidate.locationAddress) {
      byKey.set(key, {
        ...existing,
        locationAddress: candidate.locationAddress,
        locationMapUrl: existing.locationMapUrl || candidate.locationMapUrl,
      });
    }
  }

  return Array.from(byKey.values()).slice(0, Math.max(1, limit));
}

export function buildKakaoMapUrl(
  location: string,
  lat?: number | null,
  lng?: number | null,
  mapUrl?: string | null
): string {
  const cleanUrl = mapUrl?.trim();
  if (cleanUrl && /^https?:\/\//i.test(cleanUrl)) {
    return cleanUrl;
  }
  const cleanName = location.trim() || "테니스장";
  if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://map.kakao.com/link/map/${encodeURIComponent(cleanName)},${lat},${lng}`;
  }
  return `https://map.kakao.com/link/search/${encodeURIComponent(cleanName)}`;
}

export function buildKakaoDirectionsUrl(
  location: string,
  lat?: number | null,
  lng?: number | null
): string {
  const cleanName = location.trim() || "테니스장";
  if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://map.kakao.com/link/to/${encodeURIComponent(cleanName)},${lat},${lng}`;
  }
  return `https://map.kakao.com/link/search/${encodeURIComponent(cleanName)}`;
}

export function buildNaverMapUrl(
  location: string,
  address?: string | null
): string {
  const query = [location.trim(), address?.trim() ?? ""].filter(Boolean).join(" ");
  return `https://map.naver.com/p/search/${encodeURIComponent(query || "테니스장")}`;
}
