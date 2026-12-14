import { describe, expect, it } from "vitest";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import {
  formatAllUnpaidDuesNotice,
  formatBracketNotice,
  formatClubNoticeShare,
  formatDuesNotice,
  formatSessionNotice,
  formatSettlementNotice,
} from "@/lib/kakao-template";
import { summarizeAllUnpaidDues } from "@/lib/settlement";

describe("kakao-template", () => {
  it("formats a KakaoTalk session notice with confirmed and waitlisted players", () => {
    const snapshot = getDemoClubSnapshot("gangnam-rally");
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;

    const session = snapshot.sessions[0];
    const participants = snapshot.participants.filter((p) => p.sessionId === session.id);

    const text = formatSessionNotice(snapshot.club, session, participants, "https://tenniswe.app");

    expect(text).toContain("[강남 랠리방]");
    expect(text).toContain("금요 야간 번개");
    expect(text).toContain("참석 확정 (8/8명 · 정원 마감)");
    expect(text).toContain("대기 명단 (2명)");
    expect(text).toContain("대기 1. 백핸드호");
    expect(text).toContain("https://tenniswe.app/c/gangnam-rally/sessions/1");
  });

  it("formats a 1/N settlement notice highlighting unpaid participants and bank account", () => {
    const snapshot = getDemoClubSnapshot("gangnam-rally");
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;

    const session = snapshot.sessions[2];
    const settlement = snapshot.settlements[0];
    const items = snapshot.settlementItems.filter((i) => i.settlementId === settlement.id);

    const text = formatSettlementNotice(snapshot.club, session, settlement, items);

    expect(text).toContain("총 비용 92,000원");
    expect(text).toContain("카카오뱅크 3333-01-9284712");
    expect(text).toContain("입금 완료: 6/8명");
    expect(text).toContain("미입금 안내 (2명)");
    expect(text).toContain("발리마스터: 11,000원");
    expect(text).toContain("이준호(게스트): 15,000원");
  });

  it("formats a KakaoTalk bracket notice grouped by round and court", () => {
    const snapshot = getDemoClubSnapshot("gangnam-rally");
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;

    const session = snapshot.sessions[2];
    const matches = snapshot.matches.filter((m) => m.sessionId === session.id);

    const text = formatBracketNotice(snapshot.club, session, matches, "https://tenniswe.app");

    expect(text).toContain("[강남 랠리방]");
    expect(text).toContain("[ROUND 1]");
    expect(text).toContain("1번 코트: 랠리킹·포핸드퀸 vs 서브장인·네트요정 [6:4]");
    expect(text).toContain("https://tenniswe.app/c/gangnam-rally/bracket");
  });

  it("formats a KakaoTalk monthly dues notice with unpaid members", () => {
    const snapshot = getDemoClubSnapshot("gangnam-rally");
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;

    const text = formatDuesNotice(snapshot.club, "2026-12", snapshot.membershipDues);

    expect(text).toContain("[강남 랠리방] 2026-12 정기 회비 안내");
    expect(text).toContain("납부 7/10명");
    expect(text).toContain("미납 회원 (3명)");
  });

  it("formats free and 1/N split_n session fee labels in Kakao notices", () => {
    const snapshot = getDemoClubSnapshot("gangnam-rally");
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;

    const freeNotice = formatSessionNotice(
      snapshot.club,
      { ...snapshot.sessions[0], feeType: "free", memberFee: 0, guestFee: 0 },
      []
    );
    expect(freeNotice).toContain("비용 없음 (무료)");

    const splitNotice = formatSessionNotice(
      snapshot.club,
      { ...snapshot.sessions[0], feeType: "split_n", memberFee: 0, guestFee: 0 },
      []
    );
    expect(splitNotice).toContain("1/N 사후 정산");
  });

  it("formats cumulative all-period unpaid membership dues notice", () => {
    const snapshot = getDemoClubSnapshot("gangnam-rally");
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;

    const summary = summarizeAllUnpaidDues(snapshot.membershipDues, snapshot.members);
    const notice = formatAllUnpaidDuesNotice(snapshot.club, summary);

    expect(notice).toContain("[강남 랠리방] 전체 누적 회비 미납 안내");
    expect(notice).toContain("미납 인원 3명 · 총 3건 (90,000원)");
    expect(notice).toContain("드롭샷빈: 2026-12 (30,000원)");
  });

  it("formats pinned club notice share message", () => {
    const snapshot = getDemoClubSnapshot("gangnam-rally");
    expect(snapshot).not.toBeNull();
    if (!snapshot || !snapshot.notices?.length) return;

    const text = formatClubNoticeShare(
      snapshot.club,
      snapshot.notices[0],
      "https://tenniswe.irunda.co.kr"
    );

    expect(text).toContain("📢 [강남 랠리방] [고정 공지]");
    expect(text).toContain(snapshot.notices[0].title);
    expect(text).toContain("https://tenniswe.irunda.co.kr/c/gangnam-rally");
  });
});
