import { describe, expect, it } from "vitest";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import {
  calculateTeamEloDelta,
  computeMemberProfileStats,
  computeSessionStandings,
  ntrpToInitialElo,
  recordMatchScoreInSnapshot,
} from "@/lib/elo";

function loadFixture() {
  const snapshot = getDemoClubSnapshot("gangnam-rally");
  if (!snapshot) throw new Error("Missing demo fixture");
  return structuredClone(snapshot);
}

describe("elo engine", () => {
  it("calculates symmetric deltas and rewards upsets with larger ELO gains", () => {
    expect(ntrpToInitialElo(3.0)).toBe(1120);

    const equal = calculateTeamEloDelta(1250, 1250, 6, 4);
    expect(equal.deltaA).toBe(12);
    expect(equal.deltaB).toBe(-12);
    expect(equal.resultA).toBe("W");

    const draw = calculateTeamEloDelta(1250, 1250, 5, 5);
    expect(draw.deltaA).toBe(0);
    expect(draw.resultA).toBe("D");

    const upset = calculateTeamEloDelta(1150, 1350, 6, 3);
    expect(upset.deltaA).toBeGreaterThan(equal.deltaA);
  });

  it("updates member ELO and W/D/L on score save and rolls back cleanly on edit", () => {
    const initial = loadFixture();
    // Match 5 in Session 1 is scheduled: Team A = 랠리킹(#1), 테린이은(#8) vs Team B = 서브장인(#2), 포핸드퀸(#3)
    const p1Before = initial.members.find((m) => m.id === 1)!;
    const p2Before = initial.members.find((m) => m.id === 2)!;

    const first = recordMatchScoreInSnapshot(initial, 5, 6, 4);
    expect(first.match.status).toBe("completed");
    expect(first.deltaA).toBeGreaterThan(0);

    const p1AfterWin = first.snapshot.members.find((m) => m.id === 1)!;
    const p2AfterLoss = first.snapshot.members.find((m) => m.id === 2)!;
    expect(p1AfterWin.wins).toBe(p1Before.wins + 1);
    expect(p1AfterWin.eloRating).toBe(p1Before.eloRating + first.deltaA);
    expect(p2AfterLoss.losses).toBe(p2Before.losses + 1);
    expect(p2AfterLoss.eloRating).toBe(p2Before.eloRating + first.deltaB);

    // Edit the same match so Team B wins 6:2 — prior impact must roll back with zero double-counting
    const edited = recordMatchScoreInSnapshot(first.snapshot, 5, 2, 6);
    const p1AfterEdit = edited.snapshot.members.find((m) => m.id === 1)!;
    const p2AfterEdit = edited.snapshot.members.find((m) => m.id === 2)!;

    expect(p1AfterEdit.wins).toBe(p1Before.wins);
    expect(p1AfterEdit.losses).toBe(p1Before.losses + 1);
    expect(p1AfterEdit.eloRating).toBe(p1Before.eloRating + edited.deltaA);
    expect(p2AfterEdit.losses).toBe(p2Before.losses);
    expect(p2AfterEdit.wins).toBe(p2Before.wins + 1);
    expect(p2AfterEdit.eloRating).toBe(p2Before.eloRating + edited.deltaB);
  });

  it("computes member profile partner chemistry, rivals, and session standings", () => {
    const initial = loadFixture();
    const profile = computeMemberProfileStats(initial, 1);

    expect(profile).not.toBeNull();
    expect(profile?.member.nickname).toBe("랠리킹");
    expect(profile?.recentMatches.length).toBeGreaterThanOrEqual(2);
    expect(profile?.bestPartners[0].displayName).toBe("포핸드퀸");
    expect(profile?.bestPartners[0].winRate).toBe(100);

    const standings = computeSessionStandings(initial, 3);
    expect(standings.length).toBeGreaterThan(0);
    expect(standings[0].displayName).toBe("랠리킹");
    expect(standings[0].wins).toBe(2);
  });
});
