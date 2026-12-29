"use client";

import { BellRing, Pencil, Plus, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { PushOptInBanner } from "@/components/notifications/push-opt-in-banner";
import { useAuth } from "@/components/providers/auth-provider";
import {
  COURT_ALERT_LOOKAHEAD_OPTIONS,
  COURT_ALERT_PERIOD_OPTIONS,
  KOREAN_COURT_WEEKDAYS,
  MAX_COURT_ALERT_RULES,
  formatCourtAlertSummary,
  validateCourtAlertInput,
} from "@/lib/courts/alerts";
import { addDays, getKstTodayStr, parseYmdParts } from "@/lib/courts/facilities";
import type { FacilityConfig } from "@/lib/courts/types";
import {
  createCourtAlertSubscriptionLive,
  deleteCourtAlertSubscriptionLive,
  fetchMyCourtAlertSubscriptionsLive,
  updateCourtAlertSubscriptionLive,
} from "@/lib/supabase/notification-repository";
import { cn, getErrorMessage } from "@/lib/utils";
import type { CourtAlertPeriod, CourtAlertSubscription } from "@/types/domain";

interface CourtAlertManagerModalProps {
  open: boolean;
  onClose: () => void;
  facilities: FacilityConfig[];
  onCountChange?: (activeCount: number) => void;
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [0, 6];
const ALL_PERIODS: CourtAlertPeriod[] = ["morning", "afternoon", "evening"];

export function CourtAlertManagerModal({
  open,
  onClose,
  facilities,
  onCountChange,
}: CourtAlertManagerModalProps) {
  const { user } = useAuth();

  const [rules, setRules] = useState<CourtAlertSubscription[]>([]);
  const [loading, setLoading] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [label, setLabel] = useState("");
  const [facilityIds, setFacilityIds] = useState<string[]>([]);
  const [indoorOnly, setIndoorOnly] = useState(false);
  const [dateMode, setDateMode] = useState<"weekday" | "specific">("weekday");
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(WEEKEND);
  const [lookaheadDays, setLookaheadDays] = useState<number>(7);
  const [targetDates, setTargetDates] = useState<string[]>([]);
  const [periods, setPeriods] = useState<CourtAlertPeriod[]>(ALL_PERIODS);

  const next14Dates = useMemo(() => {
    const today = getKstTodayStr();
    return Array.from({ length: 14 }, (_, idx) => {
      const dateStr = addDays(today, idx);
      const parts = parseYmdParts(dateStr);
      const wd = parts ? KOREAN_COURT_WEEKDAYS[parts.dayOfWeek].label : "";
      return {
        dateStr,
        label: parts ? `${parts.month}/${parts.day}(${wd})` : dateStr,
      };
    });
  }, []);

  const resetForm = useCallback(() => {
    setEditingId(null);
    setLabel("");
    setFacilityIds([]);
    setIndoorOnly(false);
    setDateMode("weekday");
    setDaysOfWeek(WEEKEND);
    setLookaheadDays(7);
    setTargetDates([]);
    setPeriods(ALL_PERIODS);
    setErrorMsg(null);
  }, []);

  const loadRules = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchMyCourtAlertSubscriptionsLive();
      setRules(res.items);
      setSchemaMissing(res.schemaMissing);
      onCountChange?.(res.items.filter((r) => r.isActive).length);
    } catch (err) {
      setErrorMsg(
        getErrorMessage(err, "코트 빈자리 알림 목록을 불러오지 못했습니다.")
      );
    } finally {
      setLoading(false);
    }
  }, [onCountChange, user?.id]);

  useEffect(() => {
    if (!open) return;
    void loadRules();
  }, [loadRules, open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, open]);

  if (!open) return null;

  function startEdit(rule: CourtAlertSubscription) {
    setEditingId(rule.id);
    setLabel(rule.label);
    setFacilityIds(rule.facilityIds);
    setIndoorOnly(rule.indoorOnly);
    setDateMode(rule.targetDates.length > 0 ? "specific" : "weekday");
    setDaysOfWeek(rule.daysOfWeek.length > 0 ? rule.daysOfWeek : ALL_DAYS);
    setLookaheadDays(rule.lookaheadDays || 7);
    setTargetDates(rule.targetDates);
    setPeriods(rule.periods.length > 0 ? rule.periods : ALL_PERIODS);
    setErrorMsg(null);
    setShowForm(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user?.id) return;
    const input = {
      label: label.trim(),
      isActive: true,
      facilityIds,
      indoorOnly,
      targetDates: dateMode === "specific" ? targetDates : [],
      daysOfWeek: dateMode === "weekday" ? daysOfWeek : [],
      lookaheadDays,
      periods,
    };
    const check = validateCourtAlertInput(input);
    if (!check.ok) {
      setErrorMsg(check.error);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      if (editingId != null) {
        const updated = await updateCourtAlertSubscriptionLive(editingId, input);
        const next = rules.map((r) => (r.id === updated.id ? updated : r));
        setRules(next);
        onCountChange?.(next.filter((r) => r.isActive).length);
      } else {
        const created = await createCourtAlertSubscriptionLive(user.id, input);
        const next = [created, ...rules];
        setRules(next);
        onCountChange?.(next.filter((r) => r.isActive).length);
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "알림 조건 저장에 실패했습니다."));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(rule: CourtAlertSubscription) {
    setBusyId(rule.id);
    setErrorMsg(null);
    try {
      const updated = await updateCourtAlertSubscriptionLive(rule.id, {
        isActive: !rule.isActive,
      });
      const next = rules.map((r) => (r.id === updated.id ? updated : r));
      setRules(next);
      onCountChange?.(next.filter((r) => r.isActive).length);
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "알림 상태 변경에 실패했습니다."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: number) {
    setBusyId(id);
    setErrorMsg(null);
    try {
      await deleteCourtAlertSubscriptionLive(id);
      const next = rules.filter((r) => r.id !== id);
      setRules(next);
      onCountChange?.(next.filter((r) => r.isActive).length);
      if (editingId === id) {
        resetForm();
        setShowForm(false);
      }
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "알림 조건 삭제에 실패했습니다."));
    } finally {
      setBusyId(null);
    }
  }

  function toggleFacility(fid: string) {
    setFacilityIds((prev) =>
      prev.includes(fid) ? prev.filter((id) => id !== fid) : [...prev, fid]
    );
  }

  function toggleDay(day: number) {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  }

  function togglePeriod(period: CourtAlertPeriod) {
    setPeriods((prev) =>
      prev.includes(period)
        ? prev.filter((p) => p !== period)
        : [...prev, period]
    );
  }

  function toggleDate(dateStr: string) {
    setTargetDates((prev) =>
      prev.includes(dateStr)
        ? prev.filter((d) => d !== dateStr)
        : [...prev, dateStr].sort()
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="코트 빈자리 알림 설정"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-teal-700" />
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                코트 빈자리(취소표) 알림
              </h2>
              <p className="text-[11px] text-slate-500">
                5분마다 확인해 취소표 발생 시 푸시 알림 발송 (최대{" "}
                {MAX_COURT_ALERT_RULES}개)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          <PushOptInBanner />

          {schemaMissing && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
              DB 마이그레이션(<code>202612300002_court_availability_alerts.sql</code>
              )이 아직 적용되지 않았습니다.
            </div>
          )}

          {errorMsg && (
            <p
              role="alert"
              className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700"
            >
              {errorMsg}
            </p>
          )}

          {/* Rules list */}
          {!showForm && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-bold text-slate-800">
                  등록된 알림 조건 ({rules.length}/{MAX_COURT_ALERT_RULES})
                </p>
                {rules.length < MAX_COURT_ALERT_RULES && !schemaMissing && (
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setShowForm(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    조건 추가
                  </button>
                )}
              </div>

              {loading ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-[11px] text-slate-500">
                  불러오는 중...
                </div>
              ) : rules.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center text-[11px] text-slate-600">
                  등록된 알림 조건이 없습니다.
                  <br />
                  원하는 코트·요일·시간대를 등록하면 취소표 발생 시 바로 알려드립니다.
                </div>
              ) : (
                <div className="space-y-2">
                  {rules.map((rule) => (
                    <div
                      key={rule.id}
                      className={cn(
                        "rounded-xl border p-3 transition",
                        rule.isActive
                          ? "border-teal-200 bg-teal-50/40"
                          : "border-slate-200 bg-slate-50 opacity-75"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-slate-900">
                            {rule.label || "코트 빈자리 알림"}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-600">
                            {formatCourtAlertSummary(rule)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === rule.id}
                          onClick={() => void handleToggleActive(rule)}
                          className={cn(
                            "shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold transition",
                            rule.isActive
                              ? "bg-teal-700 text-white"
                              : "bg-slate-200 text-slate-600"
                          )}
                        >
                          {rule.isActive ? "켜짐" : "꺼짐"}
                        </button>
                      </div>
                      <div className="mt-2 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === rule.id}
                          onClick={() => startEdit(rule)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Pencil className="h-3 w-3" />
                          수정
                        </button>
                        <button
                          type="button"
                          disabled={busyId === rule.id}
                          onClick={() => void handleDelete(rule.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          삭제
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Create/Edit form */}
          {showForm && (
            <form onSubmit={handleSubmit} className="space-y-3 rounded-2xl border border-teal-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-slate-900">
                  {editingId != null ? "알림 조건 수정" : "새 빈자리 알림 조건"}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setShowForm(false);
                  }}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                >
                  취소
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  조건 이름 (선택)
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="예: 주말 야음 실내"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  테니스장 선택 (미선택 시 전체)
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFacilityIds([])}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-[11px] font-semibold",
                      facilityIds.length === 0
                        ? "border-teal-600 bg-teal-700 text-white"
                        : "border-slate-200 bg-white text-slate-700"
                    )}
                  >
                    전체
                  </button>
                  {facilities.map((f) => {
                    const active = facilityIds.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => toggleFacility(f.id)}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-[11px] font-semibold",
                          active
                            ? "border-teal-600 bg-teal-700 text-white"
                            : "border-slate-200 bg-white text-slate-700"
                        )}
                      >
                        {f.shortName}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={indoorOnly}
                  onChange={(e) => setIndoorOnly(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
                />
                실내 코트 빈자리만 알림 받기
              </label>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  감시 날짜 방식
                </label>
                <div className="mt-1 grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1">
                  <button
                    type="button"
                    onClick={() => setDateMode("weekday")}
                    className={cn(
                      "rounded-lg py-1.5 text-[11px] font-bold",
                      dateMode === "weekday"
                        ? "bg-white text-teal-800 shadow-xs"
                        : "text-slate-600"
                    )}
                  >
                    요일 반복
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateMode("specific")}
                    className={cn(
                      "rounded-lg py-1.5 text-[11px] font-bold",
                      dateMode === "specific"
                        ? "bg-white text-teal-800 shadow-xs"
                        : "text-slate-600"
                    )}
                  >
                    특정 날짜
                  </button>
                </div>
              </div>

              {dateMode === "weekday" ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1">
                    {KOREAN_COURT_WEEKDAYS.map((d) => {
                      const active = daysOfWeek.includes(d.value);
                      return (
                        <button
                          key={d.value}
                          type="button"
                          onClick={() => toggleDay(d.value)}
                          className={cn(
                            "h-8 w-8 rounded-lg border text-[11px] font-bold",
                            active
                              ? "border-teal-600 bg-teal-700 text-white"
                              : "border-slate-200 bg-white text-slate-600"
                          )}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setDaysOfWeek(WEEKEND)}
                      className="rounded-lg border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      주말
                    </button>
                    <button
                      type="button"
                      onClick={() => setDaysOfWeek(WEEKDAYS)}
                      className="rounded-lg border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      평일
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-600">
                      오늘부터 감시 기간:
                    </span>
                    {COURT_ALERT_LOOKAHEAD_OPTIONS.map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() => setLookaheadDays(days)}
                        className={cn(
                          "rounded-lg border px-2 py-1 text-[10px] font-bold",
                          lookaheadDays === days
                            ? "border-teal-600 bg-teal-700 text-white"
                            : "border-slate-200 bg-white text-slate-700"
                        )}
                      >
                        {days}일
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {next14Dates.map((d) => {
                    const active = targetDates.includes(d.dateStr);
                    return (
                      <button
                        key={d.dateStr}
                        type="button"
                        onClick={() => toggleDate(d.dateStr)}
                        className={cn(
                          "rounded-lg border px-2 py-1 text-[10px] font-semibold",
                          active
                            ? "border-teal-600 bg-teal-700 text-white"
                            : "border-slate-200 bg-white text-slate-700"
                        )}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  시간대
                </label>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {COURT_ALERT_PERIOD_OPTIONS.map((p) => {
                    const active = periods.includes(p.key);
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => togglePeriod(p.key)}
                        className={cn(
                          "rounded-lg border py-1.5 text-[11px] font-bold",
                          active
                            ? "border-teal-600 bg-teal-700 text-white"
                            : "border-slate-200 bg-white text-slate-600"
                        )}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-teal-700 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {saving
                  ? "저장 중..."
                  : editingId != null
                    ? "수정 완료"
                    : "알림 조건 등록"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
