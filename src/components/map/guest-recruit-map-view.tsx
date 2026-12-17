"use client";

import Link from "next/link";
import { ArrowRight, CalendarDays, Maximize2, MapPin, Navigation } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { GuestApplyForm } from "@/components/session/guest-apply-form";
import {
  loadKakaoMapsSdk,
  type KakaoCustomOverlayInstance,
  type KakaoMapInstance,
  type KakaoMapsNamespace,
} from "@/lib/kakao-maps";
import {
  buildKakaoDirectionsUrl,
  buildKakaoMapUrl,
  buildNaverMapUrl,
  getRegionMapCenter,
  groupSessionsByCoordinate,
} from "@/lib/map-utils";
import {
  cn,
  formatSessionDate,
  formatSessionFeeSummary,
  formatSessionTypeLabel,
  formatTimeRange,
} from "@/lib/utils";
import type { GuestRecruitSessionItem, MyGuestRequestActivity } from "@/types/domain";

interface GuestRecruitMapViewProps {
  sessions: GuestRecruitSessionItem[];
  regionFilter: string;
  myGuestRequests: MyGuestRequestActivity[];
  guestAppliedIds: Record<number, string>;
  onGuestApplied: (sessionId: number, applicantName: string) => void;
}

type SdkState = "loading" | "ready" | "unavailable";

interface ResolvedCoord {
  lat: number;
  lng: number;
}

const MAX_GEOCODE_LOOKUPS = 12;

function truncateLabel(text: string, max = 10): string {
  const chars = Array.from(text.trim());
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : text.trim();
}

export function GuestRecruitMapView({
  sessions,
  regionFilter,
  myGuestRequests,
  guestAppliedIds,
  onGuestApplied,
}: GuestRecruitMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<KakaoMapInstance | null>(null);
  const mapsRef = useRef<KakaoMapsNamespace | null>(null);
  const overlaysRef = useRef<KakaoCustomOverlayInstance[]>([]);
  const lookedUpRef = useRef<Set<string>>(new Set());
  const fittedKeyRef = useRef<string>("");

  const [sdkState, setSdkState] = useState<SdkState>("loading");
  const [resolved, setResolved] = useState<Record<string, ResolvedCoord>>({});
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showApplyForm, setShowApplyForm] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadKakaoMapsSdk().then((result) => {
      if (cancelled) return;
      if (result.status === "ready") {
        mapsRef.current = result.maps;
        setSdkState("ready");
      } else {
        setSdkState("unavailable");
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Resolve coordinates for sessions that only have a court name saved.
  useEffect(() => {
    if (sdkState !== "ready" || !mapsRef.current) return;
    const maps = mapsRef.current;
    const places = new maps.services.Places();
    for (const session of sessions) {
      const hasCoords =
        typeof session.locationLat === "number" &&
        typeof session.locationLng === "number";
      const name = session.location.trim();
      if (hasCoords || !name) continue;
      if (lookedUpRef.current.has(name)) continue;
      if (lookedUpRef.current.size >= MAX_GEOCODE_LOOKUPS) break;
      lookedUpRef.current.add(name);
      const regionPrefix =
        session.clubRegion && session.clubRegion !== "전국/기타"
          ? `${session.clubRegion} `
          : "";
      places.keywordSearch(
        `${regionPrefix}${name}`,
        (result, status) => {
          if (status !== maps.services.Status.OK || !result.length) return;
          const lat = Number(result[0].y);
          const lng = Number(result[0].x);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
          setResolved((prev) => ({ ...prev, [name]: { lat, lng } }));
        },
        { size: 1 }
      );
    }
  }, [sdkState, sessions]);

  const enrichedSessions = useMemo(
    () =>
      sessions.map((session) => {
        if (
          typeof session.locationLat === "number" &&
          typeof session.locationLng === "number"
        ) {
          return session;
        }
        const coord = resolved[session.location.trim()];
        return coord
          ? { ...session, locationLat: coord.lat, locationLng: coord.lng }
          : session;
      }),
    [sessions, resolved]
  );

  const { groups, unmapped } = useMemo(
    () => groupSessionsByCoordinate(enrichedSessions),
    [enrichedSessions]
  );

  const selected =
    enrichedSessions.find((s) => s.id === selectedId) ??
    enrichedSessions[0] ??
    null;
  const selectedGroupKey = useMemo(() => {
    if (!selected) return null;
    return groups.find((g) => g.sessions.some((s) => s.id === selected.id))?.key ?? null;
  }, [groups, selected]);

  function fitAll() {
    const maps = mapsRef.current;
    const map = mapRef.current;
    if (!maps || !map) return;
    if (groups.length === 0) {
      const center = getRegionMapCenter(regionFilter === "all" ? "" : regionFilter);
      map.setCenter(new maps.LatLng(center.lat, center.lng));
      map.setLevel(center.level);
      return;
    }
    const bounds = new maps.LatLngBounds();
    groups.forEach((g) => bounds.extend(new maps.LatLng(g.lat, g.lng)));
    map.setBounds(bounds, 40, 40, 40, 40);
  }

  // Create map instance once SDK is ready.
  useEffect(() => {
    if (sdkState !== "ready" || !containerRef.current || mapRef.current) return;
    const maps = mapsRef.current;
    if (!maps) return;
    const center = getRegionMapCenter(regionFilter === "all" ? "" : regionFilter);
    mapRef.current = new maps.Map(containerRef.current, {
      center: new maps.LatLng(center.lat, center.lng),
      level: center.level,
    });
  }, [sdkState, regionFilter]);

  // Render pins.
  useEffect(() => {
    const maps = mapsRef.current;
    const map = mapRef.current;
    if (sdkState !== "ready" || !maps || !map) return;

    overlaysRef.current.forEach((o) => o.setMap(null));
    overlaysRef.current = [];

    groups.forEach((group) => {
      const active = group.key === selectedGroupKey;
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-label", `${group.location} 게스트 모집 ${group.sessions.length}건`);
      button.style.cssText = [
        "display:inline-flex",
        "align-items:center",
        "gap:4px",
        "white-space:nowrap",
        "border-radius:999px",
        "padding:4px 9px",
        "font-size:11px",
        "font-weight:700",
        "cursor:pointer",
        "box-shadow:0 2px 6px rgba(15,23,42,.25)",
        active
          ? "background:#0f766e;color:#fff;border:2px solid #0f766e"
          : "background:#fff;color:#0f172a;border:2px solid #d97706",
      ].join(";");
      const label = document.createElement("span");
      label.textContent = truncateLabel(group.location);
      button.appendChild(label);
      if (group.sessions.length > 1) {
        const badge = document.createElement("span");
        badge.textContent = `+${group.sessions.length}`;
        badge.style.cssText =
          "background:#f59e0b;color:#fff;border-radius:999px;padding:0 5px;font-size:10px";
        button.appendChild(badge);
      }
      button.addEventListener("click", () => {
        setSelectedId(group.sessions[0].id);
        setShowApplyForm(false);
        map.panTo(new maps.LatLng(group.lat, group.lng));
      });
      const overlay = new maps.CustomOverlay({
        position: new maps.LatLng(group.lat, group.lng),
        content: button,
        map,
        yAnchor: 1.15,
        zIndex: active ? 20 : 5,
      });
      overlaysRef.current.push(overlay);
    });

    const fitKey = `${regionFilter}|${groups.map((g) => g.key).join(";")}`;
    if (fittedKeyRef.current !== fitKey) {
      fittedKeyRef.current = fitKey;
      if (groups.length > 0) {
        const bounds = new maps.LatLngBounds();
        groups.forEach((g) => bounds.extend(new maps.LatLng(g.lat, g.lng)));
        map.setBounds(bounds, 40, 40, 40, 40);
      } else {
        const center = getRegionMapCenter(regionFilter === "all" ? "" : regionFilter);
        map.setCenter(new maps.LatLng(center.lat, center.lng));
        map.setLevel(center.level);
      }
    }

    const current = overlaysRef.current;
    return () => {
      current.forEach((o) => o.setMap(null));
    };
  }, [sdkState, groups, selectedGroupKey, regionFilter]);

  useEffect(() => {
    return () => {
      overlaysRef.current.forEach((o) => o.setMap(null));
      overlaysRef.current = [];
      mapRef.current = null;
    };
  }, []);

  const sameCourtSessions = useMemo(() => {
    if (!selectedGroupKey) return [];
    return groups.find((g) => g.key === selectedGroupKey)?.sessions ?? [];
  }, [groups, selectedGroupKey]);

  const existingReq = selected
    ? myGuestRequests.find(
        (req) =>
          req.sessionId === selected.id &&
          (req.status === "pending" || req.status === "approved")
      )
    : undefined;
  const appliedName = selected
    ? (guestAppliedIds[selected.id] ?? existingReq?.name)
    : undefined;
  const appliedStatus = existingReq?.status ?? "pending";

  function selectSession(id: number) {
    setSelectedId(id);
    setShowApplyForm(false);
    const target = enrichedSessions.find((s) => s.id === id);
    const maps = mapsRef.current;
    const map = mapRef.current;
    if (
      target &&
      maps &&
      map &&
      typeof target.locationLat === "number" &&
      typeof target.locationLng === "number"
    ) {
      map.panTo(new maps.LatLng(target.locationLat, target.locationLng));
    }
  }

  return (
    <div className="mt-2.5 space-y-2.5">
      {sdkState === "unavailable" ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900">
          <strong className="font-bold">앱 내 지도를 불러오지 못했습니다.</strong>{" "}
          아래 모임을 선택하면 카카오맵·네이버 지도 링크로 위치를 확인하고 바로 신청할 수 있어요.
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-xl border border-slate-200">
          <div
            ref={containerRef}
            className="h-[320px] w-full bg-slate-100 sm:h-[380px]"
            aria-label="게스트 모집 모임 지도"
          />
          {sdkState === "loading" && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-100/80 text-xs font-semibold text-slate-500">
              지도 불러오는 중...
            </div>
          )}
          {sdkState === "ready" && (
            <button
              type="button"
              onClick={fitAll}
              className="absolute top-2 right-2 z-10 inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 shadow ring-1 ring-slate-200 hover:bg-slate-50"
            >
              <Maximize2 className="h-3 w-3" />
              전체 보기
            </button>
          )}
        </div>
      )}

      <p className="text-[11px] font-medium text-slate-500">
        {sdkState === "unavailable"
          ? `게스트 모집 ${sessions.length}건`
          : `지도 표시 ${enrichedSessions.length - unmapped.length}건`}
        {sdkState === "ready" && unmapped.length > 0 && ` · 위치 미확인 ${unmapped.length}건 (아래 목록에서 선택)`}
      </p>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {enrichedSessions.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => selectSession(item.id)}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold transition",
              selected?.id === item.id
                ? "bg-teal-700 text-white"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            )}
          >
            {formatSessionDate(item.startsAt)} · {truncateLabel(item.location, 8)}
          </button>
        ))}
      </div>

      {selected && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
          {sameCourtSessions.length > 1 && (
            <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
              {sameCourtSessions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectSession(item.id)}
                  className={cn(
                    "shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-[10px] font-bold",
                    selected.id === item.id
                      ? "bg-amber-600 text-white"
                      : "bg-white text-slate-600 ring-1 ring-slate-200"
                  )}
                >
                  {formatSessionDate(item.startsAt)} {formatTimeRange(item.startsAt, item.endsAt).slice(0, 5)}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="shrink-0 whitespace-nowrap rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-teal-800 ring-1 ring-teal-200">
              {selected.clubName}
            </span>
            {selected.clubRegion && (
              <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                {selected.clubRegion}
              </span>
            )}
            <span className="shrink-0 whitespace-nowrap rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
              {formatSessionTypeLabel(selected.type)}
            </span>
          </div>
          <h3 className="mt-1.5 text-sm font-bold text-slate-900">{selected.title}</h3>
          <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
            <p className="flex items-center gap-1">
              <CalendarDays className="h-3 w-3 shrink-0 text-slate-400" />
              {formatSessionDate(selected.startsAt)} · {formatTimeRange(selected.startsAt, selected.endsAt)}
            </p>
            <p className="flex items-start gap-1">
              <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
              <span className="min-w-0">
                {selected.location}
                {selected.courtInfo ? ` · ${selected.courtInfo}` : ""}
                {selected.locationAddress ? (
                  <span className="block text-slate-500">{selected.locationAddress}</span>
                ) : null}
              </span>
            </p>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
            <span className="rounded-md bg-white px-1.5 py-0.5 text-slate-700 ring-1 ring-slate-200">
              {formatSessionFeeSummary({
                feeType: selected.feeType,
                memberFee: selected.memberFee,
                guestFee: selected.guestFee,
              })}
            </span>
            <span className="rounded-md bg-white px-1.5 py-0.5 text-slate-600 ring-1 ring-slate-200">
              확정 {selected.confirmedCount}/{selected.capacity}명
            </span>
            {selected.guestSlots ? (
              <span className="rounded-md bg-amber-100/80 px-1.5 py-0.5 text-amber-900">
                게스트 {selected.guestSlots}명 모집
              </span>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
            <a
              href={buildKakaoMapUrl(selected.location, selected.locationLat, selected.locationLng, selected.locationMapUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-white px-2.5 py-1 text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
            >
              <MapPin className="h-3 w-3" />
              카카오맵
            </a>
            <a
              href={buildKakaoDirectionsUrl(selected.location, selected.locationLat, selected.locationLng)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-white px-2.5 py-1 text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
            >
              <Navigation className="h-3 w-3" />
              길찾기
            </a>
            <a
              href={buildNaverMapUrl(selected.location, selected.locationAddress)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-white px-2.5 py-1 text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
            >
              네이버 지도
            </a>
          </div>

          <div className="mt-2.5 flex items-center gap-2">
            {appliedName ? (
              <span
                className={cn(
                  "flex-1 rounded-xl px-3 py-1.5 text-center text-[11px] font-bold ring-1",
                  appliedStatus === "approved"
                    ? "bg-teal-50 text-teal-800 ring-teal-200"
                    : "bg-emerald-50 text-emerald-800 ring-emerald-200"
                )}
              >
                {appliedStatus === "approved"
                  ? `${appliedName}님 게스트 승인 완료`
                  : `${appliedName}님 신청 완료 (운영진 확인 대기)`}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setShowApplyForm((prev) => !prev)}
                className="flex-1 whitespace-nowrap rounded-xl bg-amber-600 py-1.5 text-xs font-bold text-white transition hover:bg-amber-700"
              >
                {showApplyForm ? "신청서 닫기" : "게스트 신청하기"}
              </button>
            )}
            <Link
              href={`/c/${selected.clubSlug}/sessions/${selected.id}`}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              상세
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          {showApplyForm && !appliedName && (
            <div className="mt-2.5">
              <GuestApplyForm
                key={selected.id}
                clubId={selected.clubId}
                sessionId={selected.id}
                feeType={selected.feeType}
                guestFee={selected.guestFee}
                nextPath="/"
                onSuccess={(applicantName) => {
                  onGuestApplied(selected.id, applicantName);
                  setShowApplyForm(false);
                }}
                onCancel={() => setShowApplyForm(false)}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
