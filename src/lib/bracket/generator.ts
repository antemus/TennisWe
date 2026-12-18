import type { Gender, Match, MatchFormat, MatchPlayer } from "@/types/domain";

export interface BracketPlayerInput {
  participantId: number;
  memberId?: number | null;
  displayName: string;
  gender: Gender;
  ntrp: number;
  eloRating: number;
  availableFromRound?: number | null;
  availableUntilRound?: number | null;
}

export function isPlayerAvailableInRound(
  player: Pick<BracketPlayerInput, "availableFromRound" | "availableUntilRound">,
  roundNo: number
): boolean {
  const from = player.availableFromRound ?? 1;
  const until = player.availableUntilRound ?? Number.POSITIVE_INFINITY;
  return roundNo >= from && roundNo <= until;
}

export interface GenerateBracketOptions {
  sessionId: number;
  format: MatchFormat;
  rounds: number;
  courtCount: number;
  startMatchId: number;
  seed?: number;
  lockedMatches?: Match[];
}

export interface BracketFairnessSummary {
  minGames: number;
  maxGames: number;
  partnerRepeats: number;
  totalMatches: number;
  playerGameCounts: {
    participantId: number;
    displayName: string;
    games: number;
  }[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function incrementMap(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function selectRoundPlayers(
  players: BracketPlayerInput[],
  needCount: number,
  gamesPlayed: Map<number, number>,
  rng: () => number
): BracketPlayerInput[] {
  const shuffled = shuffleWithRng(players, rng);
  shuffled.sort((a, b) => {
    const ga = gamesPlayed.get(a.participantId) ?? 0;
    const gb = gamesPlayed.get(b.participantId) ?? 0;
    return ga - gb;
  });
  return shuffled.slice(0, needCount);
}

function selectMixedRoundPlayers(
  players: BracketPlayerInput[],
  activeCourts: number,
  gamesPlayed: Map<number, number>,
  rng: () => number
): BracketPlayerInput[] {
  const perGender = 2 * activeCourts;
  const males = shuffleWithRng(
    players.filter((p) => p.gender === "M"),
    rng
  ).sort(
    (a, b) =>
      (gamesPlayed.get(a.participantId) ?? 0) - (gamesPlayed.get(b.participantId) ?? 0)
  );
  const females = shuffleWithRng(
    players.filter((p) => p.gender === "F"),
    rng
  ).sort(
    (a, b) =>
      (gamesPlayed.get(a.participantId) ?? 0) - (gamesPlayed.get(b.participantId) ?? 0)
  );

  if (males.length >= perGender && females.length >= perGender) {
    return [...males.slice(0, perGender), ...females.slice(0, perGender)];
  }
  return selectRoundPlayers(players, 4 * activeCourts, gamesPlayed, rng);
}

interface QuartetSplit {
  teamA: [BracketPlayerInput, BracketPlayerInput];
  teamB: [BracketPlayerInput, BracketPlayerInput];
  cost: number;
}

function evaluateBestSplit(
  quartet: [
    BracketPlayerInput,
    BracketPlayerInput,
    BracketPlayerInput,
    BracketPlayerInput,
  ],
  partnerCounts: Map<string, number>,
  opponentCounts: Map<string, number>,
  format: MatchFormat,
  preferMixed: boolean,
  tierMap: Map<number, "A" | "B">
): QuartetSplit {
  const [p0, p1, p2, p3] = quartet;
  const candidates: [
    [BracketPlayerInput, BracketPlayerInput],
    [BracketPlayerInput, BracketPlayerInput],
  ][] = [
    [
      [p0, p1],
      [p2, p3],
    ],
    [
      [p0, p2],
      [p1, p3],
    ],
    [
      [p0, p3],
      [p1, p2],
    ],
  ];

  const eloWeight = format === "balanced" ? 0.65 : 0.05;
  let best: QuartetSplit | null = null;

  for (const [teamA, teamB] of candidates) {
    const pA = partnerCounts.get(pairKey(teamA[0].participantId, teamA[1].participantId)) ?? 0;
    const pB = partnerCounts.get(pairKey(teamB[0].participantId, teamB[1].participantId)) ?? 0;

    const oppPairs = [
      pairKey(teamA[0].participantId, teamB[0].participantId),
      pairKey(teamA[0].participantId, teamB[1].participantId),
      pairKey(teamA[1].participantId, teamB[0].participantId),
      pairKey(teamA[1].participantId, teamB[1].participantId),
    ];
    const oppCost = oppPairs.reduce((sum, key) => sum + (opponentCounts.get(key) ?? 0), 0);

    const eloA = (teamA[0].eloRating + teamA[1].eloRating) / 2;
    const eloB = (teamB[0].eloRating + teamB[1].eloRating) / 2;
    const eloGap = Math.abs(eloA - eloB) * eloWeight;

    let formatPenalty = 0;
    if (format === "hanul") {
      if (preferMixed) {
        const aMixed = teamA[0].gender !== teamA[1].gender;
        const bMixed = teamB[0].gender !== teamB[1].gender;
        if (!aMixed || !bMixed) formatPenalty += 500;
      } else {
        const aTierSplit = tierMap.get(teamA[0].participantId) !== tierMap.get(teamA[1].participantId);
        const bTierSplit = tierMap.get(teamB[0].participantId) !== tierMap.get(teamB[1].participantId);
        if (!aTierSplit || !bTierSplit) formatPenalty += 250;
      }
    }

    const cost = (pA + pB) * 100 + oppCost * 20 + eloGap + formatPenalty;
    if (!best || cost < best.cost) {
      best = { teamA, teamB, cost };
    }
  }

  return best!;
}

function buildDoublesMatchPlayers(
  teamA: [BracketPlayerInput, BracketPlayerInput],
  teamB: [BracketPlayerInput, BracketPlayerInput]
): MatchPlayer[] {
  return [
    {
      participantId: teamA[0].participantId,
      memberId: teamA[0].memberId ?? null,
      displayName: teamA[0].displayName,
      ntrp: teamA[0].ntrp,
      team: "A",
      slot: 1,
    },
    {
      participantId: teamA[1].participantId,
      memberId: teamA[1].memberId ?? null,
      displayName: teamA[1].displayName,
      ntrp: teamA[1].ntrp,
      team: "A",
      slot: 2,
    },
    {
      participantId: teamB[0].participantId,
      memberId: teamB[0].memberId ?? null,
      displayName: teamB[0].displayName,
      ntrp: teamB[0].ntrp,
      team: "B",
      slot: 1,
    },
    {
      participantId: teamB[1].participantId,
      memberId: teamB[1].memberId ?? null,
      displayName: teamB[1].displayName,
      ntrp: teamB[1].ntrp,
      team: "B",
      slot: 2,
    },
  ];
}

function generateFixedDoublesMatches(
  players: BracketPlayerInput[],
  options: GenerateBracketOptions,
  rng: () => number
): Match[] {
  const hasCustomAvailability = players.some(
    (p) => p.availableFromRound != null || p.availableUntilRound != null
  );
  const teams: [BracketPlayerInput, BracketPlayerInput][] = [];

  if (!hasCustomAvailability) {
    const sorted = [...players].sort(
      (a, b) => b.eloRating - a.eloRating || b.ntrp - a.ntrp
    );
    const teamCount = Math.floor(sorted.length / 2);
    for (let i = 0; i < teamCount; i++) {
      teams.push([sorted[i], sorted[sorted.length - 1 - i]]);
    }
  } else {
    const groups = new Map<string, BracketPlayerInput[]>();
    for (const p of players) {
      const key = `${p.availableFromRound ?? 1}:${p.availableUntilRound ?? 99}`;
      const list = groups.get(key) ?? [];
      list.push(p);
      groups.set(key, list);
    }

    const leftovers: BracketPlayerInput[] = [];
    for (const group of groups.values()) {
      const sorted = [...group].sort(
        (a, b) => b.eloRating - a.eloRating || b.ntrp - a.ntrp
      );
      let left = 0;
      let right = sorted.length - 1;
      while (left < right) {
        teams.push([sorted[left], sorted[right]]);
        left++;
        right--;
      }
      if (left === right) {
        leftovers.push(sorted[left]);
      }
    }

    const sortedLeftovers = leftovers.sort(
      (a, b) => b.eloRating - a.eloRating || b.ntrp - a.ntrp
    );
    for (let i = 0; i + 1 < sortedLeftovers.length; i += 2) {
      teams.push([sortedLeftovers[i], sortedLeftovers[i + 1]]);
    }
  }

  const teamGames = new Map<number, number>();
  const matchupCounts = new Map<string, number>();
  const lockedMatches = options.lockedMatches ?? [];
  const teamIndexByPairKey = new Map<string, number>();
  teams.forEach((pair, idx) => {
    teamIndexByPairKey.set(
      pairKey(pair[0].participantId, pair[1].participantId),
      idx
    );
  });
  for (const locked of lockedMatches) {
    const teamA = locked.players.filter((p) => p.team === "A");
    const teamB = locked.players.filter((p) => p.team === "B");
    const idxA =
      teamA.length === 2
        ? teamIndexByPairKey.get(pairKey(teamA[0].participantId, teamA[1].participantId))
        : undefined;
    const idxB =
      teamB.length === 2
        ? teamIndexByPairKey.get(pairKey(teamB[0].participantId, teamB[1].participantId))
        : undefined;
    if (idxA !== undefined) {
      teamGames.set(idxA, (teamGames.get(idxA) ?? 0) + 1);
    }
    if (idxB !== undefined) {
      teamGames.set(idxB, (teamGames.get(idxB) ?? 0) + 1);
    }
    if (idxA !== undefined && idxB !== undefined) {
      incrementMap(matchupCounts, pairKey(idxA, idxB));
    }
  }

  const matches: Match[] = [];
  let matchId = options.startMatchId;

  for (let roundNo = 1; roundNo <= options.rounds; roundNo++) {
    const lockedInRound = lockedMatches.filter((m) => m.roundNo === roundNo);
    const usedPlayerIds = new Set(
      lockedInRound.flatMap((m) => m.players.map((p) => p.participantId))
    );
    const usedCourts = new Set(lockedInRound.map((m) => m.courtNo));
    const availableCourtNos = Array.from(
      { length: options.courtCount },
      (_, idx) => idx + 1
    ).filter((c) => !usedCourts.has(c));
    if (availableCourtNos.length === 0) {
      continue;
    }

    const availableTeamIndices = teams
      .map((pair, idx) => ({ pair, idx }))
      .filter(
        ({ pair }) =>
          !usedPlayerIds.has(pair[0].participantId) &&
          !usedPlayerIds.has(pair[1].participantId) &&
          isPlayerAvailableInRound(pair[0], roundNo) &&
          isPlayerAvailableInRound(pair[1], roundNo)
      )
      .map(({ idx }) => idx);

    const activeCourts = Math.min(
      availableCourtNos.length,
      Math.floor(availableTeamIndices.length / 2)
    );
    if (activeCourts < 1) {
      continue;
    }

    const teamIndices = shuffleWithRng(availableTeamIndices, rng).sort(
      (a, b) => (teamGames.get(a) ?? 0) - (teamGames.get(b) ?? 0)
    );
    const selected = teamIndices.slice(0, activeCourts * 2);

    let bestPairs: [number, number][] = [];
    let bestCost = Number.POSITIVE_INFINITY;

    for (let attempt = 0; attempt < 40; attempt++) {
      const candidate = shuffleWithRng(selected, rng);
      const pairs: [number, number][] = [];
      let totalCost = 0;
      for (let c = 0; c < activeCourts; c++) {
        const tA = candidate[c * 2];
        const tB = candidate[c * 2 + 1];
        pairs.push([tA, tB]);
        const repeats = matchupCounts.get(pairKey(tA, tB)) ?? 0;
        const eloA = (teams[tA][0].eloRating + teams[tA][1].eloRating) / 2;
        const eloB = (teams[tB][0].eloRating + teams[tB][1].eloRating) / 2;
        totalCost += repeats * 100 + Math.abs(eloA - eloB) * 0.1;
      }
      if (totalCost < bestCost) {
        bestCost = totalCost;
        bestPairs = pairs;
      }
    }

    bestPairs.forEach(([tA, tB], idx) => {
      teamGames.set(tA, (teamGames.get(tA) ?? 0) + 1);
      teamGames.set(tB, (teamGames.get(tB) ?? 0) + 1);
      incrementMap(matchupCounts, pairKey(tA, tB));

      matches.push({
        id: matchId++,
        sessionId: options.sessionId,
        roundNo,
        courtNo: availableCourtNos[idx],
        format: "fixed_doubles",
        teamAScore: null,
        teamBScore: null,
        status: "scheduled",
        players: buildDoublesMatchPlayers(teams[tA], teams[tB]),
      });
    });
  }

  return matches;
}

function generateSinglesMatches(
  players: BracketPlayerInput[],
  options: GenerateBracketOptions,
  rng: () => number
): Match[] {
  const gamesPlayed = new Map<number, number>();
  const opponentCounts = new Map<string, number>();
  const lockedMatches = options.lockedMatches ?? [];
  for (const locked of lockedMatches) {
    for (const p of locked.players) {
      gamesPlayed.set(p.participantId, (gamesPlayed.get(p.participantId) ?? 0) + 1);
    }
    const teamA = locked.players.filter((p) => p.team === "A");
    const teamB = locked.players.filter((p) => p.team === "B");
    for (const a of teamA) {
      for (const b of teamB) {
        incrementMap(opponentCounts, pairKey(a.participantId, b.participantId));
      }
    }
  }
  const matches: Match[] = [];
  let matchId = options.startMatchId;

  for (let roundNo = 1; roundNo <= options.rounds; roundNo++) {
    const lockedInRound = lockedMatches.filter((m) => m.roundNo === roundNo);
    const usedPlayerIds = new Set(
      lockedInRound.flatMap((m) => m.players.map((p) => p.participantId))
    );
    const usedCourts = new Set(lockedInRound.map((m) => m.courtNo));
    const availableCourtNos = Array.from(
      { length: options.courtCount },
      (_, idx) => idx + 1
    ).filter((c) => !usedCourts.has(c));
    if (availableCourtNos.length === 0) {
      continue;
    }

    const roundPlayers = players.filter(
      (p) =>
        !usedPlayerIds.has(p.participantId) &&
        isPlayerAvailableInRound(p, roundNo)
    );
    const activeCourts = Math.min(
      availableCourtNos.length,
      Math.floor(roundPlayers.length / 2)
    );
    if (activeCourts < 1) {
      continue;
    }

    const selected = selectRoundPlayers(
      roundPlayers,
      activeCourts * 2,
      gamesPlayed,
      rng
    );

    let bestPairs: [BracketPlayerInput, BracketPlayerInput][] = [];
    let bestCost = Number.POSITIVE_INFINITY;

    for (let attempt = 0; attempt < 50; attempt++) {
      const candidate = shuffleWithRng(selected, rng);
      const pairs: [BracketPlayerInput, BracketPlayerInput][] = [];
      let totalCost = 0;
      for (let c = 0; c < activeCourts; c++) {
        const pA = candidate[c * 2];
        const pB = candidate[c * 2 + 1];
        pairs.push([pA, pB]);
        const repeats = opponentCounts.get(pairKey(pA.participantId, pB.participantId)) ?? 0;
        totalCost += repeats * 100 + Math.abs(pA.eloRating - pB.eloRating) * 0.2;
      }
      if (totalCost < bestCost) {
        bestCost = totalCost;
        bestPairs = pairs;
      }
    }

    bestPairs.forEach(([pA, pB], idx) => {
      gamesPlayed.set(pA.participantId, (gamesPlayed.get(pA.participantId) ?? 0) + 1);
      gamesPlayed.set(pB.participantId, (gamesPlayed.get(pB.participantId) ?? 0) + 1);
      incrementMap(opponentCounts, pairKey(pA.participantId, pB.participantId));

      matches.push({
        id: matchId++,
        sessionId: options.sessionId,
        roundNo,
        courtNo: availableCourtNos[idx],
        format: "singles",
        teamAScore: null,
        teamBScore: null,
        status: "scheduled",
        players: [
          {
            participantId: pA.participantId,
            memberId: pA.memberId ?? null,
            displayName: pA.displayName,
            ntrp: pA.ntrp,
            team: "A",
            slot: 1,
          },
          {
            participantId: pB.participantId,
            memberId: pB.memberId ?? null,
            displayName: pB.displayName,
            ntrp: pB.ntrp,
            team: "B",
            slot: 1,
          },
        ],
      });
    });
  }

  return matches;
}

export function generateBracketMatches(
  players: BracketPlayerInput[],
  options: GenerateBracketOptions
): Match[] {
  const minPlayers = options.format === "singles" ? 2 : 4;
  if (players.length < minPlayers) {
    throw new Error(
      options.format === "singles"
        ? "단식 대진표는 최소 2명의 확정 참가자가 필요합니다."
        : "복식 대진표는 최소 4명의 확정 참가자가 필요합니다."
    );
  }

  const rounds = Math.max(1, Math.min(10, Math.floor(options.rounds)));
  const seed = options.seed ?? Date.now();
  const rng = mulberry32(seed);
  const normalizedOptions: GenerateBracketOptions = { ...options, rounds };

  const lockedMatches = options.lockedMatches ?? [];
  const noSlotErrorMsg =
    lockedMatches.length > 0
      ? "점수가 기록되지 않은 남은 경기 슬롯이 없습니다. 라운드 수나 코트 수를 늘린 뒤 다시 시도해 주세요."
      : "지참·조퇴 설정으로 인해 경기를 편성할 수 있는 라운드가 없습니다. 참여 가능 라운드를 확인해 주세요.";

  if (options.format === "fixed_doubles") {
    const fixedMatches = generateFixedDoublesMatches(players, normalizedOptions, rng);
    if (fixedMatches.length === 0) {
      throw new Error(noSlotErrorMsg);
    }
    return fixedMatches;
  }
  if (options.format === "singles") {
    const singlesMatches = generateSinglesMatches(players, normalizedOptions, rng);
    if (singlesMatches.length === 0) {
      throw new Error(noSlotErrorMsg);
    }
    return singlesMatches;
  }

  const gamesPlayed = new Map<number, number>();
  const partnerCounts = new Map<string, number>();
  const opponentCounts = new Map<string, number>();

  for (const locked of lockedMatches) {
    for (const p of locked.players) {
      gamesPlayed.set(p.participantId, (gamesPlayed.get(p.participantId) ?? 0) + 1);
    }
    const teamA = locked.players.filter((p) => p.team === "A");
    const teamB = locked.players.filter((p) => p.team === "B");
    if (teamA.length === 2) {
      incrementMap(partnerCounts, pairKey(teamA[0].participantId, teamA[1].participantId));
    }
    if (teamB.length === 2) {
      incrementMap(partnerCounts, pairKey(teamB[0].participantId, teamB[1].participantId));
    }
    for (const a of teamA) {
      for (const b of teamB) {
        incrementMap(opponentCounts, pairKey(a.participantId, b.participantId));
      }
    }
  }

  const sortedByRating = [...players].sort((a, b) => b.eloRating - a.eloRating);
  const tierMap = new Map<number, "A" | "B">();
  sortedByRating.forEach((p, idx) => {
    tierMap.set(p.participantId, idx < sortedByRating.length / 2 ? "A" : "B");
  });

  const matches: Match[] = [];
  let matchId = options.startMatchId;

  for (let roundNo = 1; roundNo <= rounds; roundNo++) {
    const lockedInRound = lockedMatches.filter((m) => m.roundNo === roundNo);
    const usedPlayerIds = new Set(
      lockedInRound.flatMap((m) => m.players.map((p) => p.participantId))
    );
    const usedCourts = new Set(lockedInRound.map((m) => m.courtNo));
    const availableCourtNos = Array.from(
      { length: options.courtCount },
      (_, idx) => idx + 1
    ).filter((c) => !usedCourts.has(c));
    if (availableCourtNos.length === 0) {
      continue;
    }

    const roundPlayers = players.filter(
      (p) =>
        !usedPlayerIds.has(p.participantId) &&
        isPlayerAvailableInRound(p, roundNo)
    );
    const activeCourts = Math.min(
      availableCourtNos.length,
      Math.floor(roundPlayers.length / 4)
    );
    if (activeCourts < 1) {
      continue;
    }

    const roundMaleCount = roundPlayers.filter((p) => p.gender === "M").length;
    const roundFemaleCount = roundPlayers.filter((p) => p.gender === "F").length;
    const roundPreferMixed =
      options.format === "hanul" && roundMaleCount >= 2 && roundFemaleCount >= 2;

    const selected =
      options.format === "hanul" && roundPreferMixed
        ? selectMixedRoundPlayers(roundPlayers, activeCourts, gamesPlayed, rng)
        : selectRoundPlayers(roundPlayers, activeCourts * 4, gamesPlayed, rng);

    let bestSplits: QuartetSplit[] = [];
    let bestRoundCost = Number.POSITIVE_INFINITY;

    const attempts = activeCourts === 1 ? 15 : 70;
    for (let attempt = 0; attempt < attempts; attempt++) {
      let candidate: BracketPlayerInput[];
      if (options.format === "hanul" && roundPreferMixed) {
        // Keep 2M+2F per court whenever enough mixed players exist
        const males = shuffleWithRng(
          selected.filter((p) => p.gender === "M"),
          rng
        );
        const females = shuffleWithRng(
          selected.filter((p) => p.gender === "F"),
          rng
        );
        if (males.length >= activeCourts * 2 && females.length >= activeCourts * 2) {
          candidate = [];
          for (let c = 0; c < activeCourts; c++) {
            candidate.push(
              males[c * 2],
              males[c * 2 + 1],
              females[c * 2],
              females[c * 2 + 1]
            );
          }
        } else {
          candidate = shuffleWithRng(selected, rng);
        }
      } else {
        candidate = shuffleWithRng(selected, rng);
      }

      const splits: QuartetSplit[] = [];
      let roundCost = 0;
      for (let c = 0; c < activeCourts; c++) {
        const split = evaluateBestSplit(
          [
            candidate[c * 4],
            candidate[c * 4 + 1],
            candidate[c * 4 + 2],
            candidate[c * 4 + 3],
          ],
          partnerCounts,
          opponentCounts,
          options.format,
          roundPreferMixed,
          tierMap
        );
        splits.push(split);
        roundCost += split.cost;
      }

      if (roundCost < bestRoundCost) {
        bestRoundCost = roundCost;
        bestSplits = splits;
      }
    }

    bestSplits.forEach((split, idx) => {
      const { teamA, teamB } = split;
      [teamA[0], teamA[1], teamB[0], teamB[1]].forEach((p) => {
        gamesPlayed.set(p.participantId, (gamesPlayed.get(p.participantId) ?? 0) + 1);
      });
      incrementMap(partnerCounts, pairKey(teamA[0].participantId, teamA[1].participantId));
      incrementMap(partnerCounts, pairKey(teamB[0].participantId, teamB[1].participantId));
      incrementMap(opponentCounts, pairKey(teamA[0].participantId, teamB[0].participantId));
      incrementMap(opponentCounts, pairKey(teamA[0].participantId, teamB[1].participantId));
      incrementMap(opponentCounts, pairKey(teamA[1].participantId, teamB[0].participantId));
      incrementMap(opponentCounts, pairKey(teamA[1].participantId, teamB[1].participantId));

      matches.push({
        id: matchId++,
        sessionId: options.sessionId,
        roundNo,
        courtNo: availableCourtNos[idx],
        format: options.format,
        teamAScore: null,
        teamBScore: null,
        status: "scheduled",
        players: buildDoublesMatchPlayers(teamA, teamB),
      });
    });
  }

  if (matches.length === 0) {
    throw new Error(noSlotErrorMsg);
  }

  return matches;
}

export function summarizeBracketFairness(
  players: BracketPlayerInput[],
  matches: Match[]
): BracketFairnessSummary {
  const counts = new Map<number, number>();
  players.forEach((p) => counts.set(p.participantId, 0));

  const partnerCounts = new Map<string, number>();
  for (const match of matches) {
    const teamA = match.players.filter((p) => p.team === "A");
    const teamB = match.players.filter((p) => p.team === "B");
    for (const p of match.players) {
      counts.set(p.participantId, (counts.get(p.participantId) ?? 0) + 1);
    }
    if (teamA.length === 2) {
      incrementMap(partnerCounts, pairKey(teamA[0].participantId, teamA[1].participantId));
    }
    if (teamB.length === 2) {
      incrementMap(partnerCounts, pairKey(teamB[0].participantId, teamB[1].participantId));
    }
  }

  const playerGameCounts = players.map((p) => ({
    participantId: p.participantId,
    displayName: p.displayName,
    games: counts.get(p.participantId) ?? 0,
  }));

  const gamesArr = playerGameCounts.map((item) => item.games);
  const minGames = gamesArr.length > 0 ? Math.min(...gamesArr) : 0;
  const maxGames = gamesArr.length > 0 ? Math.max(...gamesArr) : 0;

  let partnerRepeats = 0;
  for (const count of partnerCounts.values()) {
    if (count > 1) partnerRepeats += count - 1;
  }

  return {
    minGames,
    maxGames,
    partnerRepeats,
    totalMatches: matches.length,
    playerGameCounts,
  };
}
