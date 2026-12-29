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
