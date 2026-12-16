"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Lock,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  BracketAttendancePanel,
  formatParticipantAttendanceTags,
  type AttendancePanelPlayerRow,
} from "@/components/bracket/attendance-panel";
import {
  MatchEditorPanel,
  type BracketEditablePlayerOption,
} from "@/components/bracket/match-editor-panel";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { KakaoShareButton } from "@/components/ui/kakao-share-button";
import {
  isPlayerAvailableInRound,
  summarizeBracketFairness,
  type BracketPlayerInput,
} from "@/lib/bracket/generator";
import {
  canManageSessionBracket,
  computeSessionStandings,
  countSessionScoredMatches,
  getSessionPreNoticePolicy,
  isBeforePreNoticeDeadline,
  isMatchScored,
  isMemberSessionParticipant,
  isSessionMemberBracketEditExpired,
  ntrpToInitialElo,
  type UpsertManualMatchInput,
} from "@/lib/elo";
import { formatBracketNotice } from "@/lib/kakao-template";
import {
  canViewRealName,
  canViewSessionPrivateData,
  formatMemberDisplayName,
  getGuestParticipationInfo,
  isClubMemberRole,
  maskDisplayName,
  resolveParticipantRealName,
} from "@/lib/privacy";
import {
  cn,
  formatMatchFormatLabel,
  formatNtrp,
  formatSessionDate,
  getErrorMessage,
} from "@/lib/utils";
import type { Match, MatchFormat } from "@/types/domain";

const FORMAT_OPTIONS: { value: MatchFormat; label: string }[] = [
  { value: "kdk", label: formatMatchFormatLabel("kdk") },
  { value: "hanul", label: formatMatchFormatLabel("hanul") },
  { value: "balanced", label: formatMatchFormatLabel("balanced") },
  { value: "fixed_doubles", label: formatMatchFormatLabel("fixed_doubles") },
  { value: "singles", label: formatMatchFormatLabel("singles") },
];

const ROUND_OPTIONS = [2, 3, 4, 5, 6];
const COURT_OPTIONS = [1, 2, 3, 4];
const SCORE_PRESETS: [number, number][] = [
  [6, 4],
  [6, 3],
  [6, 2],
  [5, 5],
  [4, 6],
];

export default function BracketPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const { user } = useAuth();
  const {
    activeMemberId,
    getClubMode,
    getEffectiveRole,
    getMyMember,
    resolveSnapshot,
    generateBracket,
    recordMatchScore,
    addManualMatch,
    updateBracketMatch,
    deleteBracketMatch,
    setParticipantAttendanceNotice,
  } = useDemo();
  const role = getEffectiveRole(slug);
  const mode = getClubMode(slug);

  const snapshot = resolveSnapshot(slug);
  const sessions = snapshot?.sessions ?? [];
  const defaultSession =
    sessions.find((s) => s.status === "open" && snapshot?.matches.some((m) => m.sessionId === s.id)) ??
    sessions.find((s) => s.status === "open") ??
    sessions[0] ??
    null;

  const [selectedSessionId, setSelectedSessionId] = useState<number>(
    defaultSession?.id ?? 0
  );
  const [requestedSessionId, setRequestedSessionId] = useState<number | null>(null);
  const [appliedRequestedSession, setAppliedRequestedSession] = useState(false);
  const [selectedFormat, setSelectedFormat] = useState<MatchFormat>("kdk");
  const [rounds, setRounds] = useState<number>(4);
  const [courtCount, setCourtCount] = useState<number>(defaultSession?.courtCount ?? 2);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(
    null
  );

  // Inline scoreboard & lineup editing state
  const [editingMatchId, setEditingMatchId] = useState<number | null>(null);
  const [editingLineupMatchId, setEditingLineupMatchId] = useState<number | null>(null);
  const [showAddMatch, setShowAddMatch] = useState(false);
  const [draftScoreA, setDraftScoreA] = useState<number>(6);
  const [draftScoreB, setDraftScoreB] = useState<number>(4);
  const [confirmResetBracket, setConfirmResetBracket] = useState(false);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("sessionId");
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isInteger(parsed) && parsed > 0) {
      setRequestedSessionId(parsed);
      setAppliedRequestedSession(false);
    }
  }, [slug]);

  useEffect(() => {
    if (!snapshot) return;
    if (requestedSessionId && !appliedRequestedSession) {
      const requested = snapshot.sessions.find((s) => s.id === requestedSessionId);
      if (requested) {
        setSelectedSessionId(requested.id);
        setCourtCount(requested.courtCount);
        setAppliedRequestedSession(true);
        return;
      }
    }
    const currentSession = snapshot.sessions.find((s) => s.id === selectedSessionId);
    if (currentSession) {
      setCourtCount(currentSession.courtCount);
    } else if (snapshot.sessions[0]) {
      setSelectedSessionId(snapshot.sessions[0].id);
      setCourtCount(snapshot.sessions[0].courtCount);
    }
  }, [appliedRequestedSession, requestedSessionId, selectedSessionId, snapshot]);

  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-600">
        클럽 정보를 찾을 수 없습니다.
      </div>
    );
  }

  const { club, members, participants } = snapshot;
  const selectedSession = sessions.find((s) => s.id === selectedSessionId) ?? null;
  const confirmedParticipants = participants.filter(
    (p) => p.sessionId === selectedSessionId && p.status === "confirmed"
  );

  const matches = snapshot.matches.filter((m) => m.sessionId === selectedSessionId);
  const scoredMatchCount = selectedSession
    ? countSessionScoredMatches(matches, selectedSession.id)
    : 0;
  const hasScoredMatches = scoredMatchCount > 0;
  const roundsList = Array.from(new Set(matches.map((m) => m.roundNo))).sort(
    (a, b) => a - b
  );

  const memberMap = new Map(members.map((m) => [m.id, m]));
  const participantMap = new Map(participants.map((p) => [p.id, p]));
  const guestRequestMap = new Map(snapshot.guestRequests.map((g) => [g.id, g]));
  const showRealNames = canViewRealName(role, club);
  const bracketInputs: BracketPlayerInput[] = confirmedParticipants.map((p) => {
    const member = p.memberId != null ? memberMap.get(p.memberId) : undefined;
    return {
      participantId: p.id,
      memberId: p.memberId ?? null,
      displayName: p.displayName,
      gender: p.gender,
      ntrp: p.ntrp,
      eloRating: member ? member.eloRating : ntrpToInitialElo(p.ntrp),
      availableFromRound: p.availableFromRound ?? null,
      availableUntilRound: p.availableUntilRound ?? null,
    };
  });

  const fairness =
    matches.length > 0 ? summarizeBracketFairness(bracketInputs, matches) : null;
  const standings = selectedSession
    ? computeSessionStandings(snapshot, selectedSession.id)
    : [];

  const myMemberId = mode === "live" ? (getMyMember(slug)?.id ?? null) : activeMemberId;
  const isParticipantMember =
    role === "member" &&
    Boolean(selectedSession) &&
    isMemberSessionParticipant(participants, selectedSession!.id, myMemberId);
  const isMemberEditExpired =
    isParticipantMember && isSessionMemberBracketEditExpired(selectedSession);
  const isCanceledBracket = Boolean(
    selectedSession && selectedSession.status === "canceled"
  );
  const canManageBracket = selectedSession
    ? canManageSessionBracket({
        role,
        participants,
        sessionId: selectedSession.id,
        myMemberId,
        session: selectedSession,
      })
    : role === "admin";
  const { allowedSessionIds } = getGuestParticipationInfo(snapshot, {
    mode,
    role,
    userId: user?.id,
  });
  const canViewThisSession = selectedSession
    ? canViewSessionPrivateData(role, selectedSession.id, allowedSessionIds)
    : isClubMemberRole(role);

  const editablePlayerOptionsMap = new Map<number, BracketEditablePlayerOption>();
  for (const p of confirmedParticipants) {
    const liveMember = p.memberId != null ? memberMap.get(p.memberId) : undefined;
    const baseName = liveMember?.nickname ?? p.displayName;
    const realName = resolveParticipantRealName(p, memberMap, guestRequestMap);
    editablePlayerOptionsMap.set(p.id, {
      participantId: p.id,
      label: formatMemberDisplayName(baseName, realName, showRealNames),
      ntrp: liveMember?.ntrp ?? p.ntrp,
    });
  }
  for (const match of matches) {
    for (const player of match.players) {
      if (editablePlayerOptionsMap.has(player.participantId)) continue;
      const basePart = participantMap.get(player.participantId);
      const resolvedMemberId = player.memberId ?? basePart?.memberId;
      const liveMember =
        resolvedMemberId != null ? memberMap.get(resolvedMemberId) : undefined;
      const baseName = liveMember?.nickname ?? player.displayName;
      const realName = basePart
        ? resolveParticipantRealName(basePart, memberMap, guestRequestMap)
        : liveMember?.depositorName ?? null;
      editablePlayerOptionsMap.set(player.participantId, {
        participantId: player.participantId,
        label: formatMemberDisplayName(baseName, realName, showRealNames),
        ntrp: liveMember?.ntrp ?? player.ntrp,
      });
    }
  }
  const editablePlayerOptions = Array.from(editablePlayerOptionsMap.values());

  const attendanceRows: AttendancePanelPlayerRow[] = confirmedParticipants.map((p) => {
    const liveMember = p.memberId != null ? memberMap.get(p.memberId) : undefined;
    const baseName = liveMember?.nickname ?? p.displayName;
    const realName = resolveParticipantRealName(p, memberMap, guestRequestMap);
    return {
      participant: p,
      label: canViewThisSession
        ? formatMemberDisplayName(baseName, realName, showRealNames)
        : maskDisplayName(baseName),
    };
  });

  const defaultCreateRound =
    roundsList.length > 0 ? roundsList[roundsList.length - 1] : 1;
  const usedCourtsInDefaultRound = new Set(
    matches
      .filter((m) => m.roundNo === defaultCreateRound)
      .map((m) => m.courtNo)
  );
  const defaultCreateCourt =
    [1, 2, 3, 4, 5, 6].find((c) => !usedCourtsInDefaultRound.has(c)) ?? 1;
  const assignedInDefaultRound = new Set(
    matches
      .filter((m) => m.roundNo === defaultCreateRound)
      .flatMap((m) => m.players.map((p) => p.participantId))
  );
  const prioritizedCreatePlayers = [
    ...editablePlayerOptions.filter(
      (p) => !assignedInDefaultRound.has(p.participantId)
    ),
    ...editablePlayerOptions.filter((p) =>
      assignedInDefaultRound.has(p.participantId)
    ),
  ];
  const createTeamSize = selectedFormat === "singles" ? 1 : 2;
  const defaultCreateTeamAIds = prioritizedCreatePlayers
    .slice(0, createTeamSize)
    .map((p) => p.participantId);
  const defaultCreateTeamBIds = prioritizedCreatePlayers
    .slice(createTeamSize, createTeamSize * 2)
    .map((p) => p.participantId);

  async function handleGenerate(allowOverwriteScored = false) {
    if (!selectedSession) return;
    if (hasScoredMatches && !allowOverwriteScored) return;

    setFeedback(null);
    setEditingMatchId(null);
    setGenerating(true);
    try {
      const seed = Math.floor(Math.random() * 1_000_000) + 1;
      const res = await generateBracket(slug, selectedSession.id, {
        format: selectedFormat,
        rounds,
        courtCount,
        seed,
        allowOverwriteScored,
      });
      setConfirmResetBracket(false);
      setFeedback({
        type: "ok",
        text: `✅ ${formatMatchFormatLabel(selectedFormat)} ${res.matches.length}경기가 생성되었습니다 (1인 ${res.fairness.minGames}~${res.fairness.maxGames}경기 · 파트너 중복 ${res.fairness.partnerRepeats}회).`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorMessage(err, "대진표 생성 중 오류가 발생했습니다."),
      });
    } finally {
      setGenerating(false);
    }
  }

  function openScoreEditor(match: Match) {
    setEditingLineupMatchId(null);
    setShowAddMatch(false);
    setEditingMatchId(match.id);
    setDraftScoreA(match.teamAScore ?? 6);
    setDraftScoreB(match.teamBScore ?? 4);
  }

  function openLineupEditor(match: Match) {
    setEditingMatchId(null);
    setShowAddMatch(false);
    setEditingLineupMatchId((prev) => (prev === match.id ? null : match.id));
  }

  async function handleSaveManualMatch(input: UpsertManualMatchInput) {
    if (!selectedSession) return;
    setFeedback(null);
    await addManualMatch(slug, selectedSession.id, input);
    setShowAddMatch(false);
    setFeedback({
      type: "ok",
      text: `✅ R${input.roundNo} ${input.courtNo}번 코트 경기가 대진표에 추가되었습니다.`,
    });
  }

  async function handleUpdateLineup(
    match: Match,
    input: UpsertManualMatchInput
  ) {
    setFeedback(null);
    await updateBracketMatch(slug, match.id, input);
    setEditingLineupMatchId(null);
    setFeedback({
      type: "ok",
      text: isMatchScored(match)
        ? `✅ R${input.roundNo} ${input.courtNo}번 코트 대진이 수정되고 ELO가 재반영되었습니다.`
        : `✅ R${input.roundNo} ${input.courtNo}번 코트 대진이 수정되었습니다.`,
    });
  }

  async function handleDeleteMatch(match: Match) {
    setFeedback(null);
    await deleteBracketMatch(slug, match.id);
    setEditingLineupMatchId(null);
    setFeedback({
      type: "ok",
      text: isMatchScored(match)
        ? `🗑️ 경기가 삭제되고 반영되었던 ELO가 원복되었습니다.`
        : `🗑️ R${match.roundNo} ${match.courtNo}번 코트 경기가 삭제되었습니다.`,
    });
  }

  async function handleSaveScore(matchId: number) {
    setFeedback(null);
    try {
      const res = await recordMatchScore(slug, matchId, draftScoreA, draftScoreB);
      setEditingMatchId(null);
      const signA = res.deltaA >= 0 ? `+${res.deltaA}` : `${res.deltaA}`;
      const signB = res.deltaB >= 0 ? `+${res.deltaB}` : `${res.deltaB}`;
      setFeedback({
        type: "ok",
        text: `🎾 스코어(${draftScoreA}:${draftScoreB})가 저장되고 ELO(Team A ${signA} / Team B ${signB}) 및 랭킹에 즉시 반영되었습니다.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorMessage(err, "스코어 저장 중 오류가 발생했습니다."),
      });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-slate-900">자동 대진표 & 스코어</h2>
          <p className="text-xs text-slate-500">코트 현장 매치 생성 · 탭 한 번 점수 & ELO 반영</p>
        </div>
        <Link
          href={`/c/${slug}/ranking`}
          className="shrink-0 whitespace-nowrap rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
        >
          랭킹 보기 →
        </Link>
      </div>

      {/* Session & Bracket Generator Controls */}
      {sessions.length > 0 && selectedSession && (
        <section className="space-y-3 rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-semibold text-slate-500">모임 선택</label>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700">
              <Users className="h-3 w-3" />
              확정 {confirmedParticipants.length}명
            </span>
          </div>
          <select
            value={selectedSessionId}
            onChange={(e) => {
              setSelectedSessionId(Number(e.target.value));
              setEditingMatchId(null);
              setEditingLineupMatchId(null);
              setShowAddMatch(false);
              setConfirmResetBracket(false);
              setFeedback(null);
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-teal-600"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} ({formatSessionDate(s.startsAt)})
              </option>
            ))}
          </select>

          {/* Format Chips */}
          <div className="flex flex-wrap gap-1.5">
            {FORMAT_OPTIONS.map((fmt) => (
              <button
                key={fmt.value}
                type="button"
                onClick={() => setSelectedFormat(fmt.value)}
                className={cn(
                  "rounded-full px-3 py-1.5 text-[11px] font-semibold transition",
                  selectedFormat === fmt.value
                    ? "bg-teal-700 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                )}
              >
                {fmt.label}
              </button>
            ))}
          </div>

          {/* Round & Court Counts */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500">라운드 수</label>
              <select aria-label="라운드 수"
                value={rounds}
                onChange={(e) => setRounds(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-600"
              >
                {ROUND_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}라운드
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500">사용 코트</label>
              <select aria-label="사용 코트"
                value={courtCount}
                onChange={(e) => setCourtCount(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-600"
              >
                {COURT_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}면
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Action Buttons */}
          {canViewThisSession && (
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center gap-2">
                {canManageBracket && (
                  <button
                    type="button"
                    disabled={generating || hasScoredMatches}
                    onClick={() => void handleGenerate(false)}
                    className={cn(
                      "inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold transition",
                      hasScoredMatches
                        ? "cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400"
                        : "bg-teal-700 text-white shadow-xs hover:bg-teal-800 active:scale-[0.99] disabled:opacity-60"
                    )}
                  >
                    {hasScoredMatches ? (
                      <Lock className="h-3.5 w-3.5" />
                    ) : matches.length > 0 ? (
                      <RefreshCw className="h-3.5 w-3.5" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {generating
                        ? "생성 중..."
                        : hasScoredMatches
                          ? "기록 보호 중"
                          : matches.length > 0
                            ? "다시 섞기"
                            : "자동 대진표 생성"}
                    </span>
                  </button>
                )}
                {canManageBracket && (
                  <button
                    type="button"
                    disabled={editablePlayerOptions.length < 2}
                    onClick={() => {
                      setEditingMatchId(null);
                      setEditingLineupMatchId(null);
                      setShowAddMatch((prev) => !prev);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-2.5 text-xs font-bold text-teal-800 transition hover:bg-teal-100 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{showAddMatch ? "닫기" : "경기 추가"}</span>
                  </button>
                )}
                <KakaoShareButton
                  title={`[${club.name}] ${selectedSession.title} 대진표`}
                  description={`${formatSessionDate(selectedSession.startsAt)} · ${selectedSession.location}`}
                  text={formatBracketNotice(club, selectedSession, matches)}
                  url={`/c/${slug}/bracket?sessionId=${selectedSession.id}`}
                  imageUrl={`/c/${slug}/opengraph-image`}
                  label="대진표 카톡 공유"
                  variant="kakao"
                  size="md"
                  className={canManageBracket ? "py-2.5 text-xs" : "w-full py-2.5 text-xs"}
                />
              </div>

              {role === "member" && !canManageBracket && (
                <p
                  className={cn(
                    "rounded-xl px-3 py-2 text-[11px] font-medium",
                    isMemberEditExpired || isCanceledBracket
                      ? "border border-amber-200 bg-amber-50 text-amber-900"
                      : "bg-slate-50 text-slate-600"
                  )}
                >
                  {isCanceledBracket
                    ? "취소된 모임은 대진표 및 경기 기록을 수정할 수 없습니다."
                    : isMemberEditExpired
                      ? "모임 종료 후 1일이 지나 경기 기록·대진표 수정은 운영진만 가능합니다."
                      : "본인이 확정 참가한 모임의 대진표만 수정·점수 입력할 수 있습니다."}
                </p>
              )}

              {canManageBracket && showAddMatch && (
                <MatchEditorPanel
                  mode="create"
                  formatOptions={FORMAT_OPTIONS}
                  roundOptions={ROUND_OPTIONS}
                  courtOptions={COURT_OPTIONS}
                  playerOptions={editablePlayerOptions}
                  initialRoundNo={defaultCreateRound}
                  initialCourtNo={defaultCreateCourt}
                  initialFormat={selectedFormat}
                  initialTeamAIds={defaultCreateTeamAIds}
                  initialTeamBIds={defaultCreateTeamBIds}
                  onSave={handleSaveManualMatch}
                  onCancel={() => setShowAddMatch(false)}
                />
              )}

              {canManageBracket && hasScoredMatches && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {role === "admin"
                        ? `점수가 입력된 경기 ${scoredMatchCount}건이 있어 실수 방지를 위해 다시 섞기가 잠겨 있습니다.`
                        : `점수가 입력된 경기 ${scoredMatchCount}건이 있어 대진표를 다시 섞을 수 없습니다. 초기화가 필요하면 운영진에게 요청해 주세요.`}
                    </span>
                    {role === "admin" && (
                      <button
                        type="button"
                        onClick={() => setConfirmResetBracket((prev) => !prev)}
                        className="shrink-0 font-bold text-rose-700 underline underline-offset-2 hover:text-rose-900"
                      >
                        {confirmResetBracket ? "접기" : "초기화 후 다시 섞기..."}
                      </button>
                    )}
                  </div>

                  {role === "admin" && confirmResetBracket && (
                    <div className="mt-2 space-y-2 rounded-lg border border-rose-200 bg-white p-2.5 text-rose-900">
                      <p className="flex items-start gap-1.5 font-semibold leading-relaxed">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                        <span>
                          현재 모임의 점수 기록 {scoredMatchCount}건과 반영된 ELO 변동이 모두 초기화되고 새 대진표로 대체됩니다.
                        </span>
                      </p>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmResetBracket(false)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          취소
                        </button>
                        <button
                          type="button"
                          disabled={generating}
                          onClick={() => void handleGenerate(true)}
                          className="rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                        >
                          {generating ? "초기화 중..." : "기록 초기화 후 다시 섞기"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {!canViewThisSession && (
            <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>
                참가자 실명과 NTRP는 정회원 또는 해당 모임 참여 게스트만 확인할 수 있습니다.
              </span>
            </div>
          )}

          {fairness && (
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-700">
              출전 균등 <strong>{fairness.minGames}~{fairness.maxGames}경기</strong> · 파트너 중복{" "}
              <strong>{fairness.partnerRepeats}회</strong> · 총{" "}
              <strong>{fairness.totalMatches}경기</strong>
            </div>
          )}
        </section>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={cn(
            "rounded-2xl border p-3 text-xs font-semibold leading-relaxed",
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-950"
          )}
        >
          {feedback.text}
        </div>
      )}

      {/* Participant Attendance (Late Arrival / Early Leave) */}
      {selectedSession && confirmedParticipants.length > 0 && (() => {
        const policy = getSessionPreNoticePolicy(selectedSession, club);
        const summaryLabel = policy
          ? `${policy.period === "am" ? "오전" : "오후"} · ${
              policy.cutoffHours === 0
                ? "시작 직전"
                : `시작 ${policy.cutoffHours}시간 전`
            } · ${policy.deadlineLabel}`
          : null;
        return (
          <BracketAttendancePanel
            players={attendanceRows}
            rounds={rounds}
            canManageBracket={canManageBracket}
            isBeforePreNoticeDeadline={isBeforePreNoticeDeadline(selectedSession, club)}
            preNoticeSummaryLabel={summaryLabel}
            hasMatches={matches.length > 0}
            hasScoredMatches={hasScoredMatches}
            generating={generating}
            onSetAttendanceNotice={async (participantId, input) => {
              await setParticipantAttendanceNotice(slug, participantId, input);
            }}
            onRegenerateWithAttendance={() => void handleGenerate(false)}
          />
        );
      })()}

      {/* Round Matches */}
      {roundsList.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <Trophy className="mx-auto h-6 w-6 text-slate-400" />
          <p className="mt-2 text-xs font-bold text-slate-700">
            이 모임의 대진표가 아직 생성되지 않았습니다
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            위에서 포맷과 라운드를 선택한 뒤 &ldquo;자동 대진표 생성&rdquo;을 눌러보세요.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {roundsList.map((roundNo) => {
            const roundMatches = matches
              .filter((m) => m.roundNo === roundNo)
              .sort((a, b) => a.courtNo - b.courtNo);

            return (
              <section key={roundNo} className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-bold tracking-wide text-slate-600 uppercase">
                    ROUND {roundNo}
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    {roundMatches.length}개 코트 동시 진행
                  </span>
                </div>

                {roundMatches.map((match) => {
                  const teamA = match.players.filter((p) => p.team === "A");
                  const teamB = match.players.filter((p) => p.team === "B");
                  const isDone = match.status === "completed";
                  const aWon =
                    isDone && (match.teamAScore ?? 0) > (match.teamBScore ?? 0);
                  const bWon =
                    isDone && (match.teamBScore ?? 0) > (match.teamAScore ?? 0);
                  const isEditing = editingMatchId === match.id;
                  const isEditingLineup = editingLineupMatchId === match.id;

                  const firstImpactA = match.eloApplied?.find((imp) =>
                    teamA.some((p) => p.memberId === imp.memberId)
                  );
                  const firstImpactB = match.eloApplied?.find((imp) =>
                    teamB.some((p) => p.memberId === imp.memberId)
                  );
                  const hasAttendanceConflict =
                    !isDone &&
                    match.players.some((player) => {
                      const basePart = participantMap.get(player.participantId);
                      return (
                        basePart != null &&
                        !isPlayerAvailableInRound(basePart, match.roundNo)
                      );
                    });

                  return (
                    <div
                      key={match.id}
                      className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-700">
                            {match.courtNo}번 코트 · {formatMatchFormatLabel(match.format)}
                          </span>
                          {hasAttendanceConflict && (
                            <span className="whitespace-nowrap rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                              출결 확인
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={cn(
                              "font-bold",
                              isDone ? "text-teal-700" : "text-amber-600"
                            )}
                          >
                            {isDone ? "경기 종료" : "경기 예정"}
                          </span>
                          {canManageBracket && !isEditingLineup && (
                            <button
                              type="button"
                              onClick={() => openLineupEditor(match)}
                              className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                            >
                              <Pencil className="h-3 w-3" />
                              대진 수정
                            </button>
                          )}
                          {canManageBracket && !isEditing && (
                            <button
                              type="button"
                              onClick={() => openScoreEditor(match)}
                              className="rounded-lg border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                            >
                              {isDone ? "점수 수정" : "점수 입력"}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                        {/* Team A */}
                        <div
                          className={cn(
                            "min-w-0 space-y-1 overflow-hidden rounded-xl p-2 sm:p-2.5",
                            aWon
                              ? "bg-emerald-50 ring-1 ring-emerald-300"
                              : "bg-teal-50/70"
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <p className="text-[10px] font-bold text-teal-800">TEAM A</p>
                            {aWon && (
                              <span className="rounded bg-emerald-600 px-1 text-[9px] font-bold text-white">
                                WIN
                              </span>
                            )}
                          </div>
                          {teamA.map((player) => {
                            const basePart = participantMap.get(player.participantId);
                            const resolvedMemberId =
                              player.memberId ?? basePart?.memberId;
                            const liveMember =
                              resolvedMemberId != null
                                ? memberMap.get(resolvedMemberId)
                                : undefined;
                            const baseName = liveMember?.nickname ?? player.displayName;
                            const realName = basePart
                              ? resolveParticipantRealName(
                                  basePart,
                                  memberMap,
                                  guestRequestMap
                                )
                              : liveMember?.depositorName ?? null;
                            return (
                              <p
                                key={player.participantId}
                                className="break-words text-xs leading-snug font-bold text-slate-900"
                              >
                                {canViewThisSession
                                  ? formatMemberDisplayName(
                                      baseName,
                                      realName,
                                      showRealNames
                                    )
                                  : maskDisplayName(baseName)}{" "}
                                {canViewThisSession && (
                                  <span className="font-normal text-slate-500">
                                    ({formatNtrp(liveMember?.ntrp ?? player.ntrp)})
                                  </span>
                                )}
                              </p>
                            );
                          })}
                        </div>

                        {/* Score */}
                        <div className="flex shrink-0 flex-col items-center px-0.5 sm:px-1">
                          <div className="rounded-xl bg-slate-900 px-2.5 py-1.5 text-sm font-extrabold tracking-wider text-white sm:px-3">
                            {match.teamAScore ?? "-"} : {match.teamBScore ?? "-"}
                          </div>
                          {firstImpactA && firstImpactB && (
                            <span className="mt-1 text-[10px] font-semibold text-slate-500">
                              A {firstImpactA.delta >= 0 ? `+${firstImpactA.delta}` : firstImpactA.delta}{" "}
                              / B {firstImpactB.delta >= 0 ? `+${firstImpactB.delta}` : firstImpactB.delta}
                            </span>
                          )}
                        </div>

                        {/* Team B */}
                        <div
                          className={cn(
                            "min-w-0 space-y-1 overflow-hidden rounded-xl p-2 text-right sm:p-2.5",
                            bWon
                              ? "bg-emerald-50 ring-1 ring-emerald-300"
                              : "bg-slate-100/80"
                          )}
                        >
                          <div className="flex items-center justify-between">
                            {bWon ? (
                              <span className="rounded bg-emerald-600 px-1 text-[9px] font-bold text-white">
                                WIN
                              </span>
                            ) : (
                              <span />
                            )}
                            <p className="text-[10px] font-bold text-slate-600">TEAM B</p>
                          </div>
                          {teamB.map((player) => {
                            const basePart = participantMap.get(player.participantId);
                            const resolvedMemberId =
                              player.memberId ?? basePart?.memberId;
                            const liveMember =
                              resolvedMemberId != null
                                ? memberMap.get(resolvedMemberId)
                                : undefined;
                            const baseName = liveMember?.nickname ?? player.displayName;
                            const realName = basePart
                              ? resolveParticipantRealName(
                                  basePart,
                                  memberMap,
                                  guestRequestMap
                                )
                              : liveMember?.depositorName ?? null;
                            return (
                              <p
                                key={player.participantId}
                                className="break-words text-xs leading-snug font-bold text-slate-900"
                              >
                                {canViewThisSession && (
                                  <span className="font-normal text-slate-500">
                                    ({formatNtrp(liveMember?.ntrp ?? player.ntrp)})
                                  </span>
                                )}{" "}
                                {canViewThisSession
                                  ? formatMemberDisplayName(
                                      baseName,
                                      realName,
                                      showRealNames
                                    )
                                  : maskDisplayName(baseName)}
                              </p>
                            );
                          })}
                        </div>
                      </div>

                      {/* Inline Match Lineup Editor */}
                      {canManageBracket && isEditingLineup && (
                        <MatchEditorPanel
                          key={`edit-${match.id}-${match.roundNo}-${match.courtNo}-${match.format}`}
                          mode="edit"
                          formatOptions={FORMAT_OPTIONS}
                          roundOptions={ROUND_OPTIONS}
                          courtOptions={COURT_OPTIONS}
                          playerOptions={editablePlayerOptions}
                          initialRoundNo={match.roundNo}
                          initialCourtNo={match.courtNo}
                          initialFormat={match.format}
                          initialTeamAIds={teamA.map((p) => p.participantId)}
                          initialTeamBIds={teamB.map((p) => p.participantId)}
                          isScored={isMatchScored(match)}
                          onSave={(input) => handleUpdateLineup(match, input)}
                          onDelete={() => handleDeleteMatch(match)}
                          onCancel={() => setEditingLineupMatchId(null)}
                        />
                      )}

                      {/* Inline One-Hand Scoreboard Editor */}
                      {isEditing && (
                        <div className="mt-3 space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/50 p-3">
                          <div className="grid grid-cols-2 gap-3">
                            <div className="flex items-center justify-between rounded-xl bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
                              <span className="text-[11px] font-bold text-teal-800">A팀</span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label="A팀 점수 감소"
                                  onClick={() => setDraftScoreA((v) => Math.max(0, v - 1))}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-5 text-center text-sm font-extrabold text-slate-900">
                                  {draftScoreA}
                                </span>
                                <button
                                  type="button"
                                  aria-label="A팀 점수 증가"
                                  onClick={() => setDraftScoreA((v) => Math.min(12, v + 1))}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-700 text-white hover:bg-teal-800"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center justify-between rounded-xl bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
                              <span className="text-[11px] font-bold text-slate-700">B팀</span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label="B팀 점수 감소"
                                  onClick={() => setDraftScoreB((v) => Math.max(0, v - 1))}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-5 text-center text-sm font-extrabold text-slate-900">
                                  {draftScoreB}
                                </span>
                                <button
                                  type="button"
                                  aria-label="B팀 점수 증가"
                                  onClick={() => setDraftScoreB((v) => Math.min(12, v + 1))}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white hover:bg-slate-800"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Quick score presets */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {SCORE_PRESETS.map(([a, b]) => (
                              <button
                                key={`${a}:${b}`}
                                type="button"
                                onClick={() => {
                                  setDraftScoreA(a);
                                  setDraftScoreB(b);
                                }}
                                className={cn(
                                  "rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                                  draftScoreA === a && draftScoreB === b
                                    ? "bg-slate-900 text-white"
                                    : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                                )}
                              >
                                {a}:{b}
                              </button>
                            ))}
                          </div>

                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingMatchId(null)}
                              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
                            >
                              취소
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveScore(match.id)}
                              className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                            >
                              <Check className="h-3.5 w-3.5" />
                              저장 · ELO 반영
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}

      {/* Session Live Standings Mini-Card */}
      {standings.length > 0 && (
        <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">오늘의 모임 순위</h3>
          <p className="border-b border-slate-100 pb-2 text-[11px] text-slate-500">
            {hasScoredMatches
              ? "완료된 경기 기준 경기수 · 승점 · 득실차 집계"
              : "점수 입력 전 · 배정 경기수 현황 (점수 입력 시 순위 자동 반영)"}
          </p>
          <ul className="mt-2.5 divide-y divide-slate-100">
            {standings.map((row, idx) => {
              const basePart = participantMap.get(row.participantId);
              const mId = basePart?.memberId;
              const liveMember = mId != null ? memberMap.get(mId) : undefined;
              const baseName = liveMember?.nickname ?? row.displayName;
              const realName = basePart
                ? resolveParticipantRealName(basePart, memberMap, guestRequestMap)
                : liveMember?.depositorName ?? null;
              const attendanceTags = basePart
                ? formatParticipantAttendanceTags(basePart)
                : [];
              const gamesLabel =
                row.scheduledGames > 0 && row.gamesPlayed < row.scheduledGames
                  ? `${row.gamesPlayed}/${row.scheduledGames}경기`
                  : `${row.gamesPlayed}경기`;
              return (
                <li
                  key={row.participantId}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                    <span className="w-4 shrink-0 text-center font-bold text-teal-700">
                      {hasScoredMatches ? idx + 1 : "-"}
                    </span>
                    <span className="font-bold text-slate-900">
                      {canViewThisSession
                        ? formatMemberDisplayName(
                            baseName,
                            realName,
                            showRealNames
                          )
                        : maskDisplayName(baseName)}
                    </span>
                    {attendanceTags.map((tag) => (
                      <span
                        key={tag.key}
                        className={cn(
                          "shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold",
                          tag.isPost
                            ? "bg-rose-100 text-rose-800"
                            : "bg-sky-100 text-sky-800"
                        )}
                      >
                        {tag.text}
                      </span>
                    ))}
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-[11px]">
                    <span className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                      {gamesLabel}
                    </span>
                    <span className="whitespace-nowrap text-slate-600">
                      {row.wins}승 {row.draws}무 {row.losses}패
                    </span>
                    <span className="whitespace-nowrap font-semibold text-slate-500">
                      득실 {row.diff >= 0 ? `+${row.diff}` : row.diff}
                    </span>
                    <span className="whitespace-nowrap rounded bg-teal-50 px-1.5 py-0.5 font-bold text-teal-800">
                      {row.points}점
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
