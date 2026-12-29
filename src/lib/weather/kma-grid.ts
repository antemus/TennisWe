/**
 * Korea Meteorological Administration (KMA) Lambert Conformal Conic projection
 * converting WGS84 (lat, lng) into VilageFcst grid coordinates (nx, ny).
 */
const RE = 6371.00877; // Earth radius (km)
const GRID = 5.0; // Grid spacing (km)
const SLAT1 = 30.0; // Standard parallel 1 (deg)
const SLAT2 = 60.0; // Standard parallel 2 (deg)
const OLON = 126.0; // Reference longitude (deg)
const OLAT = 38.0; // Reference latitude (deg)
const XO = 43; // Origin X grid coordinate
const YO = 136; // Origin Y grid coordinate

const DEGRAD = Math.PI / 180.0;

export interface KmaGridPoint {
  nx: number;
  ny: number;
}

export function latLngToKmaGrid(lat: number, lng: number): KmaGridPoint {
  const re = RE / GRID;
  const slat1 = SLAT1 * DEGRAD;
  const slat2 = SLAT2 * DEGRAD;
  const olon = OLON * DEGRAD;
  const olat = OLAT * DEGRAD;

  let sn =
    Math.tan(Math.PI * 0.25 + slat2 * 0.5) /
    Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn);

  let sf = Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sf = (Math.pow(sf, sn) * Math.cos(slat1)) / sn;

  let ro = Math.tan(Math.PI * 0.25 + olat * 0.5);
  ro = (re * sf) / Math.pow(ro, sn);

  let ra = Math.tan(Math.PI * 0.25 + lat * DEGRAD * 0.5);
  ra = (re * sf) / Math.pow(ra, sn);

  let theta = lng * DEGRAD - olon;
  if (theta > Math.PI) theta -= 2.0 * Math.PI;
  if (theta < -Math.PI) theta += 2.0 * Math.PI;
  theta *= sn;

  const nx = Math.floor(ra * Math.sin(theta) + XO + 0.5);
  const ny = Math.floor(ro - ra * Math.cos(theta) + YO + 0.5);
  return { nx, ny };
}

export function isKoreaCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 32.0 &&
    lat <= 39.5 &&
    lng >= 124.0 &&
    lng <= 132.5
  );
}

const KNOWN_COURT_COORDS: Array<{ keyword: string; lat: number; lng: number }> = [
  { keyword: "문수", lat: 35.535, lng: 129.259 },
  { keyword: "야음", lat: 35.524, lng: 129.332 },
  { keyword: "두왕", lat: 35.512, lng: 129.322 },
  { keyword: "남산", lat: 35.512, lng: 129.322 },
  { keyword: "울주", lat: 35.566, lng: 129.124 },
];

export const REGION_DEFAULT_COORDS: Record<string, { lat: number; lng: number }> = {
  울산: { lat: 35.5384, lng: 129.3114 },
  서울: { lat: 37.5665, lng: 126.978 },
  경기: { lat: 37.2636, lng: 127.0286 },
  인천: { lat: 37.4563, lng: 126.7052 },
  부산: { lat: 35.1796, lng: 129.0756 },
  대구: { lat: 35.8714, lng: 128.6014 },
  대전: { lat: 36.3504, lng: 127.3845 },
  광주: { lat: 35.1595, lng: 126.8526 },
  세종: { lat: 36.4801, lng: 127.289 },
  강원: { lat: 37.8813, lng: 127.7298 },
  충북: { lat: 36.6357, lng: 127.4917 },
  충남: { lat: 36.6588, lng: 126.6728 },
  전북: { lat: 35.8204, lng: 127.1088 },
  전남: { lat: 34.8161, lng: 126.4629 },
  경북: { lat: 36.576, lng: 128.5056 },
  경남: { lat: 35.2383, lng: 128.6924 },
  제주: { lat: 33.4996, lng: 126.5312 },
};

export function resolveWeatherCoords(input: {
  lat?: number | null;
  lng?: number | null;
  location?: string;
  region?: string;
}): { lat: number; lng: number } | null {
  if (
    input.lat != null &&
    input.lng != null &&
    isKoreaCoord(input.lat, input.lng)
  ) {
    return { lat: input.lat, lng: input.lng };
  }

  const loc = (input.location ?? "").trim();
  if (loc) {
    for (const item of KNOWN_COURT_COORDS) {
      if (loc.includes(item.keyword)) {
        return { lat: item.lat, lng: item.lng };
      }
    }
    for (const [regionKey, coords] of Object.entries(REGION_DEFAULT_COORDS)) {
      if (loc.includes(regionKey)) {
        return coords;
      }
    }
  }

  const reg = (input.region ?? "").trim();
  if (reg && REGION_DEFAULT_COORDS[reg]) {
    return REGION_DEFAULT_COORDS[reg];
  }

  return null;
}
