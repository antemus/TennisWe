import { NextResponse } from "next/server";
import {
  fetchKmaVilageForecast,
  isKmaWeatherConfigured,
  summarizeSessionWeather,
  type WeatherApiResponse,
} from "@/lib/weather/kma-client";
import { isKoreaCoord, latLngToKmaGrid } from "@/lib/weather/kma-grid";

export const runtime = "nodejs";

const MAX_FORECAST_AHEAD_MS = 96 * 60 * 60 * 1000;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const startsAt = searchParams.get("startsAt") ?? "";
  const endsAt = searchParams.get("endsAt") ?? "";

  if (!isKoreaCoord(lat, lng)) {
    return NextResponse.json(
      { ok: false, error: "Invalid Korea coordinates" },
      { status: 400 }
    );
  }

  const startMs = Date.parse(startsAt);
  const endMs = Date.parse(endsAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return NextResponse.json(
      { ok: false, error: "Invalid startsAt/endsAt parameters" },
      { status: 400 }
    );
  }

  const nowMs = Date.now();
  if (endMs <= nowMs || startMs - nowMs > MAX_FORECAST_AHEAD_MS) {
    const body: WeatherApiResponse = {
      ok: true,
      available: false,
      reason: "out_of_range",
    };
    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=600" },
    });
  }

  if (!isKmaWeatherConfigured()) {
    const body: WeatherApiResponse = {
      ok: true,
      available: false,
      reason: "not_configured",
    };
    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, s-maxage=300" },
    });
  }

  const { nx, ny } = latLngToKmaGrid(lat, lng);
  const forecast = await fetchKmaVilageForecast(nx, ny, nowMs);
  if (!forecast) {
    const body: WeatherApiResponse = {
      ok: true,
      available: false,
      reason: "upstream_error",
    };
    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, s-maxage=300" },
    });
  }

  const summary = summarizeSessionWeather(
    forecast.items,
    startsAt,
    endsAt,
    forecast.baseDate,
    forecast.baseTime
  );
  if (!summary) {
    const body: WeatherApiResponse = {
      ok: true,
      available: false,
      reason: "no_slots",
    };
    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, s-maxage=600" },
    });
  }

  const body: WeatherApiResponse = {
    ok: true,
    available: true,
    summary,
  };
  return NextResponse.json(body, {
    headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=600" },
  });
}
