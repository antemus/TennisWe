import { describe, expect, it } from "vitest";
import { mapDbSnapshot } from "@/lib/supabase/club-mapper";

describe("club-mapper", () => {
  it("hydrates snake_case Supabase rows into ClubSnapshot and computes W/D/L and attendance", () => {
    const snapshot = mapDbSnapshot({
      club: {
        id: 10,
        slug: "seocho-club",
        name: "서초 테니스",
        description: "주말 모임",
        invite_code: "SEOCHO",
        is_public: true,
        bank_name: "신한",
        bank_account: "110-123-456",
        bank_holder: "김총무",
        nickname_rule: "이름/출생연도",
        require_join_approval: true,
        allow_join_without_invite: true,
        is_recruiting_members: true,
        recruitment_note: "주말 오전 회원 모집",
        pre_notice_am_hours: 18,
        pre_notice_pm_hours: 3,
        scoring_rules: { win: 3, draw: 1, loss: 0 },
      },
      members: [
        {
          id: 1,
          club_id: 10,
          user_id: "u-1",
          nickname: "박방장",
          depositor_name: "박준영",
          role: "owner",
          gender: "M",
          ntrp: "3.5",
          career_months: 36,
          hand: "R",
          elo_rating: 1260,
          status: "active",
        },
        {
          id: 2,
          club_id: 10,
          user_id: "u-2",
          nickname: "김회원",
          depositor_name: null,
          role: "member",
          gender: "F",
          ntrp: "3.0",
          career_months: 24,
          hand: "R",
          elo_rating: 1210,
          status: "pending",
        },
      ],
      sessions: [
        {
          id: 100,
          club_id: 10,
          type: "flash",
          title: "금요 번개",
          starts_at: "2026-12-18T19:00:00+09:00",
          ends_at: "2026-12-18T21:00:00+09:00",
          location: "서초코트",
          court_info: "1번",
          court_count: 1,
          capacity: 8,
          male_limit: null,
          female_limit: null,
          min_ntrp: "2.5",
          max_ntrp: "4.0",
          member_fee: 10000,
          guest_fee: 15000,
          notice: "즐테",
          status: "open",
        },
      ],
      participants: [
        {
          id: 501,
          session_id: 100,
          member_id: 1,
          guest_request_id: null,
          display_name: "박방장",
          gender: "M",
          ntrp: "3.5",
          status: "confirmed",
          waitlist_order: null,
        },
        {
          id: 502,
          session_id: 100,
          member_id: 2,
          guest_request_id: null,
          display_name: "김회원",
          gender: "F",
          ntrp: "3.0",
          status: "confirmed",
          waitlist_order: null,
          late_status: "post",
          early_leave_status: "pre",
          available_from_round: 2,
          available_until_round: 3,
          cancel_notice_status: "post",
          canceled_at: "2026-12-18T18:30:00+09:00",
        },
      ],
      guestRequests: [],
      matches: [
        {
          id: 900,
          session_id: 100,
          round_no: 1,
          court_no: 1,
          format: "singles",
          team_a_score: 6,
          team_b_score: 3,
          status: "completed",
          match_players: [
            { participant_id: 501, team: "A", slot: 1 },
            { participant_id: 502, team: "B", slot: 1 },
          ],
        },
      ],
      settlements: [
        {
          id: 700,
          session_id: 100,
          club_id: 10,
          total_amount: 40000,
          breakdown_json: [{ label: "코트비", amount: 40000 }],
          rounding_unit: 100,
          bank_info: "신한 110-123-456",
          status: "open",
        },
      ],
      settlementItems: [
        {
          id: 801,
          settlement_id: 700,
          participant_id: 501,
          display_name: "박방장",
          weight: "1.00",
          amount: 20000,
          is_paid: true,
          payment_requested: false,
        },
      ],
      membershipDues: [
        {
          id: 601,
          club_id: 10,
          period_key: "2026-12",
          member_id: 2,
          amount: 30000,
          is_paid: false,
        },
      ],
      notices: [
        {
          id: 701,
          club_id: 10,
          author_name: "박방장",
          title: "정기모임 안내",
          content: "매주 토요일 오전",
          is_pinned: true,
          created_at: "2026-12-10T09:00:00Z",
          updated_at: "2026-12-10T09:00:00Z",
        },
      ],
      sessionComments: [
        {
          id: 801,
          session_id: 100,
          club_id: 10,
          author_name: "김회원",
          is_guest: false,
          is_admin: false,
          content: "참석합니다!",
          created_at: "2026-12-11T10:00:00Z",
        },
      ],
    });

    expect(snapshot.club.slug).toBe("seocho-club");
    expect(snapshot.club.nicknameRule).toBe("이름/출생연도");
    expect(snapshot.club.requireJoinApproval).toBe(true);
    expect(snapshot.club.allowJoinWithoutInvite).toBe(true);
    expect(snapshot.club.isRecruitingMembers).toBe(true);
    expect(snapshot.club.recruitmentNote).toBe("주말 오전 회원 모집");
    expect(snapshot.club.preNoticeAmHours).toBe(18);
    expect(snapshot.club.preNoticePmHours).toBe(3);
    expect(snapshot.members[0].depositorName).toBe("박준영");
    expect(snapshot.members[1].status).toBe("pending");
    expect(snapshot.members[0].wins).toBe(1);
    expect(snapshot.members[0].attendanceCount).toBe(1);
    expect(snapshot.members[1].losses).toBe(1);
    expect(snapshot.participants[0].lateStatus).toBe("none");
    expect(snapshot.participants[1].lateStatus).toBe("post");
    expect(snapshot.participants[1].earlyLeaveStatus).toBe("pre");
    expect(snapshot.participants[1].availableFromRound).toBe(2);
    expect(snapshot.participants[1].availableUntilRound).toBe(3);
    expect(snapshot.participants[0].cancelStatus).toBe("none");
    expect(snapshot.participants[1].cancelStatus).toBe("post");
    expect(snapshot.participants[1].canceledAt).toBe("2026-12-18T18:30:00+09:00");
    expect(snapshot.sessions[0].status).toBe("closed");
    expect(snapshot.matches[0].players[0].displayName).toBe("박방장");
    expect(snapshot.membershipDues[0].memberName).toBe("김회원");
    expect(snapshot.settlementItems[0].weight).toBe(1);
    expect(snapshot.notices?.[0].title).toBe("정기모임 안내");
    expect(snapshot.sessionComments?.[0].content).toBe("참석합니다!");
  });

  it("preserves viewer identity while safely mapping sanitized RPC rows without real names or other user_ids", () => {
    const snapshot = mapDbSnapshot({
      club: {
        id: 20,
        slug: "privacy-club",
        name: "프라이버시 클럽",
        description: "테스트",
        invite_code: "PRIV-123",
        is_public: true,
        bank_name: "신한",
        bank_account: "110-000-000",
        bank_holder: "김총무",
        show_real_name: false,
        scoring_rules: { win: 3, draw: 1, loss: 0 },
      },
      members: [
        {
          id: 1,
          club_id: 20,
          user_id: null,
          nickname: "랠리킹",
          depositor_name: null,
          role: "owner",
          gender: "M",
          ntrp: 4.0,
          career_months: 48,
          hand: "R",
          elo_rating: 1300,
          status: "active",
        },
        {
          id: 2,
          club_id: 20,
          user_id: "self-uid",
          nickname: "플로우",
          depositor_name: "조영진",
          role: "member",
          gender: "M",
          ntrp: 3.0,
          career_months: 24,
          hand: "R",
          elo_rating: 1200,
          status: "active",
        },
      ],
      sessions: [],
      participants: [],
      guestRequests: [],
      matches: [],
      settlements: [],
      settlementItems: [],
      membershipDues: [],
    });

    expect(snapshot.members[0].userId).toBeNull();
    expect(snapshot.members[0].depositorName).toBe("");
    expect(snapshot.members[1].userId).toBe("self-uid");
    expect(snapshot.members[1].depositorName).toBe("조영진");
    expect(snapshot.club.preNoticeAmHours).toBe(12);
    expect(snapshot.club.preNoticePmHours).toBe(2);
  });
});
