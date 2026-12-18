"use client";

import { ExternalLink, MapPin, Navigation, Search, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  loadKakaoMapsSdk,
  type KakaoMapInstance,
  type KakaoMapsNamespace,
  type KakaoMarkerInstance,
  type KakaoPlaceSearchItem,
} from "@/lib/kakao-maps";
import {
  buildKakaoMapUrl,
  type ClubRecentLocation,
  type SelectedCourtLocation,
} from "@/lib/map-utils";
import { cn } from "@/lib/utils";

interface CourtLocationPickerModalProps {
  open: boolean;
  initialQuery?: string;
  initialLocation?: SelectedCourtLocation;
  clubRegion?: string;
  recentLocations?: ClubRecentLocation[];
  onSelect: (selected: SelectedCourtLocation) => void;
  onClose: () => void;
}

const DEFAULT_CENTER = { lat: 37.5198, lng: 127.0112 }; // Seoul Hangang fallback

export function CourtLocationPickerModal({
  open,
  initialQuery = "",
  initialLocation,
  clubRegion = "",
  recentLocations = [],
  onSelect,
  onClose,
}: CourtLocationPickerModalProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<KakaoMapInstance | null>(null);
  const markerRef = useRef<KakaoMarkerInstance | null>(null);
  const mapsSdkRef = useRef<KakaoMapsNamespace | null>(null);
  const wasOpenRef = useRef(false);
  const searchSeqRef = useRef(0);
  const pickSeqRef = useRef(0);
  const userEditedRef = useRef(false);

  const [sdkStatus, setSdkStatus] = useState<
    "loading" | "ready" | "no_key" | "load_failed"
  >("loading");
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<KakaoPlaceSearchItem[]>([]);

  const [selectedName, setSelectedName] = useState("");
  const [selectedAddress, setSelectedAddress] = useState("");
  const [selectedLat, setSelectedLat] = useState<number | null>(null);
  const [selectedLng, setSelectedLng] = useState<number | null>(null);
  const [selectedMapUrl, setSelectedMapUrl] = useState("");

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) {
      return;
    }
    wasOpenRef.current = true;
    userEditedRef.current = false;
    searchSeqRef.current += 1;
    pickSeqRef.current += 1;
    const baseName = initialLocation?.location?.trim() || initialQuery.trim();
    setSearchQuery(baseName || (clubRegion ? `${clubRegion} 테니스장` : ""));
    setSelectedName(initialLocation?.location?.trim() || initialQuery.trim());
    setSelectedAddress(initialLocation?.locationAddress?.trim() || "");
    setSelectedLat(initialLocation?.locationLat ?? null);
    setSelectedLng(initialLocation?.locationLng ?? null);
    setSelectedMapUrl(initialLocation?.locationMapUrl?.trim() || "");
    setResults([]);
    setSearchError(null);
  }, [clubRegion, initialLocation, initialQuery, open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  const moveMarker = useCallback((lat: number, lng: number) => {
    const maps = mapsSdkRef.current;
    const map = mapRef.current;
    if (!maps || !map) return;
    const pos = new maps.LatLng(lat, lng);
    if (markerRef.current) {
      markerRef.current.setPosition(pos);
    } else {
      markerRef.current = new maps.Marker({ position: pos, map });
    }
    map.panTo(pos);
  }, []);

  const runSearch = useCallback(
    (rawKeyword: string, mapsOverride?: KakaoMapsNamespace | null) => {
      const maps = mapsOverride ?? mapsSdkRef.current;
      const trimmed = rawKeyword.trim();
      if (!maps || !trimmed) return;

      const seq = ++searchSeqRef.current;
      setSearching(true);
      setSearchError(null);
      const places = new maps.services.Places();

      const hasVenueWord = /(?:테니스|코트|공원|운동장|체육관|로\s*\d|길\s*\d)/.test(
        trimmed
      );
      const primaryQuery = hasVenueWord
        ? trimmed
        : clubRegion && !trimmed.includes(clubRegion)
          ? `${clubRegion} ${trimmed} 테니스장`
          : `${trimmed} 테니스장`;

      places.keywordSearch(
        primaryQuery,
        (items, status) => {
          if (seq !== searchSeqRef.current) return;
          if (status === maps.services.Status.OK && items.length > 0) {
            setResults(items.slice(0, 8));
            setSearching(false);
            return;
          }
          if (primaryQuery !== trimmed) {
            places.keywordSearch(
              trimmed,
              (fallbackItems, fallbackStatus) => {
                if (seq !== searchSeqRef.current) return;
                setSearching(false);
                if (
                  fallbackStatus === maps.services.Status.OK &&
                  fallbackItems.length > 0
                ) {
                  setResults(fallbackItems.slice(0, 8));
                } else {
                  setResults([]);
                  setSearchError(
                    "검색 결과가 없습니다. 테니스장 이름이나 지역명을 함께 입력해 보세요."
                  );
                }
              },
              { size: 8 }
            );
            return;
          }
          setSearching(false);
          setResults([]);
          setSearchError(
            "검색 결과가 없습니다. 다른 키워드로 검색하거나 지도에서 직접 위치를 클릭해 주세요."
          );
        },
        { size: 8 }
      );
    },
    [clubRegion]
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let clickHandler:
      | ((mouseEvent: { latLng: { getLat: () => number; getLng: () => number } }) => void)
      | null = null;

    setSdkStatus("loading");

    void loadKakaoMapsSdk().then((res) => {
      if (cancelled) return;
      if (res.status !== "ready") {
        setSdkStatus(res.status);
        return;
      }
      const container = mapContainerRef.current;
      if (!container) return;

      const maps = res.maps;
      mapsSdkRef.current = maps;
      setSdkStatus("ready");

      const initLat =
        initialLocation?.locationLat != null
          ? initialLocation.locationLat
          : DEFAULT_CENTER.lat;
      const initLng =
        initialLocation?.locationLng != null
          ? initialLocation.locationLng
          : DEFAULT_CENTER.lng;
      const center = new maps.LatLng(initLat, initLng);
      const map = new maps.Map(container, { center, level: 4 });
      mapRef.current = map;

      if (
        initialLocation?.locationLat != null &&
        initialLocation?.locationLng != null
      ) {
        markerRef.current = new maps.Marker({ position: center, map });
      } else {
        markerRef.current = null;
      }

      const geocoder = new maps.services.Geocoder();
      clickHandler = (mouseEvent) => {
        userEditedRef.current = true;
        const pickSeq = ++pickSeqRef.current;
        const lat = Number(mouseEvent.latLng.getLat().toFixed(6));
        const lng = Number(mouseEvent.latLng.getLng().toFixed(6));
        moveMarker(lat, lng);
        setSelectedLat(lat);
        setSelectedLng(lng);
        setSelectedMapUrl("");
        geocoder.coord2Address(lng, lat, (addrResults, status) => {
          if (cancelled || pickSeq !== pickSeqRef.current) return;
          if (status === maps.services.Status.OK && addrResults[0]) {
            const addr =
              addrResults[0].road_address?.address_name ||
              addrResults[0].address?.address_name ||
              "";
            if (addr) {
              setSelectedAddress(addr);
            }
          }
        });
      };
      maps.event.addListener(map, "click", clickHandler);

      window.setTimeout(() => {
        map.relayout();
      }, 60);

      const seedQuery =
        initialLocation?.location?.trim() ||
        initialQuery.trim() ||
        (clubRegion ? `${clubRegion} 테니스장` : "");
      if (seedQuery && !userEditedRef.current) {
        runSearch(seedQuery, maps);
      }
    });

    return () => {
      cancelled = true;
      if (mapsSdkRef.current && mapRef.current && clickHandler) {
        mapsSdkRef.current.event.removeListener(
          mapRef.current,
          "click",
          clickHandler
        );
      }
      markerRef.current?.setMap(null);
      markerRef.current = null;
      mapRef.current = null;
    };
    // Intentionally initialize once per modal open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  function handlePickPlace(item: KakaoPlaceSearchItem) {
    userEditedRef.current = true;
    pickSeqRef.current += 1;
    const lat = Number(item.y);
    const lng = Number(item.x);
    setSelectedName(item.place_name);
    setSelectedAddress(item.road_address_name || item.address_name || "");
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setSelectedLat(lat);
      setSelectedLng(lng);
      moveMarker(lat, lng);
    }
    setSelectedMapUrl(item.place_url || "");
  }

  function handlePickRecent(loc: ClubRecentLocation) {
    userEditedRef.current = true;
    pickSeqRef.current += 1;
    setSelectedName(loc.location);
    setSelectedAddress(loc.locationAddress);
    setSelectedLat(loc.locationLat);
    setSelectedLng(loc.locationLng);
    setSelectedMapUrl(loc.locationMapUrl);
    if (loc.locationLat != null && loc.locationLng != null) {
      moveMarker(loc.locationLat, loc.locationLng);
    } else if (sdkStatus === "ready") {
      setSearchQuery(loc.location);
      runSearch(loc.location);
    }
  }

  function handleConfirm() {
    const cleanLocation = selectedName.trim() || searchQuery.trim();
    if (!cleanLocation) return;
    onSelect({
      location: cleanLocation,
      locationAddress: selectedAddress.trim(),
      locationLat: selectedLat,
      locationLng: selectedLng,
      locationMapUrl: selectedMapUrl.trim(),
    });
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="지도에서 코트 장소 선택"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-2xs sm:items-center"
    >
      <div className="max-h-[92dvh] w-full max-w-[460px] space-y-3 overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <MapPin className="h-4 w-4 text-teal-700" />
              지도에서 코트 장소 선택
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              테니스장을 검색하거나 지도를 직접 클릭해 정확한 코트 위치를 지정하세요.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="지도 닫기"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search Input */}
        <div className="flex gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              aria-label="코트 장소 검색"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                userEditedRef.current = true;
                setSearchQuery(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  userEditedRef.current = true;
                  runSearch(searchQuery);
                }
              }}
              placeholder="예: 문수테니스장, 잠원한강, 올림픽공원"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-2.5 pl-8 text-xs outline-none focus:border-teal-600 focus:bg-white"
            />
          </div>
          <button
            type="button"
            disabled={sdkStatus !== "ready" || searching}
            onClick={() => {
              userEditedRef.current = true;
              runSearch(searchQuery);
            }}
            className="shrink-0 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-50"
          >
            {searching ? "검색 중" : "검색"}
          </button>
        </div>

        {/* Recent Club Courts */}
        {recentLocations.length > 0 && (
          <div className="space-y-1">
            <p className="text-[10px] font-bold text-slate-500">
              클럽 최근 사용 코트
            </p>
            <div className="flex flex-wrap gap-1.5">
              {recentLocations.map((loc) => (
                <button
                  key={loc.location}
                  type="button"
                  onClick={() => handlePickRecent(loc)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition",
                    selectedName === loc.location
                      ? "border-teal-500 bg-teal-50 text-teal-900"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  )}
                >
                  <MapPin className="h-3 w-3 text-teal-600" />
                  <span>{loc.location}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Kakao Map Container or Helpful Fallback */}
        {sdkStatus === "no_key" || sdkStatus === "load_failed" ? (
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950">
            <p className="font-bold">
              {sdkStatus === "no_key"
                ? "카카오 JavaScript 키가 설정되지 않았습니다."
                : "카카오맵 SDK를 불러오지 못했습니다."}
            </p>
            <p className="text-[11px] leading-relaxed text-amber-900">
              카카오 디벨로퍼스 콘솔의 <strong>제품 설정 → 카카오맵 → 사용 설정(ON)</strong>과
              사이트 도메인 등록 후 앱 내 지도를 사용할 수 있습니다. 아래에서 카카오맵으로
              확인하거나 장소명·주소를 직접 입력해 적용하세요.
            </p>
            <a
              href={buildKakaoMapUrl(searchQuery || selectedName)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100"
            >
              <Navigation className="h-3 w-3" />
              카카오맵 웹에서 검색
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            <div ref={mapContainerRef} className="h-52 w-full" />
            {sdkStatus === "loading" && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-100/90 text-xs font-semibold text-slate-500">
                카카오 지도 불러오는 중...
              </div>
            )}
          </div>
        )}

        {/* Search Results */}
        {searchError && (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
            {searchError}
          </p>
        )}
        {results.length > 0 && (
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-1.5">
            {results.map((item) => {
              const addr = item.road_address_name || item.address_name;
              const isSelected =
                selectedLat != null &&
                Math.abs(selectedLat - Number(item.y)) < 0.0001 &&
                selectedLng != null &&
                Math.abs(selectedLng - Number(item.x)) < 0.0001;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePickPlace(item)}
                  className={cn(
                    "block w-full rounded-lg px-2.5 py-1.5 text-left transition",
                    isSelected
                      ? "bg-teal-50 ring-1 ring-teal-400"
                      : "bg-white hover:bg-slate-100"
                  )}
                >
                  <p className="text-xs font-bold text-slate-900">
                    {item.place_name}
                  </p>
                  {addr && (
                    <p className="truncate text-[10px] text-slate-500">{addr}</p>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Selected Venue Summary & Confirm */}
        <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/40 p-3">
          <div>
            <label className="block text-[10px] font-bold text-slate-600">
              표시할 코트 장소명 *
            </label>
            <input
              aria-label="표시할 코트 장소명"
              type="text"
              value={selectedName}
              onChange={(e) => setSelectedName(e.target.value)}
              placeholder="예: 문수테니스장"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-600">
              도로명 / 지번 주소 (길찾기용 · 선택)
            </label>
            <input
              aria-label="도로명 또는 지번 주소"
              type="text"
              value={selectedAddress}
              onChange={(e) => setSelectedAddress(e.target.value)}
              placeholder="지도 선택 시 자동 입력됩니다"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-teal-600"
            />
          </div>
          {selectedLat != null && selectedLng != null && (
            <p className="text-[10px] font-medium text-teal-800">
              📍 핀 좌표 지정됨 ({selectedLat.toFixed(4)}, {selectedLng.toFixed(4)})
            </p>
          )}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            취소
          </button>
          <button
            type="button"
            disabled={!selectedName.trim() && !searchQuery.trim()}
            onClick={handleConfirm}
            className="flex-1 rounded-xl bg-teal-700 py-2 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-50"
          >
            이 코트 위치 적용
          </button>
        </div>
      </div>
    </div>
  );
}
