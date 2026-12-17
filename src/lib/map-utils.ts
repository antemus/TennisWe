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

export interface RegionMapCenter {
  lat: number;
  lng: number;
  level: number;
}

const REGION_MAP_CENTERS: Record<string, RegionMapCenter> = {
  서울: { lat: 37.5665, lng: 126.978, level: 8 },
  경기: { lat: 37.4138, lng: 127.5183, level: 10 },
  인천: { lat: 37.4563, lng: 126.7052, level: 9 },
  울산: { lat: 35.5384, lng: 129.3114, level: 9 },
  부산: { lat: 35.1796, lng: 129.0756, level: 9 },
  대구: { lat: 35.8714, lng: 128.6014, level: 9 },
  대전: { lat: 36.3504, lng: 127.3845, level: 9 },
  광주: { lat: 35.1595, lng: 126.8526, level: 9 },
  세종: { lat: 36.48, lng: 127.289, level: 9 },
  강원: { lat: 37.8228, lng: 128.1555, level: 11 },
  충북: { lat: 36.6357, lng: 127.4917, level: 10 },
  충남: { lat: 36.5184, lng: 126.8, level: 10 },
  전북: { lat: 35.7175, lng: 127.153, level: 10 },
  전남: { lat: 34.8161, lng: 126.4629, level: 11 },
  경북: { lat: 36.4919, lng: 128.8889, level: 11 },
  경남: { lat: 35.4606, lng: 128.2132, level: 10 },
  제주: { lat: 33.4996, lng: 126.5312, level: 10 },
};

const DEFAULT_MAP_CENTER: RegionMapCenter = { lat: 36.35, lng: 127.85, level: 12 };

export function getRegionMapCenter(region: string): RegionMapCenter {
  return REGION_MAP_CENTERS[region.trim()] ?? DEFAULT_MAP_CENTER;
}

export interface CourtMapPinGroup<T> {
  key: string;
  lat: number;
  lng: number;
  location: string;
  sessions: T[];
}

interface CoordinateSession {
  id: number;
  location: string;
  locationLat?: number | null;
  locationLng?: number | null;
}

function hasFiniteCoords(item: CoordinateSession): boolean {
  return (
    typeof item.locationLat === "number" &&
    typeof item.locationLng === "number" &&
    Number.isFinite(item.locationLat) &&
    Number.isFinite(item.locationLng)
  );
}

export function groupSessionsByCoordinate<T extends CoordinateSession>(
  sessions: readonly T[]
): { groups: CourtMapPinGroup<T>[]; unmapped: T[] } {
  const byKey = new Map<string, CourtMapPinGroup<T>>();
  const unmapped: T[] = [];

  for (const session of sessions) {
    if (!hasFiniteCoords(session)) {
      unmapped.push(session);
      continue;
    }
    const lat = session.locationLat as number;
    const lng = session.locationLng as number;
    const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.sessions.push(session);
    } else {
      byKey.set(key, {
        key,
        lat,
        lng,
        location: session.location,
        sessions: [session],
      });
    }
  }

  return { groups: Array.from(byKey.values()), unmapped };
}
