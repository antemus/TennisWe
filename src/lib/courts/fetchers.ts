import {
  FACILITIES,
  FACILITY_BY_ID,
  buildFacilityViewUrl,
  formatYmdCompact,
  parseYmdParts,
} from "./facilities";
import {
  computeNamguSessions,
  computeUljuSessions,
  extractCrsHhhlist,
  getMunsuAvailableSpans,
  mergeCalendarDays,
  parseCrsCalendarHtml,
  parseMunsuMonthList,
  parseMunsuTimeSlots,
} from "./parsers";
import type {
  AllFacilitiesAvailabilityResult,
  CourtAvailabilityResult,
  CourtConfig,
  DayStatus,
  FacilityAvailabilityResult,
  FacilityCalendarResult,
  FacilityConfig,
  FacilitySummary,
  MunsuDayMeta,
} from "./types";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const FETCH_TIMEOUT_MS = 8500;
const MAX_CACHE_ENTRIES = 200;
const CALENDAR_TTL_MS = 120_000;
const AVAILABILITY_TTL_LONG_MS = 30_000;
const AVAILABILITY_TTL_SHORT_MS = 20_000;

const pad2 = (n: number) => String(n).padStart(2, "0");

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const ttlCache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = ttlCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    ttlCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  if (ttlCache.size >= MAX_CACHE_ENTRIES) {
    const now = Date.now();
    for (const [k, entry] of ttlCache.entries()) {
      if (now > entry.expiresAt) {
        ttlCache.delete(k);
      }
    }
    if (ttlCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = ttlCache.keys().next().value;
      if (oldestKey !== undefined) {
        ttlCache.delete(oldestKey);
      }
    }
  }
  ttlCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function withTtlCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  shouldCache: (value: T) => boolean = () => true
): Promise<T> {
  const cached = getCached<T>(key);
  if (cached !== null) {
    return cached;
  }

  const pending = inFlight.get(key);
  if (pending) {
    return pending as Promise<T>;
  }

  const promise = loader()
    .then((result) => {
      if (shouldCache(result)) {
        setCached(key, result, ttlMs);
      }
      return result;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise);
  return promise;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {}
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...options,
      cache: "no-store",
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        ...(options.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;

  async function runWorker() {
    while (nextIdx < items.length) {
      const idx = nextIdx;
      nextIdx += 1;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const count = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: count }, () => runWorker()));
  return results;
}

function emptySessions(facility: FacilityConfig): Record<number, boolean> {
  return Object.fromEntries(facility.sessions.map((s) => [s.num, false]));
}

async function postForm(
  url: string,
  bodyObj: Record<string, string>,
  referer: string
): Promise<Response> {
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "X-Requested-With": "XMLHttpRequest",
      Referer: referer,
    },
    body: new URLSearchParams(bodyObj),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return res;
}

async function fetchUljuCalendar(
  facility: FacilityConfig,
  year: number,
  month: number,
  court: CourtConfig
): Promise<FacilityCalendarResult> {
  const referer = buildFacilityViewUrl(facility.id, court);
  const res = await postForm(
    `${facility.baseUrl}/ajxAgent/loadItemCal`,
    {
      mem_id: facility.memId ?? "",
      item_id: court.id,
      selMonth: `${year}${pad2(month)}01`,
      rkind: facility.itemType ?? "",
    },
    referer
  );
  const html = await res.text();
  const parsed = parseCrsCalendarHtml(html, year, month);
  return {
    facilityId: facility.id,
    courtId: court.id,
    courtName: court.name,
    year: parsed.year,
    month: parsed.month,
    days: parsed.days,
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchNamguCalendar(
  facility: FacilityConfig,
  year: number,
  month: number,
  court: CourtConfig
): Promise<FacilityCalendarResult> {
  const referer = buildFacilityViewUrl(facility.id, court);
  const res = await postForm(
    `${facility.baseUrl}/ajxAgent/ajxDivCal_r.jsp`,
    {
      item_id: court.itemId ?? "",
      sFromDate: "D@1",
      sOpenDay: "",
      sOpenHour: "00",
      sRtype: "A:D7",
      sAppMethod: "I",
      sUseTime: court.sUseTime ?? "",
      sToday: `${year}${pad2(month)}01`,
    },
    referer
  );
  const html = await res.text();
  const parsed = parseCrsCalendarHtml(html, year, month);
  return {
    facilityId: facility.id,
    courtId: court.id,
    courtName: court.name,
    year: parsed.year,
    month: parsed.month,
    days: parsed.days,
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchMunsuCalendar(
  facility: FacilityConfig,
  year: number,
  month: number,
  court: CourtConfig
): Promise<FacilityCalendarResult> {
  const params = new URLSearchParams({
    company_code: facility.center ?? "",
    part_code: facility.part ?? "",
    place_code: court.placeCd ?? "",
    base_date: `${year}${pad2(month)}01`,
    rent_type: facility.rentType ?? "",
    mem_no: "",
  });
  const res = await fetchWithTimeout(
    `${facility.baseUrl}/rest/facilities/place_month_state_list?${params.toString()}`,
    {
      headers: {
        Referer: buildFacilityViewUrl(
          facility.id,
          court,
          `${year}-${pad2(month)}-01`
        ),
        Accept: "application/json",
      },
    }
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from Munsu calendar`);
  }
  const items = await res.json();
  const parsed = parseMunsuMonthList(items, year, month);
  return {
    facilityId: facility.id,
    courtId: court.id,
    courtName: court.name,
    year: parsed.year,
    month: parsed.month,
    days: parsed.days,
    dayMeta: parsed.dayMeta,
    fetchedAt: new Date().toISOString(),
  };
}

export async function fetchFacilityCalendar(
  facilityId: string,
  year: number,
  month: number,
  courtId: string | null = null
): Promise<FacilityCalendarResult> {
  const facility = FACILITY_BY_ID[facilityId];
  if (!facility) {
    throw new Error(`알 수 없는 테니스장입니다: ${facilityId}`);
  }

  if (facility.engine === "ulju-crs" && !courtId) {
    const cacheKey = `cal:${facility.id}:${year}-${pad2(month)}:all`;
    return withTtlCache(cacheKey, CALENDAR_TTL_MS, async () => {
      const calendars = await mapWithConcurrency(
        facility.courts,
        4,
        (court) => fetchFacilityCalendar(facility.id, year, month, court.id)
      );
      return {
        facilityId: facility.id,
        courtId: "all",
        courtName: facility.name,
        year: calendars[0]?.year ?? year,
        month: calendars[0]?.month ?? month,
        days: mergeCalendarDays(calendars.map((c) => c.days)),
        fetchedAt: new Date().toISOString(),
      };
    });
  }

  if (facility.engine === "uic-fmcs" && !courtId) {
    const cacheKey = `cal:${facility.id}:${year}-${pad2(month)}:all`;
    return withTtlCache(cacheKey, CALENDAR_TTL_MS, async () => {
      const calendars = await mapWithConcurrency(
        facility.courts,
        8,
        (court) => fetchFacilityCalendar(facility.id, year, month, court.id)
      );
      const mergedDays = mergeCalendarDays(calendars.map((c) => c.days));
      const mergedDayMeta: Record<string, MunsuDayMeta> = {};
      for (const dateStr of Object.keys(mergedDays)) {
        const metas = calendars
          .map((cal) => ({
            status: cal.days[dateStr],
            meta: cal.dayMeta?.[dateStr],
          }))
          .filter(
            (entry): entry is {
              status: Exclude<DayStatus, "error">;
              meta: MunsuDayMeta;
            } => Boolean(entry.meta)
          );
        const preferred =
          metas.find((entry) => entry.status === "available") ??
          metas.find((entry) => Boolean(entry.meta.closeMsg)) ??
          metas[0];
        if (preferred) {
          mergedDayMeta[dateStr] = preferred.meta;
        }
      }
      return {
        facilityId: facility.id,
        courtId: "all",
        courtName: facility.name,
        year: calendars[0]?.year ?? year,
        month: calendars[0]?.month ?? month,
        days: mergedDays,
        dayMeta: mergedDayMeta,
        fetchedAt: new Date().toISOString(),
      };
    });
  }

  const court =
    (courtId && facility.courts.find((c) => c.id === courtId)) ||
    facility.courts[0];

  const cacheKey = `cal:${facility.id}:${year}-${pad2(month)}:${court.id}`;
  return withTtlCache(cacheKey, CALENDAR_TTL_MS, () => {
    if (facility.engine === "ulju-crs") {
      return fetchUljuCalendar(facility, year, month, court);
    }
    if (facility.engine === "namgu-crs") {
      return fetchNamguCalendar(facility, year, month, court);
    }
    if (facility.engine === "uic-fmcs") {
      return fetchMunsuCalendar(facility, year, month, court);
    }
    throw new Error(`지원하지 않는 시설 엔진입니다: ${facility.engine}`);
  });
}

function summarizeFacility(
  facility: FacilityConfig,
  courtsResult: CourtAvailabilityResult[]
): FacilitySummary {
  let availableCourtCount = 0;
  let availableSlotCount = 0;
  for (const c of courtsResult) {
    const count =
      facility.engine === "uic-fmcs"
        ? getMunsuAvailableSpans(c.hourlySlots).filter((s) => s.bookable).length
        : Object.values(c.sessions ?? {}).filter(Boolean).length;
    if (count > 0) availableCourtCount += 1;
    availableSlotCount += count;
  }
  return {
    totalCourts: facility.courts.length,
    availableCourtCount,
    availableSlotCount,
  };
}

async function fetchUljuAvailability(
  facility: FacilityConfig,
  dateStr: string
): Promise<FacilityAvailabilityResult> {
  const parts = parseYmdParts(dateStr);
  if (!parts) {
    throw new Error(`올바른 날짜 형식(YYYY-MM-DD)이 아닙니다: ${dateStr}`);
  }
  const compact = formatYmdCompact(dateStr);

  const courts = await mapWithConcurrency(
    facility.courts,
    4,
    async (court): Promise<CourtAvailabilityResult> => {
      const bookingUrl = buildFacilityViewUrl(facility.id, court, dateStr);
      const cal = await fetchFacilityCalendar(
        facility.id,
        parts.year,
        parts.month,
        court.id
      );
      const dayStatus: DayStatus = cal.days[dateStr] || "closed";

      if (dayStatus !== "available") {
        return {
          courtId: court.id,
          name: court.name,
          shortName: court.shortName,
          indoor: court.indoor,
          dateSelectable: false,
          dayStatus,
          sessions: emptySessions(facility),
          bookingUrl,
        };
      }

      const res = await postForm(
        `${facility.baseUrl}/ajxAgent/ajxRsvExplodTime`,
        { selDate: compact, item_id: court.id },
        bookingUrl
      );
      const json = await res.json();
      const hhhlist = extractCrsHhhlist(json, court.name);
      const sessions = computeUljuSessions(hhhlist, dateStr, facility.sessions);
      return {
        courtId: court.id,
        name: court.name,
        shortName: court.shortName,
        indoor: court.indoor,
        dateSelectable: true,
        dayStatus: "available",
        sessions,
        bookingUrl,
      };
    }
  );

  const anySelectable = courts.some((c) => c.dateSelectable);
  const firstStatus: DayStatus = courts[0]?.dayStatus || "closed";
  return {
    facilityId: facility.id,
    facilityName: facility.name,
    shortName: facility.shortName,
    date: dateStr,
    dateSelectable: anySelectable,
    dayStatus: anySelectable ? "available" : firstStatus,
    fetchedAt: new Date().toISOString(),
    summary: summarizeFacility(facility, courts),
    courts,
    error: null,
  };
}

async function fetchNamguAvailability(
  facility: FacilityConfig,
  dateStr: string
): Promise<FacilityAvailabilityResult> {
  const parts = parseYmdParts(dateStr);
  if (!parts) {
    throw new Error(`올바른 날짜 형식(YYYY-MM-DD)이 아닙니다: ${dateStr}`);
  }
  const compact = formatYmdCompact(dateStr);

  const uniqueGroups: { groupKey: string; court: CourtConfig }[] = [];
  const seenGroups = new Set<string>();
  for (const court of facility.courts) {
    const groupKey = court.calGroup || facility.id;
    if (!seenGroups.has(groupKey)) {
      seenGroups.add(groupKey);
      uniqueGroups.push({ groupKey, court });
    }
  }

  const groupCalendars: Record<string, FacilityCalendarResult> = {};
  await Promise.all(
    uniqueGroups.map(async ({ groupKey, court }) => {
      groupCalendars[groupKey] = await fetchFacilityCalendar(
        facility.id,
        parts.year,
        parts.month,
        court.id
      );
    })
  );

  const courts = await mapWithConcurrency(
    facility.courts,
    6,
    async (court): Promise<CourtAvailabilityResult> => {
      const bookingUrl = buildFacilityViewUrl(facility.id, court, dateStr);
      const groupKey = court.calGroup || facility.id;
      const dayStatus: DayStatus =
        groupCalendars[groupKey]?.days?.[dateStr] || "closed";

      if (dayStatus !== "available") {
        return {
          courtId: court.id,
          name: court.name,
          shortName: court.shortName,
          indoor: court.indoor,
          dateSelectable: false,
          dayStatus,
          sessions: emptySessions(facility),
          bookingUrl,
        };
      }

      const res = await postForm(
        `${facility.baseUrl}/ajxAgent/ajxRsvExplodTime.jsp`,
        { selDate: compact, item_id: court.itemId ?? "" },
        bookingUrl
      );
      const json = await res.json();
      const hhhlist = extractCrsHhhlist(json, court.name);
      const sessions = computeNamguSessions(
        hhhlist,
        dateStr,
        court,
        facility.sessions
      );
      return {
        courtId: court.id,
        name: court.name,
        shortName: court.shortName,
        indoor: court.indoor,
        dateSelectable: true,
        dayStatus: "available",
        sessions,
        bookingUrl,
      };
    }
  );

  const anySelectable = courts.some((c) => c.dateSelectable);
  const firstStatus: DayStatus = courts[0]?.dayStatus || "closed";
  return {
    facilityId: facility.id,
    facilityName: facility.name,
    shortName: facility.shortName,
    date: dateStr,
    dateSelectable: anySelectable,
    dayStatus: anySelectable ? "available" : firstStatus,
    fetchedAt: new Date().toISOString(),
    summary: summarizeFacility(facility, courts),
    courts,
    error: null,
  };
}

async function fetchMunsuAvailability(
  facility: FacilityConfig,
  dateStr: string
): Promise<FacilityAvailabilityResult> {
  const parts = parseYmdParts(dateStr);
  if (!parts) {
    throw new Error(`올바른 날짜 형식(YYYY-MM-DD)이 아닙니다: ${dateStr}`);
  }
  const compact = formatYmdCompact(dateStr);

  const courts = await mapWithConcurrency(
    facility.courts,
    8,
    async (court): Promise<CourtAvailabilityResult> => {
      const bookingUrl = buildFacilityViewUrl(facility.id, court, dateStr);
      const courtCal = await fetchFacilityCalendar(
        facility.id,
        parts.year,
        parts.month,
        court.id
      );
      const dayMeta = courtCal.dayMeta?.[dateStr] ?? null;
      const courtDayStatus: DayStatus = courtCal.days[dateStr] || "closed";

      if (courtDayStatus !== "available") {
        return {
          courtId: court.id,
          name: court.name,
          shortName: court.shortName,
          indoor: court.indoor,
          dateSelectable: false,
          dayStatus: courtDayStatus,
          closeMsg:
            dayMeta?.closeMsg ||
            (courtDayStatus === "holiday" ? "휴관/공휴일" : ""),
          sessions: emptySessions(facility),
          hourlySlots: [],
          bookingUrl,
        };
      }

      const params = new URLSearchParams({
        company_code: facility.center ?? "",
        part_code: facility.part ?? "",
        place_code: court.placeCd ?? "",
        base_date: compact,
        rent_type: facility.rentType ?? "",
        mem_no: "",
      });
      const res = await fetchWithTimeout(
        `${facility.baseUrl}/rest/facilities/place_time_state_list?${params.toString()}`,
        {
          headers: {
            Referer: bookingUrl,
            Accept: "application/json",
          },
        }
      );
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from Munsu court ${court.shortName}`);
      }
      const items = await res.json();
      const parsed = parseMunsuTimeSlots(items, facility.sessions, true);
      return {
        courtId: court.id,
        name: court.name,
        shortName: court.shortName,
        indoor: court.indoor,
        dateSelectable: parsed.dateSelectable,
        dayStatus: parsed.dateSelectable ? "available" : "closed",
        closeMsg: !parsed.dateSelectable ? (dayMeta?.closeMsg || "") : "",
        sessions: parsed.sessions,
        hourlySlots: parsed.hourlySlots,
        bookingUrl,
      };
    }
  );

  const anySelectable = courts.some((c) => c.dateSelectable);
  const anyHoliday = courts.some((c) => c.dayStatus === "holiday");
  const dayStatus: DayStatus = anySelectable
    ? "available"
    : anyHoliday
      ? "holiday"
      : "closed";
  const closeMsg = anySelectable
    ? ""
    : courts.find((c) => c.closeMsg)?.closeMsg ||
      (dayStatus === "holiday" ? "휴관/공휴일" : "");
  return {
    facilityId: facility.id,
    facilityName: facility.name,
    shortName: facility.shortName,
    date: dateStr,
    dateSelectable: anySelectable,
    dayStatus,
    closeMsg,
    fetchedAt: new Date().toISOString(),
    summary: summarizeFacility(facility, courts),
    courts,
    error: null,
  };
}

export async function fetchFacilityAvailability(
  facilityId: string,
  dateStr: string,
  options?: { bypassCache?: boolean }
): Promise<FacilityAvailabilityResult> {
  const facility = FACILITY_BY_ID[facilityId];
  if (!facility) {
    throw new Error(`알 수 없는 테니스장입니다: ${facilityId}`);
  }
  if (!parseYmdParts(dateStr)) {
    throw new Error(`올바른 날짜 형식(YYYY-MM-DD)이 아닙니다: ${dateStr}`);
  }

  const loader = () => {
    if (facility.engine === "ulju-crs") {
      return fetchUljuAvailability(facility, dateStr);
    }
    if (facility.engine === "namgu-crs") {
      return fetchNamguAvailability(facility, dateStr);
    }
    if (facility.engine === "uic-fmcs") {
      return fetchMunsuAvailability(facility, dateStr);
    }
    throw new Error(`지원하지 않는 시설 엔진입니다: ${facility.engine}`);
  };

  if (options?.bypassCache) {
    return loader();
  }

  const ttlMs =
    facilityId === "uic-munsu"
      ? AVAILABILITY_TTL_LONG_MS
      : AVAILABILITY_TTL_SHORT_MS;
  const cacheKey = `avail:${facilityId}:${dateStr}`;

  return withTtlCache(cacheKey, ttlMs, loader);
}

export async function fetchAllFacilitiesAvailability(
  dateStr: string
): Promise<AllFacilitiesAvailabilityResult> {
  if (!parseYmdParts(dateStr)) {
    throw new Error(`올바른 날짜 형식(YYYY-MM-DD)이 아닙니다: ${dateStr}`);
  }

  const cacheKey = `avail:all:${dateStr}`;
  return withTtlCache(
    cacheKey,
    AVAILABILITY_TTL_LONG_MS,
    async () => {
      const settled = await Promise.allSettled(
        FACILITIES.map((f) => fetchFacilityAvailability(f.id, dateStr))
      );

      const facilities: Record<string, FacilityAvailabilityResult> = {};
      for (let i = 0; i < FACILITIES.length; i += 1) {
        const f = FACILITIES[i];
        const outcome = settled[i];
        if (outcome.status === "fulfilled") {
          facilities[f.id] = outcome.value;
        } else {
          console.error(`[availability:${f.id}]`, outcome.reason);
          const errMessage =
            outcome.reason instanceof Error
              ? outcome.reason.message
              : "외부 예약 사이트 조회 중 오류가 발생했습니다.";
          facilities[f.id] = {
            facilityId: f.id,
            facilityName: f.name,
            shortName: f.shortName,
            date: dateStr,
            dateSelectable: false,
            dayStatus: "error",
            fetchedAt: new Date().toISOString(),
            summary: {
              totalCourts: f.courts.length,
              availableCourtCount: 0,
              availableSlotCount: 0,
            },
            courts: [],
            error: errMessage,
          };
        }
      }

      return {
        date: dateStr,
        fetchedAt: new Date().toISOString(),
        facilities,
      };
    },
    (result) => {
      const values = Object.values(result.facilities);
      return values.some((item) => !item.error);
    }
  );
}
