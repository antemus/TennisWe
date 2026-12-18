import { describe, expect, it } from "vitest";
import {
  generateBracketMatches,
  isPlayerAvailableInRound,
  summarizeBracketFairness,
  type BracketPlayerInput,
} from "@/lib/bracket/generator";

const EIGHT_MIXED_PLAYERS: BracketPlayerInput[] = [
  { participantId: 1, memberId: 1, displayName: "박준영", gender: "M", ntrp: 4.0, eloRating: 1340 },
  { participantId: 2, memberId: 2, displayName: "김민수", gender: "M", ntrp: 3.5, eloRating: 1295 },
  { participantId: 3, memberId: 3, displayName: "이서연", gender: "F", ntrp: 3.0, eloRating: 1265 },
  { participantId: 4, memberId: 4, displayName: "송태양", gender: "M", ntrp: 3.5, eloRating: 1310 },
  { participantId: 5, memberId: 5, displayName: "최우진", gender: "M", ntrp: 3.5, eloRating: 1280 },
  { participantId: 6, memberId: 7, displayName: "윤지혜", gender: "F", ntrp: 3.0, eloRating: 1230 },
  { participantId: 7, memberId: 8, displayName: "정하은", gender: "F", ntrp: 2.5, eloRating: 1210 },
  { participantId: 8, memberId: 10, displayName: "오수빈", gender: "F", ntrp: 2.0, eloRating: 1140 },
];

describe("bracket/generator", () => {
  it("generates balanced KDK doubles for 8 players across 2 courts and 4 rounds", () => {
    const matches = generateBracketMatches(EIGHT_MIXED_PLAYERS, {
      sessionId: 1,
      format: "kdk",
      rounds: 4,
      courtCount: 2,
      startMatchId: 100,
      seed: 42,
    });

    expect(matches).toHaveLength(8);
    // No player appears twice in the same round
    for (let r = 1; r <= 4; r++) {
      const roundIds = matches
        .filter((m) => m.roundNo === r)
        .flatMap((m) => m.players.map((p) => p.participantId));
      expect(new Set(roundIds).size).toBe(8);
    }

    const fairness = summarizeBracketFairness(EIGHT_MIXED_PLAYERS, matches);
    expect(fairness.minGames).toBe(4);
    expect(fairness.maxGames).toBe(4);
    expect(fairness.partnerRepeats).toBe(0);
  });

  it("distributes rest rounds fairly in KDK for 6 players on 1 court", () => {
    const sixPlayers = EIGHT_MIXED_PLAYERS.slice(0, 6);
    const matches = generateBracketMatches(sixPlayers, {
      sessionId: 1,
      format: "kdk",
      rounds: 4,
      courtCount: 2, // limited to 1 active court since 6 / 4 = 1
      startMatchId: 1,
      seed: 7,
    });

    expect(matches).toHaveLength(4);
    const fairness = summarizeBracketFairness(sixPlayers, matches);
    expect(fairness.maxGames - fairness.minGames).toBeLessThanOrEqual(1);
    expect(fairness.partnerRepeats).toBe(0);
  });

  it("pairs mixed gender M+F teams in Hanul format when 4M + 4F are present", () => {
    const genderMap = new Map(EIGHT_MIXED_PLAYERS.map((p) => [p.participantId, p.gender]));
    const matches = generateBracketMatches(EIGHT_MIXED_PLAYERS, {
      sessionId: 2,
      format: "hanul",
      rounds: 3,
      courtCount: 2,
      startMatchId: 1,
      seed: 99,
    });

    expect(matches).toHaveLength(6);
    for (const match of matches) {
      const teamA = match.players.filter((p) => p.team === "A");
      const teamB = match.players.filter((p) => p.team === "B");
      expect(genderMap.get(teamA[0].participantId)).not.toBe(
        genderMap.get(teamA[1].participantId)
      );
      expect(genderMap.get(teamB[0].participantId)).not.toBe(
        genderMap.get(teamB[1].participantId)
      );
    }
  });

  it("supports balanced, fixed_doubles, and singles formats and validates minimum players", () => {
    const balanced = generateBracketMatches(EIGHT_MIXED_PLAYERS, {
      sessionId: 1,
      format: "balanced",
      rounds: 2,
      courtCount: 2,
      startMatchId: 1,
      seed: 12,
    });
    expect(balanced).toHaveLength(4);

    const fixed = generateBracketMatches(EIGHT_MIXED_PLAYERS, {
      sessionId: 1,
      format: "fixed_doubles",
      rounds: 3,
      courtCount: 2,
      startMatchId: 1,
      seed: 12,
    });
    expect(fixed).toHaveLength(6);

    const singles = generateBracketMatches(EIGHT_MIXED_PLAYERS.slice(0, 4), {
      sessionId: 1,
      format: "singles",
      rounds: 2,
      courtCount: 2,
      startMatchId: 1,
      seed: 12,
    });
    expect(singles).toHaveLength(4);
    expect(singles[0].players).toHaveLength(2);

    expect(() =>
      generateBracketMatches(EIGHT_MIXED_PLAYERS.slice(0, 3), {
        sessionId: 1,
        format: "kdk",
        rounds: 2,
        courtCount: 1,
        startMatchId: 1,
      })
    ).toThrow("최소 4명");

    expect(() =>
      generateBracketMatches(EIGHT_MIXED_PLAYERS.slice(0, 1), {
        sessionId: 1,
        format: "singles",
        rounds: 2,
        courtCount: 1,
        startMatchId: 1,
      })
    ).toThrow("최소 2명");
  });

  it("respects late arrival and early leave round bounds in KDK, fixed doubles, and singles", () => {
    expect(isPlayerAvailableInRound({ availableFromRound: 2 }, 1)).toBe(false);
    expect(isPlayerAvailableInRound({ availableFromRound: 2 }, 2)).toBe(true);
    expect(isPlayerAvailableInRound({ availableUntilRound: 2 }, 3)).toBe(false);

    const mixedAvailability = EIGHT_MIXED_PLAYERS.map((p) => {
      if (p.participantId === 1) return { ...p, availableFromRound: 3 }; // late arrival (3R~)
      if (p.participantId === 2) return { ...p, availableUntilRound: 2 }; // early leave (~2R)
      if (p.participantId === 3) {
        return { ...p, availableFromRound: 2, availableUntilRound: 3 }; // 2R..3R
      }
      return p;
    });

    const kdkMatches = generateBracketMatches(mixedAvailability, {
      sessionId: 10,
      format: "kdk",
      rounds: 4,
      courtCount: 2,
      startMatchId: 1,
      seed: 101,
    });
    expect(kdkMatches.length).toBeGreaterThan(0);

    for (const m of kdkMatches) {
      const ids = m.players.map((pl) => pl.participantId);
      if (m.roundNo < 3) expect(ids).not.toContain(1);
      if (m.roundNo > 2) expect(ids).not.toContain(2);
      if (m.roundNo < 2 || m.roundNo > 3) expect(ids).not.toContain(3);
    }

    const singles = generateBracketMatches(mixedAvailability.slice(0, 4), {
      sessionId: 11,
      format: "singles",
      rounds: 4,
      courtCount: 2,
      startMatchId: 1,
      seed: 102,
    });
    for (const m of singles) {
      const ids = m.players.map((pl) => pl.participantId);
      if (m.roundNo < 3) expect(ids).not.toContain(1);
      if (m.roundNo > 2) expect(ids).not.toContain(2);
    }

    const fixed = generateBracketMatches(mixedAvailability, {
      sessionId: 12,
      format: "fixed_doubles",
      rounds: 4,
      courtCount: 2,
      startMatchId: 1,
      seed: 103,
    });
    expect(fixed.length).toBeGreaterThan(0);
    for (const m of fixed) {
      const ids = m.players.map((pl) => pl.participantId);
      if (m.roundNo < 3) expect(ids).not.toContain(1);
      if (m.roundNo > 2) expect(ids).not.toContain(2);
    }

    // Nobody available in round 1 when everyone arrives late at round 2 -> skips R1, schedules R2..R3
    const fourAllLate = EIGHT_MIXED_PLAYERS.slice(0, 4).map((p) => ({
      ...p,
      availableFromRound: 2,
    }));
    const skippedR1 = generateBracketMatches(fourAllLate, {
      sessionId: 13,
      format: "kdk",
      rounds: 3,
      courtCount: 1,
      startMatchId: 1,
      seed: 104,
    });
    expect(skippedR1.some((m) => m.roundNo === 1)).toBe(false);
    expect(skippedR1.some((m) => m.roundNo === 2)).toBe(true);

    // Zero viable rounds throws clear error
    expect(() =>
      generateBracketMatches(
        EIGHT_MIXED_PLAYERS.slice(0, 4).map((p) => ({
          ...p,
          availableFromRound: 5,
        })),
        {
          sessionId: 14,
          format: "kdk",
          rounds: 3,
          courtCount: 1,
          startMatchId: 1,
        }
      )
    ).toThrow("참여 가능 라운드");
  });

  it("preserves locked scored matches and reshuffles only remaining unscored slots without court/player conflicts", () => {
    const initialMatches = generateBracketMatches(EIGHT_MIXED_PLAYERS, {
      sessionId: 20,
      format: "kdk",
      rounds: 3,
      courtCount: 2,
      startMatchId: 1,
      seed: 10,
    });
    // Lock round 1 (2 scored matches) and round 2 court 1 (1 scored match)
    const lockedMatches = initialMatches
      .filter((m) => m.roundNo === 1 || (m.roundNo === 2 && m.courtNo === 1))
      .map((m) => ({
        ...m,
        teamAScore: 6,
        teamBScore: 4,
        status: "completed" as const,
      }));
    expect(lockedMatches).toHaveLength(3);

    const remaining = generateBracketMatches(EIGHT_MIXED_PLAYERS, {
      sessionId: 20,
      format: "kdk",
      rounds: 3,
      courtCount: 2,
      startMatchId: 500,
      seed: 999,
      lockedMatches,
    });

    // 3 rounds * 2 courts = 6 total; 3 locked -> 3 generated (R2 court 2, R3 court 1 & 2)
    expect(remaining).toHaveLength(3);
    expect(remaining.some((m) => m.roundNo === 1)).toBe(false);
    const r2Matches = remaining.filter((m) => m.roundNo === 2);
    expect(r2Matches).toHaveLength(1);
    expect(r2Matches[0].courtNo).toBe(2);

    // No player in R2 court 2 overlaps with locked R2 court 1
    const lockedR2Ids = new Set(
      lockedMatches
        .filter((m) => m.roundNo === 2)
        .flatMap((m) => m.players.map((p) => p.participantId))
    );
    for (const pl of r2Matches[0].players) {
      expect(lockedR2Ids.has(pl.participantId)).toBe(false);
    }

    // Also works for singles and fixed_doubles
    const singlesLocked = generateBracketMatches(EIGHT_MIXED_PLAYERS.slice(0, 4), {
      sessionId: 21,
      format: "singles",
      rounds: 2,
      courtCount: 2,
      startMatchId: 1,
      seed: 5,
    })
      .filter((m) => m.roundNo === 1)
      .map((m) => ({ ...m, teamAScore: 6, teamBScore: 2, status: "completed" as const }));

    const singlesRemaining = generateBracketMatches(EIGHT_MIXED_PLAYERS.slice(0, 4), {
      sessionId: 21,
      format: "singles",
      rounds: 2,
      courtCount: 2,
      startMatchId: 100,
      seed: 77,
      lockedMatches: singlesLocked,
    });
    expect(singlesRemaining).toHaveLength(2);
    expect(singlesRemaining.every((m) => m.roundNo === 2)).toBe(true);

    // Throws helpful error when all slots are already scored
    const allLocked = initialMatches.map((m) => ({
      ...m,
      teamAScore: 6,
      teamBScore: 3,
      status: "completed" as const,
    }));
    expect(() =>
      generateBracketMatches(EIGHT_MIXED_PLAYERS, {
        sessionId: 20,
        format: "kdk",
        rounds: 3,
        courtCount: 2,
        startMatchId: 900,
        lockedMatches: allLocked,
      })
    ).toThrow("남은 경기 슬롯이 없습니다");
  });
});
