"use client";

import {
  AlertTriangle,
  Cloud,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Sun,
  Wind,
} from "lucide-react";
import { useEffect, useState } from "react";
import { detectCourtEnvironment } from "@/lib/weather/indoor";
import { resolveWeatherCoords } from "@/lib/weather/kma-grid";
import type {
  SessionWeatherSummary,
  WeatherApiResponse,
  WeatherCondition,
} from "@/lib/weather/kma-client";
import { cn } from "@/lib/utils";
import type { SessionStatus } from "@/types/domain";

const MAX_FORECAST_AHEAD_MS = 96 * 60 * 60 * 1000;
const CLIENT_CACHE_TTL_MS = 15 * 60 * 1000;

const clientWeatherCache = new Map<
  string,
  { summary: SessionWeatherSummary | null; expiresAt: number }
>();
const clientInFlight = new Map<string, Promise<SessionWeatherSummary | null>>();

function fetchClientWeather(
  lat: number,
  lng: number,
  startsAt: string,
  endsAt: string
): Promise<SessionWeatherSummary | null> {
  const key = `${lat.toFixed(3)}|${lng.toFixed(3)}|${startsAt}|${endsAt}`;
  const cached = clientWeatherCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.summary);
  }
  const pending = clientInFlight.get(key);
  if (pending) return pending;

  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    startsAt,
    endsAt,
  });

  const promise = fetch(`/api/weather?${params.toString()}`)
    .then((res) => (res.ok ? (res.json() as Promise<WeatherApiResponse>) : null))
    .then((data) => {
      const summary = data && data.ok && data.available ? data.summary : null;
      clientWeatherCache.set(key, {
        summary,
        expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
      });
      return summary;
    })
    .catch(() => null)
    .finally(() => {
      clientInFlight.delete(key);
    });

  clientInFlight.set(key, promise);
  return promise;
}

interface SessionWeatherBadgeProps {
  location: string;
  region?: string;
  courtInfo?: string;
  title?: string;
  locationLat?: number | null;
  locationLng?: number | null;
  startsAt: string;
  endsAt: string;
  status?: SessionStatus;
  compact?: boolean;
  canManageCancel?: boolean;
  onQuickRainCancel?: () => void;
}

function WeatherIcon({
  condition,
  className,
}: {
  condition: WeatherCondition;
  className?: string;
}) {
  switch (condition) {
    case "clear":
      return <Sun className={cn("text-amber-500", className)} />;
    case "partly_cloudy":
      return <CloudSun className={cn("text-amber-500", className)} />;
    case "cloudy":
      return <Cloud className={cn("text-slate-500", className)} />;
    case "rain":
    case "shower":
      return <CloudRain className={cn("text-sky-600", className)} />;
    case "sleet":
    case "snow":
      return <CloudSnow className={cn("text-sky-500", className)} />;
  }
}

export function SessionWeatherBadge({
  location,
  region,
  courtInfo,
  title,
  locationLat,
  locationLng,
  startsAt,
  endsAt,
  status = "open",
  compact = false,
  canManageCancel = false,
  onQuickRainCancel,
}: SessionWeatherBadgeProps) {
  const [summary, setSummary] = useState<SessionWeatherSummary | null>(null);
  const [expanded, setExpanded] = useState(false);

  const env = detectCourtEnvironment({ location, courtInfo, title });
  const isIndoor = env === "indoor";
  const resolvedCoords = resolveWeatherCoords({
    lat: locationLat,
    lng: locationLng,
    location,
    region,
  });
  const resolvedLat = resolvedCoords?.lat ?? null;
  const resolvedLng = resolvedCoords?.lng ?? null;
  const startMs = Date.parse(startsAt);
  const endMs = Date.parse(endsAt);
  const inForecastRange =
    Number.isFinite(startMs) &&
    Number.isFinite(endMs) &&
    endMs > Date.now() &&
    startMs - Date.now() <= MAX_FORECAST_AHEAD_MS;
  const shouldFetch =
    status !== "completed" &&
    status !== "canceled" &&
    resolvedLat != null &&
    resolvedLng != null &&
    inForecastRange;

  useEffect(() => {
    if (!shouldFetch || resolvedLat == null || resolvedLng == null) {
      setSummary(null);
      return;
    }
    let cancelled = false;
    void fetchClientWeather(
      resolvedLat,
      resolvedLng,
      startsAt,
      endsAt
    ).then((result) => {
      if (!cancelled) {
        setSummary(result);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [endsAt, resolvedLat, resolvedLng, shouldFetch, startsAt]);

  if (!shouldFetch || !summary) return null;

  const tempLabel =
    summary.minTempC != null && summary.maxTempC != null
      ? summary.minTempC === summary.maxTempC
        ? `${summary.minTempC}°`
        : `${summary.minTempC}~${summary.maxTempC}°`
      : null;

  if (compact) {
    return (
      <div
        className={cn(
          "inline-flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold",
          summary.rainWarning
            ? "border-amber-300 bg-amber-50 text-amber-900"
            : "border-sky-200 bg-sky-50/70 text-slate-700"
        )}
      >
        <WeatherIcon condition={summary.condition} className="h-3.5 w-3.5 shrink-0" />
        <span>{summary.conditionLabel}</span>
        {isIndoor && (
          <span className="rounded bg-slate-200/80 px-1 py-0.5 text-[9px] font-bold text-slate-700">
            실내
          </span>
        )}
        {tempLabel && <span className="text-slate-600">{tempLabel}</span>}
        <span className="inline-flex items-center gap-0.5 text-sky-700">
          <Droplets className="h-3 w-3" />
          {summary.maxPop}%
        </span>
        {summary.rainWarning && (
          <span className="rounded bg-amber-200/80 px-1 py-0.5 text-[10px] font-bold text-amber-950">
            우천주의
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "ml-5 rounded-xl border p-2.5 text-[11px]",
        summary.rainWarning
          ? "border-amber-300 bg-amber-50/80 text-amber-950"
          : "border-sky-200/80 bg-sky-50/60 text-slate-800"
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex flex-wrap items-center gap-1.5 text-left"
        >
          <WeatherIcon condition={summary.condition} className="h-4 w-4 shrink-0" />
          <span className="font-bold">{summary.conditionLabel}</span>
          {isIndoor && (
            <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
              실내
            </span>
          )}
          {tempLabel && <span className="font-semibold text-slate-700">{tempLabel}C</span>}
          <span className="inline-flex items-center gap-0.5 font-semibold text-sky-700">
            <Droplets className="h-3 w-3" />
            {summary.maxPop}%
          </span>
          {summary.totalPrecipMm > 0 && (
            <span className="text-sky-800">({summary.totalPrecipMm}mm)</span>
          )}
          {summary.maxWindMs != null && (
            <span className="inline-flex items-center gap-0.5 text-slate-600">
              <Wind className="h-3 w-3" />
              {summary.maxWindMs}m/s
            </span>
          )}
          {summary.rainWarning && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
              <AlertTriangle className="h-2.5 w-2.5" />
              우천 주의
            </span>
          )}
          {!summary.rainWarning && summary.windWarning && (
            <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
              강풍 주의
            </span>
          )}
        </button>

        <div className="flex items-center gap-1.5">
          {summary.rainWarning && !isIndoor && canManageCancel && onQuickRainCancel && (
            <button
              type="button"
              onClick={onQuickRainCancel}
              className="rounded-lg bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-rose-700"
            >
              우천 취소
            </button>
          )}
          {summary.slots.length > 1 && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="text-[10px] font-bold text-slate-600 hover:underline"
            >
              {expanded ? "접기" : "시간별"}
            </button>
          )}
        </div>
      </div>

      {expanded && summary.slots.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-2">
          {summary.slots.map((slot) => (
            <div
              key={`${slot.fcstDate}-${slot.fcstTime}`}
              className="flex items-center gap-1 rounded-lg bg-white/90 px-2 py-1 text-[10px] ring-1 ring-slate-200/70"
            >
              <span className="font-bold text-slate-700">{slot.hourLabel}</span>
              <WeatherIcon condition={slot.condition} className="h-3 w-3" />
              {slot.tempC != null && <span>{slot.tempC}°</span>}
              <span className="text-sky-700">{slot.pop ?? 0}%</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
