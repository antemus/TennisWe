"use client";

import { ExternalLink, MapPin, Navigation } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { loadKakaoMapsSdk } from "@/lib/kakao-maps";
import {
  buildKakaoDirectionsUrl,
  buildKakaoMapUrl,
  buildNaverMapUrl,
} from "@/lib/map-utils";

interface SessionLocationCardProps {
  location: string;
  locationAddress?: string;
  locationLat?: number | null;
  locationLng?: number | null;
  locationMapUrl?: string;
  courtInfo?: string;
  courtCount?: number;
}

export function SessionLocationCard({
  location,
  locationAddress,
  locationLat,
  locationLng,
  locationMapUrl,
  courtInfo,
  courtCount,
}: SessionLocationCardProps) {
  const [showMap, setShowMap] = useState(false);
  const [mapState, setMapState] = useState<"idle" | "loading" | "ready" | "fallback">(
    "idle"
  );
  const mapRef = useRef<HTMLDivElement | null>(null);

  const hasCoords =
    locationLat != null &&
    locationLng != null &&
    Number.isFinite(locationLat) &&
    Number.isFinite(locationLng);

  useEffect(() => {
    if (!showMap || !hasCoords || locationLat == null || locationLng == null) {
      return;
    }
    let cancelled = false;
    setMapState("loading");

    void loadKakaoMapsSdk().then((res) => {
      if (cancelled) return;
      if (res.status !== "ready" || !mapRef.current) {
        setMapState("fallback");
        return;
      }
      const maps = res.maps;
      const center = new maps.LatLng(locationLat, locationLng);
      const map = new maps.Map(mapRef.current, { center, level: 4 });
      new maps.Marker({ position: center, map });
      window.setTimeout(() => {
        map.relayout();
      }, 60);
      setMapState("ready");
    });

    return () => {
      cancelled = true;
    };
  }, [hasCoords, locationLat, locationLng, showMap]);

  const kakaoLink = hasCoords
    ? buildKakaoDirectionsUrl(location, locationLat, locationLng)
    : buildKakaoMapUrl(location, locationLat, locationLng, locationMapUrl);
  const naverLink = buildNaverMapUrl(location, locationAddress);

  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-xs text-slate-600">
        <MapPin className="h-4 w-4 shrink-0 text-teal-700" />
        <span>
          {location}
          {courtInfo ? ` · ${courtInfo}` : ""}
          {courtCount ? ` (${courtCount}면)` : ""}
        </span>
      </p>

      {locationAddress?.trim() && (
        <p className="pl-5 text-[11px] text-slate-500">
          {locationAddress.trim()}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1.5 pl-5">
        <a
          href={kakaoLink}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-900 transition hover:bg-amber-100"
        >
          <Navigation className="h-3 w-3" />
          카카오맵 길찾기
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
        <a
          href={naverLink}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800 transition hover:bg-emerald-100"
        >
          네이버지도
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
        {hasCoords && (
          <button
            type="button"
            onClick={() => setShowMap((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-700 transition hover:bg-slate-100"
          >
            <MapPin className="h-3 w-3 text-teal-700" />
            {showMap ? "지도 닫기" : "지도 보기"}
          </button>
        )}
      </div>

      {showMap && hasCoords && (
        <div className="mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
          {mapState === "fallback" ? (
            <div className="p-3 text-center text-[11px] text-slate-600">
              <p>앱 내 지도를 불러오지 못해 카카오맵 링크로 확인해 주세요.</p>
              <a
                href={buildKakaoMapUrl(
                  location,
                  locationLat,
                  locationLng,
                  locationMapUrl
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 font-bold text-teal-700 hover:underline"
              >
                카카오맵에서 위치 열기 →
              </a>
            </div>
          ) : (
            <div className="relative">
              <div ref={mapRef} className="h-44 w-full" />
              {mapState === "loading" && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-100/90 text-[11px] font-semibold text-slate-500">
                  지도 불러오는 중...
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
