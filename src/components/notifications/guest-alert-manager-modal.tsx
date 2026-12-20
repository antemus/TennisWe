"use client";

import {
  BellRing,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { CourtLocationPickerModal } from "@/components/map/court-location-picker-modal";
import { PushOptInBanner } from "@/components/notifications/push-opt-in-banner";
import { useAuth } from "@/components/providers/auth-provider";
import {
  GUEST_ALERT_RADIUS_OPTIONS,
  GUEST_ALERT_TIME_SLOTS,
  KOREAN_WEEKDAYS,
  MAX_GUEST_ALERT_RULES,
  formatGuestAlertLocationLabel,
  formatGuestAlertSummary,
  matchesGuestAlertRule,
  validateGuestAlertInput,
} from "@/lib/notifications/guest-alerts";
import {
  createGuestAlertSubscriptionLive,
  deleteGuestAlertSubscriptionLive,
  fetchMyGuestAlertSubscriptionsLive,
  updateGuestAlertSubscriptionLive,
} from "@/lib/supabase/notification-repository";
import {
  KOREA_REGIONS,
  cn,
  formatNtrp,
  getErrorMessage,
} from "@/lib/utils";
import type {
  GuestAlertSubscription,
  GuestAlertTimeSlot,
  GuestRecruitSessionItem,
} from "@/types/domain";

interface GuestAlertManagerModalProps {
  open: boolean;
  onClose: () => void;
  initialRegion?: string;
  openGuestSessions: GuestRecruitSessionItem[];
  onCountChange?: (activeCount: number) => void;
}

type LocationMode = "radius" | "area";

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [0, 6];
const ALL_SLOTS: GuestAlertTimeSlot[] = ["am", "pm", "eve"];

export function GuestAlertManagerModal({
  open,
  onClose,
  initialRegion = "",
  openGuestSessions,
  onCountChange,
}: GuestAlertManagerModalProps) {
  const { user, userProfile } = useAuth();

  const [rules, setRules] = useState<GuestAlertSubscription[]>([]);
  const [loading, setLoading] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [locationMode, setLocationMode] = useState<LocationMode>("radius");
  const [label, setLabel] = useState("");
  const [region, setRegion] = useState("");
  const [courtKeyword, setCourtKeyword] = useState("");
  const [centerName, setCenterName] = useState("");
  const [centerAddress, setCenterAddress] = useState("");
  const [centerLat, setCenterLat] = useState<number | null>(null);
  const [centerLng, setCenterLng] = useState<number | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(ALL_DAYS);
  const [timeSlots, setTimeSlots] = useState<GuestAlertTimeSlot[]>(ALL_SLOTS);
  const [matchMyNtrp, setMatchMyNtrp] = useState(true);

  const [mapPickerOpen, setMapPickerOpen] = useState(false);

  const resetForm = useCallback(
    (prefillRegion = "") => {
      setEditingId(null);
      setLocationMode(prefillRegion ? "area" : "radius");
      setLabel("");
      setRegion(prefillRegion);
      setCourtKeyword("");
      setCenterName("");
      setCenterAddress("");
      setCenterLat(null);
      setCenterLng(null);
      setRadiusKm(5);
      setDaysOfWeek(ALL_DAYS);
      setTimeSlots(ALL_SLOTS);
      setMatchMyNtrp(userProfile.ntrp != null);
      setErrorMsg(null);
    },
    [userProfile.ntrp]
  );

  const loadRules = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchMyGuestAlertSubscriptionsLive();
      setRules(res.items);
      setSchemaMissing(res.schemaMissing);
      onCountChange?.(res.items.filter((r) => r.isActive).length);
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "맞춤 알림 목록을 불러오지 못했습니다."));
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !mapPickerOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mapPickerOpen, onClose, open]);

  const previewMatchCount = useMemo(() => {
    if (!showForm) return 0;
    const effectiveRule = {
      region: region.trim(),
      courtKeyword: courtKeyword.trim(),
      centerLat: locationMode === "radius" ? centerLat : null,
      centerLng: locationMode === "radius" ? centerLng : null,
      radiusKm,
      daysOfWeek,
      timeSlots,
      matchMyNtrp,
    };
    return openGuestSessions.filter(
      (s) => matchesGuestAlertRule(effectiveRule, s, userProfile.ntrp).matched
    ).length;
  }, [
    centerLat,
    centerLng,
    courtKeyword,
    daysOfWeek,
    locationMode,
    matchMyNtrp,
    openGuestSessions,
    radiusKm,
    region,
    showForm,
    timeSlots,
    userProfile.ntrp,
  ]);

  if (!open) return null;

  function openNewForm() {
    const cleanRegion =
      initialRegion && initialRegion !== "all"
        ? initialRegion
        : userProfile.region || "";
    resetForm(cleanRegion);
    setShowForm(true);
  }

  function openEditForm(rule: GuestAlertSubscription) {
    setEditingId(rule.id);
    setLocationMode(
      rule.centerLat != null && rule.centerLng != null ? "radius" : "area"
    );
    setLabel(rule.label);
    setRegion(rule.region);
    setCourtKeyword(rule.courtKeyword);
    setCenterName(rule.centerName);
    setCenterAddress(rule.centerAddress);
    setCenterLat(rule.centerLat);
    setCenterLng(rule.centerLng);
    setRadiusKm(rule.radiusKm);
    setDaysOfWeek(rule.daysOfWeek.length > 0 ? rule.daysOfWeek : ALL_DAYS);
    setTimeSlots(rule.timeSlots.length > 0 ? rule.timeSlots : ALL_SLOTS);
    setMatchMyNtrp(rule.matchMyNtrp);
    setErrorMsg(null);
    setShowForm(true);
  }

  function toggleDay(day: number) {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  }

  function toggleSlot(slot: GuestAlertTimeSlot) {
    setTimeSlots((prev) =>
      prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
    );
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!user?.id) return;

    const payload = {
      label: label.trim(),
      region: region.trim(),
      courtKeyword: courtKeyword.trim(),
      centerName: locationMode === "radius" ? centerName.trim() : "",
      centerAddress: locationMode === "radius" ? centerAddress.trim() : "",
      centerLat: locationMode === "radius" ? centerLat : null,
      centerLng: locationMode === "radius" ? centerLng : null,
      radiusKm,
      daysOfWeek,
      timeSlots,
      matchMyNtrp,
    };

    const validationError = validateGuestAlertInput(payload);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      let nextRules: GuestAlertSubscription[];
      if (editingId != null) {
        const updated = await updateGuestAlertSubscriptionLive(editingId, payload);
        nextRules = rules.map((r) => (r.id === editingId ? updated : r));
      } else {
        const created = await createGuestAlertSubscriptionLive(user.id, payload);
        nextRules = [created, ...rules];
      }
      setRules(nextRules);
      onCountChange?.(nextRules.filter((r) => r.isActive).length);
      setShowForm(false);
      resetForm();
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "맞춤 알림 저장에 실패했습니다."));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(rule: GuestAlertSubscription) {
    setBusyId(rule.id);
    setErrorMsg(null);
    try {
      const updated = await updateGuestAlertSubscriptionLive(rule.id, {
        isActive: !rule.isActive,
      });
      const nextRules = rules.map((r) => (r.id === rule.id ? updated : r));
      setRules(nextRules);
      onCountChange?.(nextRules.filter((r) => r.isActive).length);
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "알림 상태 변경에 실패했습니다."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(ruleId: number) {
    setBusyId(ruleId);
    setErrorMsg(null);
    try {
      await deleteGuestAlertSubscriptionLive(ruleId);
      const nextRules = rules.filter((r) => r.id !== ruleId);
      setRules(nextRules);
      onCountChange?.(nextRules.filter((r) => r.isActive).length);
    } catch (err) {
      setErrorMsg(getErrorMessage(err, "알림 조건 삭제에 실패했습니다."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/45 sm:items-center"
        role="dialog"
        aria-modal="true"
        aria-label="맞춤 게스트 모집 알림 설정"
        onClick={onClose}
      >
        <div
          className="flex max-h-[88dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-amber-600" />
              <h2 className="text-sm font-extrabold text-slate-900">
                맞춤 게스트 모집 알림
              </h2>
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                {rules.length}/{MAX_GUEST_ALERT_RULES}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="맞춤 알림 창 닫기"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-xs">
            <PushOptInBanner context="default" />

            {schemaMissing ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                <p className="font-bold">맞춤 게스트 알림 마이그레이션이 필요합니다</p>
                <p className="mt-1 text-[11px] leading-relaxed text-amber-900">
                  Supabase SQL Editor에서{" "}
                  <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[10px]">
                    202612200002_guest_recruit_alerts.sql
                  </code>
                  을 실행해 주세요.
                </p>
              </div>
            ) : showForm ? (
              <form
                onSubmit={handleSave}
                className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/40 p-3"
              >
                <div className="flex items-center justify-between">
                  <p className="font-extrabold text-slate-900">
                    {editingId != null ? "알림 조건 수정" : "새 맞춤 알림 추가"}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false);
                      resetForm();
                    }}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                  >
                    목록으로
                  </button>
                </div>

                {/* Location Mode Switch */}
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setLocationMode("radius")}
                    className={cn(
                      "rounded-lg py-1.5 transition",
                      locationMode === "radius"
                        ? "bg-white text-teal-900 shadow-2xs"
                        : "text-slate-600"
                    )}
                  >
                    지도 반경 (km)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocationMode("area")}
                    className={cn(
                      "rounded-lg py-1.5 transition",
                      locationMode === "area"
                        ? "bg-white text-teal-900 shadow-2xs"
                        : "text-slate-600"
                    )}
                  >
                    지역 · 테니스장
                  </button>
                </div>

                {locationMode === "radius" ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setMapPickerOpen(true)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition hover:border-teal-500"
                    >
                      <div className="min-w-0 flex-1">
                        {centerLat != null && centerLng != null ? (
                          <>
                            <p className="truncate font-bold text-slate-900">
                              {centerName || "선택한 기준 위치"}
                            </p>
                            {centerAddress && (
                              <p className="truncate text-[10px] text-slate-500">
                                {centerAddress}
                              </p>
                            )}
                          </>
                        ) : (
                          <p className="font-semibold text-teal-800">
                            지도에서 기준 위치(테니스장/역) 선택하기
                          </p>
                        )}
                      </div>
                      <MapPin className="h-4 w-4 shrink-0 text-teal-700" />
                    </button>

                    <div>
                      <p className="mb-1 text-[11px] font-bold text-slate-600">
                        검색 반경
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {GUEST_ALERT_RADIUS_OPTIONS.map((km) => (
                          <button
                            key={km}
                            type="button"
                            onClick={() => setRadiusKm(km)}
                            className={cn(
                              "rounded-lg px-2.5 py-1 text-[11px] font-bold ring-1 transition",
                              radiusKm === km
                                ? "bg-teal-800 text-white ring-teal-800"
                                : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"
                            )}
                          >
                            {km}km
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        좌표 없는 모임 대비 보조 지역 (선택)
                      </label>
                      <select
                        value={region}
                        onChange={(e) => setRegion(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                      >
                        <option value="">선택 안 함</option>
                        {KOREA_REGIONS.map((reg) => (
                          <option key={reg} value={reg}>
                            {reg}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">
                        지역
                      </label>
                      <select
                        value={region}
                        onChange={(e) => setRegion(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                      >
                        <option value="">전체 지역</option>
                        {KOREA_REGIONS.map((reg) => (
                          <option key={reg} value={reg}>
                            {reg}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">
                        테니스장 키워드 (선택)
                      </label>
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          value={courtKeyword}
                          onChange={(e) => setCourtKeyword(e.target.value)}
                          placeholder="예: 올림픽, 양재, 보라매"
                          className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Days of week */}
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-600">
                      요일
                    </span>
                    <div className="flex gap-1 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setDaysOfWeek(ALL_DAYS)}
                        className="rounded bg-white px-1.5 py-0.5 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                      >
                        전체
                      </button>
                      <button
                        type="button"
                        onClick={() => setDaysOfWeek(WEEKDAYS)}
                        className="rounded bg-white px-1.5 py-0.5 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                      >
                        평일
                      </button>
                      <button
                        type="button"
                        onClick={() => setDaysOfWeek(WEEKEND)}
                        className="rounded bg-white px-1.5 py-0.5 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                      >
                        주말
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {KOREAN_WEEKDAYS.map((dayLabel, idx) => {
                      const active = daysOfWeek.includes(idx);
                      return (
                        <button
                          key={dayLabel}
                          type="button"
                          onClick={() => toggleDay(idx)}
                          className={cn(
                            "rounded-lg py-1.5 text-[11px] font-bold ring-1 transition",
                            active
                              ? "bg-teal-800 text-white ring-teal-800"
                              : "bg-white text-slate-600 ring-slate-200"
                          )}
                        >
                          {dayLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Time slots */}
                <div>
                  <span className="mb-1 block text-[11px] font-bold text-slate-600">
                    시간대
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {GUEST_ALERT_TIME_SLOTS.map((slot) => {
                      const active = timeSlots.includes(slot.key);
                      return (
                        <button
                          key={slot.key}
                          type="button"
                          onClick={() => toggleSlot(slot.key)}
                          className={cn(
                            "rounded-xl px-2 py-2 text-center ring-1 transition",
                            active
                              ? "bg-teal-800 text-white ring-teal-800"
                              : "bg-white text-slate-700 ring-slate-200"
                          )}
                        >
                          <p className="text-[11px] font-bold">{slot.label}</p>
                          <p
                            className={cn(
                              "text-[9px]",
                              active ? "text-teal-100" : "text-slate-400"
                            )}
                          >
                            {slot.rangeLabel}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* NTRP filter */}
                <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <div>
                    <p className="text-[11px] font-bold text-slate-900">
                      내 NTRP에 맞는 모임만 받기
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {userProfile.ntrp != null
                        ? `내 프로필 NTRP ${formatNtrp(userProfile.ntrp)} 기준`
                        : "프로필에 NTRP를 입력하면 자동 필터링됩니다."}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={matchMyNtrp}
                    onChange={(e) => setMatchMyNtrp(e.target.checked)}
                    className="h-4 w-4 accent-teal-800"
                  />
                </label>

                <div className="rounded-xl bg-white/80 px-3 py-2 text-[11px] font-semibold text-teal-900 ring-1 ring-teal-200/70">
                  현재 모집 중인 모임 중{" "}
                  <strong className="text-amber-700">{previewMatchCount}건</strong>이
                  이 조건과 일치해요.
                </div>

                {errorMsg && (
                  <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700">
                    {errorMsg}
                  </p>
                )}

                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 rounded-xl bg-amber-600 py-2.5 text-xs font-bold text-white transition hover:bg-amber-700 disabled:opacity-50"
                  >
                    {saving
                      ? "저장 중..."
                      : editingId != null
                        ? "조건 수정 저장"
                        : "맞춤 알림 저장"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false);
                      resetForm();
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-600"
                  >
                    취소
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  원하는 위치(반경)·지역·시간대를 등록해 두면 조건에 맞는 새 게스트
                  모집이 열릴 때(또는 나중에 게스트 모집을 켤 때) 바로 알려드려요.
                </p>

                {errorMsg && (
                  <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700">
                    {errorMsg}
                  </p>
                )}

                {loading ? (
                  <p className="py-8 text-center text-slate-500">불러오는 중...</p>
                ) : rules.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50/40 px-4 py-7 text-center">
                    <BellRing className="mx-auto h-6 w-6 text-amber-500" />
                    <p className="mt-2 font-bold text-slate-800">
                      등록된 맞춤 알림이 없습니다
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      예: 잠실역 반경 5km · 평일 저녁 · 내 NTRP
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {rules.map((rule) => {
                      const matchedCount = openGuestSessions.filter(
                        (s) => matchesGuestAlertRule(rule, s, userProfile.ntrp).matched
                      ).length;
                      const isBusy = busyId === rule.id;
                      return (
                        <li
                          key={rule.id}
                          className={cn(
                            "rounded-xl border p-3 transition",
                            rule.isActive
                              ? "border-amber-200 bg-amber-50/35"
                              : "border-slate-200 bg-slate-50 opacity-75"
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-bold text-slate-900">
                                {rule.label || formatGuestAlertLocationLabel(rule)}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-600">
                                {formatGuestAlertSummary(rule)}
                              </p>
                              <p className="mt-1 text-[10px] font-semibold text-teal-800">
                                현재 모집 중 {matchedCount}건 일치
                              </p>
                            </div>
                            <input
                              type="checkbox"
                              aria-label="맞춤 알림 활성화"
                              checked={rule.isActive}
                              disabled={isBusy}
                              onChange={() => void handleToggleActive(rule)}
                              className="mt-0.5 h-4 w-4 shrink-0 accent-teal-800"
                            />
                          </div>
                          <div className="mt-2 flex items-center justify-end gap-1.5 border-t border-slate-200/70 pt-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditForm(rule)}
                              className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                            >
                              <Pencil className="h-3 w-3" />
                              수정
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(rule.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              삭제
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {rules.length < MAX_GUEST_ALERT_RULES && (
                  <button
                    type="button"
                    onClick={openNewForm}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2.5 text-xs font-bold text-white transition hover:bg-amber-700"
                  >
                    <Plus className="h-4 w-4" />
                    맞춤 알림 조건 추가 ({rules.length}/{MAX_GUEST_ALERT_RULES})
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <CourtLocationPickerModal
        open={mapPickerOpen}
        initialQuery={centerName}
        initialLocation={
          centerLat != null && centerLng != null
            ? {
                location: centerName,
                locationAddress: centerAddress,
                locationLat: centerLat,
                locationLng: centerLng,
                locationMapUrl: "",
              }
            : undefined
        }
        clubRegion={region || userProfile.region || ""}
        onSelect={(selected) => {
          setCenterName(selected.location || selected.locationAddress || "선택 위치");
          setCenterAddress(selected.locationAddress || "");
          setCenterLat(selected.locationLat ?? null);
          setCenterLng(selected.locationLng ?? null);
          setMapPickerOpen(false);
        }}
        onClose={() => setMapPickerOpen(false)}
      />
    </>
  );
}
