import { computeMemberRankings } from "@/lib/demo-data";
import type {
  ClubMember,
  ClubSnapshot,
  DemoRole,
  Match,
  MatchEloImpact,
  MatchFormat,
  MatchPlayer,
  MemberStats,
  SessionParticipant,
  TennisSession,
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

export interface SessionStandingRow {
  participantId: number;
  displayName: string;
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
  const completedMatches = snapshot.matches.filter(
    (m) =>
      m.sessionId === sessionId &&
      m.status === "completed" &&
      m.teamAScore != null &&
      m.teamBScore != null
  );

  if (completedMatches.length === 0) return [];

  const table = new Map<number, SessionStandingRow>();
  const { win, draw, loss } = snapshot.club.scoringRules;

  for (const match of completedMatches) {
    const scoreA = match.teamAScore ?? 0;
    const scoreB = match.teamBScore ?? 0;

    for (const player of match.players) {
      const existing = table.get(player.participantId) ?? {
        participantId: player.participantId,
        displayName: player.displayName,
        wins: 0,
        draws: 0,
        losses: 0,
        gamesFor: 0,
        gamesAgainst: 0,
        diff: 0,
        points: 0,
      };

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

      table.set(player.participantId, existing);
    }
  }

  return Array.from(table.values()).sort(
    (a, b) =>
      b.points - a.points ||
      b.diff - a.diff ||
      b.gamesFor - a.gamesFor ||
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

export interface MemberProfileStats {
  member: MemberStats;
  recentMatches: MemberRecentMatch[];
  bestPartners: MemberRelationStat[];
  rivals: MemberRelationStat[];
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
    recentMatches,
    bestPartners,
    rivals,
  };
}
