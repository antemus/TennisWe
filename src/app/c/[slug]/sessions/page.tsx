"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  CalendarDays,
  ChevronDown,
  MapPin,
  Plus,
  RotateCcw,
  Sparkles,
  User,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/components/providers/auth-provider";

const CourtLocationPickerModal = dynamic(
  () =>
    import("@/components/map/court-location-picker-modal").then(
      (mod) => mod.CourtLocationPickerModal
    ),
  { ssr: false }
);
import { useDemo } from "@/components/providers/demo-provider";
import { SettlementFeeFields } from "@/components/settlement/settlement-fee-fields";
import { KakaoShareButton } from "@/components/ui/kakao-share-button";
import { LoadMoreFooter } from "@/components/ui/load-more-footer";
import { NumericInput, NumericStringInput } from "@/components/ui/numeric-input";
import { SessionWeatherBadge } from "@/components/weather/session-weather-badge";
import { formatSessionNotice } from "@/lib/kakao-template";
import {
  getNextVisibleCount,
  sliceVisibleItems,
} from "@/lib/list-pagination";
import {
  extractRecentClubLocations,
  type SelectedCourtLocation,
} from "@/lib/map-utils";
import { validateKakaoPayLink } from "@/lib/kakaopay";
import {
  MAX_RECURRING_SESSION_COUNT,
  buildRecurringSessionInputs,
  computeCopiedSessionDateStr,
  formatShortYmdWithWeekday,
  generateRecurringDates,
  rewriteSessionTitleDate,
} from "@/lib/session-recurrence";
import {
  canViewRealName,
  canViewSessionPrivateData,
  getGuestParticipationInfo,
  isClubMemberRole,
  resolveSessionCreatorDisplay,
} from "@/lib/privacy";
import { parseSessionTitle, type ParsedSessionTitle, insertWeekdayIntoSessionTitle } from "@/lib/session-title-parser";
import {
  matchesSessionPeriodFilter,
  matchesSessionStatusFilter,
  sortClubSessions,
  type SessionPeriodFilter,
  type SessionStatusFilter,
} from "@/lib/session-engine";
import {
  getSessionSettlementStatusBadge,
  getSettlementAmountSummary,
  matchesSessionSettlementFilter,
  type SessionSettlementFilterKey,
  type SettlementSplitMode,
} from "@/lib/settlement";
import {
  cn,
  formatClubBankInfo,
  formatKRW,
  formatNtrp,
  formatSessionDate,
  formatSessionFeeSummary,
  formatSessionTypeLabel,
  formatTimeRange,
  getErrorMessage,
  getKstTomorrowDateString,
  resolveDefaultSessionBankInfo,
  sumSettlementConfigTotal,
} from "@/lib/utils";
import type { SessionFeeType, SessionType, SettlementItem } from "@/types/domain";

type TypeFilterKey = "all" | SessionType;

function getDefaultPeriodForStatus(
  status: SessionStatusFilter
): SessionPeriodFilter {
  return status === "upcoming" ? "all" : "this_month";
}

function addHoursToTimeStr(hhmm: string, hours = 2): string {
  const [hStr, mStr] = hhmm.split(":");
  const total = Math.min(23 * 60 + 59, Number(hStr) * 60 + Number(mStr) + hours * 60);
  const hh = String(Math.floor(total / 60)).padStart(2, "0");
  const mm = String(total % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export default function ClubSessionsPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = params.slug;
  const { user, userProfile, updateUserProfile } = useAuth();
  const {
    getClubMode,
    getEffectiveRole,
    resolveSnapshot,
    createSession,
    createSessionsBatch,
  } = useDemo();
  const role = getEffectiveRole(slug);
  const mode = getClubMode(slug);
  const canCreateSession = role === "admin" || role === "member";

  const [statusFilter, setStatusFilter] = useState<SessionStatusFilter>("upcoming");
  const [typeFilter, setTypeFilter] = useState<TypeFilterKey>("all");
  const [periodFilter, setPeriodFilter] = useState<SessionPeriodFilter>("all");
  const [settlementFilter, setSettlementFilter] =
    useState<SessionSettlementFilterKey>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [visibleSessionCount, setVisibleSessionCount] = useState(10);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!canCreateSession) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("create") === "1") {
      setShowCreateForm(true);
    }
  }, [canCreateSession]);

  const [sessionType, setSessionType] = useState<SessionType>("flash");
  const [title, setTitle] = useState("");
  const [dateStr, setDateStr] = useState(() => getKstTomorrowDateString());
  const [startTime, setStartTime] = useState("19:30");
  const [endTime, setEndTime] = useState("22:00");
  const [location, setLocation] = useState("");
  const [locationAddress, setLocationAddress] = useState("");
  const [locationLat, setLocationLat] = useState<number | null>(null);
  const [locationLng, setLocationLng] = useState<number | null>(null);
  const [locationMapUrl, setLocationMapUrl] = useState("");
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [manualFields, setManualFields] = useState({
    date: false,
    time: false,
    location: false,
    courtInfo: false,
    courtCount: false,
  });
  const [courtInfo, setCourtInfo] = useState("1·2번 코트");
  const [courtCount, setCourtCount] = useState(2);
  const [capacity, setCapacity] = useState(8);
  const [minNtrp, setMinNtrp] = useState("2.5");
  const [maxNtrp, setMaxNtrp] = useState("4.0");
  const [feeType, setFeeType] = useState<SessionFeeType>("split_n");
  const [memberFee, setMemberFee] = useState(0);
  const [guestFee, setGuestFee] = useState(0);
  const [courtFee, setCourtFee] = useState(0);
  const [ballFee, setBallFee] = useState(0);
  const [lightFee, setLightFee] = useState(0);
  const [extraFee, setExtraFee] = useState(0);
  const [splitMode, setSplitMode] = useState<SettlementSplitMode>("equal");
  const [roundingUnit, setRoundingUnit] = useState<10 | 100 | 1000>(100);
  const [bankInfo, setBankInfo] = useState("");
  const [bankInfoManual, setBankInfoManual] = useState(false);
  const [kakaopayLink, setKakaopayLink] = useState("");
  const [kakaopayLinkManual, setKakaopayLinkManual] = useState(false);
  const [guestRecruit, setGuestRecruit] = useState(false);
  const [guestSlots, setGuestSlots] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedFromTitle, setCopiedFromTitle] = useState<string | null>(null);
  const [appliedCopyFromId, setAppliedCopyFromId] = useState<number | null>(null);
  const [recurringEnabled, setRecurringEnabled] = useState(false);
  const [recurringInterval, setRecurringInterval] = useState<1 | 2>(1);
  const [recurringCount, setRecurringCount] = useState<number>(4);
  const [recurringRewriteTitle, setRecurringRewriteTitle] = useState(true);
  const [excludedRecurringDates, setExcludedRecurringDates] = useState<string[]>([]);
  const [batchFeedback, setBatchFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const snapshot = resolveSnapshot(slug);

  useEffect(() => {
    if (!snapshot || bankInfoManual) return;
    setBankInfo(
      resolveDefaultSessionBankInfo(
        sessionType,
        snapshot.club,
        userProfile.bankInfo
      )
    );
  }, [bankInfoManual, sessionType, snapshot, userProfile.bankInfo]);

  useEffect(() => {
    if (!snapshot || kakaopayLinkManual) return;
    const defaultPay =
      sessionType === "regular"
        ? (snapshot.club.kakaopayLink ?? "")
        : (userProfile.kakaopayLink || snapshot.club.kakaopayLink || "");
    setKakaopayLink(defaultPay);
  }, [kakaopayLinkManual, sessionType, snapshot, userProfile.kakaopayLink]);

  useEffect(() => {
    if (!canCreateSession || !snapshot) return;
    const rawCopy = new URLSearchParams(window.location.search).get("copyFrom");
    const copyId = rawCopy ? Number(rawCopy) : NaN;
    if (!Number.isInteger(copyId) || copyId <= 0 || appliedCopyFromId === copyId) {
      return;
    }
    const source = snapshot.sessions.find((s) => s.id === copyId);
    if (!source) return;

    const nextDate = computeCopiedSessionDateStr(source.startsAt);
    const startTimeParts = (() => {
      const d = new Date(source.startsAt);
      const e = new Date(source.endsAt);
      const fmt = (dt: Date) =>
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "Asia/Seoul",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(dt);
      return {
        start: Number.isNaN(d.getTime()) ? "19:30" : fmt(d),
        end: Number.isNaN(e.getTime()) ? "22:00" : fmt(e),
      };
    })();

    setShowCreateForm(true);
    setSessionType(role === "member" ? "flash" : source.type);
    setTitle(rewriteSessionTitleDate(source.title, nextDate));
    setDateStr(nextDate);
    setStartTime(startTimeParts.start);
    setEndTime(startTimeParts.end);
    setLocation(source.location);
    setLocationAddress(source.locationAddress ?? "");
    setLocationLat(source.locationLat ?? null);
    setLocationLng(source.locationLng ?? null);
    setLocationMapUrl(source.locationMapUrl ?? "");
    setCourtInfo(source.courtInfo ?? "");
    setCourtCount(source.courtCount || 2);
    setCapacity(source.capacity || 8);
    setMinNtrp(source.minNtrp != null ? String(source.minNtrp) : "");
    setMaxNtrp(source.maxNtrp != null ? String(source.maxNtrp) : "");
    setFeeType(source.feeType ?? "split_n");
    setMemberFee(source.memberFee ?? 0);
    setGuestFee(source.guestFee ?? 0);
    setGuestRecruit(Boolean(source.guestRecruit));
    setGuestSlots(source.guestSlots != null ? String(source.guestSlots) : "");
    setNotice(source.notice ?? "");
    const sourceSettlement = snapshot.settlements.find(
      (st) => st.sessionId === source.id
    );
    const cfg = source.settlementConfig;
    const findAmt = (kw: string) =>
      sourceSettlement?.breakdown.find((b) => b.label.includes(kw))?.amount ?? 0;
    setCourtFee(cfg?.courtFee ?? (sourceSettlement ? findAmt("코트") : 0));
    setBallFee(cfg?.ballFee ?? (sourceSettlement ? findAmt("볼") : 0));
    setLightFee(cfg?.lightFee ?? (sourceSettlement ? findAmt("조명") : 0));
    setExtraFee(cfg?.extraFee ?? (sourceSettlement ? findAmt("기타") : 0));
    setSplitMode(
      cfg?.splitMode ??
        sourceSettlement?.mode ??
        ((source.guestFee ?? 0) > 0 ? "guest_fixed" : "equal")
    );
    const ru = cfg?.roundingUnit ?? sourceSettlement?.roundingUnit;
    setRoundingUnit(ru === 10 || ru === 1000 ? ru : 100);
    if (cfg?.bankInfo || sourceSettlement?.bankInfo) {
      setBankInfo(cfg?.bankInfo ?? sourceSettlement?.bankInfo ?? "");
      setBankInfoManual(true);
    }
    if (cfg?.kakaopayLink || sourceSettlement?.kakaopayLink) {
      setKakaopayLink(
        cfg?.kakaopayLink ?? sourceSettlement?.kakaopayLink ?? ""
      );
      setKakaopayLinkManual(true);
    }
    setManualFields({
      date: true,
      time: true,
      location: true,
      courtInfo: true,
      courtCount: true,
    });
    setCopiedFromTitle(source.title);
    setAppliedCopyFromId(copyId);
  }, [appliedCopyFromId, canCreateSession, role, snapshot]);
  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-600">
        클럽 정보를 찾을 수 없습니다.
      </div>
    );
  }

  const {
    club,
    members,
    sessions,
    participants,
    guestRequests,
    settlements,
    settlementItems,
  } = snapshot;
  const showRealNames = canViewRealName(role, club);
  const recentLocations = extractRecentClubLocations(sessions);
  const parsedTitle = parseSessionTitle(title, { recentLocations });

  function handleTitleChange(nextTitle: string) {
    const formatted =
      nextTitle.length > title.length
        ? insertWeekdayIntoSessionTitle(nextTitle, {
            requireTrailingWhitespace: true,
          })
        : nextTitle;
    setTitle(formatted);
    const parsed = parseSessionTitle(formatted, { recentLocations });
    if (parsed.dateStr && !manualFields.date) {
      setDateStr(parsed.dateStr);
    }
    if (parsed.startTime && !manualFields.time) {
      setStartTime(parsed.startTime);
      setEndTime(parsed.endTime ?? addHoursToTimeStr(parsed.startTime, 2));
    }
    if (parsed.location && !manualFields.location) {
      setLocation(parsed.location);
      setLocationAddress(parsed.locationAddress ?? "");
      setLocationLat(parsed.locationLat ?? null);
      setLocationLng(parsed.locationLng ?? null);
      setLocationMapUrl(parsed.locationMapUrl ?? "");
    }
    if (parsed.courtInfo && !manualFields.courtInfo) {
      setCourtInfo(parsed.courtInfo);
    }
    if (parsed.courtCount && !manualFields.courtCount) {
      setCourtCount(parsed.courtCount);
    }
  }

  function applyParsedTitleAll(parsed: ParsedSessionTitle) {
    if (parsed.titleWithWeekday) setTitle(parsed.titleWithWeekday);
    if (parsed.dateStr) setDateStr(parsed.dateStr);
    if (parsed.startTime) {
      setStartTime(parsed.startTime);
      setEndTime(parsed.endTime ?? addHoursToTimeStr(parsed.startTime, 2));
    }
    if (parsed.location) {
      setLocation(parsed.location);
      setLocationAddress(parsed.locationAddress ?? "");
      setLocationLat(parsed.locationLat ?? null);
      setLocationLng(parsed.locationLng ?? null);
      setLocationMapUrl(parsed.locationMapUrl ?? "");
    }
    if (parsed.courtInfo) setCourtInfo(parsed.courtInfo);
    if (parsed.courtCount) setCourtCount(parsed.courtCount);
    setManualFields({
      date: false,
      time: false,
      location: false,
      courtInfo: false,
      courtCount: false,
    });
  }

  function applySelectedLocation(picked: SelectedCourtLocation) {
    setLocation(picked.location);
    setLocationAddress(picked.locationAddress);
    setLocationLat(picked.locationLat);
    setLocationLng(picked.locationLng);
    setLocationMapUrl(picked.locationMapUrl);
    setManualFields((prev) => ({ ...prev, location: true }));
  }
  const { allowedSessionIds } = getGuestParticipationInfo(snapshot, {
    mode,
    role,
    userId: user?.id,
  });
  const canFilterBySettlement =
    isClubMemberRole(role) || allowedSessionIds.size > 0;

  const settlementBySessionId = new Map(
    settlements.map((st) => [st.sessionId, st])
  );
  const settlementItemsBySettlementId = new Map<number, SettlementItem[]>();
  for (const item of settlementItems) {
    const existing = settlementItemsBySettlementId.get(item.settlementId);
    if (existing) {
      existing.push(item);
    } else {
      settlementItemsBySettlementId.set(item.settlementId, [item]);
    }
  }

  const nowMs = Date.now();
  const filtered = sortClubSessions(
    sessions.filter((s) => {
      if (!matchesSessionStatusFilter(s, statusFilter, nowMs)) {
        return false;
      }
      if (typeFilter !== "all" && s.type !== typeFilter) {
        return false;
      }
      if (
        !matchesSessionPeriodFilter(
          s.startsAt,
          periodFilter,
          { from: customFrom, to: customTo },
          nowMs
        )
      ) {
        return false;
      }
      if (canFilterBySettlement && settlementFilter !== "all") {
        if (!canViewSessionPrivateData(role, s.id, allowedSessionIds)) {
          return false;
        }
        const st = settlementBySessionId.get(s.id);
        const stItems = st
          ? settlementItemsBySettlementId.get(st.id) ?? []
          : [];
        if (!matchesSessionSettlementFilter(settlementFilter, s, st, stItems)) {
          return false;
        }
      }
      return true;
    }),
    nowMs
  );

  const statusFilters: { key: SessionStatusFilter; label: string }[] = [
    { key: "upcoming", label: "진행/예정" },
    { key: "ended", label: "종료" },
    { key: "canceled", label: "취소" },
    { key: "all", label: "전체" },
  ];

  const typeFilters: { key: TypeFilterKey; label: string }[] = [
    { key: "all", label: "전체" },
    { key: "flash", label: "번개" },
    { key: "regular", label: "정기모임" },
    { key: "friendly", label: "친선전" },
  ];

  const periodFilters: { key: SessionPeriodFilter; label: string }[] = [
    { key: "all", label: "전체" },
    { key: "this_week", label: "이번 주" },
    { key: "this_month", label: "이번 달" },
    { key: "next_month", label: "다음 달" },
    { key: "custom", label: "직접 선택" },
  ];

  const isCustomFilterActive =
    statusFilter !== "upcoming" ||
    periodFilter !== "all" ||
    typeFilter !== "all" ||
    settlementFilter !== "all";

  const settlementFilters: { key: SessionSettlementFilterKey; label: string }[] = [
    { key: "all", label: "전체" },
    { key: "incomplete", label: "미완료" },
    { key: "settled", label: "완료" },
    { key: "free", label: "무료" },
  ];

  const recurringCandidateDates = recurringEnabled
    ? generateRecurringDates(dateStr, recurringInterval, recurringCount)
    : [];
  const selectedRecurringDates = recurringCandidateDates.filter(
    (d) => !excludedRecurringDates.includes(d)
  );

  async function handleCreateSession(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setBatchFeedback(null);
    if (!title.trim()) {
      setFormError("모임 제목을 입력해 주세요.");
      return;
    }
    if (!location.trim()) {
      setFormError("코트 장소를 입력해 주세요.");
      return;
    }
    if (!dateStr || !startTime || !endTime) {
      setFormError("모임 날짜와 시작·종료 시간을 모두 입력해 주세요.");
      return;
    }
    if (feeType === "split_n" && kakaopayLink.trim()) {
      const check = validateKakaoPayLink(kakaopayLink);
      if (!check.valid) {
        setFormError(check.error ?? "올바른 카카오페이 송금 링크를 입력해 주세요.");
        return;
      }
    }
    if (recurringEnabled && selectedRecurringDates.length === 0) {
      setFormError("반복 생성할 날짜를 최소 1개 이상 선택해 주세요.");
      return;
    }
    setSubmitting(true);
    try {
      const startsAt = `${dateStr}T${startTime}:00+09:00`;
      const endsAt = `${dateStr}T${endTime}:00+09:00`;

      const effectiveType = role === "member" ? ("flash" as const) : sessionType;
      const clubBank = formatClubBankInfo(club);
      const trimmedBank = bankInfo.trim();
      const trimmedKakaoPay = kakaopayLink.trim();

      const formattedTitle = insertWeekdayIntoSessionTitle(title);
      const input = {
        type: effectiveType,
        title: formattedTitle,
        startsAt,
        endsAt,
        location,
        locationAddress,
        locationLat,
        locationLng,
        locationMapUrl,
        courtInfo,
        courtCount,
        capacity,
        minNtrp: minNtrp ? Number(minNtrp) : null,
        maxNtrp: maxNtrp ? Number(maxNtrp) : null,
        feeType,
        memberFee: feeType === "fixed" ? memberFee : 0,
        guestFee:
          feeType === "free"
            ? 0
            : feeType === "split_n"
              ? splitMode === "guest_fixed"
                ? guestFee
                : 0
              : guestFee,
        guestRecruit,
        guestSlots: guestRecruit && guestSlots ? Math.max(1, Number(guestSlots)) : null,
        settlementConfig:
          feeType === "split_n"
            ? {
                courtFee: Math.max(0, Math.floor(courtFee || 0)),
                ballFee: Math.max(0, Math.floor(ballFee || 0)),
                lightFee: Math.max(0, Math.floor(lightFee || 0)),
                extraFee: Math.max(0, Math.floor(extraFee || 0)),
                splitMode,
                roundingUnit,
                bankInfo: trimmedBank,
                kakaopayLink: trimmedKakaoPay,
              }
            : null,
        notice,
      };
      if (
        user &&
        effectiveType !== "regular" &&
        feeType === "split_n" &&
        trimmedBank &&
        !userProfile.bankInfo?.trim() &&
        trimmedBank !== clubBank
      ) {
        void updateUserProfile({ bankInfo: trimmedBank });
      }
      if (
        user &&
        effectiveType !== "regular" &&
        feeType === "split_n" &&
        trimmedKakaoPay &&
        !userProfile.kakaopayLink?.trim() &&
        trimmedKakaoPay !== (club.kakaopayLink ?? "")
      ) {
        void updateUserProfile({ kakaopayLink: trimmedKakaoPay });
      }

      if (recurringEnabled && selectedRecurringDates.length > 1) {
        const batchInputs = buildRecurringSessionInputs(
          input,
          selectedRecurringDates,
          { rewriteTitleDates: recurringRewriteTitle }
        );
        const createdList = await createSessionsBatch(slug, batchInputs);
        setShowCreateForm(false);
        setRecurringEnabled(false);
        setExcludedRecurringDates([]);
        setCopiedFromTitle(null);
        setBatchFeedback(
          `✅ 정기 반복 모임 ${createdList.length}건이 등록되었습니다.`
        );
        return;
      }

      const singleInput =
        recurringEnabled && selectedRecurringDates.length === 1
          ? buildRecurringSessionInputs(input, selectedRecurringDates, {
              rewriteTitleDates: recurringRewriteTitle,
            })[0]
          : input;
      const created = await createSession(slug, singleInput);
      setShowCreateForm(false);
      setCopiedFromTitle(null);
      router.push(`/c/${slug}/sessions/${created.id}`);
    } catch (err) {
      setFormError(getErrorMessage(err, "모임 생성 중 오류가 발생했습니다."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">모임 일정</h2>
          <p className="text-xs text-slate-500">선착순 정원 & 대기자 자동 관리</p>
        </div>

        {canCreateSession && (
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              if (role === "member") {
                setSessionType("flash");
              }
              setShowCreateForm((prev) => !prev);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-teal-800"
          >
            {showCreateForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>
              {showCreateForm
                ? "닫기"
                : role === "admin"
                  ? "모임 만들기"
                  : "번개 만들기"}
            </span>
          </button>
        )}
      </div>

      {/* Interactive Create Session Form */}
      {canCreateSession && showCreateForm && (
        <form
          noValidate
          onSubmit={handleCreateSession}
          className="space-y-3 rounded-2xl border border-teal-300/80 bg-white p-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              {role === "admin" ? "새 모임 만들기" : "새 번개 모임 만들기"}
            </h3>
            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
              즉시 모집 시작
            </span>
          </div>

          {copiedFromTitle && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/75 px-3 py-2 text-[11px] text-teal-900">
              <span className="truncate">
                원본 모임 <strong>&quot;{copiedFromTitle}&quot;</strong> 설정을 불러왔습니다.
              </span>
              <button
                type="button"
                onClick={() => {
                  setCopiedFromTitle(null);
                  setTitle("");
                  setManualFields({
                    date: false,
                    time: false,
                    location: false,
                    courtInfo: false,
                    courtCount: false,
                  });
                }}
                className="shrink-0 font-bold text-teal-700 hover:underline"
              >
                초기화
              </button>
            </div>
          )}

          {role === "admin" ? (
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { value: "flash", label: "번개" },
                  { value: "regular", label: "정기모임" },
                  { value: "friendly", label: "친선전" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSessionType(opt.value)}
                  className={cn(
                    "rounded-xl py-2 text-xs font-bold transition",
                    sessionType === opt.value
                      ? "bg-teal-700 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-teal-50/70 px-3 py-2 text-[11px] font-medium text-teal-900">
              정회원은 <strong>번개 모임</strong>을 직접 개설하고 수정할 수 있습니다.
            </p>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">모임 제목 *</label>
            <input aria-label="모임 제목"
              type="text"
              required
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              onBlur={() => {
                const withWeekday = insertWeekdayIntoSessionTitle(title);
                if (withWeekday !== title) {
                  setTitle(withWeekday);
                }
              }}
              placeholder="예: 12/20 문수 실내 A코트 19-21 (입력 시 요일·일시·장소 자동 채움)"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
            {parsedTitle.hasAny && (
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-teal-200/80 bg-teal-50/70 px-2.5 py-1.5 text-[11px] text-teal-900">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Sparkles className="h-3 w-3 shrink-0 text-teal-700" />
                  <span className="font-bold">제목 인식:</span>
                  {parsedTitle.dateStr && (
                    <span>
                      {parsedTitle.dateStr}
                      {parsedTitle.weekday ? ` (${parsedTitle.weekday})` : ""}
                    </span>
                  )}
                  {parsedTitle.startTime && (
                    <span>
                      {parsedTitle.endTime
                        ? `${parsedTitle.startTime}~${parsedTitle.endTime}`
                        : `${parsedTitle.startTime} 시작`}
                    </span>
                  )}
                  {parsedTitle.location && (
                    <span className="font-semibold">{parsedTitle.location}</span>
                  )}
                  {parsedTitle.courtInfo && <span>({parsedTitle.courtInfo})</span>}
                </div>
                <button
                  type="button"
                  onClick={() => applyParsedTitleAll(parsedTitle)}
                  className="shrink-0 font-bold text-teal-700 underline hover:text-teal-900"
                >
                  제목으로 다시 채우기
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">날짜</label>
              <input aria-label="날짜"
                type="date"
                required
                value={dateStr}
                onChange={(e) => {
                  setDateStr(e.target.value);
                  setManualFields((prev) => ({ ...prev, date: true }));
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">시작</label>
              <input aria-label="시작"
                type="time"
                required
                value={startTime}
                onChange={(e) => {
                  setStartTime(e.target.value);
                  setManualFields((prev) => ({ ...prev, time: true }));
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">종료</label>
              <input aria-label="종료"
                type="time"
                required
                value={endTime}
                onChange={(e) => {
                  setEndTime(e.target.value);
                  setManualFields((prev) => ({ ...prev, time: true }));
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {/* Recurring Session Batch Creation */}
          <div className="space-y-2.5 rounded-xl border border-teal-200/80 bg-teal-50/40 p-3">
            <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-800">
              <input
                type="checkbox"
                checked={recurringEnabled}
                onChange={(e) => {
                  setRecurringEnabled(e.target.checked);
                  setExcludedRecurringDates([]);
                }}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>
                <strong>정기 반복 생성</strong>
                <span className="mt-0.5 block text-[11px] text-slate-500">
                  매주·격주 일정으로 여러 회차를 한 번에 등록합니다 (최대{" "}
                  {MAX_RECURRING_SESSION_COUNT}회).
                </span>
              </span>
            </label>

            {recurringEnabled && (
              <div className="space-y-2 border-t border-teal-200/60 pt-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      반복 주기
                    </label>
                    <select
                      aria-label="반복 주기"
                      value={recurringInterval}
                      onChange={(e) => {
                        setRecurringInterval(Number(e.target.value) as 1 | 2);
                        setExcludedRecurringDates([]);
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-teal-600"
                    >
                      <option value={1}>매주</option>
                      <option value={2}>격주</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      생성 횟수
                    </label>
                    <select
                      aria-label="생성 횟수"
                      value={recurringCount}
                      onChange={(e) => {
                        setRecurringCount(Number(e.target.value));
                        setExcludedRecurringDates([]);
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-teal-600"
                    >
                      {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <option key={n} value={n}>
                          {n}회
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={recurringRewriteTitle}
                    onChange={(e) => setRecurringRewriteTitle(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
                  />
                  회차별 제목 날짜·요일 자동 변경
                </label>

                <div>
                  <p className="text-[11px] font-semibold text-slate-600">
                    생성 예정일 미리보기 (눌러서 제외/포함) ·{" "}
                    <span className="font-bold text-teal-800">
                      총 {selectedRecurringDates.length}개 생성
                    </span>
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {recurringCandidateDates.map((d) => {
                      const excluded = excludedRecurringDates.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() =>
                            setExcludedRecurringDates((prev) =>
                              prev.includes(d)
                                ? prev.filter((item) => item !== d)
                                : [...prev, d]
                            )
                          }
                          className={cn(
                            "rounded-lg border px-2 py-1 text-[11px] font-semibold transition",
                            excluded
                              ? "border-slate-200 bg-slate-100 text-slate-400 line-through"
                              : "border-teal-300 bg-white text-teal-900 hover:bg-teal-50"
                          )}
                        >
                          {formatShortYmdWithWeekday(d)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex items-center justify-between gap-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    코트 장소 *
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowLocationPicker(true)}
                    className="inline-flex items-center gap-0.5 text-[11px] font-bold text-teal-700 hover:underline"
                  >
                    <MapPin className="h-3 w-3" />
                    지도에서 선택
                  </button>
                </div>
                <input aria-label="코트 장소"
                  type="text"
                  required
                  value={location}
                  onChange={(e) => {
                    setLocation(e.target.value);
                    setLocationAddress("");
                    setLocationLat(null);
                    setLocationLng(null);
                    setLocationMapUrl("");
                    setManualFields((prev) => ({ ...prev, location: true }));
                  }}
                  placeholder="예: 문수테니스장"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">코트 번호</label>
                <input aria-label="코트 번호"
                  type="text"
                  value={courtInfo}
                  onChange={(e) => {
                    setCourtInfo(e.target.value);
                    setManualFields((prev) => ({ ...prev, courtInfo: true }));
                  }}
                  placeholder="예: 3·4번 코트"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>
            </div>

            {locationAddress && (
              <p className="flex items-center gap-1 rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600">
                <MapPin className="h-3 w-3 shrink-0 text-teal-700" />
                <span className="truncate">{locationAddress}</span>
              </p>
            )}

            {recentLocations.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500">
                  최근 코트:
                </span>
                {recentLocations.slice(0, 4).map((rec) => (
                  <button
                    key={rec.location}
                    type="button"
                    onClick={() => applySelectedLocation(rec)}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10px] font-semibold transition",
                      location === rec.location
                        ? "border-teal-500 bg-teal-50 text-teal-800"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    {rec.location}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">코트 수</label>
              <NumericInput
                aria-label="코트 수"
                min={1}
                max={12}
                value={courtCount}
                onValueChange={(next) => {
                  setCourtCount(next);
                  setManualFields((prev) => ({ ...prev, courtCount: true }));
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">정원(명)</label>
              <NumericInput
                aria-label="정원(명)"
                min={2}
                max={48}
                value={capacity}
                onValueChange={setCapacity}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">최소 NTRP</label>
              <NumericStringInput
                aria-label="최소 NTRP"
                allowDecimal
                value={minNtrp}
                onValueChange={setMinNtrp}
                placeholder="2.5"
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">최대 NTRP</label>
              <NumericStringInput
                aria-label="최대 NTRP"
                allowDecimal
                value={maxNtrp}
                onValueChange={setMaxNtrp}
                placeholder="4.0"
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-semibold text-slate-600">
              참가비 · 정산 방식
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { value: "split_n", label: "1/N 정산" },
                  { value: "fixed", label: "고정 참가비" },
                  { value: "free", label: "비용 없음" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFeeType(opt.value)}
                  className={cn(
                    "rounded-xl py-2 text-xs font-bold transition",
                    feeType === opt.value
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {feeType === "split_n" && (
              <div className="space-y-1.5">
                <SettlementFeeFields
                  title="1/N 코트비 정산 설정"
                  subtitle={
                    (role === "member" ? "flash" : sessionType) === "regular"
                      ? "정기모임 기본 계좌는 클럽 총무 계좌가 자동 입력됩니다."
                      : "번개·친선전은 등록자 프로필 계좌가 기본 입력됩니다."
                  }
                  values={{
                    courtFee,
                    ballFee,
                    lightFee,
                    extraFee,
                    splitMode,
                    guestFixedFee: guestFee,
                    roundingUnit,
                    bankInfo,
                    kakaopayLink,
                  }}
                  onChange={(next) => {
                    setCourtFee(next.courtFee);
                    setBallFee(next.ballFee);
                    setLightFee(next.lightFee);
                    setExtraFee(next.extraFee);
                    setSplitMode(next.splitMode);
                    setGuestFee(next.guestFixedFee);
                    setRoundingUnit(next.roundingUnit);
                    if (next.bankInfo !== bankInfo) {
                      setBankInfoManual(true);
                    }
                    setBankInfo(next.bankInfo);
                    if ((next.kakaopayLink ?? "") !== kakaopayLink) {
                      setKakaopayLinkManual(true);
                    }
                    setKakaopayLink(next.kakaopayLink ?? "");
                  }}
                />
                {(role === "member" ? "flash" : sessionType) !== "regular" &&
                  formatClubBankInfo(club) && (
                    <div className="flex items-center justify-between gap-2 px-1 text-[10px] text-slate-500">
                      <span>
                        {bankInfo.trim()
                          ? "총무 계좌로 정산해야 하는 경우 바꿔 채울 수 있습니다."
                          : "내 프로필 입금 계좌가 미등록 상태입니다. 직접 입력 시 다음 번개에도 저장됩니다."}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setBankInfoManual(true);
                          setBankInfo(formatClubBankInfo(club));
                        }}
                        className="shrink-0 font-bold text-teal-700 hover:underline"
                      >
                        총무 계좌 불러오기
                      </button>
                    </div>
                  )}
              </div>
            )}

            {feeType === "fixed" && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    회원 참가비(원)
                  </label>
                  <NumericInput
                    aria-label="회원 참가비(원)"
                    min={0}
                    value={memberFee}
                    onValueChange={setMemberFee}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    게스트비(원)
                  </label>
                  <NumericInput
                    aria-label="게스트비(원)"
                    min={0}
                    value={guestFee}
                    onValueChange={setGuestFee}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>
              </div>
            )}

            {feeType === "free" && (
              <p className="rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800">
                코트 무료/자율 모임으로 참가비 없이 표시됩니다.
              </p>
            )}
          </div>

          {/* Per-Session Public Guest Recruitment */}
          <div className="space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3">
            <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-800">
              <input
                type="checkbox"
                checked={guestRecruit}
                onChange={(e) => setGuestRecruit(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>
                <strong>외부 게스트 모집 공개</strong>
                <span className="mt-0.5 block text-[11px] text-slate-500">
                  홈 화면 &apos;게스트 모집 모임&apos;에 노출되며, 비공개 클럽이어도 이
                  모임에 한해 외부 게스트 신청을 받을 수 있습니다.
                </span>
              </span>
            </label>
            {guestRecruit && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  모집 게스트 수 (선택 · 빈칸 시 여석 기준)
                </label>
                <NumericStringInput
                  aria-label="모집 게스트 수 (선택 · 빈칸 시 여석 기준)"
                  value={guestSlots}
                  onValueChange={setGuestSlots}
                  placeholder="예: 2"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-teal-600"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">안내 문구</label>
            <textarea aria-label="안내 문구"
              rows={2}
              value={notice}
              onChange={(e) => setNotice(e.target.value)}
              placeholder="예: KDK 4게임 노애드, 시작 10분 전 집결"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
            >
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-teal-700 py-2.5 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
          >
            {submitting
              ? "등록 중..."
              : recurringEnabled && selectedRecurringDates.length > 1
                ? `${selectedRecurringDates.length}개 모임 한 번에 등록`
                : "모임 등록하고 공지 페이지로 이동"}
          </button>
        </form>
      )}

      {batchFeedback && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-900">
          <span>{batchFeedback}</span>
          <button
            type="button"
            onClick={() => setBatchFeedback(null)}
            className="shrink-0 text-[11px] font-bold text-emerald-700 hover:underline"
          >
            닫기
          </button>
        </div>
      )}

      {/* Status Segmented Bar + Compact Filter Row */}
      <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-2xs">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
          {statusFilters.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setStatusFilter(item.key);
                setPeriodFilter(getDefaultPeriodForStatus(item.key));
                setCustomFrom("");
                setCustomTo("");
                if (item.key === "canceled") {
                  setSettlementFilter("all");
                }
                setVisibleSessionCount(10);
              }}
              className={cn(
                "whitespace-nowrap rounded-lg py-1.5 text-xs font-bold transition",
                statusFilter === item.key
                  ? item.key === "canceled"
                    ? "bg-white text-rose-700 shadow-xs"
                    : "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <select
              aria-label="기간 필터"
              value={periodFilter}
              onChange={(e) => {
                setPeriodFilter(e.target.value as SessionPeriodFilter);
                setVisibleSessionCount(10);
              }}
              className={cn(
                "w-full appearance-none truncate rounded-xl border py-1.5 pl-2.5 pr-6 text-[11px] font-semibold outline-none transition",
                periodFilter !== "all"
                  ? "border-teal-200 bg-teal-50/70 text-teal-800"
                  : "border-slate-200 bg-slate-50 text-slate-700"
              )}
            >
              {periodFilters.map((item) => (
                <option key={item.key} value={item.key}>
                  기간 · {item.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className={cn(
                "pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2",
                periodFilter !== "all" ? "text-teal-700" : "text-slate-400"
              )}
            />
          </div>

          <div className="relative min-w-0 flex-1">
            <select
              aria-label="유형 필터"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as TypeFilterKey);
                setVisibleSessionCount(10);
              }}
              className={cn(
                "w-full appearance-none truncate rounded-xl border py-1.5 pl-2.5 pr-6 text-[11px] font-semibold outline-none transition",
                typeFilter !== "all"
                  ? "border-teal-200 bg-teal-50/70 text-teal-800"
                  : "border-slate-200 bg-slate-50 text-slate-700"
              )}
            >
              {typeFilters.map((item) => (
                <option key={item.key} value={item.key}>
                  유형 · {item.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className={cn(
                "pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2",
                typeFilter !== "all" ? "text-teal-700" : "text-slate-400"
              )}
            />
          </div>

          {canFilterBySettlement && (
            <div className="relative min-w-0 flex-1">
              <select
                aria-label="정산 상태 필터"
                disabled={statusFilter === "canceled"}
                value={settlementFilter}
                onChange={(e) => {
                  setSettlementFilter(
                    e.target.value as SessionSettlementFilterKey
                  );
                  setVisibleSessionCount(10);
                }}
                className={cn(
                  "w-full appearance-none truncate rounded-xl border py-1.5 pl-2.5 pr-6 text-[11px] font-semibold outline-none transition",
                  settlementFilter !== "all"
                    ? "border-teal-200 bg-teal-50/70 text-teal-800"
                    : "border-slate-200 bg-slate-50 text-slate-700",
                  statusFilter === "canceled" && "cursor-not-allowed opacity-50"
                )}
              >
                {settlementFilters.map((item) => (
                  <option key={item.key} value={item.key}>
                    정산 · {item.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className={cn(
                  "pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2",
                  settlementFilter !== "all" ? "text-teal-700" : "text-slate-400"
                )}
              />
            </div>
          )}

          {isCustomFilterActive && (
            <button
              type="button"
              aria-label="필터 초기화"
              title="기본 필터로 초기화"
              onClick={() => {
                setStatusFilter("upcoming");
                setPeriodFilter("all");
                setTypeFilter("all");
                setSettlementFilter("all");
                setCustomFrom("");
                setCustomTo("");
                setVisibleSessionCount(10);
              }}
              className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {periodFilter === "custom" && (
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div>
              <label className="block text-[10px] font-semibold text-slate-500">
                시작일
              </label>
              <input
                aria-label="기간 시작일"
                type="date"
                value={customFrom}
                onChange={(e) => {
                  setCustomFrom(e.target.value);
                  setVisibleSessionCount(10);
                }}
                className="mt-0.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500">
                종료일
              </label>
              <input
                aria-label="기간 종료일"
                type="date"
                value={customTo}
                onChange={(e) => {
                  setCustomTo(e.target.value);
                  setVisibleSessionCount(10);
                }}
                className="mt-0.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
          </div>
        )}
      </div>

      {/* Session List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
            해당 조건의 모임이 없습니다.
          </div>
        ) : (
          sliceVisibleItems(filtered, visibleSessionCount).visibleItems.map((session) => {
            const sessionParticipants = participants.filter(
              (p) => p.sessionId === session.id && p.status !== "canceled"
            );
            const confirmed = sessionParticipants.filter((p) => p.status === "confirmed");
            const waitlisted = sessionParticipants.filter((p) => p.status === "waitlisted");
            const confirmedGuests = confirmed.filter((p) => p.isGuest).length;
            const waitlistedGuests = waitlisted.filter((p) => p.isGuest).length;
            const pendingGuestRequests = guestRequests.filter(
              (g) => g.sessionId === session.id && g.status === "pending"
            ).length;
            const sessionSettlement = settlementBySessionId.get(session.id);
            const sessionSettleItems = sessionSettlement
              ? settlementItemsBySettlementId.get(sessionSettlement.id) ?? []
              : [];
            const settlementStatusBadge = getSessionSettlementStatusBadge(
              session,
              sessionSettlement,
              sessionSettleItems
            );
            const settlementAmountSummary =
              sessionSettlement && sessionSettleItems.length > 0
                ? getSettlementAmountSummary(sessionSettlement, sessionSettleItems)
                : null;
            const showSettlementDiffBadge = Boolean(
              session.status !== "canceled" &&
                settlementAmountSummary &&
                (settlementAmountSummary.isShortfall ||
                  settlementAmountSummary.diffAmount >=
                    (sessionSettlement?.roundingUnit || 100) *
                      sessionSettleItems.length)
            );
            const totalCost =
              sessionSettlement?.totalAmount ??
              sumSettlementConfigTotal(session.settlementConfig);
            const showGuestStatus =
              session.guestRecruit ||
              confirmedGuests > 0 ||
              waitlistedGuests > 0 ||
              (role === "admin" && pendingGuestRequests > 0);

            const statusBadge =
              session.status === "completed"
                ? { text: "종료", cls: "bg-slate-100 text-slate-600" }
                : session.status === "closed"
                  ? { text: "마감", cls: "bg-amber-100 text-amber-800" }
                  : session.status === "canceled"
                    ? { text: "취소됨", cls: "bg-rose-100 text-rose-700" }
                    : { text: "모집중", cls: "bg-emerald-100 text-emerald-800" };
            const creatorLabel = resolveSessionCreatorDisplay(session, members, {
              showRealName: showRealNames,
              maskForNonMember: !canViewSessionPrivateData(
                role,
                session.id,
                allowedSessionIds
              ),
            });

            return (
              <article
                key={session.id}
                className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                    <span className="whitespace-nowrap rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                      {formatSessionTypeLabel(session.type)}
                    </span>
                    <span
                      className={cn(
                        "whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold",
                        statusBadge.cls
                      )}
                    >
                      {statusBadge.text}
                    </span>
                    {session.guestRecruit && session.status === "open" && (
                      <span className="whitespace-nowrap rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">
                        {session.guestSlots != null
                          ? `게스트 모집 ${confirmedGuests}/${session.guestSlots}명`
                          : confirmedGuests > 0
                            ? `게스트 모집 · 확정 ${confirmedGuests}명`
                            : "게스트 모집"}
                      </span>
                    )}
                    {role === "admin" && pendingGuestRequests > 0 && (
                      <span className="whitespace-nowrap rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-200">
                        게스트 대기 {pendingGuestRequests}건
                      </span>
                    )}
                    {role === "guest" && allowedSessionIds.has(session.id) && (
                      <span className="whitespace-nowrap rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-800 ring-1 ring-sky-200">
                        게스트 참여중
                      </span>
                    )}
                    {canViewSessionPrivateData(role, session.id, allowedSessionIds) && (
                      <>
                        {settlementStatusBadge && (
                          <Link
                            href={`/c/${slug}/sessions/${session.id}#settlement`}
                            className={cn(
                              "whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold transition hover:opacity-85",
                              settlementStatusBadge.cls
                            )}
                          >
                            {settlementStatusBadge.text}
                          </Link>
                        )}
                        {showSettlementDiffBadge && settlementAmountSummary && (
                          <Link
                            href={`/c/${slug}/sessions/${session.id}#settlement`}
                            className={cn(
                              "whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold ring-1 transition hover:opacity-85",
                              settlementAmountSummary.isShortfall
                                ? "bg-rose-50 text-rose-700 ring-rose-200"
                                : "bg-amber-50 text-amber-800 ring-amber-200"
                            )}
                          >
                            {settlementAmountSummary.isShortfall ? "정산 부족" : "정산 차액"}
                          </Link>
                        )}
                      </>
                    )}
                  </div>
                  <span className="shrink-0 whitespace-nowrap pt-0.5 text-xs font-semibold text-slate-500">
                    {session.courtCount}면
                  </span>
                </div>

                <Link href={`/c/${slug}/sessions/${session.id}`} className="mt-2 block">
                  <h3 className="text-base font-bold text-slate-900 hover:text-teal-700">
                    {session.title}
                  </h3>
                </Link>

                <div className="mt-2 space-y-1 text-xs text-slate-600">
                  <p className="flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      {formatSessionDate(session.startsAt)}{" "}
                      {formatTimeRange(session.startsAt, session.endsAt)}
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      {session.location} · {session.courtInfo}
                    </span>
                  </p>
                  {session.status !== "completed" &&
                    session.status !== "canceled" && (
                      <SessionWeatherBadge
                        compact
                        location={session.location}
                        region={club.region}
                        courtInfo={session.courtInfo}
                        title={session.title}
                        locationLat={session.locationLat}
                        locationLng={session.locationLng}
                        startsAt={session.startsAt}
                        endsAt={session.endsAt}
                        status={session.status}
                      />
                    )}
                  <p className="flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      확정 {confirmed.length}/{session.capacity}명
                      {waitlisted.length > 0 ? ` (대기 ${waitlisted.length}명)` : ""} · NTRP{" "}
                      {session.minNtrp != null ? formatNtrp(session.minNtrp) : "무관"}~
                      {session.maxNtrp != null ? formatNtrp(session.maxNtrp) : "무관"}
                    </span>
                  </p>
                  {creatorLabel && (
                    <p className="flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-slate-400" />
                      <span>등록자: {creatorLabel}</span>
                    </p>
                  )}
                  {session.status === "canceled" && (
                    <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
                      취소 사유: {session.cancelReason?.trim() || "운영진 취소"}
                    </p>
                  )}
                  {showGuestStatus && (
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-900">
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" />
                      <span>
                        게스트 현황:{" "}
                        {session.guestSlots != null
                          ? `확정 ${confirmedGuests}/${session.guestSlots}명`
                          : `확정 ${confirmedGuests}명`}
                        {waitlistedGuests > 0 ? ` · 대기열 ${waitlistedGuests}명` : ""}
                        {role === "admin" && pendingGuestRequests > 0
                          ? ` · 승인대기 ${pendingGuestRequests}건`
                          : ""}
                      </span>
                    </p>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="min-w-0 break-keep text-xs">
                    {totalCost > 0 && (
                      <p className="font-bold text-slate-900">
                        총비용 {formatKRW(totalCost)}
                      </p>
                    )}
                    <span className="font-medium text-slate-600">
                      {formatSessionFeeSummary(session, " · ", sessionSettlement)}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {canViewSessionPrivateData(role, session.id, allowedSessionIds) && (
                      <KakaoShareButton
                        title={`[${club.name}] ${session.title}`}
                        description={`${formatSessionDate(session.startsAt)} ${formatTimeRange(session.startsAt, session.endsAt)} · ${session.location}`}
                        text={formatSessionNotice(
                          club,
                          session,
                          sessionParticipants,
                          undefined,
                          sessionSettlement
                        )}
                        url={`/c/${slug}/sessions/${session.id}`}
                        imageUrl={`/c/${slug}/opengraph-image`}
                        label="카톡 공유"
                        variant="kakao"
                        size="sm"
                      />
                    )}
                    <Link
                      href={`/c/${slug}/sessions/${session.id}`}
                      className="shrink-0 whitespace-nowrap rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-teal-800"
                    >
                      상세
                    </Link>
                  </div>
                </div>
              </article>
            );
          })
        )}
        <LoadMoreFooter
          totalCount={filtered.length}
          visibleCount={visibleSessionCount}
          initialCount={10}
          step={10}
          onLoadMore={() =>
            setVisibleSessionCount((c) =>
              getNextVisibleCount(c, 10, filtered.length)
            )
          }
          onCollapse={() => setVisibleSessionCount(10)}
        />
      </div>

      {showLocationPicker && (
        <CourtLocationPickerModal
          open={showLocationPicker}
          initialQuery={location}
          initialLocation={{
            location,
            locationAddress,
            locationLat,
            locationLng,
            locationMapUrl,
          }}
          clubRegion={club.region}
          recentLocations={recentLocations}
          onSelect={applySelectedLocation}
          onClose={() => setShowLocationPicker(false)}
        />
      )}
    </div>
  );
}
