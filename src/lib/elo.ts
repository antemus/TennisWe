import { computeMemberRankings } from "@/lib/demo-data";
import type {
  AttendanceNoticeKind,
  Club,
  ClubMember,
  ClubSnapshot,
  DemoRole,
  Match,
  MatchEloImpact,
  MatchFormat,
  MatchPlayer,
  MemberStats,
  ParticipantStatus,
  SessionParticipant,
  SessionStatus,
  SetParticipantAttendanceNoticeInput,
  TennisSession,
  UpdateParticipantAttendanceInput,
} from "@/types/domain";

export function ntrpToInitialElo(ntrp: number): number {
  return 1000 + Math.round((ntrp - 2.0) * 120);
}

export function calculateTeamEloDelta(
  teamAElo: number,
  teamBElo: number,
  scoreA: number,
  scoreB: number,
  kFactor = 24
): {
  deltaA: number;
  deltaB: number;
  resultA: "W" | "D" | "L";
  resultB: "W" | "D" | "L";
} {
  const expectedA = 1 / (1 + Math.pow(10, (teamBElo - teamAElo) / 400));
  const actualA = scoreA > scoreB ? 1 : scoreA < scoreB ? 0 : 0.5;
  const deltaA = Math.round(kFactor * (actualA - expectedA));
  const deltaB = -deltaA;

  const resultA: "W" | "D" | "L" = scoreA > scoreB ? "W" : scoreA < scoreB ? "L" : "D";
  const resultB: "W" | "D" | "L" =
    resultA === "W" ? "L" : resultA === "L" ? "W" : "D";

  return { deltaA, deltaB, resultA, resultB };
}

function rollbackImpacts(
  members: ClubMember[],
  impacts: MatchEloImpact[]
): ClubMember[] {
  if (impacts.length === 0) return members;
  const impactMap = new Map<number, MatchEloImpact[]>();
  for (const impact of impacts) {
    const list = impactMap.get(impact.memberId) ?? [];
    list.push(impact);
    impactMap.set(impact.memberId, list);
  }

  return members.map((member) => {
    const list = impactMap.get(member.id);
    if (!list) return member;

    let eloRating = member.eloRating;
    let wins = member.wins;
    let draws = member.draws;
    let losses = member.losses;

    for (const imp of list) {
      eloRating -= imp.delta;
      if (imp.result === "W") wins = Math.max(0, wins - 1);
      else if (imp.result === "D") draws = Math.max(0, draws - 1);
      else losses = Math.max(0, losses - 1);
    }

    return { ...member, eloRating, wins, draws, losses };
  });
}

export interface UpsertManualMatchInput {
  roundNo: number;
  courtNo: number;
  format: MatchFormat;
  teamAParticipantIds: number[];
  teamBParticipantIds: number[];
}

function buildMatchPlayersFromInput(
  snapshot: ClubSnapshot,
  sessionId: number,
  input: UpsertManualMatchInput
): { roundNo: number; courtNo: number; players: MatchPlayer[] } {
  const roundNo = Math.floor(input.roundNo);
  const courtNo = Math.floor(input.courtNo);
  if (!Number.isFinite(roundNo) || roundNo < 1) {
    throw new Error("라운드는 1 이상이어야 합니다.");
  }
  if (!Number.isFinite(courtNo) || courtNo < 1) {
    throw new Error("코트 번호는 1 이상이어야 합니다.");
  }

  const teamSize = input.format === "singles" ? 1 : 2;
  if (
    input.teamAParticipantIds.length !== teamSize ||
    input.teamBParticipantIds.length !== teamSize
  ) {
    throw new Error(
      teamSize === 1
        ? "단식은 팀당 1명씩 선택해야 합니다."
        : "복식은 팀당 2명씩 선택해야 합니다."
    );
  }

  const allIds = [...input.teamAParticipantIds, ...input.teamBParticipantIds];
  if (new Set(allIds).size !== allIds.length) {
    throw new Error("같은 경기에 동일한 선수를 중복 배정할 수 없습니다.");
  }

  const sessionParticipants = new Map(
    snapshot.participants
      .filter((p) => p.sessionId === sessionId)
      .map((p) => [p.id, p])
  );

  const toPlayers = (ids: number[], team: "A" | "B"): MatchPlayer[] =>
    ids.map((participantId, idx) => {
      const participant = sessionParticipants.get(participantId);
      if (!participant) {
        throw new Error("모임 참가자 정보를 찾을 수 없습니다.");
      }
      return {
        participantId: participant.id,
        memberId: participant.memberId ?? null,
        displayName: participant.displayName,
        ntrp: participant.ntrp,
        team,
        slot: (idx === 0 ? 1 : 2) as 1 | 2,
      };
    });

  return {
    roundNo,
    courtNo,
    players: [
      ...toPlayers(input.teamAParticipantIds, "A"),
      ...toPlayers(input.teamBParticipantIds, "B"),
    ],
  };
}

export function addManualMatchInSnapshot(
  snapshot: ClubSnapshot,
  sessionId: number,
  input: UpsertManualMatchInput
): { snapshot: ClubSnapshot; created: Match } {
  const session = snapshot.sessions.find((s) => s.id === sessionId);
  if (!session) {
    throw new Error("모임을 찾을 수 없습니다.");
  }

  const { roundNo, courtNo, players } = buildMatchPlayersFromInput(
    snapshot,
    sessionId,
    input
  );
  const nextMatchId =
    snapshot.matches.reduce((max, m) => Math.max(max, m.id), 0) + 1;

  const created: Match = {
    id: nextMatchId,
    sessionId,
    roundNo,
    courtNo,
    format: input.format,
    teamAScore: null,
    teamBScore: null,
    status: "scheduled",
    players,
  };

  return {
    snapshot: {
      ...snapshot,
      matches: [...snapshot.matches, created],
    },
    created,
  };
}

export function updateMatchInSnapshot(
  snapshot: ClubSnapshot,
  matchId: number,
  input: UpsertManualMatchInput
): { snapshot: ClubSnapshot; match: Match } {
  const targetMatch = snapshot.matches.find((m) => m.id === matchId);
  if (!targetMatch) {
    throw new Error("경기를 찾을 수 없습니다.");
  }

  const { roundNo, courtNo, players } = buildMatchPlayersFromInput(
    snapshot,
    targetMatch.sessionId,
    input
  );
  const rolledBackMembers = rollbackImpacts(
    snapshot.members,
    targetMatch.eloApplied ?? []
  );

  const hasScore =
    targetMatch.teamAScore != null && targetMatch.teamBScore != null;

  const updatedBase: Match = {
    ...targetMatch,
    roundNo,
    courtNo,
    format: input.format,
    players,
    eloApplied: undefined,
  };

  const intermediateSnapshot: ClubSnapshot = {
    ...snapshot,
    members: rolledBackMembers,
    matches: snapshot.matches.map((m) => (m.id === matchId ? updatedBase : m)),
  };

  if (hasScore) {
    const scored = recordMatchScoreInSnapshot(
      intermediateSnapshot,
      matchId,
      targetMatch.teamAScore!,
      targetMatch.teamBScore!
    );
    return {
      snapshot: scored.snapshot,
      match: scored.match,
    };
  }

  return {
    snapshot: intermediateSnapshot,
    match: updatedBase,
  };
}

export function deleteMatchInSnapshot(
  snapshot: ClubSnapshot,
  matchId: number
): ClubSnapshot {
  const targetMatch = snapshot.matches.find((m) => m.id === matchId);
  if (!targetMatch) {
    throw new Error("경기를 찾을 수 없습니다.");
  }

  const rolledBackMembers = rollbackImpacts(
    snapshot.members,
    targetMatch.eloApplied ?? []
  );

  return {
    ...snapshot,
    members: rolledBackMembers,
    matches: snapshot.matches.filter((m) => m.id !== matchId),
  };
}

export function isMemberSessionParticipant(
  participants: SessionParticipant[],
  sessionId: number,
  memberId: number | null | undefined
): boolean {
  if (memberId == null) return false;
  return participants.some(
    (p) =>
      p.sessionId === sessionId &&
      p.memberId === memberId &&
      p.status === "confirmed"
  );
}

export const MEMBER_BRACKET_EDIT_GRACE_MS = 24 * 60 * 60 * 1000;

export function isSessionMemberBracketEditExpired(
  session: Pick<TennisSession, "endsAt"> | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!session?.endsAt) return false;
  const endsMs = Date.parse(session.endsAt);
  if (!Number.isFinite(endsMs)) return false;
  return nowMs > endsMs + MEMBER_BRACKET_EDIT_GRACE_MS;
}

export function canManageSessionBracket(options: {
  role: DemoRole;
  participants: SessionParticipant[];
  sessionId: number;
  myMemberId: number | null | undefined;
  session?: Pick<TennisSession, "endsAt" | "status"> | null;
  nowMs?: number;
}): boolean {
  if (options.role === "admin") return true;
  if (options.role === "member") {
    if (options.session?.status === "canceled") return false;
    if (isSessionMemberBracketEditExpired(options.session, options.nowMs)) {
      return false;
    }
    return isMemberSessionParticipant(
      options.participants,
      options.sessionId,
      options.myMemberId
    );
  }
  return false;
}

export function isMatchScored(
  match: Pick<Match, "status" | "teamAScore" | "teamBScore">
): boolean {
  return (
    match.status === "completed" ||
    match.teamAScore != null ||
    match.teamBScore != null
  );
}

export function countSessionScoredMatches(
  matches: Match[],
  sessionId: number
): number {
  return matches.filter(
    (match) => match.sessionId === sessionId && isMatchScored(match)
  ).length;
}

export function replaceSessionMatchesInSnapshot(
  snapshot: ClubSnapshot,
  sessionId: number,
  newMatches: Match[]
): ClubSnapshot {
  const existingImpacts = snapshot.matches
    .filter((m) => m.sessionId === sessionId)
    .flatMap((m) => m.eloApplied ?? []);

  const rolledBackMembers = rollbackImpacts(snapshot.members, existingImpacts);
  const otherMatches = snapshot.matches.filter((m) => m.sessionId !== sessionId);

  return {
    ...snapshot,
    members: rolledBackMembers,
    matches: [...otherMatches, ...newMatches],
  };
}

export function replaceUnscoredSessionMatchesInSnapshot(
  snapshot: ClubSnapshot,
  sessionId: number,
  newUnscoredMatches: Match[]
): ClubSnapshot {
  const keptMatches = snapshot.matches.filter(
    (m) => m.sessionId !== sessionId || isMatchScored(m)
  );

  return {
    ...snapshot,
    matches: [...keptMatches, ...newUnscoredMatches],
  };
}

export function recordMatchScoreInSnapshot(
  snapshot: ClubSnapshot,
  matchId: number,
  teamAScore: number,
  teamBScore: number
): {
  snapshot: ClubSnapshot;
  match: Match;
  deltaA: number;
  deltaB: number;
} {
  if (
    !Number.isInteger(teamAScore) ||
    !Number.isInteger(teamBScore) ||
    teamAScore < 0 ||
    teamBScore < 0
  ) {
    throw new Error("점수는 0 이상의 정수로 입력해 주세요.");
  }

  const targetMatch = snapshot.matches.find((m) => m.id === matchId);
  if (!targetMatch) {
    throw new Error("경기를 찾을 수 없습니다.");
  }

  let nextMembers = rollbackImpacts(snapshot.members, targetMatch.eloApplied ?? []);
  const memberMap = new Map(nextMembers.map((m) => [m.id, m]));
  const participantMap = new Map(snapshot.participants.map((p) => [p.id, p]));

  const resolveMemberId = (participantId: number, explicitMemberId?: number | null) =>
    explicitMemberId ?? participantMap.get(participantId)?.memberId ?? null;

  const teamAPlayers = targetMatch.players.filter((p) => p.team === "A");
  const teamBPlayers = targetMatch.players.filter((p) => p.team === "B");

  const getPlayerElo = (participantId: number, ntrp: number, explicitMemberId?: number | null) => {
    const memberId = resolveMemberId(participantId, explicitMemberId);
    if (memberId != null) {
      const m = memberMap.get(memberId);
      if (m) return m.eloRating;
    }
    return ntrpToInitialElo(ntrp);
  };

  const teamAElo =
    teamAPlayers.length > 0
      ? teamAPlayers.reduce(
          (sum, p) => sum + getPlayerElo(p.participantId, p.ntrp, p.memberId),
          0
        ) / teamAPlayers.length
      : 1200;

  const teamBElo =
    teamBPlayers.length > 0
      ? teamBPlayers.reduce(
          (sum, p) => sum + getPlayerElo(p.participantId, p.ntrp, p.memberId),
          0
        ) / teamBPlayers.length
      : 1200;

  const { deltaA, deltaB, resultA, resultB } = calculateTeamEloDelta(
    teamAElo,
    teamBElo,
    teamAScore,
    teamBScore
  );

  const eloApplied: MatchEloImpact[] = [];
  const memberDeltas = new Map<number, { delta: number; result: "W" | "D" | "L" }>();

  for (const p of teamAPlayers) {
    const mid = resolveMemberId(p.participantId, p.memberId);
    if (mid != null && memberMap.has(mid) && !memberDeltas.has(mid)) {
      memberDeltas.set(mid, { delta: deltaA, result: resultA });
      eloApplied.push({ memberId: mid, delta: deltaA, result: resultA });
    }
  }
  for (const p of teamBPlayers) {
    const mid = resolveMemberId(p.participantId, p.memberId);
    if (mid != null && memberMap.has(mid) && !memberDeltas.has(mid)) {
      memberDeltas.set(mid, { delta: deltaB, result: resultB });
      eloApplied.push({ memberId: mid, delta: deltaB, result: resultB });
    }
  }

  nextMembers = nextMembers.map((member) => {
    const upd = memberDeltas.get(member.id);
    if (!upd) return member;
    return {
      ...member,
      eloRating: member.eloRating + upd.delta,
      wins: member.wins + (upd.result === "W" ? 1 : 0),
      draws: member.draws + (upd.result === "D" ? 1 : 0),
      losses: member.losses + (upd.result === "L" ? 1 : 0),
    };
  });

  const updatedMatch: Match = {
    ...targetMatch,
    teamAScore,
    teamBScore,
    status: "completed",
    eloApplied,
  };

  return {
    snapshot: {
      ...snapshot,
      members: nextMembers,
      matches: snapshot.matches.map((m) => (m.id === matchId ? updatedMatch : m)),
    },
    match: updatedMatch,
    deltaA,
    deltaB,
  };
}

export function normalizeAttendanceInput(
  input: UpdateParticipantAttendanceInput
): UpdateParticipantAttendanceInput {
  const availableFromRound =
    input.lateStatus === "none"
      ? null
      : Math.max(1, Math.min(10, Math.floor(input.availableFromRound ?? 2)));
  const availableUntilRound =
    input.earlyLeaveStatus === "none"
      ? null
      : input.availableUntilRound == null
        ? null
        : Math.max(1, Math.min(10, Math.floor(input.availableUntilRound)));

  if (
    availableFromRound != null &&
    availableUntilRound != null &&
    availableFromRound > availableUntilRound
  ) {
    throw new Error("지참 시작 라운드는 조퇴 종료 라운드보다 클 수 없습니다.");
  }

  return {
    lateStatus: input.lateStatus,
    earlyLeaveStatus: input.earlyLeaveStatus,
    availableFromRound,
    availableUntilRound,
  };
}

export const DEFAULT_PRE_NOTICE_AM_HOURS = 12;
export const DEFAULT_PRE_NOTICE_PM_HOURS = 2;
export const PRE_NOTICE_AM_HOUR_OPTIONS = [0, 1, 2, 3, 6, 12, 18, 24] as const;
export const PRE_NOTICE_PM_HOUR_OPTIONS = [0, 1, 2, 3, 4, 6, 12, 24] as const;

export interface SessionPreNoticePolicy {
  period: "am" | "pm";
  cutoffHours: number;
  deadlineMs: number;
  deadlineLabel: string;
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const KST_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

function clampPreNoticeHours(raw: number | null | undefined, fallback: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback;
  return Math.max(0, Math.min(48, Math.floor(raw)));
}

function formatKstDeadlineLabel(ms: number): string {
  const kst = new Date(ms + KST_OFFSET_MS);
  const month = kst.getUTCMonth() + 1;
  const day = kst.getUTCDate();
  const weekday = KST_WEEKDAYS[kst.getUTCDay()];
  const hh = String(kst.getUTCHours()).padStart(2, "0");
  const mm = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${month}. ${day}. (${weekday}) ${hh}:${mm}`;
}

export function getSessionPreNoticePolicy(
  session: Pick<TennisSession, "startsAt"> | null | undefined,
  club?: Pick<Club, "preNoticeAmHours" | "preNoticePmHours"> | null
): SessionPreNoticePolicy | null {
  if (!session?.startsAt) return null;
  const startsMs = Date.parse(session.startsAt);
  if (!Number.isFinite(startsMs)) return null;

  const kstHour = new Date(startsMs + KST_OFFSET_MS).getUTCHours();
  const period: "am" | "pm" = kstHour < 12 ? "am" : "pm";
  const cutoffHours =
    period === "am"
      ? clampPreNoticeHours(club?.preNoticeAmHours, DEFAULT_PRE_NOTICE_AM_HOURS)
      : clampPreNoticeHours(club?.preNoticePmHours, DEFAULT_PRE_NOTICE_PM_HOURS);
  const deadlineMs = startsMs - cutoffHours * 60 * 60 * 1000;

  return {
    period,
    cutoffHours,
    deadlineMs,
    deadlineLabel: formatKstDeadlineLabel(deadlineMs),
  };
}

export function isBeforePreNoticeDeadline(
  session: Pick<TennisSession, "startsAt"> | null | undefined,
  club?: Pick<Club, "preNoticeAmHours" | "preNoticePmHours"> | null,
  nowMs = Date.now()
): boolean {
  const policy = getSessionPreNoticePolicy(session, club);
  if (!policy) return false;
  return nowMs < policy.deadlineMs;
}

export function isBeforeSessionStart(
  session: Pick<TennisSession, "startsAt"> | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!session?.startsAt) return false;
  const startsMs = Date.parse(session.startsAt);
  if (!Number.isFinite(startsMs)) return false;
  return nowMs < startsMs;
}

export function resolveAttendanceStatusForToggle(
  existing: AttendanceNoticeKind | undefined,
  enabled: boolean,
  beforeDeadline: boolean
): AttendanceNoticeKind {
  if (!enabled) return "none";
  if (existing === "pre" || existing === "post") return existing;
  return beforeDeadline ? "pre" : "post";
}

export function resolveParticipantAttendanceNotice(
  participant: SessionParticipant,
  session: Pick<TennisSession, "startsAt"> | null | undefined,
  input: SetParticipantAttendanceNoticeInput,
  nowMs = Date.now(),
  club?: Pick<Club, "preNoticeAmHours" | "preNoticePmHours"> | null
): UpdateParticipantAttendanceInput {
  const beforeDeadline = isBeforePreNoticeDeadline(session, club, nowMs);
  return normalizeAttendanceInput({
    lateStatus: resolveAttendanceStatusForToggle(
      participant.lateStatus,
      input.isLate,
      beforeDeadline
    ),
    earlyLeaveStatus: resolveAttendanceStatusForToggle(
      participant.earlyLeaveStatus,
      input.isEarlyLeave,
      beforeDeadline
    ),
    availableFromRound: input.isLate ? input.availableFromRound : null,
    availableUntilRound: input.isEarlyLeave ? input.availableUntilRound : null,
  });
}

export function setParticipantAttendanceNoticeInSnapshot(
  snapshot: ClubSnapshot,
  participantId: number,
  input: SetParticipantAttendanceNoticeInput,
  nowMs = Date.now()
): { snapshot: ClubSnapshot; resolved: UpdateParticipantAttendanceInput } {
  const participant = snapshot.participants.find((p) => p.id === participantId);
  if (!participant) {
    throw new Error("참가자 정보를 찾을 수 없습니다.");
  }
  const session = snapshot.sessions.find((s) => s.id === participant.sessionId);
  if (!session) {
    throw new Error("모임 정보를 찾을 수 없습니다.");
  }
  if (session.status === "canceled") {
    throw new Error("취소된 모임은 지참·조퇴를 변경할 수 없습니다.");
  }
  const resolved = resolveParticipantAttendanceNotice(
    participant,
    session,
    input,
    nowMs,
    snapshot.club
  );
  return {
    snapshot: updateParticipantAttendanceInSnapshot(
      snapshot,
      participantId,
      resolved
    ),
    resolved,
  };
}

export function updateParticipantAttendanceInSnapshot(
  snapshot: ClubSnapshot,
  participantId: number,
  input: UpdateParticipantAttendanceInput
): ClubSnapshot {
  const exists = snapshot.participants.some((p) => p.id === participantId);
  if (!exists) {
    throw new Error("참가자 정보를 찾을 수 없습니다.");
  }
  const normalized = normalizeAttendanceInput(input);
  return {
    ...snapshot,
    participants: snapshot.participants.map((p) =>
      p.id === participantId
        ? {
            ...p,
            lateStatus: normalized.lateStatus,
            earlyLeaveStatus: normalized.earlyLeaveStatus,
            availableFromRound: normalized.availableFromRound,
            availableUntilRound: normalized.availableUntilRound,
          }
        : p
    ),
  };
}

export interface SessionStandingRow {
  participantId: number;
  displayName: string;
  gamesPlayed: number;
  scheduledGames: number;
  wins: number;
  draws: number;
  losses: number;
  gamesFor: number;
  gamesAgainst: number;
  diff: number;
  points: number;
}

export function computeSessionStandings(
  snapshot: ClubSnapshot,
  sessionId: number
): SessionStandingRow[] {
  const confirmedParticipants = snapshot.participants.filter(
    (p) => p.sessionId === sessionId && p.status === "confirmed"
  );
  const sessionMatches = snapshot.matches.filter((m) => m.sessionId === sessionId);

  if (confirmedParticipants.length === 0 && sessionMatches.length === 0) {
    return [];
  }

  const table = new Map<number, SessionStandingRow>();
  const ensureRow = (participantId: number, displayName: string): SessionStandingRow => {
    const existing = table.get(participantId);
    if (existing) return existing;
    const row: SessionStandingRow = {
      participantId,
      displayName,
      gamesPlayed: 0,
      scheduledGames: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      gamesFor: 0,
      gamesAgainst: 0,
      diff: 0,
      points: 0,
    };
    table.set(participantId, row);
    return row;
  };

  for (const participant of confirmedParticipants) {
    ensureRow(participant.id, participant.displayName);
  }

  const { win, draw, loss } = snapshot.club.scoringRules;

  for (const match of sessionMatches) {
    const isCompleted =
      match.status === "completed" &&
      match.teamAScore != null &&
      match.teamBScore != null;
    const scoreA = match.teamAScore ?? 0;
    const scoreB = match.teamBScore ?? 0;

    for (const player of match.players) {
      const existing = ensureRow(player.participantId, player.displayName);
      existing.scheduledGames += 1;

      if (!isCompleted) continue;

      existing.gamesPlayed += 1;
      const gf = player.team === "A" ? scoreA : scoreB;
      const ga = player.team === "A" ? scoreB : scoreA;
      const isWin = gf > ga;
      const isDraw = gf === ga;

      existing.gamesFor += gf;
      existing.gamesAgainst += ga;
      existing.diff = existing.gamesFor - existing.gamesAgainst;
      if (isWin) {
        existing.wins += 1;
        existing.points += win;
      } else if (isDraw) {
        existing.draws += 1;
        existing.points += draw;
      } else {
        existing.losses += 1;
        existing.points += loss;
      }
    }
  }

  return Array.from(table.values()).sort(
    (a, b) =>
      b.points - a.points ||
      b.diff - a.diff ||
      b.gamesFor - a.gamesFor ||
      b.gamesPlayed - a.gamesPlayed ||
      b.scheduledGames - a.scheduledGames ||
      a.displayName.localeCompare(b.displayName, "ko")
  );
}

export interface MemberMatchParticipantRef {
  memberId: number | null;
  displayName: string;
}

export interface MemberRecentMatch {
  matchId: number;
  sessionId: number;
  sessionTitle: string;
  startsAt: string;
  roundNo: number;
  courtNo: number;
  partners: string[];
  opponents: string[];
  partnerEntries: MemberMatchParticipantRef[];
  opponentEntries: MemberMatchParticipantRef[];
  myScore: number;
  oppScore: number;
  result: "W" | "D" | "L";
  eloDelta: number | null;
}

export interface MemberRelationStat {
  key: string;
  memberId: number | null;
  displayName: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
}

export interface MemberSessionHistoryItem {
  participantId: number;
  sessionId: number;
  sessionTitle: string;
  startsAt: string;
  location: string;
  sessionStatus: SessionStatus;
  participantStatus: ParticipantStatus;
  gamesPlayed: number;
  scheduledGames: number;
  lateStatus: AttendanceNoticeKind;
  earlyLeaveStatus: AttendanceNoticeKind;
  cancelStatus: AttendanceNoticeKind;
  availableFromRound: number | null;
  availableUntilRound: number | null;
}

export interface MemberAttendanceSummary {
  participationCount: number;
  postLateCount: number;
  postEarlyLeaveCount: number;
  postCancelCount: number;
  preLateCount: number;
  preEarlyLeaveCount: number;
  preCancelCount: number;
  sessionHistory: MemberSessionHistoryItem[];
}

export interface MemberProfileStats {
  member: MemberStats;
  attendance: MemberAttendanceSummary;
  recentMatches: MemberRecentMatch[];
  bestPartners: MemberRelationStat[];
  rivals: MemberRelationStat[];
}

export function computeMemberAttendanceSummary(
  snapshot: ClubSnapshot,
  memberId: number
): MemberAttendanceSummary {
  const sessionMap = new Map(snapshot.sessions.map((s) => [s.id, s]));
  const matchesBySession = new Map<number, Match[]>();
  for (const m of snapshot.matches) {
    const list = matchesBySession.get(m.sessionId) ?? [];
    list.push(m);
    matchesBySession.set(m.sessionId, list);
  }

  const sessionHistory: MemberSessionHistoryItem[] = [];
  let participationCount = 0;
  let postLateCount = 0;
  let postEarlyLeaveCount = 0;
  let postCancelCount = 0;
  let preLateCount = 0;
  let preEarlyLeaveCount = 0;
  let preCancelCount = 0;

  for (const p of snapshot.participants) {
    if (p.memberId !== memberId) continue;
    const session = sessionMap.get(p.sessionId);
    if (!session || session.status === "canceled") continue;

    if (p.status === "canceled") {
      const cancelStatus: AttendanceNoticeKind = p.cancelStatus ?? "none";
      if (cancelStatus === "post") {
        postCancelCount += 1;
        sessionHistory.push({
          participantId: p.id,
          sessionId: session.id,
          sessionTitle: session.title,
          startsAt: session.startsAt,
          location: session.location,
          sessionStatus: session.status,
          participantStatus: "canceled",
          gamesPlayed: 0,
          scheduledGames: 0,
          lateStatus: "none",
          earlyLeaveStatus: "none",
          cancelStatus: "post",
          availableFromRound: null,
          availableUntilRound: null,
        });
      } else if (cancelStatus === "pre") {
        preCancelCount += 1;
      }
      continue;
    }

    if (p.status !== "confirmed") continue;
    participationCount += 1;

    const lateStatus: AttendanceNoticeKind = p.lateStatus ?? "none";
    const earlyLeaveStatus: AttendanceNoticeKind = p.earlyLeaveStatus ?? "none";
    if (lateStatus === "post") postLateCount += 1;
    else if (lateStatus === "pre") preLateCount += 1;
    if (earlyLeaveStatus === "post") postEarlyLeaveCount += 1;
    else if (earlyLeaveStatus === "pre") preEarlyLeaveCount += 1;

    const sessionMatches = matchesBySession.get(session.id) ?? [];
    let scheduledGames = 0;
    let gamesPlayed = 0;
    for (const m of sessionMatches) {
      const participated = m.players.some(
        (pl) =>
          pl.participantId === p.id ||
          (pl.memberId != null && pl.memberId === memberId)
      );
      if (!participated) continue;
      scheduledGames += 1;
      if (
        m.status === "completed" &&
        m.teamAScore != null &&
        m.teamBScore != null
      ) {
        gamesPlayed += 1;
      }
    }

    sessionHistory.push({
      participantId: p.id,
      sessionId: session.id,
      sessionTitle: session.title,
      startsAt: session.startsAt,
      location: session.location,
      sessionStatus: session.status,
      participantStatus: "confirmed",
      gamesPlayed,
      scheduledGames,
      lateStatus,
      earlyLeaveStatus,
      cancelStatus: "none",
      availableFromRound: p.availableFromRound ?? null,
      availableUntilRound: p.availableUntilRound ?? null,
    });
  }

  sessionHistory.sort(
    (a, b) =>
      b.startsAt.localeCompare(a.startsAt) || b.sessionId - a.sessionId
  );

  return {
    participationCount,
    postLateCount,
    postEarlyLeaveCount,
    postCancelCount,
    preLateCount,
    preEarlyLeaveCount,
    preCancelCount,
    sessionHistory,
  };
}

export function computeClubAttendanceSummaryMap(
  snapshot: ClubSnapshot
): Map<number, MemberAttendanceSummary> {
  const result = new Map<number, MemberAttendanceSummary>();
  for (const m of snapshot.members) {
    result.set(m.id, computeMemberAttendanceSummary(snapshot, m.id));
  }
  return result;
}

export function computeMemberProfileStats(
  snapshot: ClubSnapshot,
  memberId: number
): MemberProfileStats | null {
  const rankings = computeMemberRankings(
    snapshot.members,
    snapshot.club.scoringRules,
    "elo"
  );
  const member = rankings.find((m) => m.id === memberId);
  if (!member) return null;

  const participantMap = new Map(snapshot.participants.map((p) => [p.id, p]));
  const memberById = new Map(snapshot.members.map((m) => [m.id, m]));
  const sessionMap = new Map(snapshot.sessions.map((s) => [s.id, s]));

  const resolveMemberId = (participantId: number, explicitMemberId?: number | null) =>
    explicitMemberId ?? participantMap.get(participantId)?.memberId ?? null;

  const resolveCurrentName = (participantId: number, fallback: string, explicitMemberId?: number | null) => {
    const resolvedId = resolveMemberId(participantId, explicitMemberId);
    return (resolvedId != null ? memberById.get(resolvedId)?.nickname : null) ?? fallback;
  };

  const partnerAgg = new Map<
    string,
    { memberId: number | null; displayName: string; games: number; wins: number; draws: number; losses: number }
  >();
  const rivalAgg = new Map<
    string,
    { memberId: number | null; displayName: string; games: number; wins: number; draws: number; losses: number }
  >();
  const recentMatches: MemberRecentMatch[] = [];

  for (const match of snapshot.matches) {
    if (
      match.status !== "completed" ||
      match.teamAScore == null ||
      match.teamBScore == null
    ) {
      continue;
    }

    const me = match.players.find(
      (p) => resolveMemberId(p.participantId, p.memberId) === memberId
    );
    if (!me) continue;

    const session = sessionMap.get(match.sessionId);
    const myScore = me.team === "A" ? match.teamAScore : match.teamBScore;
    const oppScore = me.team === "A" ? match.teamBScore : match.teamAScore;
    const result: "W" | "D" | "L" =
      myScore > oppScore ? "W" : myScore < oppScore ? "L" : "D";

    const teammates = match.players.filter(
      (p) => p.team === me.team && p.participantId !== me.participantId
    );
    const opponents = match.players.filter((p) => p.team !== me.team);

    for (const mate of teammates) {
      const mateMemberId = resolveMemberId(mate.participantId, mate.memberId);
      const mateName = resolveCurrentName(mate.participantId, mate.displayName, mate.memberId);
      const key = mateMemberId != null ? `m:${mateMemberId}` : `n:${mateName}`;
      const row = partnerAgg.get(key) ?? {
        memberId: mateMemberId,
        displayName: mateName,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
      };
      row.games += 1;
      if (result === "W") row.wins += 1;
      else if (result === "D") row.draws += 1;
      else row.losses += 1;
      partnerAgg.set(key, row);
    }

    for (const opp of opponents) {
      const oppMemberId = resolveMemberId(opp.participantId, opp.memberId);
      const oppName = resolveCurrentName(opp.participantId, opp.displayName, opp.memberId);
      const key = oppMemberId != null ? `m:${oppMemberId}` : `n:${oppName}`;
      const row = rivalAgg.get(key) ?? {
        memberId: oppMemberId,
        displayName: oppName,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
      };
      row.games += 1;
      if (result === "W") row.wins += 1;
      else if (result === "D") row.draws += 1;
      else row.losses += 1;
      rivalAgg.set(key, row);
    }

    const eloImpact = match.eloApplied?.find((imp) => imp.memberId === memberId);

    const partnerEntries: MemberMatchParticipantRef[] = teammates.map((t) => ({
      memberId: resolveMemberId(t.participantId, t.memberId),
      displayName: resolveCurrentName(t.participantId, t.displayName, t.memberId),
    }));
    const opponentEntries: MemberMatchParticipantRef[] = opponents.map((o) => ({
      memberId: resolveMemberId(o.participantId, o.memberId),
      displayName: resolveCurrentName(o.participantId, o.displayName, o.memberId),
    }));

    recentMatches.push({
      matchId: match.id,
      sessionId: match.sessionId,
      sessionTitle: session?.title ?? `모임 #${match.sessionId}`,
      startsAt: session?.startsAt ?? "",
      roundNo: match.roundNo,
      courtNo: match.courtNo,
      partners: partnerEntries.map((p) => p.displayName),
      opponents: opponentEntries.map((o) => o.displayName),
      partnerEntries,
      opponentEntries,
      myScore,
      oppScore,
      result,
      eloDelta: eloImpact ? eloImpact.delta : null,
    });
  }

  recentMatches.sort(
    (a, b) =>
      b.startsAt.localeCompare(a.startsAt) ||
      b.roundNo - a.roundNo ||
      b.courtNo - a.courtNo
  );

  const toRelationList = (
    map: Map<
      string,
      { memberId: number | null; displayName: string; games: number; wins: number; draws: number; losses: number }
    >
  ): MemberRelationStat[] =>
    Array.from(map.entries()).map(([key, row]) => ({
      key,
      ...row,
      winRate: row.games > 0 ? Math.round((row.wins / row.games) * 100) : 0,
    }));

  const bestPartners = toRelationList(partnerAgg)
    .sort((a, b) => b.winRate - a.winRate || b.games - a.games || b.wins - a.wins)
    .slice(0, 3);

  const rivals = toRelationList(rivalAgg)
    .sort((a, b) => b.games - a.games || b.wins - a.wins)
    .slice(0, 5);

  return {
    member,
    attendance: computeMemberAttendanceSummary(snapshot, memberId),
    recentMatches,
    bestPartners,
    rivals,
  };
}
