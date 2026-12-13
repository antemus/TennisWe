import { describe, expect, it } from "vitest";
import {
  generateBracketMatches,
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
});
