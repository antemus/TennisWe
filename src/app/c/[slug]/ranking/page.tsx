"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronRight, Lock, Medal } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { computeMemberRankings } from "@/lib/demo-data";
import { computeClubAttendanceSummaryMap } from "@/lib/elo";
import {
  canViewClubMemberCount,
  canViewRealName,
  formatMemberDisplayName,
  isClubMemberRole,
  maskDisplayName,
} from "@/lib/privacy";
import { cn, formatGenderLabel, formatNtrp } from "@/lib/utils";

type SortKey = "elo" | "points" | "winRate" | "attendance";

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "elo", label: "ELO 레이팅" },
  { key: "points", label: "승점" },
  { key: "winRate", label: "승률" },
  { key: "attendance", label: "출석" },
];

export default function RankingPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const { user } = useAuth();
  const { getClubMode, getEffectiveRole, resolveSnapshot } = useDemo();
  const mode = getClubMode(slug);
  const role = getEffectiveRole(slug);
  const canViewMemberDetails = isClubMemberRole(role);
  const [sortBy, setSortBy] = useState<SortKey>("elo");

  const snapshot = resolveSnapshot(slug);
  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-600">
        클럽 정보를 찾을 수 없습니다.
      </div>
    );
  }

  const showRealNames = canViewRealName(role, snapshot.club);
  const showClubMemberCount = canViewClubMemberCount({
    isAuthenticated: mode === "live" ? Boolean(user) : role !== "anonymous",
    isPublic: snapshot.club.isPublic,
    isJoinedMember: canViewMemberDetails,
  });

  const rankings = computeMemberRankings(
    snapshot.members,
    snapshot.club.scoringRules,
    sortBy
  );
  const topThree = rankings.slice(0, 3);
  const attendanceMap = computeClubAttendanceSummaryMap(snapshot);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-slate-900">클럽 랭킹 & 통계</h2>
        <p className="text-xs text-slate-500">
          승 {snapshot.club.scoringRules.win}점 · 무 {snapshot.club.scoringRules.draw}점 · 패{" "}
          {snapshot.club.scoringRules.loss}점 · NTRP 시딩 ELO
        </p>
      </div>

      {/* Sort Tabs */}
      <div className="grid grid-cols-4 gap-1 rounded-2xl bg-slate-200/70 p-1">
        {SORT_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => setSortBy(opt.key)}
            className={cn(
              "rounded-xl py-2 text-xs font-semibold transition",
              sortBy === opt.key
                ? "bg-white text-teal-800 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Privacy Notice for Guests / Anonymous */}
      {!canViewMemberDetails && (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-300/80 bg-white p-3.5 text-xs text-slate-600 shadow-sm">
          <Lock className="h-4 w-4 shrink-0 text-slate-500" />
          <span>
            비로그인 및 게스트 열람 중에는 회원 이름·NTRP·세부 전적이 마스킹 처리됩니다.
          </span>
        </div>
      )}

      {/* Top 3 Podium */}
      {topThree.length > 0 && (
        <section className="grid grid-cols-3 gap-2">
          {topThree.map((member) => {
            const cardInner = (
              <>
                <div className="mx-auto flex h-7 w-7 items-center justify-center rounded-full bg-teal-700 text-xs font-extrabold text-white">
                  {member.rank}
                </div>
                <p className="mt-1.5 break-keep text-xs leading-tight font-bold text-slate-900">
                  {canViewMemberDetails
                    ? formatMemberDisplayName(
                        member.nickname,
                        member.depositorName,
                        showRealNames
                      )
                    : maskDisplayName(member.nickname)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {canViewMemberDetails
                    ? `NTRP ${formatNtrp(member.ntrp)}`
                    : "NTRP 비공개"}
                </p>
                <p className="mt-1 text-sm font-extrabold text-teal-800">
                  {!canViewMemberDetails
                    ? "***"
                    : sortBy === "elo"
                      ? member.eloRating
                      : sortBy === "points"
                        ? `${member.points}점`
                        : sortBy === "winRate"
                          ? `${member.winRate}%`
                          : `${member.attendanceCount}회`}
                </p>
              </>
            );

            return canViewMemberDetails ? (
              <Link
                key={member.id}
                href={`/c/${slug}/members/${member.id}`}
                className={cn(
                  "block rounded-2xl border p-3 text-center shadow-sm transition hover:border-teal-400",
                  member.rank === 1
                    ? "border-amber-300 bg-gradient-to-b from-amber-50 to-white"
                    : "border-slate-300/80 bg-white"
                )}
              >
                {cardInner}
              </Link>
            ) : (
              <div
                key={member.id}
                className={cn(
                  "block rounded-2xl border p-3 text-center shadow-sm",
                  member.rank === 1
                    ? "border-amber-300 bg-gradient-to-b from-amber-50 to-white"
                    : "border-slate-300/80 bg-white"
                )}
              >
                {cardInner}
              </div>
            );
          })}
        </section>
      )}

      {/* Full Leaderboard */}
      <section className="overflow-hidden rounded-2xl border border-slate-300/80 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <Medal className="h-4 w-4 text-teal-700" />
            {showClubMemberCount
              ? `전체 순위 (${rankings.length}명)`
              : "전체 순위"}
          </span>
          <span className="text-[11px] text-slate-400">전적 · 승률 · ELO</span>
        </div>

        <ul className="divide-y divide-slate-100">
          {rankings.map((member) => {
            const rowInner = (
              <>
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "w-5 text-center text-xs font-extrabold",
                      member.rank <= 3 ? "text-teal-700" : "text-slate-400"
                    )}
                  >
                    {member.rank}
                  </span>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-slate-900">
                        {canViewMemberDetails
                          ? formatMemberDisplayName(
                              member.nickname,
                              member.depositorName,
                              showRealNames
                            )
                          : maskDisplayName(member.nickname)}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {canViewMemberDetails
                          ? `${formatGenderLabel(member.gender)} · ${formatNtrp(member.ntrp)}`
                          : "비공개"}
                      </span>
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500">
                      {canViewMemberDetails ? (
                        <>
                          <span>
                            {member.wins}승 {member.draws}무 {member.losses}패 · 출석{" "}
                            {attendanceMap.get(member.id)?.participationCount ??
                              member.attendanceCount}
                            회
                          </span>
                          {(attendanceMap.get(member.id)?.postLateCount ?? 0) > 0 && (
                            <span className="whitespace-nowrap rounded bg-rose-100 px-1.5 py-0.2 text-[10px] font-bold text-rose-700">
                              사후 지참 {attendanceMap.get(member.id)!.postLateCount}
                            </span>
                          )}
                          {(attendanceMap.get(member.id)?.postEarlyLeaveCount ?? 0) > 0 && (
                            <span className="whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.2 text-[10px] font-bold text-amber-800">
                              사후 조퇴{" "}
                              {attendanceMap.get(member.id)!.postEarlyLeaveCount}
                            </span>
                          )}
                          {(attendanceMap.get(member.id)?.postCancelCount ?? 0) > 0 && (
                            <span className="whitespace-nowrap rounded bg-rose-100 px-1.5 py-0.2 text-[10px] font-bold text-rose-700">
                              사후 취소 {attendanceMap.get(member.id)!.postCancelCount}
                            </span>
                          )}
                        </>
                      ) : (
                        "세부 전적 정회원 공개"
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-right">
                  <div>
                    <p className="text-sm font-bold text-teal-800">
                      {canViewMemberDetails ? member.eloRating : "***"}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {canViewMemberDetails
                        ? `${member.points}점 · ${member.winRate}%`
                        : "비공개"}
                    </p>
                  </div>
                  {canViewMemberDetails && (
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  )}
                </div>
              </>
            );

            return (
              <li key={member.id}>
                {canViewMemberDetails ? (
                  <Link
                    href={`/c/${slug}/members/${member.id}`}
                    className="flex items-center justify-between px-4 py-3 transition hover:bg-slate-50"
                  >
                    {rowInner}
                  </Link>
                ) : (
                  <div className="flex items-center justify-between px-4 py-3">
                    {rowInner}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
