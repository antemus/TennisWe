"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  HeartHandshake,
  History,
  Lock,
  Swords,
  Trophy,
} from "lucide-react";
import { formatParticipantAttendanceTags } from "@/components/bracket/attendance-panel";
import { useDemo } from "@/components/providers/demo-provider";
import { computeMemberProfileStats } from "@/lib/elo";
import {
  canViewRealName,
  formatMemberDisplayName,
  isClubMemberRole,
} from "@/lib/privacy";
import {
  cn,
  formatCareer,
  formatClubRoleLabel,
  formatGenderLabel,
  formatNtrp,
  formatSessionDate,
  resolveEffectiveCareerMonths,
} from "@/lib/utils";

export default function MemberProfilePage() {
  const params = useParams<{ slug: string; id: string }>();
  const slug = params.slug;
  const memberId = Number(params.id);
  const { getEffectiveRole, resolveSnapshot } = useDemo();
  const role = getEffectiveRole(slug);

  const snapshot = resolveSnapshot(slug);
  const profile = snapshot ? computeMemberProfileStats(snapshot, memberId) : null;

  if (!isClubMemberRole(role)) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <Lock className="mx-auto h-6 w-6 text-slate-400" />
        <p className="mt-2 text-sm font-bold text-slate-900">
          정회원 전용 회원 정보
        </p>
        <p className="mt-1 text-xs text-slate-500">
          회원 상세 프로필, 파트너 궁합, 최근 전적은 클럽 정회원 로그인 후 열람할 수 있습니다.
        </p>
        <Link
          href={`/c/${slug}/ranking`}
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-teal-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          랭킹으로 돌아가기
        </Link>
      </div>
    );
  }

  if (!snapshot || !profile) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm font-bold text-slate-900">회원 정보를 찾을 수 없습니다</p>
        <Link
          href={`/c/${slug}/ranking`}
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-teal-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          랭킹으로 돌아가기
        </Link>
      </div>
    );
  }

  const { member, attendance, bestPartners, rivals, recentMatches } = profile;
  const showRealNames = canViewRealName(role, snapshot.club);
  const memberMap = new Map(snapshot.members.map((m) => [m.id, m]));
  const formatRef = (ref: { memberId: number | null; displayName: string }) =>
    formatMemberDisplayName(
      ref.displayName,
      ref.memberId != null ? memberMap.get(ref.memberId)?.depositorName : null,
      showRealNames
    );

  return (
    <div className="space-y-4">
      <Link
        href={`/c/${slug}/ranking`}
        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        클럽 랭킹으로 돌아가기
      </Link>

      {/* Hero Card */}
      <section className="rounded-2xl bg-gradient-to-br from-teal-900 via-teal-800 to-emerald-800 p-4 text-white shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold">
                {formatMemberDisplayName(
                  member.nickname,
                  member.depositorName,
                  showRealNames
                )}
              </h2>
              {member.role !== "member" && (
                <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-lime-300">
                  {formatClubRoleLabel(member.role)}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-teal-100">
              {formatGenderLabel(member.gender)} · NTRP {formatNtrp(member.ntrp)} · 구력{" "}
              {formatCareer(
                resolveEffectiveCareerMonths(
                  member.careerMonths,
                  member.careerStartYm
                )
              )}{" "}
              · {member.hand === "L" ? "왼손" : "오른손"}
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 px-3 py-2 text-right backdrop-blur-xs">
            <p className="text-[10px] text-teal-100">클럽 #{member.rank}</p>
            <p className="text-lg font-extrabold text-lime-300">{member.eloRating}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          <div className="rounded-xl bg-white/10 p-2">
            <p className="text-[10px] text-teal-100">전적</p>
            <p className="mt-0.5 text-xs font-bold">
              {member.wins}-{member.draws}-{member.losses}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 p-2">
            <p className="text-[10px] text-teal-100">승률</p>
            <p className="mt-0.5 text-xs font-bold">{member.winRate}%</p>
          </div>
          <div className="rounded-xl bg-white/10 p-2">
            <p className="text-[10px] text-teal-100">승점</p>
            <p className="mt-0.5 text-xs font-bold">{member.points}점</p>
          </div>
          <div className="rounded-xl bg-white/10 p-2">
            <p className="text-[10px] text-teal-100">참여</p>
            <p className="mt-0.5 text-xs font-bold">{attendance.participationCount}회</p>
          </div>
        </div>
      </section>

      {/* Member Session Participation History & Post Late/Early Counts */}
      <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-1.5">
            <CalendarDays className="h-4 w-4 shrink-0 text-teal-700" />
            <h3 className="whitespace-nowrap text-sm font-bold text-slate-900">
              모임 참여 이력
            </h3>
          </div>
          <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-slate-500">
            총 {attendance.participationCount}회 참여
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          <div className="rounded-xl bg-teal-50/70 p-2.5">
            <p className="text-[10px] font-semibold text-teal-800">모임 참여</p>
            <p className="mt-0.5 text-sm font-extrabold text-slate-900">
              {attendance.participationCount}회
            </p>
          </div>
          <div
            className={cn(
              "rounded-xl p-2.5",
              attendance.postLateCount > 0 ? "bg-rose-50" : "bg-slate-50"
            )}
          >
            <p
              className={cn(
                "text-[10px] font-semibold",
                attendance.postLateCount > 0 ? "text-rose-700" : "text-slate-600"
              )}
            >
              사후 지참
            </p>
            <p
              className={cn(
                "mt-0.5 text-sm font-extrabold",
                attendance.postLateCount > 0 ? "text-rose-700" : "text-slate-900"
              )}
            >
              {attendance.postLateCount}회
            </p>
          </div>
          <div
            className={cn(
              "rounded-xl p-2.5",
              attendance.postEarlyLeaveCount > 0 ? "bg-amber-50" : "bg-slate-50"
            )}
          >
            <p
              className={cn(
                "text-[10px] font-semibold",
                attendance.postEarlyLeaveCount > 0
                  ? "text-amber-800"
                  : "text-slate-600"
              )}
            >
              사후 조퇴
            </p>
            <p
              className={cn(
                "mt-0.5 text-sm font-extrabold",
                attendance.postEarlyLeaveCount > 0
                  ? "text-amber-800"
                  : "text-slate-900"
              )}
            >
              {attendance.postEarlyLeaveCount}회
            </p>
          </div>
          <div
            className={cn(
              "rounded-xl p-2.5",
              attendance.postCancelCount > 0 ? "bg-rose-50" : "bg-slate-50"
            )}
          >
            <p
              className={cn(
                "text-[10px] font-semibold",
                attendance.postCancelCount > 0 ? "text-rose-700" : "text-slate-600"
              )}
            >
              사후 취소
            </p>
            <p
              className={cn(
                "mt-0.5 text-sm font-extrabold",
                attendance.postCancelCount > 0 ? "text-rose-700" : "text-slate-900"
              )}
            >
              {attendance.postCancelCount}회
            </p>
          </div>
        </div>

        {(attendance.preLateCount > 0 ||
          attendance.preEarlyLeaveCount > 0 ||
          attendance.preCancelCount > 0) && (
          <p className="mt-2 rounded-lg bg-sky-50/70 px-2.5 py-1.5 text-[11px] text-sky-800">
            사전 연락 지참 {attendance.preLateCount}회 · 사전 연락 조퇴{" "}
            {attendance.preEarlyLeaveCount}회 · 사전 취소 {attendance.preCancelCount}회
            (사후 집계 미포함)
          </p>
        )}

        {attendance.sessionHistory.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">아직 참여한 모임 이력이 없습니다.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {attendance.sessionHistory.map((item) => {
              const isPostCancel =
                item.participantStatus === "canceled" && item.cancelStatus === "post";
              const tags = formatParticipantAttendanceTags({
                lateStatus: item.lateStatus,
                earlyLeaveStatus: item.earlyLeaveStatus,
                availableFromRound: item.availableFromRound,
                availableUntilRound: item.availableUntilRound,
              });
              const gamesText = isPostCancel
                ? "참석 취소"
                : item.scheduledGames > 0 && item.gamesPlayed < item.scheduledGames
                  ? `${item.gamesPlayed}/${item.scheduledGames}경기`
                  : `${item.gamesPlayed}경기`;
              return (
                <li key={item.participantId} className="py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/c/${slug}/sessions/${item.sessionId}`}
                        className="font-bold text-slate-900 hover:text-teal-700 hover:underline"
                      >
                        {item.sessionTitle}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {formatSessionDate(item.startsAt)} · {item.location} · {gamesText}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1">
                      {isPostCancel ? (
                        <span className="whitespace-nowrap rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                          사후 취소
                        </span>
                      ) : tags.length === 0 ? (
                        <span className="whitespace-nowrap rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          정상 출석
                        </span>
                      ) : (
                        tags.map((tag) => (
                          <span
                            key={tag.key}
                            className={cn(
                              "whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-bold",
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
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Best Partners TOP 3 */}
      <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2.5">
          <HeartHandshake className="h-4 w-4 text-teal-700" />
          <h3 className="text-sm font-bold text-slate-900">베스트 파트너 TOP 3</h3>
        </div>
        {bestPartners.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">아직 완료된 복식 경기 기록이 없습니다.</p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {bestPartners.map((partner, idx) => (
              <div key={partner.key} className="rounded-xl bg-slate-50 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-900">
                    {idx + 1}. {formatRef(partner)}
                  </span>
                  <span className="font-bold text-teal-700">
                    승률 {partner.winRate}% ({partner.wins}승 {partner.draws}무{" "}
                    {partner.losses}패)
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-teal-600"
                    style={{ width: `${partner.winRate}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Major Opponents */}
      <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2.5">
          <Swords className="h-4 w-4 text-amber-600" />
          <h3 className="text-sm font-bold text-slate-900">주요 상대 전적</h3>
        </div>
        {rivals.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">아직 상대 전적 데이터가 없습니다.</p>
        ) : (
          <ul className="mt-2.5 divide-y divide-slate-100">
            {rivals.map((rival) => (
              <li
                key={rival.key}
                className="flex items-center justify-between py-2 text-xs"
              >
                <span className="font-bold text-slate-900">{formatRef(rival)}</span>
                <span className="text-slate-600">
                  {rival.games}전 {rival.wins}승 {rival.draws}무 {rival.losses}패 (승률{" "}
                  {rival.winRate}%)
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Recent Match History */}
      <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-1.5">
            <History className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-bold text-slate-900">최근 경기 기록</h3>
          </div>
          <Link
            href={`/c/${slug}/bracket`}
            className="text-xs font-semibold text-teal-700 hover:underline"
          >
            대진표 →
          </Link>
        </div>

        {recentMatches.length === 0 ? (
          <div className="mt-3 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
            <Trophy className="mx-auto h-5 w-5 text-slate-400" />
            <p className="mt-1">완료된 경기 점수가 입력되면 전적이 자동으로 쌓입니다.</p>
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            {recentMatches.map((m) => (
              <div
                key={m.matchId}
                className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-500">
                    {m.sessionTitle}
                    {m.startsAt ? ` (${formatSessionDate(m.startsAt)})` : ""} · R{m.roundNo}{" "}
                    {m.courtNo}코트
                  </span>
                  <span
                    className={cn(
                      "rounded-md px-2 py-0.5 text-[10px] font-bold",
                      m.result === "W"
                        ? "bg-emerald-100 text-emerald-800"
                        : m.result === "D"
                          ? "bg-slate-200 text-slate-700"
                          : "bg-rose-100 text-rose-700"
                    )}
                  >
                    {m.result === "W" ? "승" : m.result === "D" ? "무" : "패"} {m.myScore}:
                    {m.oppScore}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-700">
                  <span>
                    파트너:{" "}
                    <strong>
                      {m.partnerEntries.length > 0
                        ? m.partnerEntries.map(formatRef).join(", ")
                        : "단식"}
                    </strong>{" "}
                    · 상대: {m.opponentEntries.map(formatRef).join(", ")}
                  </span>
                  {m.eloDelta != null && (
                    <span
                      className={cn(
                        "font-bold",
                        m.eloDelta >= 0 ? "text-teal-700" : "text-rose-600"
                      )}
                    >
                      ELO {m.eloDelta >= 0 ? `+${m.eloDelta}` : m.eloDelta}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
