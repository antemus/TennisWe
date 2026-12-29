"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Lock,
  MapPin,
  Pencil,
  Sparkles,
  Trophy,
  User,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { KakaoLoginButton } from "@/components/auth/kakao-login-button";
import { formatParticipantAttendanceTags } from "@/components/bracket/attendance-panel";
import { PushOptInBanner } from "@/components/notifications/push-opt-in-banner";
import { NtrpGuideHelper } from "@/components/profile/ntrp-guide-helper";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { SessionLocationCard } from "@/components/map/session-location-card";

const CourtLocationPickerModal = dynamic(
  () =>
    import("@/components/map/court-location-picker-modal").then(
      (mod) => mod.CourtLocationPickerModal
    ),
  { ssr: false }
);
import { SessionCommentsSection } from "@/components/session/session-comments-section";
import { SessionSettlementPanel } from "@/components/settlement/session-settlement-panel";
import { SettlementFeeFields } from "@/components/settlement/settlement-fee-fields";
import { SessionWeatherBadge } from "@/components/weather/session-weather-badge";
import { CareerStartInput } from "@/components/ui/career-start-input";
import { KakaoShareButton } from "@/components/ui/kakao-share-button";
import { NumericInput, NumericStringInput } from "@/components/ui/numeric-input";
import { formatSessionNotice } from "@/lib/kakao-template";
import {
  getSessionPreNoticePolicy,
  isBeforePreNoticeDeadline,
} from "@/lib/elo";
import { extractRecentClubLocations } from "@/lib/map-utils";
import {
  insertWeekdayIntoSessionTitle,
  parseSessionTitle,
} from "@/lib/session-title-parser";
import {
  canViewRealName,
  canViewSessionPrivateData,
  formatMemberDisplayName,
  getGuestParticipationInfo,
  isClubMemberRole,
  maskDisplayName,
  resolveParticipantRealName,
  resolveSessionCreatorDisplay,
} from "@/lib/privacy";
import {
  getBlockingPaidSettlementItems,
  getMemberUnpaidDuesSummary,
  type SettlementSplitMode,
} from "@/lib/settlement";
import {
  careerMonthsToStartYm,
  careerStartYmToMonths,
  cn,
  extractKstDateTimeParts,
  formatCareer,
  formatClubBankInfo,
  formatGenderLabel,
  formatKRW,
  formatNtrp,
  formatSessionDate,
  formatSessionFeeSummary,
  formatSessionTypeLabel,
  formatTimeRange,
  getErrorMessage,
  getKstTomorrowDateString,
  resolveEffectiveCareerMonths,
  sumSettlementConfigTotal,
} from "@/lib/utils";
import type {
  Gender,
  SessionFeeType,
  SessionParticipant,
  SessionStatus,
  SessionType,
  SetParticipantAttendanceNoticeInput,
} from "@/types/domain";

const STATUS_BUTTONS: { value: SessionStatus; label: string }[] = [
  { value: "open", label: "모집중" },
  { value: "closed", label: "마감" },
  { value: "completed", label: "종료" },
  { value: "canceled", label: "취소" },
];

const CANCEL_REASON_PRESETS = ["우천", "인원 부족", "코트 사정", "기상 악화"] as const;

function addHoursToTimeStr(hhmm: string, hours = 2): string {
  const [hStr, mStr] = hhmm.split(":");
  const total = Math.min(23 * 60 + 59, Number(hStr) * 60 + Number(mStr) + hours * 60);
  const hh = String(Math.floor(total / 60)).padStart(2, "0");
  const mm = String(total % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export default function SessionDetailPage() {
  const params = useParams<{ slug: string; id: string }>();
  const slug = params.slug;
  const sessionId = Number(params.id);
  const {
    user,
    displayName,
    userProfile,
    profileLoaded,
    profileRevision,
    updateUserProfile,
  } = useAuth();
  const {
    getEffectiveRole,
    getClubMode,
    getMyMember,
    activeMemberId,
    setActiveMemberId,
    resolveSnapshot,
    updateSession,
    updateSessionStatus,
    joinSession,
    cancelParticipation,
    submitGuestRequest,
    reviewGuestRequest,
    setParticipantAttendanceNotice,
  } = useDemo();
  const role = getEffectiveRole(slug);
  const mode = getClubMode(slug);
  const myMember = getMyMember(slug);

  const [showNoticeText, setShowNoticeText] = useState(false);
  const [showGuestForm, setShowGuestForm] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [savingSelfAttendance, setSavingSelfAttendance] = useState(false);
  const [showCancelPrompt, setShowCancelPrompt] = useState(false);
  const [cancelReasonInput, setCancelReasonInput] = useState("");

  // Edit session form fields
  const [editType, setEditType] = useState<SessionType>("flash");
  const [editTitle, setEditTitle] = useState("");
  const [editDateStr, setEditDateStr] = useState(() => getKstTomorrowDateString());
  const [editStartTime, setEditStartTime] = useState("19:30");
  const [editEndTime, setEditEndTime] = useState("22:00");
  const [editLocation, setEditLocation] = useState("");
  const [editLocationAddress, setEditLocationAddress] = useState("");
  const [editLocationLat, setEditLocationLat] = useState<number | null>(null);
  const [editLocationLng, setEditLocationLng] = useState<number | null>(null);
  const [editLocationMapUrl, setEditLocationMapUrl] = useState("");
  const [showEditLocationPicker, setShowEditLocationPicker] = useState(false);
  const [editCourtInfo, setEditCourtInfo] = useState("");
  const [editCourtCount, setEditCourtCount] = useState(1);
  const [editCapacity, setEditCapacity] = useState(8);
  const [editMinNtrp, setEditMinNtrp] = useState("");
  const [editMaxNtrp, setEditMaxNtrp] = useState("");
  const [editFeeType, setEditFeeType] = useState<SessionFeeType>("split_n");
  const [editMemberFee, setEditMemberFee] = useState(0);
  const [editGuestFee, setEditGuestFee] = useState(0);
  const [editCourtFee, setEditCourtFee] = useState(0);
  const [editBallFee, setEditBallFee] = useState(0);
  const [editLightFee, setEditLightFee] = useState(0);
  const [editExtraFee, setEditExtraFee] = useState(0);
  const [editSplitMode, setEditSplitMode] = useState<SettlementSplitMode>("equal");
  const [editRoundingUnit, setEditRoundingUnit] = useState<10 | 100 | 1000>(100);
  const [editBankInfo, setEditBankInfo] = useState("");
  const [editGuestRecruit, setEditGuestRecruit] = useState(false);
  const [editGuestSlots, setEditGuestSlots] = useState("");
  const [editNotice, setEditNotice] = useState("");

  const [feedback, setFeedback] = useState<{
    type: "info" | "promoted" | "error";
    text: string;
  } | null>(null);

  // Guest application fields
  const [guestName, setGuestName] = useState("");
  const [guestDepositorName, setGuestDepositorName] = useState("");
  const [guestGender, setGuestGender] = useState<Gender>("M");
  const [guestNtrp, setGuestNtrp] = useState(3.0);
  const [guestCareerStartYm, setGuestCareerStartYm] = useState(() =>
    careerMonthsToStartYm(24)
  );
  const [guestCareerMonths, setGuestCareerMonths] = useState(24);
  const [guestPhoneLast4, setGuestPhoneLast4] = useState("");
  const [guestNote, setGuestNote] = useState("");
  const [guestAutoFilledFor, setGuestAutoFilledFor] = useState<string | null>(null);

  const isClubMemberSessionRole = isClubMemberRole(role);

  useEffect(() => {
    if (!user || !profileLoaded || isClubMemberSessionRole) return;
    const syncKey = `${user.id}:${profileRevision}`;
    if (guestAutoFilledFor === syncKey) return;
    setGuestName((prev) => prev || userProfile.nickname || displayName || "");
    setGuestDepositorName((prev) => prev || displayName || "");
    if (userProfile.gender === "M" || userProfile.gender === "F") {
      setGuestGender(userProfile.gender);
    }
    if (userProfile.ntrp != null) {
      setGuestNtrp(userProfile.ntrp);
    }
    if (userProfile.careerStartYm || userProfile.careerMonths != null) {
      const ym =
        userProfile.careerStartYm ||
        careerMonthsToStartYm(userProfile.careerMonths ?? 24);
      setGuestCareerStartYm(ym);
      setGuestCareerMonths(
        careerStartYmToMonths(ym) ?? userProfile.careerMonths ?? 24
      );
    }
    if (userProfile.phoneLast4) {
      setGuestPhoneLast4(userProfile.phoneLast4);
    }
    setGuestAutoFilledFor(syncKey);
  }, [
    displayName,
    guestAutoFilledFor,
    isClubMemberSessionRole,
    profileLoaded,
    profileRevision,
    user,
    userProfile,
  ]);

  const snapshot = resolveSnapshot(slug);
  const session = snapshot?.sessions.find((s) => s.id === sessionId);

  if (!snapshot || !session) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm font-bold text-slate-900">모임을 찾을 수 없습니다</p>
        <Link
          href={`/c/${slug}/sessions`}
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-teal-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          모임 목록으로 돌아가기
        </Link>
      </div>
    );
  }

  const { club, members, participants, guestRequests } = snapshot;
  const activeMembers = members.filter((m) => m.status === "active");
  const selectedMember =
    mode === "live"
      ? myMember?.status === "active"
        ? myMember
        : null
      : activeMembers.find((m) => m.id === activeMemberId) ?? activeMembers[0] ?? null;

  const sessionParticipants = participants.filter((p) => p.sessionId === session.id);
  const confirmed = sessionParticipants.filter((p) => p.status === "confirmed");
  const waitlisted = sessionParticipants
    .filter((p) => p.status === "waitlisted")
    .sort((a, b) => (a.waitlistOrder ?? 999) - (b.waitlistOrder ?? 999));

  const myParticipation = selectedMember
    ? sessionParticipants.find(
        (p) =>
          p.memberId === selectedMember.id &&
          (p.status === "confirmed" || p.status === "waitlisted")
      )
    : undefined;

  const pendingGuests = guestRequests.filter(
    (g) => g.sessionId === session.id && g.status === "pending"
  );
  const myActiveGuestRequest = user?.id
    ? guestRequests.find(
        (g) =>
          g.sessionId === session.id &&
          g.userId === user.id &&
          (g.status === "pending" || g.status === "approved")
      )
    : undefined;

  const isFull = confirmed.length >= session.capacity;
  const sessionSettlement = snapshot.settlements.find(
    (st) => st.sessionId === session.id
  );
  const hasBlockingPaidSettlementItems = sessionSettlement
    ? getBlockingPaidSettlementItems(
        snapshot.settlementItems,
        participants,
        sessionSettlement.id
      ).length > 0
    : false;
  const totalCost =
    sessionSettlement?.totalAmount ??
    sumSettlementConfigTotal(session.settlementConfig);
  const { allowedSessionIds } = getGuestParticipationInfo(snapshot, {
    mode,
    role,
    userId: user?.id,
  });
  const canViewThisSession = canViewSessionPrivateData(
    role,
    session.id,
    allowedSessionIds
  );
  const showRealNames = canViewRealName(role, club);
  const creatorLabel = resolveSessionCreatorDisplay(session, members, {
    showRealName: showRealNames,
    maskForNonMember: !canViewThisSession,
  });
  const memberById = new Map(members.map((m) => [m.id, m]));
  const guestRequestById = new Map(guestRequests.map((g) => [g.id, g]));
  const noticeText = formatSessionNotice(
    club,
    session,
    sessionParticipants,
    undefined,
    sessionSettlement
  );
  const canManageSession =
    role === "admin" ||
    (role === "member" &&
      (mode === "demo"
        ? session.createdBy === `demo-member-${activeMemberId}` ||
          session.createdByMemberId === activeMemberId
        : Boolean(user?.id) && session.createdBy === user?.id));
  const isSessionCancelLocked =
    session.status === "completed" || session.status === "canceled";
  const preNoticePolicy = getSessionPreNoticePolicy(session, club);
  const sessionBeforePreDeadline = isBeforePreNoticeDeadline(session, club);
  const myConfirmedGuestParticipant =
    role === "guest"
      ? confirmed.find(
          (p) =>
            p.isGuest &&
            (mode === "live"
              ? Boolean(
                  myActiveGuestRequest &&
                    p.guestRequestId === myActiveGuestRequest.id
                )
              : true)
        )
      : undefined;

  async function handleSaveSelfAttendance(
    target: SessionParticipant,
    next: SetParticipantAttendanceNoticeInput
  ) {
    setSavingSelfAttendance(true);
    try {
      const resolved = await setParticipantAttendanceNotice(slug, target.id, next);
      const tags = formatParticipantAttendanceTags({
        lateStatus: resolved.lateStatus,
        earlyLeaveStatus: resolved.earlyLeaveStatus,
        availableFromRound: resolved.availableFromRound,
        availableUntilRound: resolved.availableUntilRound,
      });
      setFeedback({
        type: "info",
        text:
          tags.length === 0
            ? "정상 출석 상태로 변경되었습니다."
            : `✅ ${tags.map((t) => t.text).join(" · ")} 예정이 등록되어 대진표에 반영됩니다.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorMessage(err, "사전 지참·조퇴 예정 저장 중 오류가 발생했습니다."),
      });
    } finally {
      setSavingSelfAttendance(false);
    }
  }

  function renderSelfAttendanceBox(target: SessionParticipant) {
    if (session?.status === "canceled") return null;
    const lateKind = target.lateStatus ?? "none";
    const earlyKind = target.earlyLeaveStatus ?? "none";
    const isLate = lateKind !== "none";
    const isEarlyLeave = earlyKind !== "none";
    const tags = formatParticipantAttendanceTags(target);
    const currentFrom = target.availableFromRound ?? 2;
    const currentUntil = target.availableUntilRound ?? 3;

    return (
      <div className="mt-3 rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1 whitespace-nowrap font-bold text-slate-800">
            <Clock className="h-3.5 w-3.5 shrink-0 text-teal-700" />
            사전 지참 · 조퇴 예정
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {tags.length === 0 ? (
              <span className="whitespace-nowrap rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200">
                정상 출석
              </span>
            ) : (
              tags.map((tag) => (
                <span
                  key={tag.key}
                  className={cn(
                    "whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-bold",
                    tag.isPost
                      ? "bg-rose-100 text-rose-800"
                      : "bg-sky-100 text-sky-800"
                  )}
                >
                  {tag.text}
                </span>
              ))
            )}
          </div>
        </div>

        {sessionBeforePreDeadline ? (
          <>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-xl bg-white px-2 py-1 ring-1 ring-slate-200">
                <button
                  type="button"
                  disabled={savingSelfAttendance}
                  onClick={() => {
                    const nextLate = !isLate;
                    let nextFrom: number | null = nextLate ? currentFrom : null;
                    const nextUntil: number | null = isEarlyLeave
                      ? currentUntil
                      : null;
                    if (
                      nextFrom != null &&
                      nextUntil != null &&
                      nextFrom > nextUntil
                    ) {
                      nextFrom = nextUntil;
                    }
                    void handleSaveSelfAttendance(target, {
                      isLate: nextLate,
                      isEarlyLeave,
                      availableFromRound: nextFrom,
                      availableUntilRound: nextUntil,
                    });
                  }}
                  className={cn(
                    "whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                    isLate
                      ? "bg-sky-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  )}
                >
                  {isLate ? "✓ 지참 예정" : "지참 예정"}
                </button>
                {isLate && (
                  <select
                    aria-label="사전 지참 참여 시작 라운드"
                    disabled={savingSelfAttendance}
                    value={currentFrom}
                    onChange={(e) => {
                      const nextFrom = Number(e.target.value);
                      const nextUntil =
                        isEarlyLeave && currentUntil < nextFrom
                          ? nextFrom
                          : isEarlyLeave
                            ? currentUntil
                            : null;
                      void handleSaveSelfAttendance(target, {
                        isLate: true,
                        isEarlyLeave,
                        availableFromRound: nextFrom,
                        availableUntilRound: nextUntil,
                      });
                    }}
                    className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-bold text-slate-800 outline-none"
                  >
                    {[2, 3, 4, 5, 6].map((r) => (
                      <option key={r} value={r}>
                        {r}R부터
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center gap-1.5 rounded-xl bg-white px-2 py-1 ring-1 ring-slate-200">
                <button
                  type="button"
                  disabled={savingSelfAttendance}
                  onClick={() => {
                    const nextEarly = !isEarlyLeave;
                    const nextFrom: number | null = isLate ? currentFrom : null;
                    let nextUntil: number | null = nextEarly
                      ? currentUntil
                      : null;
                    if (
                      nextFrom != null &&
                      nextUntil != null &&
                      nextUntil < nextFrom
                    ) {
                      nextUntil = nextFrom;
                    }
                    void handleSaveSelfAttendance(target, {
                      isLate,
                      isEarlyLeave: nextEarly,
                      availableFromRound: nextFrom,
                      availableUntilRound: nextUntil,
                    });
                  }}
                  className={cn(
                    "whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                    isEarlyLeave
                      ? "bg-sky-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  )}
                >
                  {isEarlyLeave ? "✓ 조퇴 예정" : "조퇴 예정"}
                </button>
                {isEarlyLeave && (
                  <select
                    aria-label="사전 조퇴 참여 종료 라운드"
                    disabled={savingSelfAttendance}
                    value={currentUntil}
                    onChange={(e) => {
                      const nextUntil = Number(e.target.value);
                      const nextFrom =
                        isLate && currentFrom > nextUntil
                          ? nextUntil
                          : isLate
                            ? currentFrom
                            : null;
                      void handleSaveSelfAttendance(target, {
                        isLate,
                        isEarlyLeave: true,
                        availableFromRound: nextFrom,
                        availableUntilRound: nextUntil,
                      });
                    }}
                    className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-bold text-slate-800 outline-none"
                  >
                    {[1, 2, 3, 4, 5].map((r) => (
                      <option key={r} value={r}>
                        {r}R까지
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
              {preNoticePolicy ? (
                <>
                  <strong>
                    {preNoticePolicy.period === "am" ? "오전 모임" : "오후 모임"} 기준{" "}
                    {preNoticePolicy.cutoffHours === 0
                      ? "시작 직전"
                      : `시작 ${preNoticePolicy.cutoffHours}시간 전`}
                  </strong>
                  ({preNoticePolicy.deadlineLabel}까지) 등록·취소하면 <strong>사전</strong>으로
                  처리되어 사후 지참·조퇴·취소 이력에 포함되지 않으며, 대진표 편성에 자동 반영됩니다.
                </>
              ) : (
                <>
                  마감 시간 전에 등록·취소하면 <strong>사전</strong>으로 처리되어 사후 지참·조퇴·취소
                  이력에 포함되지 않으며, 대진표 편성에 자동 반영됩니다.
                </>
              )}
            </p>
          </>
        ) : (
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
            {preNoticePolicy
              ? `사전 예정 마감(${preNoticePolicy.deadlineLabel}, 시작 ${preNoticePolicy.cutoffHours}시간 전)이 지나 사전 등록이 마감되었습니다. 대진표에서 지참·조퇴 체크하거나 참석 취소 시 `
              : "사전 예정 등록이 마감되었습니다. 대진표에서 지참·조퇴 체크하거나 참석 취소 시 "}
            <strong>사후</strong>로 자동 기록됩니다.
          </p>
        )}
      </div>
    );
  }

  function openEditForm() {
    if (!session) return;
    const startParts = extractKstDateTimeParts(session.startsAt);
    const endParts = extractKstDateTimeParts(session.endsAt);
    setEditType(session.type);
    setEditTitle(session.title);
    setEditDateStr(startParts.date);
    setEditStartTime(startParts.time);
    setEditEndTime(endParts.time);
    setEditLocation(session.location);
    setEditLocationAddress(session.locationAddress ?? "");
    setEditLocationLat(session.locationLat ?? null);
    setEditLocationLng(session.locationLng ?? null);
    setEditLocationMapUrl(session.locationMapUrl ?? "");
    setEditCourtInfo(session.courtInfo);
    setEditCourtCount(session.courtCount);
    setEditCapacity(session.capacity);
    setEditMinNtrp(session.minNtrp != null ? String(session.minNtrp) : "");
    setEditMaxNtrp(session.maxNtrp != null ? String(session.maxNtrp) : "");
    setEditFeeType(session.feeType ?? "split_n");
    setEditMemberFee(session.memberFee);
    setEditGuestFee(session.guestFee);
    const existingSettlement = snapshot?.settlements.find(
      (s) => s.sessionId === session.id
    );
    const cfg = session.settlementConfig;
    const defaultBank = formatClubBankInfo(club);
    if (existingSettlement) {
      const findAmt = (kw: string) =>
        existingSettlement.breakdown.find((b) => b.label.includes(kw))?.amount ?? 0;
      setEditCourtFee(findAmt("코트"));
      setEditBallFee(findAmt("볼"));
      setEditLightFee(findAmt("조명"));
      setEditExtraFee(findAmt("기타"));
      setEditSplitMode(
        existingSettlement.mode ?? (session.guestFee > 0 ? "guest_fixed" : "equal")
      );
      setEditRoundingUnit(
        existingSettlement.roundingUnit === 10 || existingSettlement.roundingUnit === 1000
          ? existingSettlement.roundingUnit
          : 100
      );
      setEditBankInfo(existingSettlement.bankInfo || defaultBank);
      setEditGuestFee(
        existingSettlement.guestFixedFee ?? session.guestFee ?? 0
      );
    } else {
      setEditCourtFee(cfg?.courtFee ?? 0);
      setEditBallFee(cfg?.ballFee ?? 0);
      setEditLightFee(cfg?.lightFee ?? 0);
      setEditExtraFee(cfg?.extraFee ?? 0);
      setEditSplitMode(cfg?.splitMode ?? (session.guestFee > 0 ? "guest_fixed" : "equal"));
      setEditRoundingUnit(
        cfg?.roundingUnit === 10 || cfg?.roundingUnit === 1000
          ? cfg.roundingUnit
          : 100
      );
      setEditBankInfo(cfg?.bankInfo || defaultBank);
    }
    setEditGuestRecruit(Boolean(session.guestRecruit));
    setEditGuestSlots(session.guestSlots != null ? String(session.guestSlots) : "");
    setEditNotice(session.notice);
    setShowEditForm((prev) => !prev);
  }

  async function handleSaveSessionEdit(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setSavingEdit(true);
    try {
      await updateSession(slug, session.id, {
        type: role === "member" ? "flash" : editType,
        title: insertWeekdayIntoSessionTitle(editTitle),
        startsAt: `${editDateStr}T${editStartTime}:00+09:00`,
        endsAt: `${editDateStr}T${editEndTime}:00+09:00`,
        location: editLocation,
        locationAddress: editLocationAddress,
        locationLat: editLocationLat,
        locationLng: editLocationLng,
        locationMapUrl: editLocationMapUrl,
        courtInfo: editCourtInfo,
        courtCount: editCourtCount,
        capacity: editCapacity,
        minNtrp: editMinNtrp ? Number(editMinNtrp) : null,
        maxNtrp: editMaxNtrp ? Number(editMaxNtrp) : null,
        feeType: editFeeType,
        memberFee: editFeeType === "fixed" ? editMemberFee : 0,
        guestFee:
          editFeeType === "free"
            ? 0
            : editFeeType === "split_n"
              ? editSplitMode === "guest_fixed"
                ? editGuestFee
                : 0
              : editGuestFee,
        guestRecruit: editGuestRecruit,
        guestSlots:
          editGuestRecruit && editGuestSlots
            ? Math.max(1, Number(editGuestSlots))
            : null,
        settlementConfig:
          editFeeType === "split_n"
            ? {
                courtFee: Math.max(0, Math.floor(editCourtFee || 0)),
                ballFee: Math.max(0, Math.floor(editBallFee || 0)),
                lightFee: Math.max(0, Math.floor(editLightFee || 0)),
                extraFee: Math.max(0, Math.floor(editExtraFee || 0)),
                splitMode: editSplitMode,
                roundingUnit: editRoundingUnit,
                bankInfo: editBankInfo.trim(),
              }
            : null,
        notice: editNotice,
      });
      setShowEditForm(false);
      setFeedback({ type: "info", text: "✅ 모임 정보가 수정되었습니다." });
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorMessage(err, "모임 수정 중 오류가 발생했습니다."),
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleJoin() {
    if (!selectedMember || !session) return;
    try {
      const res = await joinSession(slug, session.id, selectedMember.id);
      if (res.outcome === "confirmed") {
        setFeedback({
          type: "info",
          text: `${selectedMember.nickname} 님이 참석 확정되었습니다.`,
        });
      } else if (res.outcome === "waitlisted") {
        setFeedback({
          type: "info",
          text: `정원이 마감되어 ${selectedMember.nickname} 님이 대기 ${res.waitlistOrder ?? ""}번으로 등록되었습니다.`,
        });
      } else {
        setFeedback({
          type: "info",
          text: `${selectedMember.nickname} 님은 이미 신청 완료 상태입니다.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorMessage(err, "신청 처리 중 오류가 발생했습니다."),
      });
    }
  }

  async function handleCancelParticipant(
    participantId: number,
    isSelf = false,
    wasConfirmed?: boolean
  ) {
    if (!session) return;
    if (isSessionCancelLocked) {
      setFeedback({
        type: "error",
        text: "종료되거나 취소된 모임은 참석 취소를 할 수 없습니다.",
      });
      return;
    }
    const target = sessionParticipants.find((p) => p.id === participantId);
    const isConfirmed = wasConfirmed ?? target?.status === "confirmed";
    const isPostCancel =
      isConfirmed && session.status !== "canceled" && !sessionBeforePreDeadline;
    const targetLabel = target
      ? formatMemberDisplayName(
          target.displayName,
          resolveParticipantRealName(target, memberById, guestRequestById),
          showRealNames
        )
      : "해당 회원";
    const targetSettlementItem = sessionSettlement
      ? snapshot?.settlementItems.find(
          (item) =>
            item.settlementId === sessionSettlement.id &&
            item.participantId === participantId
        ) ?? null
      : null;

    if (isSelf && targetSettlementItem?.isPaid) {
      setFeedback({
        type: "error",
        text: "이미 입금 완료된 정산 내역이 있어 직접 취소할 수 없습니다. 운영진 또는 모임 등록자에게 문의해 주세요.",
      });
      return;
    }

    if (typeof window !== "undefined") {
      if (isSelf) {
        if (isPostCancel) {
          const warnings = [
            "사전 마감 시간이 지나 참석 취소 시 '사후 취소'로 기록됩니다.",
            "정원 미충족 시 정산 대상에 포함되어 정산을 해야 할 수 있습니다.",
          ];
          if (!window.confirm(`${warnings.join("\n")}\n정말 취소하시겠습니까?`)) {
            return;
          }
        } else if (
          targetSettlementItem &&
          !window.confirm("참석을 취소하시겠습니까?")
        ) {
          return;
        }
      } else {
        const lines: string[] = [];
        if (targetSettlementItem?.isPaid) {
          lines.push(
            `⚠️ ${targetLabel} 님은 이미 정산 입금완료(${formatKRW(targetSettlementItem.amount)}) 상태입니다.`
          );
          lines.push(
            "취소 후 아래 정산 내역에서 환불/삭제 처리를 직접 진행해 주세요."
          );
        }
        if (isConfirmed && isPostCancel) {
          lines.push(
            `사전 마감 시간이 지나 ${targetLabel} 님을 불참(참석 취소) 처리하면 '사후 취소'로 기록됩니다.`
          );
          lines.push(
            "정원 미충족 시 정산 대상에 포함되어 정산을 해야 할 수 있습니다."
          );
        } else if (lines.length === 0) {
          lines.push(
            isConfirmed
              ? `${targetLabel} 님을 불참(참석 취소) 처리하시겠습니까?`
              : `${targetLabel} 님의 대기 신청을 취소하시겠습니까?`
          );
        }
        const message =
          lines.length === 1 && lines[0].endsWith("?")
            ? lines[0]
            : `${lines.join("\n")}\n정말 취소하시겠습니까?`;
        if (!window.confirm(message)) {
          return;
        }
      }
    }
    try {
      const res = await cancelParticipation(slug, session.id, participantId, isSelf);
      const postSuffix =
        res.cancelNoticeStatus === "post" ? " (사후 취소로 기록됨)" : "";
      if (res.promotedName) {
        setFeedback({
          type: "promoted",
          text: `🎉 ${res.canceledName} 님 취소로 ${res.promotedName} 님이 대기 1순위에서 자동 확정되었습니다!${postSuffix}`,
        });
      } else {
        setFeedback({
          type: "info",
          text: `${res.canceledName} 님의 신청이 취소되었습니다.${postSuffix}`,
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorMessage(err, "취소 처리 중 오류가 발생했습니다."),
      });
    }
  }

  async function handleGuestSubmit(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    const resolvedCareerMonths =
      careerStartYmToMonths(guestCareerStartYm) ?? guestCareerMonths;
    const isProxyByMember = isClubMemberRole(role);
    try {
      const input = {
        sessionId: session.id,
        name: guestName,
        depositorName: isProxyByMember
          ? guestDepositorName.trim()
          : guestDepositorName.trim() || displayName || "",
        gender: guestGender,
        ntrp: guestNtrp,
        careerMonths: resolvedCareerMonths,
        careerStartYm: guestCareerStartYm,
        phoneLast4: guestPhoneLast4,
        note: guestNote,
        isProxyByMember,
      };
      await submitGuestRequest(slug, input);
      if (user && !isProxyByMember) {
        await updateUserProfile({
          gender: guestGender,
          ntrp: guestNtrp,
          careerMonths: resolvedCareerMonths,
          careerStartYm: guestCareerStartYm,
          phoneLast4: guestPhoneLast4.trim(),
        });
      }
      setGuestName("");
      setGuestDepositorName("");
      setGuestGender("M");
      setGuestNtrp(3.0);
      setGuestCareerStartYm(careerMonthsToStartYm(24));
      setGuestCareerMonths(24);
      setGuestPhoneLast4("");
      setGuestNote("");
      setShowGuestForm(false);
      setFeedback({
        type: "info",
        text: "게스트 신청이 접수되었습니다! 운영진 승인 후 명단에 반영됩니다.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorMessage(err, "게스트 신청 중 오류가 발생했습니다."),
      });
    }
  }

  async function handleGuestReview(requestId: number, decision: "approved" | "rejected") {
    try {
      const res = await reviewGuestRequest(slug, requestId, decision);
      if (decision === "rejected") {
        setFeedback({
          type: "info",
          text: `${res.requestName} 님의 게스트 신청을 거절했습니다.`,
        });
      } else if (res.addedStatus === "confirmed") {
        setFeedback({
          type: "promoted",
          text: `✅ ${res.requestName} 님을 게스트 참석 확정으로 승인했습니다.`,
        });
      } else {
        setFeedback({
          type: "info",
          text: `⏳ 정원이 차서 ${res.requestName} 님을 게스트 대기 ${res.waitlistOrder ?? ""}번으로 승인했습니다.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorMessage(err, "게스트 처리 중 오류가 발생했습니다."),
      });
    }
  }

  const canOpenGuestTestForm = isClubMemberRole(role);
  const guestFormVisible = role === "guest" || showGuestForm;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/c/${slug}/sessions`}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          모임 목록
        </Link>
        <div className="flex shrink-0 items-center gap-1.5">
          {session.guestRecruit && session.status === "open" && (
            <span className="whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">
              게스트 모집중{session.guestSlots ? ` (${session.guestSlots}명)` : ""}
            </span>
          )}
          <span className="whitespace-nowrap rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
            {formatSessionTypeLabel(session.type)}
          </span>
        </div>
      </div>

      {/* Main Info Card */}
      <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">{session.title}</h2>
          <span
            className={cn(
              "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
              session.status === "open"
                ? "bg-emerald-100 text-emerald-800"
                : session.status === "closed"
                  ? "bg-amber-100 text-amber-800"
                  : session.status === "canceled"
                    ? "bg-rose-100 text-rose-800"
                    : "bg-slate-100 text-slate-700"
            )}
          >
            {session.status === "open"
              ? "모집중"
              : session.status === "closed"
                ? "마감"
                : session.status === "canceled"
                  ? "모임취소"
                  : "종료"}
          </span>
        </div>

        <div className="mt-2.5 space-y-1.5 text-xs text-slate-600">
          <p className="flex items-center gap-1.5">
            <CalendarDays className="h-4 w-4 text-teal-700" />
            <span>
              {formatSessionDate(session.startsAt)}{" "}
              {formatTimeRange(session.startsAt, session.endsAt)}
            </span>
          </p>
          <SessionLocationCard
            location={session.location}
            locationAddress={session.locationAddress}
            locationLat={session.locationLat}
            locationLng={session.locationLng}
            locationMapUrl={session.locationMapUrl}
            courtInfo={session.courtInfo}
            courtCount={session.courtCount}
          />
          <SessionWeatherBadge
            location={session.location}
            region={club.region}
            courtInfo={session.courtInfo}
            title={session.title}
            locationLat={session.locationLat}
            locationLng={session.locationLng}
            startsAt={session.startsAt}
            endsAt={session.endsAt}
            status={session.status}
            canManageCancel={canManageSession}
            onQuickRainCancel={() => {
              setCancelReasonInput("우천");
              setShowCancelPrompt(true);
            }}
          />
          <p className="flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-teal-700" />
            <span>
              NTRP {session.minNtrp != null ? formatNtrp(session.minNtrp) : "무관"} ~{" "}
              {session.maxNtrp != null ? formatNtrp(session.maxNtrp) : "무관"} ·{" "}
              {formatSessionFeeSummary(session, " / ", sessionSettlement)}
              {session.status !== "canceled" && totalCost > 0
                ? ` · 총비용 ${formatKRW(totalCost)}`
                : ""}
            </span>
          </p>
          {creatorLabel && (
            <p className="flex items-center gap-1.5">
              <User className="h-4 w-4 text-teal-700" />
              <span>등록자: {creatorLabel}</span>
            </p>
          )}
        </div>

        {session.status === "canceled" && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900">
            <p className="font-bold">🚫 취소된 모임입니다</p>
            <p className="mt-0.5 text-[11px]">
              사유: {session.cancelReason?.trim() || "운영진 사정으로 취소되었습니다."}
            </p>
          </div>
        )}

        {session.notice && (
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
            💬 {session.notice}
          </div>
        )}

        {/* Admin / Flash Creator Status & Edit Controls */}
        {canManageSession && (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100 p-1.5">
              <div className="flex items-center gap-1.5 pl-1">
                <span className="text-[11px] font-semibold text-slate-600">모집 상태</span>
                <div className="flex flex-wrap gap-1">
                  {STATUS_BUTTONS.map((btn) => (
                    <button
                      key={btn.value}
                      type="button"
                      onClick={() => {
                        if (btn.value === "canceled") {
                          setCancelReasonInput(session.cancelReason ?? "");
                          setShowCancelPrompt((prev) => !prev);
                          return;
                        }
                        setShowCancelPrompt(false);
                        void updateSessionStatus(slug, session.id, btn.value);
                      }}
                      className={cn(
                        "rounded-lg px-2 py-1 text-[11px] font-bold transition",
                        session.status === btn.value
                          ? btn.value === "canceled"
                            ? "bg-rose-600 text-white shadow-xs"
                            : "bg-white text-teal-800 shadow-xs"
                          : btn.value === "canceled"
                            ? "text-rose-700 hover:bg-rose-50"
                            : "text-slate-600 hover:text-slate-900"
                      )}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {(role === "admin" || role === "member") && (
                  <Link
                    href={`/c/${slug}/sessions?copyFrom=${session.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3 text-teal-700" />
                    <span>모임 복사</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={openEditForm}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-3 w-3 text-teal-700" />
                  <span>{showEditForm ? "수정 닫기" : "모임 수정"}</span>
                </button>
              </div>
            </div>

            {showCancelPrompt && (
              <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-rose-900">
                    모임 취소 사유 입력
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {CANCEL_REASON_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCancelReasonInput(preset)}
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[10px] font-semibold transition",
                          cancelReasonInput === preset
                            ? "border-rose-500 bg-rose-600 text-white"
                            : "border-rose-200 bg-white text-rose-800 hover:bg-rose-100"
                        )}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <input
                    aria-label="취소 사유"
                    type="text"
                    value={cancelReasonInput}
                    onChange={(e) => setCancelReasonInput(e.target.value)}
                    placeholder="예: 우천, 인원 부족 등 간단한 사유"
                    className="flex-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-rose-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = cancelReasonInput.trim() || "운영진 취소";
                      void updateSessionStatus(slug, session.id, "canceled", clean)
                        .then(() => {
                          setShowCancelPrompt(false);
                          setFeedback({
                            type: "info",
                            text: `🚫 모임이 취소 처리되었습니다. (사유: ${clean})`,
                          });
                        })
                        .catch((err) => {
                          setFeedback({
                            type: "error",
                            text: getErrorMessage(
                              err,
                              "모임 취소 처리 중 오류가 발생했습니다."
                            ),
                          });
                        });
                    }}
                    className="shrink-0 rounded-xl bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700"
                  >
                    모임 취소 확정
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {canManageSession && showEditForm && (
          <form
            onSubmit={handleSaveSessionEdit}
            className="mt-3 space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/30 p-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">모임 정보 수정</span>
              {role === "admin" && (
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as SessionType)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold"
                >
                  <option value="flash">번개</option>
                  <option value="regular">정기모임</option>
                  <option value="friendly">친선전</option>
                </select>
              )}
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[11px] font-semibold text-slate-600">
                  모임 제목 *
                </label>
                {(() => {
                  const parsed = parseSessionTitle(editTitle, {
                    recentLocations: extractRecentClubLocations(snapshot.sessions),
                  });
                  if (!parsed.hasAny) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        if (parsed.titleWithWeekday) setEditTitle(parsed.titleWithWeekday);
                        if (parsed.dateStr) setEditDateStr(parsed.dateStr);
                        if (parsed.startTime) {
                          setEditStartTime(parsed.startTime);
                          setEditEndTime(
                            parsed.endTime ?? addHoursToTimeStr(parsed.startTime, 2)
                          );
                        }
                        if (parsed.location) {
                          setEditLocation(parsed.location);
                          setEditLocationAddress(parsed.locationAddress ?? "");
                          setEditLocationLat(parsed.locationLat ?? null);
                          setEditLocationLng(parsed.locationLng ?? null);
                          setEditLocationMapUrl(parsed.locationMapUrl ?? "");
                        }
                        if (parsed.courtInfo) setEditCourtInfo(parsed.courtInfo);
                        if (parsed.courtCount) setEditCourtCount(parsed.courtCount);
                      }}
                      className="text-[10px] font-bold text-teal-700 hover:underline"
                    >
                      제목에서 일시·코트 자동 채우기
                    </button>
                  );
                })()}
              </div>
              <input aria-label="모임 제목"
                type="text"
                required
                value={editTitle}
                onChange={(e) => {
                  const next = e.target.value;
                  const formatted =
                    next.length > editTitle.length
                      ? insertWeekdayIntoSessionTitle(next, {
                          requireTrailingWhitespace: true,
                        })
                      : next;
                  setEditTitle(formatted);
                }}
                onBlur={() => {
                  const withWeekday = insertWeekdayIntoSessionTitle(editTitle);
                  if (withWeekday !== editTitle) {
                    setEditTitle(withWeekday);
                  }
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block text-[10px] font-semibold text-slate-600">날짜</label>
                <input aria-label="날짜"
                  type="date"
                  required
                  value={editDateStr}
                  onChange={(e) => setEditDateStr(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600">시작</label>
                <input aria-label="시작"
                  type="time"
                  required
                  value={editStartTime}
                  onChange={(e) => setEditStartTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600">종료</label>
                <input aria-label="종료"
                  type="time"
                  required
                  value={editEndTime}
                  onChange={(e) => setEditEndTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                />
              </div>
            </div>
            <div className="space-y-1">
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="block text-[10px] font-semibold text-slate-600">
                      코트 장소 *
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowEditLocationPicker(true)}
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-teal-700 hover:underline"
                    >
                      <MapPin className="h-3 w-3" />
                      지도에서 선택
                    </button>
                  </div>
                  <input aria-label="코트 장소"
                    type="text"
                    required
                    value={editLocation}
                    onChange={(e) => {
                      setEditLocation(e.target.value);
                      setEditLocationAddress("");
                      setEditLocationLat(null);
                      setEditLocationLng(null);
                      setEditLocationMapUrl("");
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600">
                    코트 번호
                  </label>
                <input aria-label="코트 번호"
                  type="text"
                  value={editCourtInfo}
                  onChange={(e) => setEditCourtInfo(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
                />
              </div>
            </div>
            {editLocationAddress && (
              <p className="flex items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1 text-[10px] text-slate-600">
                <MapPin className="h-3 w-3 shrink-0 text-teal-700" />
                <span className="truncate">{editLocationAddress}</span>
              </p>
            )}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              <div>
                <label className="block text-[10px] font-semibold text-slate-600">코트 수</label>
                <NumericInput
                  aria-label="코트 수"
                  min={1}
                  max={12}
                  value={editCourtCount}
                  onValueChange={setEditCourtCount}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600">정원</label>
                <NumericInput
                  aria-label="정원"
                  min={2}
                  max={48}
                  value={editCapacity}
                  onValueChange={setEditCapacity}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600">최소 NTRP</label>
                <NumericStringInput
                  aria-label="최소 NTRP"
                  allowDecimal
                  value={editMinNtrp}
                  onValueChange={setEditMinNtrp}
                  placeholder="무관"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600">최대 NTRP</label>
                <NumericStringInput
                  aria-label="최대 NTRP"
                  allowDecimal
                  value={editMaxNtrp}
                  onValueChange={setEditMaxNtrp}
                  placeholder="무관"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-[10px] font-semibold text-slate-600">
                참가비 · 정산 방식
              </label>
              <div className="grid grid-cols-3 gap-1">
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
                    onClick={() => setEditFeeType(opt.value)}
                    className={cn(
                      "rounded-lg py-1.5 text-[11px] font-bold transition",
                      editFeeType === opt.value
                        ? "bg-slate-900 text-white"
                        : "bg-white text-slate-600 ring-1 ring-slate-200"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {editFeeType === "fixed" && (
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600">
                      회원 참가비(원)
                    </label>
                    <NumericInput
                      aria-label="회원 참가비(원)"
                      min={0}
                      value={editMemberFee}
                      onValueChange={setEditMemberFee}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600">
                      게스트비(원)
                    </label>
                    <NumericInput
                      aria-label="게스트비(원)"
                      min={0}
                      value={editGuestFee}
                      onValueChange={setEditGuestFee}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              )}
              {editFeeType === "split_n" && (
                <div className="space-y-2">
                  {hasBlockingPaidSettlementItems && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-950">
                      사후 취소 외 입금 완료된 정산 내역이 있어 모임 정보만 저장되며 기존 정산 내역은 유지됩니다.
                    </div>
                  )}
                  <SettlementFeeFields
                  title="1/N 코트비 정산 설정"
                  subtitle="정산 패널과 동일하게 입력됩니다."
                  values={{
                    courtFee: editCourtFee,
                    ballFee: editBallFee,
                    lightFee: editLightFee,
                    extraFee: editExtraFee,
                    splitMode: editSplitMode,
                    guestFixedFee: editGuestFee,
                    roundingUnit: editRoundingUnit,
                    bankInfo: editBankInfo,
                  }}
                  onChange={(next) => {
                    setEditCourtFee(next.courtFee);
                    setEditBallFee(next.ballFee);
                    setEditLightFee(next.lightFee);
                    setEditExtraFee(next.extraFee);
                    setEditSplitMode(next.splitMode);
                    setEditGuestFee(next.guestFixedFee);
                    setEditRoundingUnit(next.roundingUnit);
                    setEditBankInfo(next.bankInfo);
                  }}
                />
                </div>
              )}
            </div>
            <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/60 p-2.5">
              <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-800">
                <input
                  type="checkbox"
                  checked={editGuestRecruit}
                  onChange={(e) => setEditGuestRecruit(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
                />
                <span>
                  <strong>외부 게스트 모집 공개</strong> (비공개 클럽도 이 모임은 외부 신청 허용)
                </span>
              </label>
              {editGuestRecruit && (
                <NumericStringInput
                  aria-label="모집 게스트 수"
                  value={editGuestSlots}
                  onValueChange={setEditGuestSlots}
                  placeholder="모집 게스트 수 (선택 · 예: 2)"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs"
                />
              )}
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-600">안내 문구</label>
              <textarea aria-label="안내 문구"
                rows={2}
                value={editNotice}
                onChange={(e) => setEditNotice(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
              />
            </div>
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowEditForm(false)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {savingEdit ? "저장 중..." : "수정 저장"}
              </button>
            </div>
          </form>
        )}

        {/* Action Row */}
        {canViewThisSession && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <KakaoShareButton
              title={`[${club.name}] ${session.title}`}
              description={`${formatSessionDate(session.startsAt)} ${formatTimeRange(session.startsAt, session.endsAt)} · ${session.location}`}
              text={noticeText}
              url={`/c/${slug}/sessions/${session.id}`}
              imageUrl={`/c/${slug}/opengraph-image`}
              label="카톡 공유"
              variant="kakao"
              size="md"
            />
            <button
              type="button"
              onClick={() => setShowNoticeText((prev) => !prev)}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span>공지 텍스트 보기</span>
              {showNoticeText ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        )}

        {canViewThisSession && showNoticeText && (
          <pre className="mt-3 max-h-64 overflow-y-auto rounded-xl bg-slate-900 p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-slate-100">
            {noticeText}
          </pre>
        )}
      </section>

      {/* Auto-promotion / Action Feedback Banner */}
      {feedback && (
        <div
          className={cn(
            "rounded-2xl border p-3.5 text-xs",
            feedback.type === "promoted"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : feedback.type === "error"
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-teal-200 bg-teal-50 text-teal-950"
          )}
        >
          <p className="font-bold leading-relaxed">{feedback.text}</p>
          {feedback.type === "promoted" && canViewThisSession && (
            <div className="mt-2">
              <KakaoShareButton
                title={`[${club.name}] ${session.title}`}
                description={`${formatSessionDate(session.startsAt)} ${formatTimeRange(session.startsAt, session.endsAt)} · ${session.location}`}
                text={noticeText}
                url={`/c/${slug}/sessions/${session.id}`}
                imageUrl={`/c/${slug}/opengraph-image`}
                label="업데이트된 공지 카톡 공유"
                variant="kakao"
                size="sm"
              />
            </div>
          )}
        </div>
      )}

      {/* Pending member notice */}
      {mode === "live" && myMember?.status === "pending" && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
          <p className="font-bold">가입 승인 대기 중입니다</p>
          <p className="mt-1 text-amber-900">
            운영진이 오픈채팅방 멤버 확인 후 승인하면 정회원 참석 신청을 할 수 있습니다.
          </p>
        </section>
      )}

      {/* Interactive Attendance Box for Members & Admins */}
      {isClubMemberRole(role) && selectedMember && (
        <section className="rounded-2xl border border-teal-300/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-teal-700" />
              <span>참석 · 대기 신청</span>
            </div>
            {mode === "live" ? (
              <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                {selectedMember.nickname} ({formatNtrp(selectedMember.ntrp)})
              </span>
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-500">테스트 회원:</span>
                <select
                  aria-label="테스트 회원 선택"
                  value={selectedMember.id}
                  onChange={(e) => setActiveMemberId(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-800 outline-none focus:border-teal-600"
                >
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nickname} ({formatNtrp(m.ntrp)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              {myParticipation ? (
                myParticipation.status === "confirmed" ? (
                  <span className="font-semibold text-emerald-700">
                    ✅ 현재 <strong>참석 확정</strong> 상태입니다.
                  </span>
                ) : (
                  <span className="font-semibold text-amber-700">
                    ⏳ 현재 <strong>대기 {myParticipation.waitlistOrder}번</strong>입니다.
                  </span>
                )
              ) : session.status === "canceled" ? (
                <span className="font-semibold text-rose-700">
                  취소된 모임입니다.
                </span>
              ) : session.status !== "open" && !(session.status === "closed" && isFull) ? (
                <span>모집이 마감되어 신청할 수 없습니다.</span>
              ) : isFull ? (
                <span>정원 마감 — 신청 시 대기 {waitlisted.length + 1}번으로 등록됩니다.</span>
              ) : (
                <span>잔여 {session.capacity - confirmed.length}자리 — 바로 확정됩니다.</span>
              )}
            </div>

            {myParticipation ? (
              isSessionCancelLocked ? (
                <span className="shrink-0 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-500">
                  {session.status === "canceled" ? "취소됨" : "종료됨"}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    void handleCancelParticipant(
                      myParticipation.id,
                      true,
                      myParticipation.status === "confirmed"
                    )
                  }
                  className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
                >
                  {myParticipation.status === "confirmed" ? "참석 취소" : "대기 취소"}
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={session.status !== "open" && !(session.status === "closed" && isFull)}
                onClick={() => void handleJoin()}
                className={cn(
                  "shrink-0 rounded-xl px-4 py-2 text-xs font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-50",
                  isFull ? "bg-amber-600 hover:bg-amber-700" : "bg-teal-700 hover:bg-teal-800"
                )}
              >
                {isFull ? "대기 신청" : "참석 신청"}
              </button>
            )}
          </div>

          {myParticipation?.status === "confirmed" &&
            renderSelfAttendanceBox(myParticipation)}

          {myParticipation?.status === "waitlisted" && (
            <PushOptInBanner context="waitlisted" className="mt-2.5" />
          )}

          {!myParticipation &&
            ((session.minNtrp != null && selectedMember.ntrp < session.minNtrp) ||
              (session.maxNtrp != null && selectedMember.ntrp > session.maxNtrp)) && (
              <p
                role="alert"
                className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900"
              >
                권장 NTRP 범위({session.minNtrp != null ? formatNtrp(session.minNtrp) : "무관"}~
                {session.maxNtrp != null ? formatNtrp(session.maxNtrp) : "무관"}) 밖입니다
                (현재 NTRP {formatNtrp(selectedMember.ntrp)}). 참고 후 신청해 주세요.
              </p>
            )}

          {(() => {
            const duesStatus = getMemberUnpaidDuesSummary(
              snapshot.membershipDues,
              selectedMember.id
            );
            if (!duesStatus.isLongTermUnpaid) return null;
            return (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-900">
                <span>
                  미납 회비 <strong>{duesStatus.unpaidCount}개월</strong> (
                  {formatKRW(duesStatus.totalAmount)})이 남아 있습니다.
                </span>
                <Link
                  href={`/c/${slug}/settlements`}
                  className="shrink-0 font-bold text-rose-700 underline"
                >
                  회비 확인 →
                </Link>
              </div>
            );
          })()}
        </section>
      )}

      {/* Guest Request Box */}
      <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <UserPlus className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-bold text-slate-900">게스트 신청</h3>
          </div>
          {canOpenGuestTestForm && (
            <button
              type="button"
              onClick={() => {
                setShowGuestForm((prev) => {
                  const next = !prev;
                  if (next) {
                    setGuestName("");
                    setGuestDepositorName("");
                    setGuestGender("M");
                    setGuestNtrp(3.0);
                    setGuestCareerStartYm(careerMonthsToStartYm(24));
                    setGuestCareerMonths(24);
                    setGuestPhoneLast4("");
                    setGuestNote("");
                  }
                  return next;
                });
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              {showGuestForm ? "접기" : "지인 게스트 신청"}
            </button>
          )}
        </div>

        {role === "anonymous" ? (
          <div className="mt-2.5 space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
            <p className="font-bold">로그인 후 게스트 신청이 가능합니다</p>
            <p className="text-[11px] leading-relaxed text-amber-900">
              {mode === "live"
                ? "카카오 로그인 시 내 프로필 정보가 자동 입력되며, 참여한 모임 대진표와 정산 입금 확인 요청을 이용할 수 있습니다."
                : "데모 모드에서 게스트 신청 및 입금 확인 요청을 체험하려면 상단 시점을 '게스트'로 전환해 주세요."}
            </p>
            {mode === "live" && (
              <KakaoLoginButton nextPath={`/c/${slug}/sessions/${session.id}`} />
            )}
          </div>
        ) : !isClubMemberSessionRole && myActiveGuestRequest ? (
          <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
            <p className="font-bold">
              {myActiveGuestRequest.status === "approved"
                ? "✅ 이미 이 모임에 게스트로 승인되었습니다."
                : "⏳ 이미 이 모임에 게스트 신청을 제출했습니다."}
            </p>
            <p className="mt-1 text-[11px] text-emerald-800">
              신청 닉네임: {myActiveGuestRequest.name} · 동일 계정으로 중복 신청할 수 없습니다.
            </p>
            {myActiveGuestRequest.status === "pending" && (
              <PushOptInBanner context="guest_applied" className="mt-2.5" />
            )}
            {myConfirmedGuestParticipant &&
              renderSelfAttendanceBox(myConfirmedGuestParticipant)}
          </div>
        ) : !isClubMemberSessionRole && myConfirmedGuestParticipant ? (
          <div className="mt-2.5">
            {renderSelfAttendanceBox(myConfirmedGuestParticipant)}
          </div>
        ) : !guestFormVisible ? (
          <p className="mt-1.5 text-xs text-slate-500">
            {isClubMemberSessionRole
              ? "동반 지인 등 다른 게스트를 대신 신청하려면 위 '지인 게스트 신청' 버튼을 눌러 정보를 입력해 주세요."
              : "로그인한 외부 게스트가 링크로 신청하면 운영진 승인 후 명단에 편입됩니다."}
          </p>
        ) : !(isClubMemberSessionRole
            ? session.status === "open" || session.status === "closed"
            : session.status === "open") ? (
          <p className="mt-2 text-xs text-slate-500">
            {session.status === "canceled"
              ? "취소된 모임이어서 게스트 신청을 받을 수 없습니다."
              : session.status === "completed"
                ? "종료된 모임이어서 게스트 신청이 마감되었습니다."
                : "현재 모집 중인 모임이 아니어서 게스트 신청이 마감되었습니다."}
          </p>
        ) : (
          <form onSubmit={handleGuestSubmit} className="mt-3 space-y-2.5">
            {isClubMemberSessionRole && (
              <p className="rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-2 text-[11px] leading-relaxed text-teal-900">
                본인이 정회원인 모임입니다. 동반 지인 등 <strong>다른 게스트의 정보</strong>를
                직접 입력해 신청할 수 있습니다. (내 프로필은 변경되지 않습니다.)
                {session.status === "closed" && (
                  <span className="mt-1 block font-semibold text-amber-800">
                    ※ 현재 모임은 마감 상태이지만, 지인 게스트 신청은 가능합니다. (승인 시
                    여석 또는 대기열에 반영)
                  </span>
                )}
              </p>
            )}
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_76px] gap-1.5">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-slate-600">닉네임 *</label>
                <input aria-label="닉네임"
                  type="text"
                  required
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="예: 홍길동"
                  className="mt-1 w-full min-w-0 rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-slate-600">실명</label>
                <input aria-label="실명"
                  type="text"
                  value={guestDepositorName}
                  onChange={(e) => setGuestDepositorName(e.target.value)}
                  placeholder="입금·확인용"
                  className="mt-1 w-full min-w-0 rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-slate-600">성별</label>
                <select aria-label="성별"
                  value={guestGender}
                  onChange={(e) => setGuestGender(e.target.value as Gender)}
                  className="mt-1 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs outline-none focus:border-teal-600"
                >
                  <option value="M">남</option>
                  <option value="F">여</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">NTRP</label>
                <NumericInput
                  aria-label="NTRP"
                  allowDecimal
                  emptyWhenZero={false}
                  min={1.0}
                  max={6.0}
                  value={guestNtrp}
                  onValueChange={setGuestNtrp}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">연락처 뒤4자리</label>
                <input aria-label="연락처 뒤4자리"
                  type="text"
                  maxLength={4}
                  value={guestPhoneLast4}
                  onChange={(e) => setGuestPhoneLast4(e.target.value)}
                  placeholder="1234"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <CareerStartInput
              compact
              label="구력 시작 년월"
              value={guestCareerStartYm}
              onChange={(nextYm, months) => {
                setGuestCareerStartYm(nextYm);
                setGuestCareerMonths(months);
              }}
            />

            <NtrpGuideHelper
              currentNtrp={guestNtrp}
              onSelect={(val) => setGuestNtrp(val)}
            />

            <div>
              <label className="block text-[11px] font-semibold text-slate-600">한 줄 소개</label>
              <input aria-label="한 줄 소개"
                type="text"
                value={guestNote}
                onChange={(e) => setGuestNote(e.target.value)}
                placeholder="오픈채팅방 닉네임이나 플레이 스타일"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
            >
              {session.feeType === "free"
                ? "게스트 참여 신청 제출 (무료)"
                : session.feeType === "split_n" && session.guestFee === 0
                  ? "게스트 참여 신청 제출 (1/N 정산)"
                  : `게스트 참여 신청 제출 (${formatKRW(session.guestFee)})`}
            </button>
          </form>
        )}
      </section>

      {/* Confirmed Roster */}
      <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <h3 className="text-sm font-bold text-slate-900">
            참석 확정 ({confirmed.length}/{session.capacity}명)
          </h3>
          <span className="text-xs font-semibold text-teal-700">
            {confirmed.length >= session.capacity
              ? "정원 마감"
              : `잔여 ${session.capacity - confirmed.length}자리`}
          </span>
        </div>

        {!canViewThisSession && (
          <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
            <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            참가자 실명과 NTRP는 클럽 정회원 또는 해당 모임 참여 게스트에게만 공개됩니다.
          </p>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          {confirmed.map((p, index) => {
            const realName = resolveParticipantRealName(
              p,
              memberById,
              guestRequestById
            );
            const attendanceTags = formatParticipantAttendanceTags(p);
            return (
            <div
              key={p.id}
              className="flex items-center justify-between gap-1 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="break-words text-xs leading-snug font-bold text-slate-900">
                  {index + 1}.{" "}
                  {(() => {
                    const label = canViewThisSession
                      ? formatMemberDisplayName(p.displayName, realName, showRealNames)
                      : maskDisplayName(p.displayName);
                    if (isClubMemberSessionRole && p.memberId != null && !p.isGuest) {
                      return (
                        <Link
                          href={`/c/${slug}/members/${p.memberId}`}
                          className="inline-flex items-center gap-0.5 hover:text-teal-700 hover:underline"
                        >
                          <span>{label}</span>
                          <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                        </Link>
                      );
                    }
                    return label;
                  })()}
                </p>
                <p className="text-[11px] text-slate-500">
                  {canViewThisSession
                    ? `${formatGenderLabel(p.gender)} · NTRP ${formatNtrp(p.ntrp)}`
                    : "정보 비공개"}
                </p>
                {attendanceTags.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {attendanceTags.map((tag) => (
                      <span
                        key={tag.key}
                        className={cn(
                          "whitespace-nowrap rounded px-1.5 py-0.2 text-[10px] font-bold",
                          tag.isPost
                            ? "bg-rose-100 text-rose-800"
                            : "bg-sky-100 text-sky-800"
                        )}
                      >
                        {tag.text}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {p.isGuest && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                    G
                  </span>
                )}
                {canManageSession && !isSessionCancelLocked && (
                  <button
                    type="button"
                    title={`${p.displayName} 취소`}
                    onClick={() => void handleCancelParticipant(p.id, false, true)}
                    className="rounded-md p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            );
          })}
        </div>
      </section>

      {/* Waitlist Queue */}
      {waitlisted.length > 0 && (
        <section className="rounded-2xl border border-amber-300/80 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">
            대기열 ({waitlisted.length}명)
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            결원 발생 시 대기 1번부터 자동 확정됩니다.
          </p>
          <div className="mt-2.5 space-y-2">
            {waitlisted.map((p, idx) => {
              const realName = resolveParticipantRealName(
                p,
                memberById,
                guestRequestById
              );
              return (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl bg-amber-50/70 px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                    대기 {p.waitlistOrder ?? idx + 1}번
                  </span>
                  <span className="text-xs font-bold text-slate-900">
                    {(() => {
                      const label = canViewThisSession
                        ? formatMemberDisplayName(p.displayName, realName, showRealNames)
                        : maskDisplayName(p.displayName);
                      if (isClubMemberSessionRole && p.memberId != null && !p.isGuest) {
                        return (
                          <Link
                            href={`/c/${slug}/members/${p.memberId}`}
                            className="inline-flex items-center gap-0.5 hover:text-teal-700 hover:underline"
                          >
                            <span>{label}</span>
                            <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                          </Link>
                        );
                      }
                      return label;
                    })()}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-600">
                    {canViewThisSession
                      ? `${formatGenderLabel(p.gender)} · NTRP ${formatNtrp(p.ntrp)}`
                      : "비공개"}
                  </span>
                  {canManageSession && !isSessionCancelLocked && (
                    <button
                      type="button"
                      onClick={() => void handleCancelParticipant(p.id, false, false)}
                      className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-rose-600 ring-1 ring-rose-200 hover:bg-rose-50"
                    >
                      취소
                    </button>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Pending Guest Requests (Admin view with inline Approve / Reject) */}
      {role === "admin" && pendingGuests.length > 0 && (
        <section className="rounded-2xl border border-amber-300/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <CheckCircle2 className="h-4 w-4 text-teal-700" />
              게스트 신청 승인 ({pendingGuests.length}건)
            </h3>
          </div>
          <div className="mt-2.5 space-y-2.5">
            {pendingGuests.map((g) => (
              <div
                key={g.id}
                className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {formatMemberDisplayName(g.name, g.depositorName, showRealNames)} (
                    {formatGenderLabel(g.gender)} · NTRP {formatNtrp(g.ntrp)} · 구력{" "}
                    {formatCareer(
                      resolveEffectiveCareerMonths(g.careerMonths, g.careerStartYm)
                    )})
                  </span>
                </div>
                {g.note && <p className="mt-1 text-slate-600">{g.note}</p>}
                <div className="mt-2.5 flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleGuestReview(g.id, "rejected")}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                  >
                    거절
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGuestReview(g.id, "approved")}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
                  >
                    {isFull ? "대기 승인" : "확정 승인"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Session Settlement Section */}
      <div id="settlement">
        <SessionSettlementPanel
          slug={slug}
          session={session}
          snapshot={snapshot}
          role={role}
          embedded
        />
      </div>

      {/* Session Comments Section */}
      <SessionCommentsSection
        slug={slug}
        sessionId={session.id}
        comments={(snapshot.sessionComments ?? []).filter(
          (c) => c.sessionId === session.id
        )}
        role={role}
        mode={mode}
        currentUserId={user?.id}
        canViewNames={canViewThisSession}
      />

      {/* Cross Link */}
      <Link
        href={`/c/${slug}/bracket?sessionId=${session.id}`}
        className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white py-3 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
      >
        <Trophy className="h-4 w-4 text-teal-700" />
        대진표 보기
      </Link>

      {showEditLocationPicker && (
        <CourtLocationPickerModal
          open={showEditLocationPicker}
          initialQuery={editLocation}
          initialLocation={{
            location: editLocation,
            locationAddress: editLocationAddress,
            locationLat: editLocationLat,
            locationLng: editLocationLng,
            locationMapUrl: editLocationMapUrl,
          }}
          clubRegion={club.region}
          recentLocations={extractRecentClubLocations(snapshot.sessions)}
          onSelect={(picked) => {
            setEditLocation(picked.location);
            setEditLocationAddress(picked.locationAddress);
            setEditLocationLat(picked.locationLat);
            setEditLocationLng(picked.locationLng);
            setEditLocationMapUrl(picked.locationMapUrl);
          }}
          onClose={() => setShowEditLocationPicker(false)}
        />
      )}
    </div>
  );
}
