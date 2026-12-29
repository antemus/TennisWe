import { siteConfig } from "@/config/site";
import { resolveEffectiveKakaoPayLink } from "@/lib/kakaopay";
import { buildKakaoMapUrl } from "@/lib/map-utils";
import type { AllUnpaidDuesSummary } from "@/lib/settlement";
import {
  formatClubBankInfo,
  formatKRW,
  formatMatchFormatLabel,
  formatNtrp,
  formatSessionDate,
  formatSessionFeeSummary,
  formatSessionTypeLabel,
  formatTimeRange,
} from "@/lib/utils";
import type {
  Club,
  ClubNotice,
  Match,
  MembershipDue,
  SessionParticipant,
  Settlement,
  SettlementItem,
  TennisSession,
} from "@/types/domain";

export function formatSessionNotice(
  club: Club,
  session: TennisSession,
  participants: SessionParticipant[],
  baseUrl = siteConfig.siteUrl,
  settlement?: Pick<Settlement, "mode" | "guestFixedFee"> | null
): string {
  const confirmed = participants.filter((p) => p.status === "confirmed");
  const waitlisted = participants
    .filter((p) => p.status === "waitlisted")
    .sort((a, b) => (a.waitlistOrder ?? 999) - (b.waitlistOrder ?? 999));

  const remaining = Math.max(0, session.capacity - confirmed.length);
  const typeLabel = formatSessionTypeLabel(session.type);

  const ntrpText =
    session.minNtrp != null && session.maxNtrp != null
      ? `NTRP ${formatNtrp(session.minNtrp)} ~ ${formatNtrp(session.maxNtrp)}`
      : "구력 무관";

  if (session.status === "canceled") {
    const cancelLines: string[] = [
      `🚫 [모임 취소 안내] [${club.name}] ${typeLabel}`,
      `📌 ${session.title}`,
      `🗓 ${formatSessionDate(session.startsAt)} ${formatTimeRange(session.startsAt, session.endsAt)}`,
      `📍 ${session.location}${session.courtInfo ? ` (${session.courtInfo})` : ""}`,
      `❌ 취소 사유: ${session.cancelReason?.trim() || "운영진 취소"}`,
    ];
    if (session.notice.trim()) {
      cancelLines.push("");
      cancelLines.push(`💬 안내: ${session.notice.trim()}`);
    }
    cancelLines.push("");
    cancelLines.push(`👉 상세 확인: ${baseUrl}/c/${club.slug}/sessions/${session.id}`);
    return cancelLines.join("\n");
  }

  const locationDetail = `${session.location}${session.courtInfo ? ` (${session.courtInfo})` : ""}${session.locationAddress?.trim() ? ` · ${session.locationAddress.trim()}` : ""}`;

  const lines: string[] = [
    `🎾 [${club.name}] ${typeLabel} 공지`,
    `📌 ${session.title}`,
    `🗓 ${formatSessionDate(session.startsAt)} ${formatTimeRange(session.startsAt, session.endsAt)}`,
    `📍 ${locationDetail}`,
    `🎯 실력: ${ntrpText}`,
    `💰 참가비: ${formatSessionFeeSummary(session, " / ", settlement)}`,
    "",
    `✅ 참석 확정 (${confirmed.length}/${session.capacity}명${remaining > 0 ? ` · 잔여 ${remaining}자리` : " · 정원 마감"})`,
  ];

  if (confirmed.length === 0) {
    lines.push("아직 신청자가 없습니다.");
  } else {
    confirmed.forEach((p, idx) => {
      const guestTag = p.isGuest ? " [게스트]" : "";
      lines.push(`${idx + 1}. ${p.displayName} (${formatNtrp(p.ntrp)})${guestTag}`);
    });
  }

  if (waitlisted.length > 0) {
    lines.push("");
    lines.push(`⏳ 대기 명단 (${waitlisted.length}명)`);
    waitlisted.forEach((p, idx) => {
      lines.push(`대기 ${p.waitlistOrder ?? idx + 1}. ${p.displayName} (${formatNtrp(p.ntrp)})`);
    });
  }

  if (session.notice.trim()) {
    lines.push("");
    lines.push(`💬 안내: ${session.notice.trim()}`);
  }

  lines.push("");
  lines.push(`👉 신청·대진표 확인: ${baseUrl}/c/${club.slug}/sessions/${session.id}`);
  if (session.locationLat != null && session.locationLng != null) {
    lines.push(
      `🗺 지도 보기: ${buildKakaoMapUrl(session.location, session.locationLat, session.locationLng, session.locationMapUrl)}`
    );
  }

  return lines.join("\n");
}

export function formatSettlementNotice(
  club: Club,
  session: TennisSession,
  settlement: Settlement,
  items: SettlementItem[]
): string {
  const unpaid = items.filter((item) => !item.isPaid);
  const paidCount = items.length - unpaid.length;

  const lines: string[] = [
    `💸 [${club.name}] ${session.title} 정산 안내`,
    `🗓 ${formatSessionDate(session.startsAt)} · 총 비용 ${formatKRW(settlement.totalAmount)}`,
    "",
    "📋 비용 내역",
    ...settlement.breakdown.map((b) => `- ${b.label}: ${formatKRW(b.amount)}`),
    "",
    `🏦 입금 계좌: ${settlement.bankInfo}`,
  ];
  const payLink = resolveEffectiveKakaoPayLink(
    settlement.kakaopayLink,
    club.kakaopayLink
  );
  if (payLink) {
    lines.push(`💛 카카오페이 송금: ${payLink}`);
  }
  lines.push(`✅ 입금 완료: ${paidCount}/${items.length}명`);

  if (unpaid.length === 0) {
    lines.push("🎉 전원 입금 완료되었습니다! 감사합니다.");
  } else {
    lines.push("");
    lines.push(`⏳ 미입금 안내 (${unpaid.length}명)`);
    unpaid.forEach((item) => {
      lines.push(`- ${item.displayName}: ${formatKRW(item.amount)}`);
    });
  }

  return lines.join("\n");
}

export function formatBracketNotice(
  club: Club,
  session: TennisSession,
  matches: Match[],
  baseUrl = siteConfig.siteUrl
): string {
  const formatLabel = matches[0]
    ? formatMatchFormatLabel(matches[0].format)
    : "대진표";

  const lines: string[] = [
    `🎾 [${club.name}] ${session.title} 대진표 (${formatLabel})`,
    `🗓 ${formatSessionDate(session.startsAt)} · 📍 ${session.location}`,
    "",
  ];

  if (matches.length === 0) {
    lines.push("아직 생성된 대진표가 없습니다.");
  } else {
    const rounds = Array.from(new Set(matches.map((m) => m.roundNo))).sort(
      (a, b) => a - b
    );
    for (const roundNo of rounds) {
      lines.push(`[ROUND ${roundNo}]`);
      const roundMatches = matches
        .filter((m) => m.roundNo === roundNo)
        .sort((a, b) => a.courtNo - b.courtNo);

      for (const m of roundMatches) {
        const teamA = m.players
          .filter((p) => p.team === "A")
          .map((p) => p.displayName)
          .join("·");
        const teamB = m.players
          .filter((p) => p.team === "B")
          .map((p) => p.displayName)
          .join("·");
        const score =
          m.teamAScore != null && m.teamBScore != null
            ? ` [${m.teamAScore}:${m.teamBScore}]`
            : "";
        lines.push(`• ${m.courtNo}번 코트: ${teamA} vs ${teamB}${score}`);
      }
      lines.push("");
    }
  }

  lines.push(`👉 실시간 스코어 입력: ${baseUrl}/c/${club.slug}/bracket`);
  return lines.join("\n");
}

export function formatDuesNotice(
  club: Club,
  periodKey: string,
  dues: MembershipDue[]
): string {
  const periodDues = dues.filter((d) => d.periodKey === periodKey);
  const unpaid = periodDues.filter((d) => !d.isPaid);
  const paidCount = periodDues.length - unpaid.length;
  const amountText = periodDues[0] ? formatKRW(periodDues[0].amount) : "-";

  const lines: string[] = [
    `💳 [${club.name}] ${periodKey} 정기 회비 안내`,
    `💰 회비: ${amountText} · 납부 ${paidCount}/${periodDues.length}명`,
    `🏦 입금 계좌: ${formatClubBankInfo(club)}`,
  ];
  const duesPayLink = resolveEffectiveKakaoPayLink(club.kakaopayLink);
  if (duesPayLink) {
    lines.push(`💛 카카오페이 송금: ${duesPayLink}`);
  }

  if (unpaid.length === 0) {
    lines.push("🎉 전원 납부 완료되었습니다! 감사합니다.");
  } else {
    lines.push("");
    lines.push(`⏳ 미납 회원 (${unpaid.length}명)`);
    unpaid.forEach((d) => {
      lines.push(`- ${d.memberName}: ${formatKRW(d.amount)}`);
    });
  }

  return lines.join("\n");
}

export function formatAllUnpaidDuesNotice(
  club: Club,
  summary: AllUnpaidDuesSummary
): string {
  const lines: string[] = [
    `💳 [${club.name}] 전체 누적 회비 미납 안내`,
    `🏦 입금 계좌: ${formatClubBankInfo(club)}`,
  ];
  const allUnpaidPayLink = resolveEffectiveKakaoPayLink(club.kakaopayLink);
  if (allUnpaidPayLink) {
    lines.push(`💛 카카오페이 송금: ${allUnpaidPayLink}`);
  }

  if (summary.totalUnpaidCount === 0) {
    lines.push("🎉 현재 누적 미납 회비가 없습니다! 감사합니다.");
    return lines.join("\n");
  }

  lines.push(
    `📊 미납 인원 ${summary.unpaidMemberCount}명 · 총 ${summary.totalUnpaidCount}건 (${formatKRW(summary.totalUnpaidAmount)})`
  );
  lines.push("");

  for (const row of summary.byMember) {
    const months = row.unpaidPeriods.map((p) => p.periodKey).join(", ");
    lines.push(`- ${row.memberName}: ${months} (${formatKRW(row.totalAmount)})`);
  }

  return lines.join("\n");
}

export function formatClubNoticeShare(
  club: Club,
  notice: ClubNotice,
  baseUrl = siteConfig.siteUrl
): string {
  const prefix = notice.isPinned ? "[고정 공지] " : "공지: ";
  return [
    `📢 [${club.name}] ${prefix}${notice.title}`,
    "",
    notice.content,
    "",
    `👉 클럽 바로가기: ${baseUrl}/c/${club.slug}`,
  ].join("\n");
}
