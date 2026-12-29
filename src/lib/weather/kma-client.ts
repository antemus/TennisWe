const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const FETCH_TIMEOUT_MS = 8000;
const KMA_BASE_HOURS = [2, 5, 8, 11, 14, 17, 20, 23] as const;

export type WeatherCondition =
  | "clear"
  | "partly_cloudy"
  | "cloudy"
  | "rain"
  | "sleet"
  | "snow"
  | "shower";

export interface KmaForecastItem {
  baseDate: string;
  baseTime: string;
  category: string;
  fcstDate: string;
  fcstTime: string;
  fcstValue: string;
  nx: number;
  ny: number;
}

export interface WeatherHourlySlot {
  fcstDate: string;
  fcstTime: string;
  hourLabel: string;
  tempC: number | null;
  pop: number | null;
  pty: number;
  sky: number;
  precipMm: number;
  windMs: number | null;
  condition: WeatherCondition;
}

export interface SessionWeatherSummary {
  minTempC: number | null;
  maxTempC: number | null;
  maxPop: number;
  totalPrecipMm: number;
  maxWindMs: number | null;
  condition: WeatherCondition;
  conditionLabel: string;
  rainWarning: boolean;
  windWarning: boolean;
  baseDate: string;
  baseTime: string;
  slots: WeatherHourlySlot[];
}

export type WeatherApiResponse =
  | { ok: true; available: true; summary: SessionWeatherSummary }
  | {
      ok: true;
      available: false;
      reason: "not_configured" | "out_of_range" | "no_slots" | "upstream_error";
      message?: string;
    };

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getKstParts(ms: number) {
  const kst = new Date(ms + KST_OFFSET_MS);
  return {
    year: kst.getUTCFullYear(),
    month: kst.getUTCMonth() + 1,
    day: kst.getUTCDate(),
    hour: kst.getUTCHours(),
    minute: kst.getUTCMinutes(),
    dateCompact: `${kst.getUTCFullYear()}${pad2(kst.getUTCMonth() + 1)}${pad2(kst.getUTCDate())}`,
  };
}

/**
 * Resolves the latest available KMA VilageFcst baseDate/baseTime.
 * KMA publishes every 3 hours (02, 05, 08, 11, 14, 17, 20, 23) at +10m; we apply a +15m safety margin.
 */
export function resolveKmaBaseDateTime(nowMs = Date.now()): {
  baseDate: string;
  baseTime: string;
} {
  const kst = getKstParts(nowMs);
  const currentTotalMin = kst.hour * 60 + kst.minute;
  let pickedHour: number | null = null;
  for (let i = KMA_BASE_HOURS.length - 1; i >= 0; i -= 1) {
    const h = KMA_BASE_HOURS[i];
    if (currentTotalMin >= h * 60 + 15) {
      pickedHour = h;
      break;
    }
  }
  if (pickedHour != null) {
    return {
      baseDate: kst.dateCompact,
      baseTime: `${pad2(pickedHour)}00`,
    };
  }
  const prev = getKstParts(nowMs - DAY_MS);
  return {
    baseDate: prev.dateCompact,
    baseTime: "2300",
  };
}

export function parseKmaPrecipitationMm(raw: string | undefined): number {
  const val = (raw ?? "").trim();
  if (!val || val === "강수없음" || val === "-") return 0;
  if (val.includes("1mm 미만") || val.includes("1.0mm 미만")) return 0.5;
  if (val.includes("50.0mm 이상") || val.includes("50mm 이상")) return 50;
  const rangeMatch = /^(\d+(?:\.\d+)?)\s*~\s*\d+(?:\.\d+)?\s*mm$/i.exec(val);
  if (rangeMatch) return Number(rangeMatch[1]) || 0;
  const numMatch = /(\d+(?:\.\d+)?)/.exec(val);
  if (numMatch) return Number(numMatch[1]) || 0;
  return 0;
}

export function mapKmaCondition(pty: number, sky: number): WeatherCondition {
  switch (pty) {
    case 1:
      return "rain";
    case 2:
      return "sleet";
    case 3:
      return "snow";
    case 4:
      return "shower";
    default:
      if (sky >= 4) return "cloudy";
      if (sky === 3) return "partly_cloudy";
      return "clear";
  }
}

export function getWeatherConditionLabel(condition: WeatherCondition): string {
  switch (condition) {
    case "clear":
      return "맑음";
    case "partly_cloudy":
      return "구름많음";
    case "cloudy":
      return "흐림";
    case "rain":
      return "비";
    case "sleet":
      return "비/눈";
    case "snow":
      return "눈";
    case "shower":
      return "소나기";
  }
}

const CONDITION_SEVERITY: Record<WeatherCondition, number> = {
  clear: 1,
  partly_cloudy: 2,
  cloudy: 3,
  shower: 5,
  rain: 6,
  sleet: 7,
  snow: 7,
};

function encodeServiceKey(rawKey: string): string {
  // Data.go.kr provides either already-encoded keys (with %2B, %2F, %3D) or raw decoded keys.
  return rawKey.includes("%") ? rawKey : encodeURIComponent(rawKey);
}

interface CacheEntry {
  items: KmaForecastItem[];
  baseDate: string;
  baseTime: string;
  expiresAt: number;
}

const forecastCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<
  string,
  Promise<{ items: KmaForecastItem[]; baseDate: string; baseTime: string } | null>
>();

export function isKmaWeatherConfigured(): boolean {
  return Boolean(process.env.KMA_SERVICE_KEY?.trim());
}

export async function fetchKmaVilageForecast(
  nx: number,
  ny: number,
  nowMs = Date.now()
): Promise<{
  items: KmaForecastItem[];
  baseDate: string;
  baseTime: string;
} | null> {
  const serviceKey = process.env.KMA_SERVICE_KEY?.trim() ?? "";
  if (!serviceKey) return null;

  const { baseDate, baseTime } = resolveKmaBaseDateTime(nowMs);
  const cacheKey = `${nx}:${ny}:${baseDate}:${baseTime}`;
  const cached = forecastCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      items: cached.items,
      baseDate: cached.baseDate,
      baseTime: cached.baseTime,
    };
  }

  const pending = inFlightRequests.get(cacheKey);
  if (pending) return pending;

  const promise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const url =
        `https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst` +
        `?serviceKey=${encodeServiceKey(serviceKey)}` +
        `&pageNo=1&numOfRows=1000&dataType=JSON` +
        `&base_date=${baseDate}&base_time=${baseTime}&nx=${nx}&ny=${ny}`;

      const res = await fetch(url, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) return null;

      const json = (await res.json()) as {
        response?: {
          header?: { resultCode?: string };
          body?: { items?: { item?: KmaForecastItem[] } };
        };
      };
      if (json.response?.header?.resultCode !== "00") {
        return null;
      }
      const items = json.response.body?.items?.item;
      if (!Array.isArray(items) || items.length === 0) {
        return null;
      }

      if (forecastCache.size >= MAX_CACHE_ENTRIES) {
        const now = Date.now();
        for (const [k, v] of forecastCache.entries()) {
          if (v.expiresAt <= now) forecastCache.delete(k);
        }
        if (forecastCache.size >= MAX_CACHE_ENTRIES) {
          const oldest = forecastCache.keys().next().value;
          if (oldest !== undefined) forecastCache.delete(oldest);
        }
      }

      forecastCache.set(cacheKey, {
        items,
        baseDate,
        baseTime,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return { items, baseDate, baseTime };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, promise);
  return promise;
}

function slotKeyToUtcMs(fcstDate: string, fcstTime: string): number {
  const y = Number(fcstDate.slice(0, 4));
  const m = Number(fcstDate.slice(4, 6));
  const d = Number(fcstDate.slice(6, 8));
  const h = Number(fcstTime.slice(0, 2));
  const min = Number(fcstTime.slice(2, 4));
  // Interpret KST wall clock as UTC minus 9h offset
  return Date.UTC(y, m - 1, d, h, min) - KST_OFFSET_MS;
}

export function summarizeSessionWeather(
  items: KmaForecastItem[],
  startsAtIso: string,
  endsAtIso: string,
  baseDate: string,
  baseTime: string
): SessionWeatherSummary | null {
  const startMs = Date.parse(startsAtIso);
  const rawEndMs = Date.parse(endsAtIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(rawEndMs)) return null;
  const endMs = rawEndMs > startMs ? rawEndMs : startMs + 2 * 60 * 60 * 1000;

  // Floor start to hour; if end lands exactly on the hour, exclude that ending hour.
  const startKst = getKstParts(startMs);
  const endKst = getKstParts(endMs);
  const windowStartMs =
    Date.UTC(startKst.year, startKst.month - 1, startKst.day, startKst.hour, 0) -
    KST_OFFSET_MS;
  const windowEndExclusiveMs =
    endKst.minute === 0
      ? Date.UTC(endKst.year, endKst.month - 1, endKst.day, endKst.hour, 0) -
        KST_OFFSET_MS
      : Date.UTC(endKst.year, endKst.month - 1, endKst.day, endKst.hour + 1, 0) -
        KST_OFFSET_MS;

  const grouped = new Map<string, Record<string, string>>();
  for (const item of items) {
    const key = `${item.fcstDate}|${item.fcstTime}`;
    let map = grouped.get(key);
    if (!map) {
      map = {};
      grouped.set(key, map);
    }
    map[item.category] = item.fcstValue;
  }

  const allSlots: Array<{ ms: number; slot: WeatherHourlySlot }> = [];
  for (const [key, cats] of grouped.entries()) {
    const [fcstDate, fcstTime] = key.split("|");
    const ms = slotKeyToUtcMs(fcstDate, fcstTime);
    const tempRaw = cats.TMP;
    const popRaw = cats.POP;
    const windRaw = cats.WSD;
    const pty = Number(cats.PTY ?? 0) || 0;
    const sky = Number(cats.SKY ?? 1) || 1;
    const tempC =
      tempRaw !== undefined && Number.isFinite(Number(tempRaw))
        ? Number(tempRaw)
        : null;
    const pop =
      popRaw !== undefined && Number.isFinite(Number(popRaw))
        ? Number(popRaw)
        : null;
    const windMs =
      windRaw !== undefined && Number.isFinite(Number(windRaw))
        ? Number(windRaw)
        : null;
    const precipMm = parseKmaPrecipitationMm(cats.PCP);
    const hourNum = Number(fcstTime.slice(0, 2));

    allSlots.push({
      ms,
      slot: {
        fcstDate,
        fcstTime,
        hourLabel: `${pad2(hourNum)}시`,
        tempC,
        pop,
        pty,
        sky,
        precipMm,
        windMs,
        condition: mapKmaCondition(pty, sky),
      },
    });
  }

  allSlots.sort((a, b) => a.ms - b.ms);
  let matched = allSlots
    .filter((entry) => entry.ms >= windowStartMs && entry.ms < windowEndExclusiveMs)
    .map((entry) => entry.slot);

  if (matched.length === 0) {
    // Fallback to nearest slot within 90 minutes if forecast grid is sparse
    const nearest = allSlots.find(
      (entry) => Math.abs(entry.ms - windowStartMs) <= 90 * 60 * 1000
    );
    if (nearest) {
      matched = [nearest.slot];
    } else {
      return null;
    }
  }

  const temps = matched
    .map((s) => s.tempC)
    .filter((t): t is number => t != null && Number.isFinite(t));
  const pops = matched
    .map((s) => s.pop)
    .filter((p): p is number => p != null && Number.isFinite(p));
  const winds = matched
    .map((s) => s.windMs)
    .filter((w): w is number => w != null && Number.isFinite(w));

  const minTempC = temps.length > 0 ? Math.min(...temps) : null;
  const maxTempC = temps.length > 0 ? Math.max(...temps) : null;
  const maxPop = pops.length > 0 ? Math.max(...pops) : 0;
  const totalPrecipMm = Number(
    matched.reduce((sum, s) => sum + (s.precipMm || 0), 0).toFixed(1)
  );
  const maxWindMs = winds.length > 0 ? Math.max(...winds) : null;

  let worstCondition: WeatherCondition = "clear";
  for (const s of matched) {
    if (CONDITION_SEVERITY[s.condition] > CONDITION_SEVERITY[worstCondition]) {
      worstCondition = s.condition;
    }
  }

  const rainWarning =
    maxPop >= 60 ||
    totalPrecipMm >= 1 ||
    worstCondition === "rain" ||
    worstCondition === "sleet" ||
    worstCondition === "snow" ||
    worstCondition === "shower";
  const windWarning = (maxWindMs ?? 0) >= 8;

  return {
    minTempC,
    maxTempC,
    maxPop,
    totalPrecipMm,
    maxWindMs,
    condition: worstCondition,
    conditionLabel: getWeatherConditionLabel(worstCondition),
    rainWarning,
    windWarning,
    baseDate,
    baseTime,
    slots: matched,
  };
}
