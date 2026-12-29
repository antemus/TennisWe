"use client";

import Link from "next/link";
import {
  ArrowLeft,
  BellRing,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LayoutGrid,
  RefreshCw,
  Table2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CourtAlertManagerModal } from "@/components/courts/court-alert-manager-modal";
import { SessionWeatherBadge } from "@/components/weather/session-weather-badge";
import {
  buildMunsuTimelineCells,
  getMunsuHoursForPeriod,
} from "@/lib/courts/parsers";
import { fetchMyCourtAlertSubscriptionsLive } from "@/lib/supabase/notification-repository";
import type {
  AllFacilitiesAvailabilityResult,
  CourtsMetaResponse,
  DayStatus,
  FacilityAvailabilityResult,
  FacilityCalendarResult,
  FacilityConfig,
  SessionConfig,
  SessionPeriod,
} from "@/lib/courts/types";
import { cn } from "@/lib/utils";

interface CourtsAvailabilityClientProps {
  initialMeta: CourtsMetaResponse;
  shareAccess?: { expiresAt: string; label: string } | null;
  canManageAlerts?: boolean;
}

type PeriodFilter = "all" | SessionPeriod;

const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
const AUTO_REFRESH_IDLE_LIMIT_MS = 15 * 60 * 1000;
const pad2 = (n: number) => String(n).padStart(2, "0");

function parseYmd(dateStr: string) {
  const [y, m, d] = String(dateStr).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return { y, m, d, dow: dt.getUTCDay() };
}

function addDaysStr(dateStr: string, delta: number): string {
  const { y, m, d } = parseYmd(dateStr);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function diffDaysStr(startDateStr: string, endDateStr: string): number {
  const s = parseYmd(startDateStr);
  const e = parseYmd(endDateStr);
  const sMs = Date.UTC(s.y, s.m - 1, s.d);
  const eMs = Date.UTC(e.y, e.m - 1, e.d);
  return Math.round((eMs - sMs) / (24 * 60 * 60 * 1000));
}

function formatDateKo(dateStr: string): string {
  const { m, d, dow } = parseYmd(dateStr);
  return `${m}월 ${d}일 (${DAY_NAMES[dow]})`;
}

function formatTimeKst(isoStr: string | null): string {
  if (!isoStr) return "";
  try {
    const d = new Date(isoStr);
    return new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(d);
  } catch {
    return "";
  }
}

function formatExpiryKst(isoStr: string): string {
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d);
  } catch {
    return "";
  }
}

function filterSessions(
  sessions: SessionConfig[],
  periodFilter: PeriodFilter
): SessionConfig[] {
  if (periodFilter === "all") return sessions;
  return sessions.filter((s) => s.period === periodFilter);
}

const PERIOD_OPTIONS: { value: PeriodFilter; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "morning", label: "오전" },
  { value: "afternoon", label: "오후" },
  { value: "evening", label: "야간" },
];

export function CourtsAvailabilityClient({
  initialMeta,
  shareAccess = null,
  canManageAlerts = false,
}: CourtsAvailabilityClientProps) {
  const { facilities, kstToday, kstTomorrow } = initialMeta;
  const facilityById = useMemo(
    () =>
      Object.fromEntries(facilities.map((f) => [f.id, f])) as Record<
        string,
        FacilityConfig
      >,
    [facilities]
  );

  const [quickDateEnd, setQuickDateEnd] = useState<string>(() =>
    addDaysStr(kstToday, 9)
  );
  const [selectedDate, setSelectedDate] = useState<string>(kstTomorrow);
  const [activeTab, setActiveTab] = useState<string>("all");
  const [onlyAvailable, setOnlyAvailable] = useState<boolean>(false);
  const [onlyIndoor, setOnlyIndoor] = useState<boolean>(false);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("all");
  const [facilitiesData, setFacilitiesData] = useState<
    Record<string, FacilityAvailabilityResult>
  >({});
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [notice, setNotice] = useState<{
    type: "error" | "warn";
    text: string;
  } | null>(null);
  const [autoRefreshSec, setAutoRefreshSec] = useState<number>(0);
  const [alertModalOpen, setAlertModalOpen] = useState<boolean>(false);
  const [activeAlertCount, setActiveAlertCount] = useState<number>(0);

  // Calendar modal state
  const [calOpen, setCalOpen] = useState<boolean>(false);
  const [calFacilityId, setCalFacilityId] = useState<string>(
    facilities[0]?.id ?? "ulju-indoor"
  );
  const [calYear, setCalYear] = useState<number>(() => parseYmd(kstTomorrow).y);
  const [calMonth, setCalMonth] = useState<number>(
    () => parseYmd(kstTomorrow).m
  );
  const [calData, setCalData] = useState<FacilityCalendarResult | null>(null);
  const [calLoading, setCalLoading] = useState<boolean>(false);
  const [calError, setCalError] = useState<string | null>(null);

  const selectedDateRef = useRef<string>(selectedDate);
  const lastActivityRef = useRef<number>(Date.now());
  const loadingRef = useRef<boolean>(false);

  useEffect(() => {
    selectedDateRef.current = selectedDate;
  }, [selectedDate]);

  useEffect(() => {
    loadingRef.current = loading;
  }, [loading]);

  const markActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  useEffect(() => {
    const onActivity = () => markActivity();
    document.addEventListener("pointerdown", onActivity, { passive: true });
    document.addEventListener("keydown", onActivity, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onActivity);
      document.removeEventListener("keydown", onActivity);
    };
  }, [markActivity]);

  // Extend quick date chips based on Ulju calendar availability
  useEffect(() => {
    let cancelled = false;
    async function extendQuickDates() {
      const { y, m } = parseYmd(kstToday);
      const lookAhead = parseYmd(addDaysStr(kstToday, 15));
      const months = [{ y, m }];
      if (lookAhead.y !== y || lookAhead.m !== m) {
        months.push({ y: lookAhead.y, m: lookAhead.m });
      }
      try {
        const results = await Promise.allSettled(
          months.map(async (ym) => {
            const qs = new URLSearchParams({
              facilityId: "ulju-indoor",
              year: String(ym.y),
              month: String(ym.m),
            });
            const res = await fetch(`/api/courts/calendar?${qs.toString()}`, {
              cache: "no-store",
            });
            if (!res.ok) return {};
            const data = (await res.json()) as Partial<FacilityCalendarResult>;
            return data.days ?? {};
          })
        );
        if (cancelled) return;
        let maxAvailDate: string | null = null;
        for (const item of results) {
          if (item.status !== "fulfilled") continue;
          for (const [ds, status] of Object.entries(item.value)) {
            if (status === "available" && ds >= kstToday) {
              if (!maxAvailDate || ds > maxAvailDate) {
                maxAvailDate = ds;
              }
            }
          }
        }
        if (maxAvailDate) {
          const minEnd = addDaysStr(kstToday, 7);
          const capEnd = addDaysStr(kstToday, 21);
          const nextEnd =
            maxAvailDate > capEnd
              ? capEnd
              : maxAvailDate > minEnd
                ? maxAvailDate
                : minEnd;
          setQuickDateEnd(nextEnd);
        }
      } catch {
        // Keep default 10-day range on calendar fetch failure
      }
    }
    void extendQuickDates();
    return () => {
      cancelled = true;
    };
  }, [kstToday]);

  const fetchAvailability = useCallback(
    async (targetTab: string, reqDate: string) => {
      setLoading(true);
      loadingRef.current = true;
      setNotice(null);

      try {
        const qs = new URLSearchParams({
          facilityId: targetTab,
          date: reqDate,
        });
        const res = await fetch(`/api/courts/availability?${qs.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (res.status === 401 || res.status === 403) {
          if (reqDate !== selectedDateRef.current) return;
          setAutoRefreshSec(0);
          setNotice({
            type: "error",
            text: "임시 공유 링크가 만료되었거나 접근 권한이 취소되었습니다.",
          });
          return;
        }
        if (!res.ok) {
          throw new Error(
            (data as { error?: string })?.error || `HTTP ${res.status}`
          );
        }
        if (reqDate !== selectedDateRef.current) return;

        if (targetTab === "all") {
          const payload = data as AllFacilitiesAvailabilityResult;
          setFacilitiesData((prev) => ({
            ...prev,
            ...(payload.facilities ?? {}),
          }));
          setLastFetchedAt(payload.fetchedAt);
        } else {
          const payload = data as FacilityAvailabilityResult;
          setFacilitiesData((prev) => ({
            ...prev,
            [targetTab]: payload,
          }));
          setLastFetchedAt(payload.fetchedAt);
        }
      } catch (err) {
        if (reqDate !== selectedDateRef.current) return;
        const message =
          err instanceof Error ? err.message : "현황 조회 중 오류가 발생했습니다.";
        setNotice({
          type: "error",
          text: `현황 조회에 실패했습니다: ${message}`,
        });
      } finally {
        if (reqDate === selectedDateRef.current) {
          setLoading(false);
          loadingRef.current = false;
        }
      }
    },
    []
  );

  // Initial load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qsFacility = params.get("facility") ?? "";
    const qsDate = params.get("date") ?? "";
    const hasValidFacility = Boolean(qsFacility && facilityById[qsFacility]);
    const hasValidDate = /^\d{4}-\d{2}-\d{2}$/.test(qsDate);
    if (hasValidFacility) {
      setActiveTab(qsFacility);
    }
    const targetDate = hasValidDate ? qsDate : kstTomorrow;
    if (hasValidDate) {
      selectedDateRef.current = qsDate;
      setSelectedDate(qsDate);
    }
    void fetchAvailability("all", targetDate);
  }, [facilityById, fetchAvailability, kstTomorrow]);

  useEffect(() => {
    if (!canManageAlerts) return;
    let cancelled = false;
    void fetchMyCourtAlertSubscriptionsLive()
      .then((res) => {
        if (!cancelled) {
          setActiveAlertCount(res.items.filter((r) => r.isActive).length);
        }
      })
      .catch(() => {
        // Ignore silent badge load failures
      });
    return () => {
      cancelled = true;
    };
  }, [canManageAlerts]);

  // Auto-refresh interval with 15-minute idle guard
  useEffect(() => {
    if (autoRefreshSec <= 0) return;
    const timer = window.setInterval(() => {
      if (document.hidden || loadingRef.current) return;
      if (Date.now() - lastActivityRef.current >= AUTO_REFRESH_IDLE_LIMIT_MS) {
        setAutoRefreshSec(0);
        setNotice({
          type: "warn",
          text: "15분 이상 조작이 없어 서버 보호를 위해 자동갱신을 중지했습니다.",
        });
        return;
      }
      void fetchAvailability("all", selectedDateRef.current);
    }, autoRefreshSec * 1000);
    return () => window.clearInterval(timer);
  }, [autoRefreshSec, fetchAvailability]);

  // Fetch calendar data when modal opens or facility/month changes
  useEffect(() => {
    if (!calOpen) return;
    let cancelled = false;
    async function loadCalendar() {
      setCalLoading(true);
      setCalError(null);
      try {
        const qs = new URLSearchParams({
          facilityId: calFacilityId,
          year: String(calYear),
          month: String(calMonth),
        });
        const res = await fetch(`/api/courts/calendar?${qs.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            (data as { error?: string })?.error || "달력 조회 실패"
          );
        }
        if (!cancelled) {
          setCalData(data as FacilityCalendarResult);
        }
      } catch (err) {
        if (!cancelled) {
          setCalError(
            err instanceof Error ? err.message : "달력을 불러오지 못했습니다."
          );
        }
      } finally {
        if (!cancelled) {
          setCalLoading(false);
        }
      }
    }
    void loadCalendar();
    return () => {
      cancelled = true;
    };
  }, [calOpen, calFacilityId, calYear, calMonth]);

  // Close calendar modal on Escape
  useEffect(() => {
    if (!calOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [calOpen]);

  const hasAllLoaded =
    facilities.length > 0 &&
    facilities.every((f) => Boolean(facilitiesData[f.id]));

  const quickDates = useMemo(() => {
    const totalDays = Math.max(
      8,
      Math.min(22, diffDaysStr(kstToday, quickDateEnd) + 1)
    );
    const list: { date: string; m: number; d: number; dow: number; label: string }[] = [];
    for (let i = 0; i < totalDays; i += 1) {
      const ds = addDaysStr(kstToday, i);
      const { m, d, dow } = parseYmd(ds);
      const label = i === 0 ? "오늘" : i === 1 ? "내일" : DAY_NAMES[dow];
      list.push({ date: ds, m, d, dow, label });
    }
    if (selectedDate && !list.some((item) => item.date === selectedDate)) {
      const { m, d, dow } = parseYmd(selectedDate);
      list.unshift({
        date: selectedDate,
        m,
        d,
        dow,
        label: DAY_NAMES[dow],
      });
    }
    return list;
  }, [kstToday, quickDateEnd, selectedDate]);

  function handleSelectDate(nextDate: string) {
    markActivity();
    if (nextDate === selectedDate) return;
    selectedDateRef.current = nextDate;
    setSelectedDate(nextDate);
    setFacilitiesData({});
    void fetchAvailability("all", nextDate);
  }

  function handleSwitchTab(nextTab: string) {
    markActivity();
    setActiveTab(nextTab);
    if (!hasAllLoaded && !loadingRef.current) {
      void fetchAvailability("all", selectedDate);
    }
  }

  function handleOpenCalendar() {
    markActivity();
    if (activeTab !== "all" && facilityById[activeTab]) {
      setCalFacilityId(activeTab);
    }
    const { y, m } = parseYmd(selectedDate || kstToday);
    setCalYear(y);
    setCalMonth(m);
    setCalOpen(true);
  }

  function handlePrevMonth() {
    markActivity();
    if (calMonth === 1) {
      setCalMonth(12);
      setCalYear((y) => y - 1);
    } else {
      setCalMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    markActivity();
    if (calMonth === 12) {
      setCalMonth(1);
      setCalYear((y) => y + 1);
    } else {
      setCalMonth((m) => m + 1);
    }
  }

  // Tab badge counts
  const badgeStats = useMemo(() => {
    let totalSlots = 0;
    let loadedCount = 0;
    let anyError = false;
    const byId: Record<string, { text: string; kind: "idle" | "avail" | "error" }> = {};
    for (const fac of facilities) {
      const data = facilitiesData[fac.id];
      if (!data) {
        byId[fac.id] = { text: "–", kind: "idle" };
      } else if (data.error) {
        byId[fac.id] = { text: "!", kind: "error" };
        loadedCount += 1;
        anyError = true;
      } else {
        const cnt = data.summary?.availableSlotCount ?? 0;
        totalSlots += cnt;
        loadedCount += 1;
        byId[fac.id] = { text: String(cnt), kind: cnt > 0 ? "avail" : "idle" };
      }
    }
    const allBadge: { text: string; kind: "idle" | "avail" | "error" } =
      loadedCount === 0 || loadedCount < facilities.length
        ? { text: "–", kind: "idle" }
        : {
            text: String(totalSlots),
            kind: totalSlots > 0 ? "avail" : anyError ? "error" : "idle",
          };
    return { byId, allBadge };
  }, [facilities, facilitiesData]);

  const activeFacility = facilityById[activeTab] ?? null;
  const updatedTime = formatTimeKst(lastFetchedAt);

  // Overview totals
  const overviewTotals = useMemo(() => {
    const munsuVisibleHours = getMunsuHoursForPeriod(periodFilter);
    let totalSlots = 0;
    let totalAvailCourts = 0;
    for (const fac of facilities) {
      const data = facilitiesData[fac.id];
      if (!data || data.error) continue;
      const sessions = filterSessions(fac.sessions, periodFilter);
      const courts =
        fac.hasIndoorFilter && onlyIndoor
          ? data.courts.filter((c) => c.indoor)
          : data.courts;
      for (const c of courts) {
        const matchedCount =
          fac.engine === "uic-fmcs"
            ? buildMunsuTimelineCells(c.hourlySlots, munsuVisibleHours).filter(
                (cell) => cell.kind === "available" && cell.bookable
              ).length
            : sessions.filter((s) => Boolean(c.sessions?.[s.num])).length;
        if (matchedCount > 0) {
          totalAvailCourts += 1;
          totalSlots += matchedCount;
        }
      }
    }
    return { totalSlots, totalAvailCourts };
  }, [facilities, facilitiesData, onlyIndoor, periodFilter]);

  const calendarCells = useMemo(() => {
    const firstDow = new Date(Date.UTC(calYear, calMonth - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();
    const daysMap = calData?.days ?? {};
    const cells: {
      key: string;
      day: number | null;
      dateStr: string;
      status: Exclude<DayStatus, "error">;
    }[] = [];
    for (let i = 0; i < firstDow; i += 1) {
      cells.push({
        key: `empty-${i}`,
        day: null,
        dateStr: "",
        status: "closed",
      });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateStr = `${calYear}-${pad2(calMonth)}-${pad2(d)}`;
      cells.push({
        key: dateStr,
        day: d,
        dateStr,
        status: daysMap[dateStr] ?? "closed",
      });
    }
    return cells;
  }, [calData, calMonth, calYear]);

  return (
    <div className="min-h-dvh bg-slate-100 pb-10">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="space-y-1">
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 transition hover:text-teal-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              TennisWe 홈
            </Link>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
                울산 테니스 빈자리
              </h1>
              <p className="text-xs text-slate-500">
                울주실내 · 두왕·남산 · 야음 · 문수 실시간 현황
              </p>
              {shareAccess && (
                <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-200">
                  <span>임시 공유 링크</span>
                  <span>·</span>
                  <span>만료 {formatExpiryKst(shareAccess.expiresAt)}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-slate-500">
              {updatedTime ? `갱신 ${updatedTime}` : "조회 대기 중"}
            </span>
            <select
              aria-label="자동 갱신 주기"
              value={autoRefreshSec}
              onChange={(e) => {
                markActivity();
                setAutoRefreshSec(Number(e.target.value) || 0);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-teal-600"
            >
              <option value={0}>자동갱신 꺼짐</option>
              <option value={60}>60초마다</option>
              <option value={120}>2분마다</option>
            </select>
            {canManageAlerts && (
              <button
                type="button"
                onClick={() => setAlertModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-800 transition hover:bg-teal-100"
              >
                <BellRing className="h-3.5 w-3.5" />
                <span>빈자리 알림</span>
                {activeAlertCount > 0 && (
                  <span className="rounded-full bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                    {activeAlertCount}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                markActivity();
                void fetchAvailability("all", selectedDate);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", loading && "animate-spin")}
              />
              새로고침
            </button>
          </div>
        </div>
      </header>

      {canManageAlerts && (
        <CourtAlertManagerModal
          open={alertModalOpen}
          onClose={() => setAlertModalOpen(false)}
          facilities={facilities}
          onCountChange={setActiveAlertCount}
        />
      )}

      {/* Date Selector */}
      <section
        aria-label="날짜 선택"
        className="border-b border-slate-200 bg-white"
      >
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2.5">
          <HorizontalScrollStrip
            className="flex-1"
            role="group"
            ariaLabel="빠른 날짜 선택"
            scrollerClassName="gap-1.5"
            prevLabel="이전 날짜 더 보기"
            nextLabel="다음 날짜 더 보기"
            depsKey={`${quickDates.length}-${selectedDate}`}
          >
            {quickDates.map((item) => {
              const isSelected = item.date === selectedDate;
              return (
                <button
                  key={item.date}
                  type="button"
                  onClick={() => handleSelectDate(item.date)}
                  className={cn(
                    "flex shrink-0 flex-col items-center rounded-xl border px-3 py-1.5 text-center transition",
                    isSelected
                      ? "border-teal-700 bg-teal-700 text-white shadow-xs"
                      : "border-slate-200 bg-slate-50 text-slate-800 hover:border-teal-300 hover:bg-teal-50/50",
                    !isSelected && item.dow === 0 && "text-rose-600",
                    !isSelected && item.dow === 6 && "text-blue-600"
                  )}
                >
                  <span className="text-xs font-extrabold leading-tight">
                    {item.m}/{item.d}
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 text-[10px] font-semibold",
                      isSelected
                        ? "text-teal-100"
                        : item.dow === 0
                          ? "text-rose-500"
                          : item.dow === 6
                            ? "text-blue-500"
                            : "text-slate-500"
                    )}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </HorizontalScrollStrip>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={calOpen}
            onClick={handleOpenCalendar}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 shadow-2xs transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
          >
            <CalendarDays className="h-4 w-4 text-teal-700" />
            <span className="hidden sm:inline">달력 보기</span>
          </button>
        </div>
      </section>

      {/* Sticky Facility Tabs */}
      <nav
        aria-label="테니스장 선택"
        className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-md"
      >
        <div className="mx-auto max-w-5xl px-4 py-2">
          <HorizontalScrollStrip
            scrollerClassName="gap-1.5"
            prevLabel="이전 테니스장 더 보기"
            nextLabel="다음 테니스장 더 보기"
            depsKey={`${facilities.length}-${badgeStats.allBadge.text}`}
          >
            <button
              type="button"
              onClick={() => handleSwitchTab("all")}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition",
                activeTab === "all"
                  ? "bg-teal-700 text-white shadow-xs"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              )}
            >
              <span>전체 요약</span>
              <TabBadge
                text={badgeStats.allBadge.text}
                kind={badgeStats.allBadge.kind}
                active={activeTab === "all"}
              />
            </button>
            {facilities.map((fac) => {
              const badge = badgeStats.byId[fac.id] ?? { text: "–", kind: "idle" as const };
              const isActive = activeTab === fac.id;
              return (
                <button
                  key={fac.id}
                  type="button"
                  onClick={() => handleSwitchTab(fac.id)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition",
                    isActive
                      ? "bg-teal-700 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  )}
                >
                  <span>{fac.shortName}</span>
                  <TabBadge text={badge.text} kind={badge.kind} active={isActive} />
                </button>
              );
            })}
          </HorizontalScrollStrip>
        </div>
      </nav>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl space-y-4 px-4 pt-4">
        {/* Filter Card */}
        <section
          aria-label="보기 필터"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs"
        >
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={onlyAvailable}
                onChange={(e) => {
                  markActivity();
                  setOnlyAvailable(e.target.checked);
                }}
                className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
              />
              <span>빈자리만 보기</span>
            </label>

            {activeFacility?.hasIndoorFilter && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800">
                <input
                  type="checkbox"
                  checked={onlyIndoor}
                  onChange={(e) => {
                    markActivity();
                    setOnlyIndoor(e.target.checked);
                  }}
                  className="h-3.5 w-3.5 rounded border-sky-300 text-sky-700"
                />
                <span>실내 코트만</span>
              </label>
            )}

            <div
              role="group"
              aria-label="시간대 필터"
              className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-bold"
            >
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    markActivity();
                    setPeriodFilter(opt.value);
                  }}
                  className={cn(
                    "rounded-md px-2.5 py-1 transition",
                    periodFilter === opt.value
                      ? "bg-white text-teal-800 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {activeFacility && (
            <a
              href={activeFacility.listUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800 transition hover:bg-teal-100"
            >
              <span>{activeFacility.shortName} 공식 예약</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </section>

        {notice && (
          <div
            role="status"
            className={cn(
              "rounded-xl border px-3.5 py-2.5 text-xs font-semibold",
              notice.type === "error"
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-amber-200 bg-amber-50 text-amber-900"
            )}
          >
            {notice.text}
          </div>
        )}

        {/* View Body */}
        <section aria-live="polite" className="space-y-3">
          {activeTab === "all" ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-extrabold text-slate-900">
                    {formatDateKo(selectedDate)} 전체 현황
                  </h2>
                  <SessionWeatherBadge
                    compact
                    location="울산"
                    locationLat={35.535}
                    locationLng={129.259}
                    startsAt={`${selectedDate}T09:00:00+09:00`}
                    endsAt={`${selectedDate}T21:00:00+09:00`}
                  />
                </div>
                <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800 ring-1 ring-teal-200">
                  총 빈자리 {overviewTotals.totalSlots}개 ·{" "}
                  {overviewTotals.totalAvailCourts}개 코트
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {facilities.map((fac) => {
                  const data = facilitiesData[fac.id];
                  const sessions = filterSessions(fac.sessions, periodFilter);
                  const applyIndoor = fac.hasIndoorFilter && onlyIndoor;

                  if (!data) {
                    return (
                      <article
                        key={fac.id}
                        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-extrabold text-slate-900">
                              {fac.name}
                            </h3>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {fac.group}
                            </p>
                          </div>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                            {fac.openTime} 오픈
                          </span>
                        </div>
                        <div className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-4 text-xs text-slate-500">
                          <RefreshCw className="h-3.5 w-3.5 animate-spin text-teal-700" />
                          <span>조회 중...</span>
                        </div>
                      </article>
                    );
                  }

                  if (data.error) {
                    return (
                      <article
                        key={fac.id}
                        className="rounded-2xl border border-rose-200 bg-white p-4 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-extrabold text-slate-900">
                              {fac.name}
                            </h3>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {fac.group}
                            </p>
                          </div>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                            {fac.openTime} 오픈
                          </span>
                        </div>
                        <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800">
                          조회 실패: {data.error}
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              handleSwitchTab(fac.id);
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                            className="font-bold text-teal-700 hover:underline"
                          >
                            상세 보기 →
                          </button>
                          <a
                            href={fac.listUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-800"
                          >
                            공식 사이트
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </article>
                    );
                  }

                  const courts = applyIndoor
                    ? data.courts.filter((c) => c.indoor)
                    : data.courts;
                  const munsuVisibleHours =
                    fac.engine === "uic-fmcs"
                      ? getMunsuHoursForPeriod(periodFilter)
                      : [];
                  const previewItems: {
                    key: string;
                    href: string;
                    label: string;
                    title: string;
                  }[] = [];
                  let facSlotCount = 0;
                  let facCourtCount = 0;

                  for (const c of courts) {
                    if (fac.engine === "uic-fmcs") {
                      const bookableCells = buildMunsuTimelineCells(
                        c.hourlySlots,
                        munsuVisibleHours
                      ).filter(
                        (
                          cell
                        ): cell is Extract<
                          typeof cell,
                          { kind: "available" }
                        > => cell.kind === "available" && cell.bookable
                      );
                      if (bookableCells.length > 0) {
                        facCourtCount += 1;
                        facSlotCount += bookableCells.length;
                        for (const cell of bookableCells) {
                          previewItems.push({
                            key: `${c.courtId}-${cell.startHour}-${cell.endHour}`,
                            href: c.bookingUrl,
                            label: `${c.shortName} · ${cell.label}`,
                            title: `${c.name} ${pad2(cell.fullSpanStartHour)}:00~${pad2(cell.fullSpanEndHour)}:00 (${cell.fullSpanHours}시간) 예약 페이지로 이동`,
                          });
                        }
                      }
                    } else {
                      const matched = sessions.filter((s) =>
                        Boolean(c.sessions?.[s.num])
                      );
                      if (matched.length > 0) {
                        facCourtCount += 1;
                        facSlotCount += matched.length;
                        for (const s of matched) {
                          previewItems.push({
                            key: `${c.courtId}-${s.num}`,
                            href: c.bookingUrl,
                            label: `${c.shortName} · ${s.shortLabel}`,
                            title: `${c.name} ${s.label} 예약 페이지로 이동`,
                          });
                        }
                      }
                    }
                  }

                  const shown = previewItems.slice(0, 8);
                  const rest = previewItems.length - shown.length;

                  return (
                    <article
                      key={fac.id}
                      className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-extrabold text-slate-900">
                            {fac.name}
                          </h3>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {fac.bookingWindowText}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                          {fac.openTime} 오픈
                        </span>
                      </div>

                      <div className="mt-3 flex items-baseline gap-2">
                        <span
                          className={cn(
                            "text-2xl font-extrabold",
                            facSlotCount === 0
                              ? "text-slate-300"
                              : "text-teal-700"
                          )}
                        >
                          {facSlotCount}
                        </span>
                        <span className="text-xs font-semibold text-slate-600">
                          빈자리 · {facCourtCount}/{courts.length}개 코트 가능
                        </span>
                      </div>

                      <div className="mt-3 flex-1">
                        {!data.dateSelectable ? (
                          <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                            {data.dayStatus === "holiday"
                              ? `휴관/공휴일${data.closeMsg ? ` (${data.closeMsg})` : ""}`
                              : "예약 가능 날짜가 아니거나 전체 마감되었습니다."}
                          </p>
                        ) : previewItems.length === 0 ? (
                          <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                            선택한 조건에 예약 가능한 빈자리가 없습니다.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {shown.map((item) => (
                              <a
                                key={item.key}
                                href={item.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={item.title}
                                className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-100"
                              >
                                {item.label}
                              </a>
                            ))}
                            {rest > 0 && (
                              <span className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600">
                                +{rest}건
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            handleSwitchTab(fac.id);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="font-bold text-teal-700 hover:underline"
                        >
                          전체 코트 현황 보기 →
                        </button>
                        <a
                          href={fac.listUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-800"
                        >
                          공식 사이트
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          ) : activeFacility ? (
            <FacilityDetailView
              facility={activeFacility}
              data={facilitiesData[activeFacility.id]}
              selectedDate={selectedDate}
              onlyAvailable={onlyAvailable}
              onlyIndoor={onlyIndoor}
              periodFilter={periodFilter}
            />
          ) : null}
        </section>

        <footer className="rounded-2xl border border-slate-200/80 bg-white/70 px-4 py-3 text-center text-[11px] leading-relaxed text-slate-500">
          울주군시설관리공단 · 울산남구도시관리공단 · 울산시설공단 공개 예약
          현황을 실시간으로 조회합니다. 공단 서버 보호를 위해 20~30초 서버
          캐시가 적용됩니다. 빈자리를 누르면 해당 코트의 공식 예약 페이지로
          이동합니다.
        </footer>
      </main>

      {/* Calendar Modal */}
      {calOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="courts-calendar-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 p-3 sm:items-center"
          onClick={() => setCalOpen(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 bg-teal-900 px-4 py-3 text-white">
              <div>
                <h2
                  id="courts-calendar-title"
                  className="text-sm font-extrabold"
                >
                  예약 가능 달력
                </h2>
                <p className="mt-0.5 text-[11px] text-teal-100">
                  기준 시설: {facilityById[calFacilityId]?.name ?? calFacilityId}
                </p>
              </div>
              <button
                type="button"
                aria-label="달력 닫기"
                onClick={() => setCalOpen(false)}
                className="rounded-lg p-1 text-teal-100 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-4">
              <div className="flex flex-wrap gap-1.5">
                {facilities.map((fac) => (
                  <button
                    key={fac.id}
                    type="button"
                    onClick={() => {
                      markActivity();
                      setCalFacilityId(fac.id);
                    }}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-bold transition",
                      calFacilityId === fac.id
                        ? "bg-teal-700 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    )}
                  >
                    {fac.shortName}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  aria-label="이전 달"
                  onClick={handlePrevMonth}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <strong className="text-sm font-extrabold text-slate-900">
                  {calYear}년 {calMonth}월
                </strong>
                <button
                  type="button"
                  aria-label="다음 달"
                  onClick={handleNextMonth}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div
                aria-hidden="true"
                className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-500"
              >
                <span className="text-rose-600">일</span>
                <span>월</span>
                <span>화</span>
                <span>수</span>
                <span>목</span>
                <span>금</span>
                <span className="text-blue-600">토</span>
              </div>

              {calLoading ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  달력 불러오는 중...
                </div>
              ) : calError ? (
                <div className="py-10 text-center text-xs font-medium text-rose-700">
                  {calError}
                </div>
              ) : (
                <div className="grid grid-cols-7 gap-1">
                  {calendarCells.map((cell) => {
                    if (cell.day === null) {
                      return <span key={cell.key} className="h-10" />;
                    }
                    const isSelected = cell.dateStr === selectedDate;
                    return (
                      <button
                        key={cell.key}
                        type="button"
                        onClick={() => {
                          markActivity();
                          selectedDateRef.current = cell.dateStr;
                          setSelectedDate(cell.dateStr);
                          setFacilitiesData({});
                          setCalOpen(false);
                          void fetchAvailability("all", cell.dateStr);
                        }}
                        className={cn(
                          "flex h-10 flex-col items-center justify-center gap-0.5 rounded-xl border text-xs font-bold transition",
                          isSelected
                            ? "border-teal-700 bg-teal-700 text-white"
                            : cell.status === "available"
                              ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100"
                              : cell.status === "holiday"
                                ? "border-amber-200 bg-amber-50/60 text-amber-800 hover:bg-amber-100"
                                : "border-slate-100 bg-slate-50 text-slate-400 hover:bg-slate-100"
                        )}
                      >
                        <span className="leading-none">{cell.day}</span>
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            cell.status === "available"
                              ? isSelected
                                ? "bg-lime-300"
                                : "bg-emerald-500"
                              : cell.status === "holiday"
                                ? "bg-amber-500"
                                : "bg-slate-300"
                          )}
                        />
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-center gap-4 border-t border-slate-100 pt-2.5 text-[11px] font-medium text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-emerald-500" />
                  예약가능
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-slate-300" />
                  마감
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-amber-500" />
                  휴관/공휴일
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TabBadge({
  text,
  kind,
  active,
}: {
  text: string;
  kind: "idle" | "avail" | "error";
  active: boolean;
}) {
  return (
    <span
      className={cn(
        "rounded-full px-1.5 py-0.2 text-[10px] font-extrabold",
        active
          ? kind === "error"
            ? "bg-rose-200 text-rose-900"
            : "bg-white/20 text-white"
          : kind === "avail"
            ? "bg-emerald-100 text-emerald-800"
            : kind === "error"
              ? "bg-rose-100 text-rose-700"
              : "bg-slate-200 text-slate-600"
      )}
    >
      {text}
    </span>
  );
}

function FacilityDetailView({
  facility,
  data,
  selectedDate,
  onlyAvailable,
  onlyIndoor,
  periodFilter,
}: {
  facility: FacilityConfig;
  data?: FacilityAvailabilityResult;
  selectedDate: string;
  onlyAvailable: boolean;
  onlyIndoor: boolean;
  periodFilter: PeriodFilter;
}) {
  const [mobileViewMode, setMobileViewMode] = useState<"table" | "card">(
    "table"
  );

  if (!data) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-12 text-center text-xs text-slate-500 shadow-xs">
        <RefreshCw className="h-5 w-5 animate-spin text-teal-700" />
        <p>{facility.name} 현황을 불러오는 중입니다...</p>
      </div>
    );
  }

  if (data.error) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              {facility.name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {facility.bookingWindowText}
            </p>
          </div>
          <a
            href={facility.listUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
          >
            공식 사이트
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          외부 예약 사이트 조회 중 오류가 발생했습니다: {data.error}
        </div>
      </div>
    );
  }

  const isMunsu = facility.engine === "uic-fmcs";
  const sessions = filterSessions(facility.sessions, periodFilter);
  const munsuVisibleHours = isMunsu ? getMunsuHoursForPeriod(periodFilter) : [];
  const courts =
    facility.hasIndoorFilter && onlyIndoor
      ? data.courts.filter((c) => c.indoor)
      : data.courts;

  let slotTotal = 0;
  let courtTotal = 0;
  for (const c of courts) {
    const matchedCount = isMunsu
      ? buildMunsuTimelineCells(c.hourlySlots, munsuVisibleHours).filter(
          (cell) => cell.kind === "available" && cell.bookable
        ).length
      : sessions.filter((s) => Boolean(c.sessions?.[s.num])).length;
    if (matchedCount > 0) courtTotal += 1;
    slotTotal += matchedCount;
  }

  const visibleCourts = onlyAvailable
    ? courts.filter((c) =>
        isMunsu
          ? buildMunsuTimelineCells(c.hourlySlots, munsuVisibleHours).some(
              (cell) => cell.kind === "available" && cell.bookable
            )
          : sessions.some((s) => Boolean(c.sessions?.[s.num]))
      )
    : courts;

  const extraNote = isMunsu
    ? " · 3시간 이상 연속 구간만 예약 가능 (초록 클릭 시 예약 이동 · 주황 1~2시간 잔여는 예약 불가)"
    : " · 빈자리 클릭 시 해당 코트 예약 화면 이동";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">
              {facility.name} · {formatDateKo(selectedDate)}
            </h2>
            {facility.lat != null && facility.lng != null && (
              <SessionWeatherBadge
                compact
                location={facility.name}
                locationLat={facility.lat}
                locationLng={facility.lng}
                startsAt={`${selectedDate}T09:00:00+09:00`}
                endsAt={`${selectedDate}T21:00:00+09:00`}
              />
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {facility.bookingWindowText}
            {extraNote}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-3 py-1 text-xs font-extrabold",
            slotTotal === 0
              ? "bg-slate-100 text-slate-500"
              : "bg-emerald-100 text-emerald-800"
          )}
        >
          빈자리 {slotTotal}개 · 코트 {courtTotal}/{courts.length}
        </span>
      </div>

      {!data.dateSelectable ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-500 shadow-xs">
          {data.dayStatus === "holiday"
            ? `휴관 또는 공휴일입니다.${data.closeMsg ? ` (${data.closeMsg})` : ""}`
            : "선택한 날짜는 예약 가능일이 아니거나 아직 오픈되지 않았습니다."}
        </div>
      ) : visibleCourts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-500 shadow-xs">
          조건에 맞는 빈자리 코트가 없습니다. &apos;빈자리만 보기&apos;를 끄면
          전체 코트를 볼 수 있습니다.
        </div>
      ) : (
        <>
          {/* Mobile View Toggle */}
          <div className="flex items-center justify-between gap-2 px-0.5 md:hidden">
            <span className="text-[11px] font-medium text-slate-500">
              {mobileViewMode === "table"
                ? "좌우 스크롤 · '가능' 클릭 시 예약 이동"
                : "코트별 카드 보기"}
            </span>
            <div
              role="group"
              aria-label="모바일 보기 방식"
              className="flex shrink-0 rounded-lg bg-slate-200/80 p-0.5 text-[11px] font-bold"
            >
              <button
                type="button"
                aria-pressed={mobileViewMode === "table"}
                onClick={() => setMobileViewMode("table")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition",
                  mobileViewMode === "table"
                    ? "bg-white text-teal-800 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <Table2 className="h-3 w-3" />
                <span>표</span>
              </button>
              <button
                type="button"
                aria-pressed={mobileViewMode === "card"}
                onClick={() => setMobileViewMode("card")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition",
                  mobileViewMode === "card"
                    ? "bg-white text-teal-800 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <LayoutGrid className="h-3 w-3" />
                <span>카드</span>
              </button>
            </div>
          </div>

          {/* Matrix Table (Desktop always, Mobile default) */}
          <div
            className={cn(
              mobileViewMode === "table" ? "block" : "hidden md:block"
            )}
          >
            {isMunsu && (
              <div className="mb-2 flex flex-wrap items-center gap-3 px-0.5 text-[11px] font-semibold text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm border border-emerald-300 bg-emerald-100" />
                  <span>3시간 이상 예약 가능</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm border border-amber-300 bg-amber-100" />
                  <span>1~2시간 잔여 (예약 불가)</span>
                </span>
              </div>
            )}

            <div className="max-h-[72dvh] overflow-auto rounded-2xl border border-slate-200 bg-white shadow-xs md:max-h-none">
              <table className="w-full border-collapse text-center text-xs">
                <thead>
                  <tr className="bg-slate-50 text-[10px] font-bold text-slate-600 sm:text-[11px]">
                    <th className="sticky top-0 left-0 z-30 border-r border-b border-slate-200 bg-slate-50 px-2 py-2 text-left text-[11px] font-bold whitespace-nowrap text-slate-600 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] sm:px-3 sm:py-2.5">
                      코트
                    </th>
                    {isMunsu
                      ? munsuVisibleHours.map((h) => (
                          <th
                            key={h}
                            title={`${pad2(h)}:00~${pad2(h + 1)}:00`}
                            className="sticky top-0 z-20 min-w-[34px] border-b border-l border-slate-200/70 bg-slate-50 px-1 py-2 text-[10px] font-bold whitespace-nowrap text-slate-600 sm:min-w-[42px] sm:px-1.5 sm:py-2.5 sm:text-[11px]"
                          >
                            {h}
                          </th>
                        ))
                      : sessions.map((s) => {
                          const shouldStack =
                            s.shortLabel.includes("~") && s.shortLabel.length > 6;
                          const [startPart, endPart] = shouldStack
                            ? s.shortLabel.split("~")
                            : [s.shortLabel, ""];
                          return (
                            <th
                              key={s.num}
                              title={s.label}
                              className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-1 py-2 text-[10px] font-bold whitespace-nowrap text-slate-600 sm:px-2 sm:py-2.5 sm:text-[11px]"
                            >
                              {shouldStack ? (
                                <>
                                  <span className="block leading-tight sm:inline">
                                    {startPart}
                                  </span>
                                  <span className="block text-[9px] leading-tight font-semibold text-slate-500 sm:inline sm:text-[11px] sm:font-bold sm:text-slate-600">
                                    ~{endPart}
                                  </span>
                                </>
                              ) : (
                                s.shortLabel
                              )}
                            </th>
                          );
                        })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleCourts.map((c) => {
                    const mobileCourtLabel = facility.hasIndoorFilter
                      ? c.shortName.replace(/\((실내|실외)\)$/, "")
                      : c.shortName;
                    return (
                      <tr key={c.courtId} className="hover:bg-slate-50/70">
                        <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-2 py-1.5 text-left whitespace-nowrap shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] sm:px-3 sm:py-2">
                          <a
                            href={c.bookingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`${c.name} 공식 예약 페이지로 이동`}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-900 hover:text-teal-700 hover:underline sm:hidden"
                          >
                            <span>{mobileCourtLabel}</span>
                            {c.indoor && facility.hasIndoorFilter && (
                              <span className="rounded bg-sky-100 px-1 py-0.2 text-[9px] font-bold text-sky-800">
                                실내
                              </span>
                            )}
                          </a>
                          <div className="hidden items-center justify-between gap-2 sm:flex">
                            <span className="inline-flex items-center gap-1 font-bold text-slate-900">
                              {c.shortName}
                              {c.indoor && facility.hasIndoorFilter && (
                                <span className="rounded bg-sky-100 px-1 py-0.2 text-[10px] font-bold text-sky-800">
                                  실내
                                </span>
                              )}
                            </span>
                            <a
                              href={c.bookingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-bold text-teal-700 hover:underline"
                            >
                              예약 ↗
                            </a>
                          </div>
                        </td>
                        {isMunsu
                          ? buildMunsuTimelineCells(
                              c.hourlySlots,
                              munsuVisibleHours
                            ).map((cell) => {
                              if (cell.kind === "empty") {
                                return (
                                  <td
                                    key={`empty-${cell.hour}`}
                                    className="border-l border-slate-100 px-0.5 py-1.5 sm:py-2"
                                  >
                                    <span className="text-[11px] text-slate-300">
                                      —
                                    </span>
                                  </td>
                                );
                              }
                              if (cell.bookable) {
                                return (
                                  <td
                                    key={`span-${cell.startHour}-${cell.endHour}`}
                                    colSpan={cell.colSpan}
                                    className="border-l border-slate-100 px-0.5 py-1.5 sm:px-1 sm:py-2"
                                  >
                                    <a
                                      href={c.bookingUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title={`${c.name} ${pad2(cell.fullSpanStartHour)}:00~${pad2(cell.fullSpanEndHour)}:00 (${cell.fullSpanHours}시간) 예약하러 가기`}
                                      className="flex min-h-[28px] w-full items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-1 text-[11px] font-extrabold whitespace-nowrap text-emerald-700 transition hover:bg-emerald-100 active:bg-emerald-200 sm:rounded-lg"
                                    >
                                      <span
                                        className={cn(
                                          cell.colSpan >= 4 &&
                                            "sticky left-[56px] sm:static"
                                        )}
                                      >
                                        {cell.colSpan >= 2
                                          ? `${cell.label} 가능`
                                          : "가능"}
                                      </span>
                                    </a>
                                  </td>
                                );
                              }
                              return (
                                <td
                                  key={`span-${cell.startHour}-${cell.endHour}`}
                                  colSpan={cell.colSpan}
                                  className="border-l border-slate-100 px-0.5 py-1.5 sm:px-1 sm:py-2"
                                >
                                  <span
                                    title={`${c.name} ${cell.label} (잔여 ${cell.fullSpanHours}시간 · 3시간 미만 예약 불가)`}
                                    className="flex min-h-[28px] w-full cursor-not-allowed items-center justify-center rounded-md border border-amber-200 bg-amber-50/90 px-1.5 py-1 text-[10px] font-bold whitespace-nowrap text-amber-800 sm:rounded-lg sm:text-[11px]"
                                  >
                                    {cell.colSpan === 1
                                      ? "1h"
                                      : `${cell.label} (2h)`}
                                  </span>
                                </td>
                              );
                            })
                          : sessions.map((s) => {
                              const avail = Boolean(c.sessions?.[s.num]);
                              return (
                                <td
                                  key={s.num}
                                  className="px-1 py-1.5 sm:px-1.5 sm:py-2"
                                >
                                  {avail ? (
                                    <a
                                      href={c.bookingUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title={`${c.name} ${s.label} 예약하러 가기`}
                                      className="inline-flex min-h-[28px] min-w-[36px] items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-1 text-[11px] font-extrabold text-emerald-700 transition hover:bg-emerald-100 active:bg-emerald-200 sm:min-w-[44px] sm:rounded-lg sm:px-2.5"
                                    >
                                      가능
                                    </a>
                                  ) : (
                                    <span className="text-[11px] text-slate-300">
                                      —
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Court Cards */}
          <div
            className={cn(
              mobileViewMode === "card" ? "space-y-2.5 md:hidden" : "hidden"
            )}
          >
            {visibleCourts.map((c) => {
              if (isMunsu) {
                const availCells = buildMunsuTimelineCells(
                  c.hourlySlots,
                  munsuVisibleHours
                ).filter(
                  (cell): cell is Extract<typeof cell, { kind: "available" }> =>
                    cell.kind === "available" &&
                    (!onlyAvailable || cell.bookable)
                );

                return (
                  <article
                    key={c.courtId}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                        {c.name}
                      </span>
                      <a
                        href={c.bookingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-bold text-teal-700 hover:underline"
                      >
                        예약 페이지 ↗
                      </a>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {availCells.length === 0 ? (
                        <span className="text-xs text-slate-400">
                          예약 가능한 시간 없음
                        </span>
                      ) : (
                        availCells.map((cell) =>
                          cell.bookable ? (
                            <a
                              key={`${cell.startHour}-${cell.endHour}`}
                              href={c.bookingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                            >
                              {cell.label} 가능 · {cell.colSpan}시간
                            </a>
                          ) : (
                            <span
                              key={`${cell.startHour}-${cell.endHour}`}
                              className="cursor-not-allowed rounded-lg border border-amber-200 bg-amber-50/90 px-2.5 py-1 text-xs font-bold text-amber-800"
                            >
                              {cell.label} · {cell.colSpan}시간 잔여(예약불가)
                            </span>
                          )
                        )
                      )}
                    </div>
                  </article>
                );
              }

              const matched = sessions.filter((s) =>
                Boolean(c.sessions?.[s.num])
              );
              const slotsToRender = onlyAvailable ? matched : sessions;

              return (
                <article
                  key={c.courtId}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      {c.name}
                      {c.indoor && facility.hasIndoorFilter && (
                        <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                          실내
                        </span>
                      )}
                    </span>
                    <a
                      href={c.bookingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-teal-700 hover:underline"
                    >
                      예약 페이지 ↗
                    </a>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {slotsToRender.map((s) => {
                      const avail = Boolean(c.sessions?.[s.num]);
                      return avail ? (
                        <a
                          key={s.num}
                          href={c.bookingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          {s.shortLabel}
                        </a>
                      ) : (
                        <span
                          key={s.num}
                          className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-400"
                        >
                          {s.shortLabel}
                        </span>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

interface HorizontalScrollStripProps {
  children: ReactNode;
  className?: string;
  scrollerClassName?: string;
  role?: string;
  ariaLabel?: string;
  prevLabel: string;
  nextLabel: string;
  depsKey?: string | number;
}

function HorizontalScrollStrip({
  children,
  className,
  scrollerClassName,
  role,
  ariaLabel,
  prevLabel,
  nextLabel,
  depsKey,
}: HorizontalScrollStripProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScrollLeft - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    const rafId = requestAnimationFrame(updateScrollState);
    const el = scrollerRef.current;
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(updateScrollState)
        : null;
    if (el && observer) {
      observer.observe(el);
    }
    window.addEventListener("resize", updateScrollState);
    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("resize", updateScrollState);
    };
  }, [updateScrollState, depsKey]);

  const scrollByStep = useCallback((direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(160, Math.round(el.clientWidth * 0.7)) * direction;
    el.scrollBy({ left: step, behavior: "smooth" });
  }, []);

  return (
    <div className={cn("relative min-w-0", className)}>
      <div
        ref={scrollerRef}
        role={role}
        aria-label={ariaLabel}
        onScroll={updateScrollState}
        className={cn(
          "flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          scrollerClassName
        )}
      >
        {children}
      </div>

      {canScrollLeft && (
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center bg-gradient-to-r from-white via-white/90 to-transparent pr-4 pl-0.5">
          <button
            type="button"
            aria-label={prevLabel}
            onClick={() => scrollByStep(-1)}
            className="pointer-events-auto inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow-xs transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800 active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
      )}

      {canScrollRight && (
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 flex items-center bg-gradient-to-l from-white via-white/90 to-transparent pl-4 pr-0.5">
          <button
            type="button"
            aria-label={nextLabel}
            onClick={() => scrollByStep(1)}
            className="pointer-events-auto inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow-xs transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800 active:scale-95"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
