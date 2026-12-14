"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  MapPin,
  Medal,
  Users,
} from "lucide-react";
import { ClubNoticesSection } from "@/components/club/club-notices-section";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { KakaoShareButton } from "@/components/ui/kakao-share-button";
import { computeMemberRankings } from "@/lib/demo-data";
import { formatSessionNotice } from "@/lib/kakao-template";
import {
  canViewRealName,
  canViewSessionPrivateData,
  formatMemberDisplayName,
  getGuestParticipationInfo,
  isClubMemberRole,
  maskDisplayName,
} from "@/lib/privacy";
import { getSessionSettlementStatusBadge } from "@/lib/settlement";
import {
  cn,
  formatKRW,
  formatNtrp,
  formatSessionDate,
  formatSessionFeeSummary,
  formatSessionTypeLabel,
  formatTimeRange,
  sumSettlementConfigTotal,
} from "@/lib/utils";

export default function ClubHomePage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const { user } = useAuth();
  const { getClubMode, getEffectiveRole, resolveSnapshot } = useDemo();
  const role = getEffectiveRole(slug);
  const mode = getClubMode(slug);

  const snapshot = resolveSnapshot(slug);
  const canViewPrivateClub = isClubMemberRole(role);
  const showRealNames = snapshot ? canViewRealName(role, snapshot.club) : false;

  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm font-bold text-slate-900">클럽을 찾을 수 없습니다</p>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
          초대 링크(
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
            /c/{slug}
          </code>
          )를 다시 확인하거나 홈 또는 데모 클럽으로 이동해 보세요.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            홈으로 돌아가기
          </Link>
          <Link
            href="/c/gangnam-rally"
            className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            강남 랠리방으로 이동
          </Link>
        </div>
      </div>
    );
  }

  const {
    club,
    members,
    sessions,
    participants,
    guestRequests,
    settlements,
    settlementItems,
    membershipDues,
  } = snapshot;

  const { allowedSessionIds } = getGuestParticipationInfo(snapshot, {
    mode,
    role,
    userId: user?.id,
  });

  const upcomingSessions = sessions.filter((s) => s.status === "open");
  const nextSession = upcomingSessions[0] ?? sessions[0] ?? null;
  const nextSettlement = nextSession
    ? settlements.find((st) => st.sessionId === nextSession.id) ?? null
    : null;
  const nextSettlementItems = nextSettlement
    ? settlementItems.filter((item) => item.settlementId === nextSettlement.id)
    : [];
  const nextSettlementBadge = nextSession
    ? getSessionSettlementStatusBadge(
        nextSession,
        nextSettlement,
        nextSettlementItems
      )
    : null;
  const nextSettlementTotal = nextSession
    ? nextSettlement?.totalAmount ??
      sumSettlementConfigTotal(nextSession.settlementConfig)
    : 0;

  const nextParticipants = nextSession
    ? participants.filter(
        (p) => p.sessionId === nextSession.id && p.status !== "canceled"
      )
    : [];
  const nextConfirmed = nextParticipants.filter((p) => p.status === "confirmed");
  const nextWaitlisted = nextParticipants.filter((p) => p.status === "waitlisted");
  const nextConfirmedGuests = nextConfirmed.filter((p) => p.isGuest).length;
  const nextWaitlistedGuests = nextWaitlisted.filter((p) => p.isGuest).length;
  const nextPendingGuestRequests = nextSession
    ? guestRequests.filter(
        (g) => g.sessionId === nextSession.id && g.status === "pending"
      ).length
    : 0;
  const showNextGuestStatus = Boolean(
    nextSession &&
      (nextSession.guestRecruit ||
        nextConfirmedGuests > 0 ||
        nextWaitlistedGuests > 0 ||
        (role === "admin" && nextPendingGuestRequests > 0))
  );
  const canViewNextPrivate = Boolean(
    nextSession &&
      canViewSessionPrivateData(role, nextSession.id, allowedSessionIds)
  );

  const pendingGuests = guestRequests.filter((g) => g.status === "pending");
  const pendingMembers = members.filter((m) => m.status === "pending");
  const activeMembers = members.filter((m) => m.status === "active");
  const unpaidItems = settlementItems.filter((item) => !item.isPaid);
  const firstUnpaidSessionId =
    unpaidItems.length > 0
      ? settlements.find((st) => st.id === unpaidItems[0].settlementId)?.sessionId ?? null
      : null;
  const unpaidDues = membershipDues.filter((d) => !d.isPaid);

  const avgNtrp =
    activeMembers.length > 0
      ? (activeMembers.reduce((sum, m) => sum + m.ntrp, 0) / activeMembers.length).toFixed(1)
      : "-";

  const topThree = computeMemberRankings(activeMembers, club.scoringRules, "elo").slice(0, 3);

  return (
    <div className="space-y-4">
      {/* Club Bio */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs leading-relaxed text-slate-600">{club.description}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                초대코드: {canViewPrivateClub ? club.inviteCode : "회원 전용"}
              </span>
              {club.region && (
                <span className="rounded-md bg-teal-50 px-2 py-0.5 font-semibold text-teal-800">
                  {club.region}
                </span>
              )}
              {!club.isPublic && (
                <span className="rounded-md bg-slate-200 px-2 py-0.5 font-semibold text-slate-700">
                  비공개
                </span>
              )}
              {club.requireJoinApproval && (
                <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 ring-1 ring-amber-200">
                  가입 승인제
                </span>
              )}
              {club.isRecruitingMembers && (
                <span className="rounded-md bg-lime-100 px-2 py-0.5 font-bold text-teal-900 ring-1 ring-lime-300">
                  회원 모집중
                </span>
              )}
              <span>
                총무 계좌:{" "}
                {canViewPrivateClub
                  ? `${club.bankName} ${club.bankAccount}`
                  : "정회원 로그인 후 공개"}
              </span>
            </div>
            {club.isRecruitingMembers && club.recruitmentNote && (
              <p className="mt-1.5 rounded-xl bg-lime-50/80 px-2.5 py-1.5 text-[11px] font-medium text-teal-900 ring-1 ring-lime-200">
                회원 모집 안내: {club.recruitmentNote}
              </p>
            )}
            {club.nicknameRule && (
              <p className="mt-1.5 text-[11px] font-medium text-teal-800">
                닉네임 규칙: {club.nicknameRule}
              </p>
            )}
          </div>
          {role === "admin" && (
            <Link
              href={`/c/${slug}/settlements?tab=members`}
              className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100"
            >
              클럽 수정
            </Link>
          )}
        </div>
      </section>

      {/* Club Notices */}
      <ClubNoticesSection
        slug={slug}
        club={club}
        notices={snapshot.notices ?? []}
        role={role}
      />

      {/* Admin Action Alert */}
      {role === "admin" &&
        (pendingMembers.length > 0 ||
          pendingGuests.length > 0 ||
          unpaidItems.length > 0 ||
          unpaidDues.length > 0) && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50/90 p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
              <AlertCircle className="h-4 w-4 text-amber-700" />
              <span>운영진 확인 필요</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {pendingMembers.length > 0 && (
                <Link
                  href={`/c/${slug}/settlements?tab=members`}
                  className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100/50"
                >
                  가입 승인 대기 {pendingMembers.length}명 →
                </Link>
              )}
              {pendingGuests.length > 0 && (
                <Link
                  href={`/c/${slug}/sessions/${pendingGuests[0].sessionId}`}
                  className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100/50"
                >
                  게스트 승인 대기 {pendingGuests.length}건 →
                </Link>
              )}
              {unpaidItems.length > 0 && (
                <Link
                  href={
                    firstUnpaidSessionId != null
                      ? `/c/${slug}/sessions/${firstUnpaidSessionId}#settlement`
                      : `/c/${slug}/sessions`
                  }
                  className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100/50"
                >
                  미입금 정산 {unpaidItems.length}명 →
                </Link>
              )}
              {unpaidDues.length > 0 && (
                <Link
                  href={`/c/${slug}/settlements`}
                  className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100/50"
                >
                  미납 회비 {unpaidDues.length}건 →
                </Link>
              )}
            </div>
          </section>
        )}

      {/* Next Upcoming Session Highlight */}
      {nextSession ? (
        <section className="overflow-hidden rounded-2xl border border-teal-200/80 bg-white shadow-xs">
          <div className="flex items-center justify-between bg-teal-700 px-4 py-2.5 text-white">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <CalendarDays className="h-4 w-4 text-lime-300" />
              <span>다가오는 모임</span>
            </div>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
              {formatSessionTypeLabel(nextSession.type)}
            </span>
          </div>

          <div className="p-4">
            {((nextSession.guestRecruit && nextSession.status === "open") ||
              (role === "admin" && nextPendingGuestRequests > 0) ||
              (role === "guest" && allowedSessionIds.has(nextSession.id)) ||
              (canViewNextPrivate && nextSettlementBadge)) && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                {nextSession.guestRecruit && nextSession.status === "open" && (
                  <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">
                    {nextSession.guestSlots != null
                      ? `게스트 모집 ${nextConfirmedGuests}/${nextSession.guestSlots}명`
                      : nextConfirmedGuests > 0
                        ? `게스트 모집 · 확정 ${nextConfirmedGuests}명`
                        : "게스트 모집"}
                  </span>
                )}
                {role === "admin" && nextPendingGuestRequests > 0 && (
                  <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-200">
                    게스트 대기 {nextPendingGuestRequests}건
                  </span>
                )}
                {role === "guest" && allowedSessionIds.has(nextSession.id) && (
                  <span className="rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-800 ring-1 ring-sky-200">
                    게스트 참여중
                  </span>
                )}
                {canViewNextPrivate && nextSettlementBadge && (
                  <Link
                    href={`/c/${slug}/sessions/${nextSession.id}#settlement`}
                    className={cn(
                      "rounded-md px-2 py-0.5 text-[11px] font-bold transition hover:opacity-85",
                      nextSettlementBadge.cls
                    )}
                  >
                    {nextSettlementBadge.text}
                  </Link>
                )}
              </div>
            )}

            <h2 className="text-base font-bold text-slate-900">{nextSession.title}</h2>

            <div className="mt-2 space-y-1 text-xs text-slate-600">
              <p>
                🗓 {formatSessionDate(nextSession.startsAt)}{" "}
                {formatTimeRange(nextSession.startsAt, nextSession.endsAt)}
              </p>
              <p className="flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-teal-700" />
                <span>
                  {nextSession.location} · {nextSession.courtInfo}
                </span>
              </p>
              <p>
                🎯 NTRP{" "}
                {nextSession.minNtrp != null ? formatNtrp(nextSession.minNtrp) : "무관"} ~{" "}
                {nextSession.maxNtrp != null ? formatNtrp(nextSession.maxNtrp) : "무관"} ·{" "}
                {formatSessionFeeSummary(nextSession, " / ")}
                {nextSettlementTotal > 0
                  ? ` · 총비용 ${formatKRW(nextSettlementTotal)}`
                  : ""}
              </p>
              {showNextGuestStatus && (
                <p className="flex items-center gap-1.5 pt-0.5 text-[11px] font-medium text-amber-900">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" />
                  <span>
                    게스트 현황:{" "}
                    {nextSession.guestSlots != null
                      ? `확정 ${nextConfirmedGuests}/${nextSession.guestSlots}명`
                      : `확정 ${nextConfirmedGuests}명`}
                    {nextWaitlistedGuests > 0
                      ? ` · 대기열 ${nextWaitlistedGuests}명`
                      : ""}
                    {role === "admin" && nextPendingGuestRequests > 0
                      ? ` · 승인대기 ${nextPendingGuestRequests}건`
                      : ""}
                  </span>
                </p>
              )}
            </div>

            {/* Capacity Bar */}
            <div className="mt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  확정 {nextConfirmed.length}/{nextSession.capacity}명
                </span>
                <span className="font-semibold text-teal-700">
                  {nextWaitlisted.length > 0
                    ? `대기 ${nextWaitlisted.length}명`
                    : `잔여 ${Math.max(0, nextSession.capacity - nextConfirmed.length)}자리`}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-teal-600 transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round((nextConfirmed.length / nextSession.capacity) * 100)
                    )}%`,
                  }}
                />
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <Link
                href={`/c/${slug}/sessions/${nextSession.id}`}
                className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-teal-700 py-2.5 text-xs font-bold text-white transition hover:bg-teal-800"
              >
                <span>모임 상세 · 명단 보기</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              {canViewPrivateClub && (
                <KakaoShareButton
                  title={`[${club.name}] ${nextSession.title}`}
                  description={`${formatSessionDate(nextSession.startsAt)} ${formatTimeRange(nextSession.startsAt, nextSession.endsAt)} · ${nextSession.location}`}
                  text={formatSessionNotice(club, nextSession, nextParticipants)}
                  url={`/c/${slug}/sessions/${nextSession.id}`}
                  imageUrl={`/c/${slug}/opengraph-image`}
                  label="카톡 공유"
                  size="md"
                  variant="kakao"
                  className="py-2.5 text-xs"
                />
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <p className="text-sm font-bold text-slate-800">아직 등록된 모임이 없습니다</p>
          <p className="mt-1 text-xs text-slate-500">
            {role === "admin"
              ? "첫 번개나 정기모임을 만들고 오픈채팅방에 공지를 공유해 보세요."
              : role === "member"
                ? "정회원은 직접 번개 모임을 개설할 수 있습니다."
                : "운영진이 모임을 등록하면 이곳에 바로 표시됩니다."}
          </p>
          {(role === "admin" || role === "member") && (
            <Link
              href={`/c/${slug}/sessions?create=1`}
              className="mt-3.5 inline-flex items-center gap-1 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-teal-800"
            >
              {role === "admin" ? "+ 첫 번개/정기모임 만들기" : "+ 첫 번개 모임 만들기"}
            </Link>
          )}
        </section>
      )}

      {/* KPI Row */}
      <section className="grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-3 text-center">
          <p className="text-[11px] font-medium text-slate-500">활동 회원</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{activeMembers.length}명</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-3 text-center">
          <p className="text-[11px] font-medium text-slate-500">예정 모임</p>
          <p className="mt-1 text-lg font-bold text-teal-700">{upcomingSessions.length}건</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-3 text-center">
          <p className="text-[11px] font-medium text-slate-500">평균 NTRP</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{avgNtrp}</p>
        </div>
      </section>

      {/* Top 3 ELO Ranking Preview */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Medal className="h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-bold text-slate-900">클럽 ELO TOP 3</h2>
          </div>
          <Link
            href={`/c/${slug}/ranking`}
            className="text-xs font-semibold text-teal-700 hover:underline"
          >
            전체 순위 →
          </Link>
        </div>

        <div className="mt-3 space-y-2">
          {!canViewPrivateClub && (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
              비로그인/비회원 열람 중에는 회원 이름과 세부 전적이 마스킹됩니다.
            </p>
          )}
          {topThree.map((member) => (
            <div
              key={member.id}
              className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
                  {member.rank}
                </span>
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {canViewPrivateClub
                      ? formatMemberDisplayName(
                          member.nickname,
                          member.depositorName,
                          showRealNames
                        )
                      : maskDisplayName(member.nickname)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {canViewPrivateClub
                      ? `NTRP ${formatNtrp(member.ntrp)} · ${member.wins}승 ${member.draws}무 ${member.losses}패`
                      : "NTRP · 전적 비공개"}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-teal-800">
                  {canViewPrivateClub ? member.eloRating : "***"}
                </p>
                <p className="text-[11px] text-slate-500">
                  {canViewPrivateClub ? `승률 ${member.winRate}%` : "회원 공개"}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Quick Links */}
      <section className="grid grid-cols-2 gap-2.5">
        <Link
          href={`/c/${slug}/bracket`}
          className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-xs font-bold text-slate-800 transition hover:border-teal-300"
        >
          <span>🎾 대진표 확인</span>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>
        <Link
          href={`/c/${slug}/settlements?tab=members`}
          className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-xs font-bold text-slate-800 transition hover:border-teal-300"
        >
          <span className="flex items-center gap-1">
            <Users className="h-3.5 w-3.5 text-teal-700" />
            클럽 · 회원
          </span>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>
      </section>
    </div>
  );
}
