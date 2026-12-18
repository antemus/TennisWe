import { describe, expect, it } from "vitest";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import {
  addManualMatchInSnapshot,
  calculateTeamEloDelta,
  canManageSessionBracket,
  computeMemberAttendanceSummary,
  computeMemberProfileStats,
  computeSessionStandings,
  countSessionScoredMatches,
  deleteMatchInSnapshot,
  getSessionPreNoticePolicy,
  isBeforePreNoticeDeadline,
  isMatchScored,
  isMemberSessionParticipant,
  ntrpToInitialElo,
  recordMatchScoreInSnapshot,
  replaceSessionMatchesInSnapshot,
  replaceUnscoredSessionMatchesInSnapshot,
  setParticipantAttendanceNoticeInSnapshot,
  updateMatchInSnapshot,
  updateParticipantAttendanceInSnapshot,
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

  it("detects scored matches and rolls back ELO and W/D/L cleanly when replacing session matches", () => {
    const initial = loadFixture();
    // Session 1 starts with 2 scheduled matches (0 scored)
    expect(countSessionScoredMatches(initial.matches, 1)).toBe(0);
    const firstMatch = initial.matches.find((m) => m.sessionId === 1)!;
    expect(isMatchScored(firstMatch)).toBe(false);

    const p1Before = initial.members.find((m) => m.id === 1)!;
    const p2Before = initial.members.find((m) => m.id === 2)!;

    const scored = recordMatchScoreInSnapshot(initial, firstMatch.id, 6, 4);
    expect(countSessionScoredMatches(scored.snapshot.matches, 1)).toBe(1);
    expect(
      isMatchScored(scored.snapshot.matches.find((m) => m.id === firstMatch.id)!)
    ).toBe(true);

    const replaced = replaceSessionMatchesInSnapshot(scored.snapshot, 1, []);
    expect(countSessionScoredMatches(replaced.matches, 1)).toBe(0);
    const p1AfterRollback = replaced.members.find((m) => m.id === 1)!;
    const p2AfterRollback = replaced.members.find((m) => m.id === 2)!;

    expect(p1AfterRollback.eloRating).toBe(p1Before.eloRating);
    expect(p1AfterRollback.wins).toBe(p1Before.wins);
    expect(p2AfterRollback.eloRating).toBe(p2Before.eloRating);
    expect(p2AfterRollback.losses).toBe(p2Before.losses);
  });

  it("supports manual match creation, player update on scored matches with ELO recalculation, and match deletion", () => {
    const initial = loadFixture();

    // 1) Reject duplicate player assignment in manual match creation
    expect(() =>
      addManualMatchInSnapshot(initial, 1, {
        roundNo: 2,
        courtNo: 1,
        format: "kdk",
        teamAParticipantIds: [101, 102],
        teamBParticipantIds: [102, 103],
      })
    ).toThrow("중복 배정");

    // 2) Add manual singles match in Session 1
    const { snapshot: withManual, created } = addManualMatchInSnapshot(
      initial,
      1,
      {
        roundNo: 2,
        courtNo: 3,
        format: "singles",
        teamAParticipantIds: [101],
        teamBParticipantIds: [102],
      }
    );
    expect(created.roundNo).toBe(2);
    expect(created.courtNo).toBe(3);
    expect(created.players).toHaveLength(2);

    // 3) Record score 6:4 on manual match (랠리킹 #1 wins, 서브장인 #2 loses)
    const p1Before = withManual.members.find((m) => m.id === 1)!;
    const p2Before = withManual.members.find((m) => m.id === 2)!;
    const p3Before = withManual.members.find((m) => m.id === 3)!;
    const scored = recordMatchScoreInSnapshot(withManual, created.id, 6, 4);

    // 4) Replace losing Team B player 서브장인(#102 -> member 2) with 포핸드퀸(#103 -> member 3)
    const updated = updateMatchInSnapshot(scored.snapshot, created.id, {
      roundNo: 2,
      courtNo: 4,
      format: "singles",
      teamAParticipantIds: [101],
      teamBParticipantIds: [103],
    });

    expect(updated.match.courtNo).toBe(4);
    expect(updated.match.status).toBe("completed");
    expect(updated.match.teamAScore).toBe(6);
    expect(updated.match.teamBScore).toBe(4);

    // Old player #2 must be completely restored to pre-match stats
    const p2AfterSwap = updated.snapshot.members.find((m) => m.id === 2)!;
    expect(p2AfterSwap.eloRating).toBe(p2Before.eloRating);
    expect(p2AfterSwap.losses).toBe(p2Before.losses);

    // New player #3 must have the loss & negative ELO delta applied
    const p3AfterSwap = updated.snapshot.members.find((m) => m.id === 3)!;
    expect(p3AfterSwap.losses).toBe(p3Before.losses + 1);
    expect(p3AfterSwap.eloRating).toBeLessThan(p3Before.eloRating);

    // 5) Delete scored match -> all remaining players (#1 and #3) must roll back cleanly
    const afterDelete = deleteMatchInSnapshot(updated.snapshot, created.id);
    expect(afterDelete.matches.some((m) => m.id === created.id)).toBe(false);
    expect(afterDelete.members.find((m) => m.id === 1)?.eloRating).toBe(
      p1Before.eloRating
    );
    expect(afterDelete.members.find((m) => m.id === 3)?.eloRating).toBe(
      p3Before.eloRating
    );
    expect(afterDelete.members.find((m) => m.id === 3)?.losses).toBe(
      p3Before.losses
    );
  });

  it("allows confirmed regular members to manage brackets only for sessions they participate in", () => {
    const initial = loadFixture();
    // In demo fixture Session 1: member 2 is confirmed, member 9 is waitlisted, member 10 is waitlisted
    expect(isMemberSessionParticipant(initial.participants, 1, 2)).toBe(true);
    expect(isMemberSessionParticipant(initial.participants, 1, 9)).toBe(false);
    expect(isMemberSessionParticipant(initial.participants, 1, null)).toBe(false);

    expect(
      canManageSessionBracket({
        role: "admin",
        participants: initial.participants,
        sessionId: 1,
        myMemberId: 999,
      })
    ).toBe(true);
    expect(
      canManageSessionBracket({
        role: "member",
        participants: initial.participants,
        sessionId: 1,
        myMemberId: 2,
      })
    ).toBe(true);
    expect(
      canManageSessionBracket({
        role: "member",
        participants: initial.participants,
        sessionId: 1,
        myMemberId: 9,
      })
    ).toBe(false);
    expect(
      canManageSessionBracket({
        role: "guest",
        participants: initial.participants,
        sessionId: 1,
        myMemberId: 2,
      })
    ).toBe(false);

    // Within 24h after session ends -> confirmed member can still edit; after 24h -> admin only
    const within24hSession = {
      endsAt: "2026-12-16T10:00:00+09:00",
      status: "completed" as const,
    };
    const at23h = Date.parse("2026-12-17T09:00:00+09:00");
    const at25h = Date.parse("2026-12-17T11:00:00+09:00");

    expect(
      canManageSessionBracket({
        role: "member",
        participants: initial.participants,
        sessionId: 1,
        myMemberId: 2,
        session: within24hSession,
        nowMs: at23h,
      })
    ).toBe(true);
    expect(
      canManageSessionBracket({
        role: "member",
        participants: initial.participants,
        sessionId: 1,
        myMemberId: 2,
        session: within24hSession,
        nowMs: at25h,
      })
    ).toBe(false);
    expect(
      canManageSessionBracket({
        role: "admin",
        participants: initial.participants,
        sessionId: 1,
        myMemberId: 2,
        session: within24hSession,
        nowMs: at25h,
      })
    ).toBe(true);
  });

  it("shows standings with scheduled/played game counts before scores are entered", () => {
    const initial = loadFixture();
    // Session 1 has 8 confirmed participants and 2 scheduled (unscored) matches
    const standings = computeSessionStandings(initial, 1);
    expect(standings).toHaveLength(8);
    expect(standings.every((row) => row.gamesPlayed === 0 && row.points === 0)).toBe(true);
    const assignedCount = standings.filter((row) => row.scheduledGames > 0).length;
    expect(assignedCount).toBe(8);

    // After scoring match 5, participants in that match gain gamesPlayed = 1
    const afterScore = recordMatchScoreInSnapshot(initial, 5, 6, 4).snapshot;
    const updatedStandings = computeSessionStandings(afterScore, 1);
    const p1 = updatedStandings.find((r) => r.participantId === 101)!;
    expect(p1.gamesPlayed).toBe(1);
    expect(p1.scheduledGames).toBe(1);
    expect(p1.wins).toBe(1);
  });

  it("tracks pre vs post late/early attendance flags and aggregates member session history", () => {
    const initial = loadFixture();
    // Mark participant 102 (member 2 in Session 1) with post early leave and participant 202 (member 2 in Session 2) with pre late
    const step1 = updateParticipantAttendanceInSnapshot(initial, 102, {
      lateStatus: "none",
      earlyLeaveStatus: "post",
      availableFromRound: null,
      availableUntilRound: 2,
    });
    const step2 = updateParticipantAttendanceInSnapshot(step1, 202, {
      lateStatus: "pre",
      earlyLeaveStatus: "none",
      availableFromRound: 2,
      availableUntilRound: null,
    });
    // Mark Session 2 canceled -> excluded from participation history
    const withCanceledSession2 = {
      ...step2,
      sessions: step2.sessions.map((s) =>
        s.id === 2 ? { ...s, status: "canceled" as const } : s
      ),
    };

    const summary = computeMemberAttendanceSummary(withCanceledSession2, 2);
    // Member 2 participates in Session 1 (post early leave) & Session 3 (post late in demo-data)
    expect(summary.participationCount).toBe(2);
    expect(summary.postLateCount).toBe(1);
    expect(summary.postEarlyLeaveCount).toBe(1);
    expect(summary.preLateCount).toBe(0);
    expect(summary.preEarlyLeaveCount).toBe(0);

    // Invalid interval (from > until) should throw
    expect(() =>
      updateParticipantAttendanceInSnapshot(initial, 102, {
        lateStatus: "pre",
        earlyLeaveStatus: "pre",
        availableFromRound: 4,
        availableUntilRound: 2,
      })
    ).toThrow("참 시작 라운드");
  });

  it("auto-classifies pre vs post late/early-leave by AM/PM pre-notice cutoff hours and preserves existing tags on round updates", () => {
    const initial = loadFixture();
    const session1 = initial.sessions.find((s) => s.id === 1)!;
    const sessionStartMs = Date.parse(session1.startsAt);
    // Session 1 starts in the evening (PM -> default 2h cutoff)
    const beforeDeadlineMs = sessionStartMs - 3 * 60 * 60 * 1000; // 3h before -> pre
    const afterDeadlineBeforeStartMs = sessionStartMs - 60 * 60 * 1000; // 1h before -> post

    // 1) Pre-registered before PM 2h deadline -> tagged as 'pre'
    const preReg = setParticipantAttendanceNoticeInSnapshot(
      initial,
      101,
      {
        isLate: true,
        isEarlyLeave: false,
        availableFromRound: 2,
        availableUntilRound: null,
      },
      beforeDeadlineMs
    );
    expect(preReg.resolved.lateStatus).toBe("pre");
    expect(preReg.resolved.availableFromRound).toBe(2);

    // 2) Updating rounds after deadline preserves existing 'pre' tag; new toggle becomes 'post'
    const adjustedAfterDeadline = setParticipantAttendanceNoticeInSnapshot(
      preReg.snapshot,
      101,
      {
        isLate: true,
        isEarlyLeave: true,
        availableFromRound: 3,
        availableUntilRound: 4,
      },
      afterDeadlineBeforeStartMs
    );
    expect(adjustedAfterDeadline.resolved.lateStatus).toBe("pre");
    expect(adjustedAfterDeadline.resolved.earlyLeaveStatus).toBe("post");

    // 3) Unchecking resets to 'none'; re-checking after deadline becomes 'post'
    const unchecked = setParticipantAttendanceNoticeInSnapshot(
      adjustedAfterDeadline.snapshot,
      101,
      {
        isLate: false,
        isEarlyLeave: false,
        availableFromRound: null,
        availableUntilRound: null,
      },
      afterDeadlineBeforeStartMs
    );
    expect(unchecked.resolved.lateStatus).toBe("none");
    expect(unchecked.resolved.earlyLeaveStatus).toBe("none");

    const recheckedAfterDeadline = setParticipantAttendanceNoticeInSnapshot(
      unchecked.snapshot,
      101,
      {
        isLate: true,
        isEarlyLeave: false,
        availableFromRound: 2,
        availableUntilRound: null,
      },
      afterDeadlineBeforeStartMs
    );
    expect(recheckedAfterDeadline.resolved.lateStatus).toBe("post");

    // 4) Morning (AM < 12:00 KST) uses preNoticeAmHours (default 12h) and supports custom club config
    const amSession = { startsAt: "2026-12-20T07:00:00+09:00" };
    const amStartMs = Date.parse(amSession.startsAt);
    const defaultAmPolicy = getSessionPreNoticePolicy(amSession, initial.club)!;
    expect(defaultAmPolicy.period).toBe("am");
    expect(defaultAmPolicy.cutoffHours).toBe(12);
    expect(defaultAmPolicy.deadlineLabel).toBe("12. 19. (토) 19:00");
    expect(
      isBeforePreNoticeDeadline(amSession, initial.club, amStartMs - 13 * 3600_000)
    ).toBe(true);
    expect(
      isBeforePreNoticeDeadline(amSession, initial.club, amStartMs - 5 * 3600_000)
    ).toBe(false);

    // Custom club override (AM 18h, PM 3h)
    const customClub = { preNoticeAmHours: 18, preNoticePmHours: 3 };
    const customAmPolicy = getSessionPreNoticePolicy(amSession, customClub)!;
    expect(customAmPolicy.cutoffHours).toBe(18);
    expect(customAmPolicy.deadlineLabel).toBe("12. 19. (토) 13:00");
    expect(
      isBeforePreNoticeDeadline(session1, customClub, sessionStartMs - 2.5 * 3600_000)
    ).toBe(false);
    expect(
      isBeforePreNoticeDeadline(session1, customClub, sessionStartMs - 4 * 3600_000)
    ).toBe(true);
  });

  it("preserves scored matches and member ELO when replacing only unscored matches", () => {
    const initial = loadFixture();
    // Session 1 has 2 scheduled matches (ids 5 and 6); score match 5 first
    const scored = recordMatchScoreInSnapshot(initial, 5, 6, 4);
    const p1AfterScore = scored.snapshot.members.find((m) => m.id === 1)!;

    const replacementMatch = {
      id: 999,
      sessionId: 1,
      roundNo: 2,
      courtNo: 1,
      format: "kdk" as const,
      teamAScore: null,
      teamBScore: null,
      status: "scheduled" as const,
      players: scored.snapshot.matches.find((m) => m.id === 6)!.players,
    };

    const partialReplaced = replaceUnscoredSessionMatchesInSnapshot(
      scored.snapshot,
      1,
      [replacementMatch]
    );

    const session1Matches = partialReplaced.matches.filter((m) => m.sessionId === 1);
    expect(session1Matches.some((m) => m.id === 5 && m.status === "completed")).toBe(
      true
    );
    expect(session1Matches.some((m) => m.id === 6)).toBe(false);
    expect(session1Matches.some((m) => m.id === 999)).toBe(true);
    // ELO and wins remain preserved
    const p1AfterPartial = partialReplaced.members.find((m) => m.id === 1)!;
    expect(p1AfterPartial.eloRating).toBe(p1AfterScore.eloRating);
    expect(p1AfterPartial.wins).toBe(p1AfterScore.wins);
  });

  it("tracks post and pre cancellations separately from participation counts", () => {
    const initial = loadFixture();
    const withCancels = {
      ...initial,
      participants: initial.participants.map((p) => {
        if (p.id === 102) {
          return {
            ...p,
            status: "canceled" as const,
            cancelStatus: "post" as const,
          };
        }
        if (p.id === 202) {
          return {
            ...p,
            status: "canceled" as const,
            cancelStatus: "pre" as const,
          };
        }
        return p;
      }),
    };

    const summary = computeMemberAttendanceSummary(withCancels, 2);
    // Session 3 remains confirmed (participationCount = 1), Session 1 is post-canceled, Session 2 is pre-canceled
    expect(summary.participationCount).toBe(1);
    expect(summary.postCancelCount).toBe(1);
    expect(summary.preCancelCount).toBe(1);
    const postEntry = summary.sessionHistory.find((h) => h.sessionId === 1);
    expect(postEntry?.participantStatus).toBe("canceled");
    expect(postEntry?.cancelStatus).toBe("post");
    expect(summary.sessionHistory.some((h) => h.sessionId === 2)).toBe(false);
  });
});
