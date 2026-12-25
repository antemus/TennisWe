import { describe, expect, it } from "vitest";
import {
  filterAndSortAdminClubs,
  formatPresencePathLabel,
  isClubActiveWithin30Days,
  mapRawAdminDashboard,
  mapRawAdminUsersPage,
  normalizeAdminUserFilter,
  normalizePresencePath,
  summarizeLivePresence,
} from "@/lib/admin-monitoring";

describe("admin-monitoring", () => {
  it("normalizes club paths without leaking private club slugs", () => {
    expect(normalizePresencePath("/")).toBe("/");
    expect(normalizePresencePath("/courts")).toBe("/courts");
    expect(normalizePresencePath("/courts/detail")).toBe("/courts");
    expect(formatPresencePathLabel("/courts")).toBe("코트 빈자리 조회");
    expect(normalizePresencePath("/c/secret-club-xyz")).toBe("/c/[club]");
    expect(normalizePresencePath("/c/secret-club-xyz/sessions")).toBe(
      "/c/[club]/sessions"
    );
    expect(normalizePresencePath("/c/secret-club-xyz/sessions/123?tab=info")).toBe(
      "/c/[club]/sessions/[id]"
    );
    expect(normalizePresencePath("/c/secret-club-xyz/bracket")).toBe(
      "/c/[club]/bracket"
    );
    expect(normalizePresencePath("/c/secret-club-xyz/settlements")).toBe(
      "/c/[club]/settlements"
    );
    expect(normalizePresencePath("/c/secret-club-xyz/members/7")).toBe(
      "/c/[club]/members"
    );
    expect(formatPresencePathLabel("/c/[club]/sessions/[id]")).toBe("모임 상세");
  });

  it("summarizes live presence by deduplicating multi-tab visitors and sorting top paths", () => {
    const summary = summarizeLivePresence({
      "tab-1": [
        {
          visitorKey: "v-a",
          isAuthenticated: false,
          path: "/c/alpha/bracket",
          device: "mobile",
          connectedAt: "2026-12-19T10:00:00Z",
        },
      ],
      "tab-2": [
        {
          visitorKey: "v-a",
          isAuthenticated: true,
          path: "/c/alpha/bracket",
          device: "desktop",
          connectedAt: "2026-12-19T10:01:00Z",
        },
      ],
      "tab-3": [
        {
          visitorKey: "v-b",
          isAuthenticated: false,
          path: "/",
          device: "mobile",
          connectedAt: "2026-12-19T10:02:00Z",
        },
      ],
      "tab-4": [
        {
          visitorKey: "v-c",
          isAuthenticated: true,
          path: "/c/beta/bracket",
          device: "desktop",
          connectedAt: "2026-12-19T10:03:00Z",
        },
      ],
    });

    expect(summary.totalConnections).toBe(4);
    expect(summary.totalUsers).toBe(3);
    expect(summary.authenticatedUsers).toBe(2);
    expect(summary.anonymousUsers).toBe(1);
    expect(summary.mobileUsers).toBe(2);
    expect(summary.desktopUsers).toBe(1);
    expect(summary.topPaths[0]).toEqual({
      path: "/c/[club]/bracket",
      label: "대진표",
      count: 2,
    });
  });

  it("maps raw RPC payload safely and filters/sorts club health rows", () => {
    const nowMs = Date.parse("2026-12-19T12:00:00+09:00");
    const mapped = mapRawAdminDashboard({
      generated_at: "2026-12-19T12:00:00+09:00",
      days: 14,
      users: {
        total: 42,
        new_today: 2,
        new_7d: 7,
        new_30d: 20,
        active_login_today: 5,
        active_login_7d: 18,
        active_login_30d: 31,
      },
      clubs: {
        total: 3,
        public_count: 2,
        private_count: 1,
        active_30d: 2,
        dormant_count: 1,
        new_30d: 1,
      },
      sessions: {
        total: 15,
        upcoming_active: 4,
        completed: 10,
        canceled: 1,
        created_7d: 3,
        created_30d: 9,
        avg_confirmed_per_session: 7.5,
      },
      matches: { total: 40, scored: 32, scored_7d: 8 },
      guests: { total: 10, pending: 2, approved: 6, rejected: 2, created_30d: 5 },
      settlements: { total: 12, settled: 9, open: 3, total_amount: 840000 },
      daily_trend: [
        { date: "2026-12-19", new_users: 2, new_sessions: 1, scored_matches: 4 },
      ],
      club_health: [
        {
          id: 1,
          slug: "active-seoul",
          name: "강남 랠리",
          region: "서울",
          is_public: true,
          owner_nickname: "박방장",
          active_member_count: 25,
          total_session_count: 8,
          upcoming_session_count: 2,
          scored_match_count: 20,
          last_session_at: "2026-12-18T19:00:00+09:00",
          created_at: "2026-10-01T00:00:00Z",
        },
        {
          id: 2,
          slug: "dormant-busan",
          name: "부산 비공개",
          region: "부산",
          is_public: false,
          owner_nickname: "김방장",
          active_member_count: 10,
          total_session_count: 2,
          upcoming_session_count: 0,
          scored_match_count: 4,
          last_session_at: "2026-10-20T19:00:00+09:00",
          created_at: "2026-09-01T00:00:00Z",
        },
        {
          id: 3,
          slug: "ulsan-top",
          name: "울산 테니스",
          region: "울산",
          is_public: true,
          owner_nickname: "이방장",
          active_member_count: 40,
          total_session_count: 12,
          upcoming_session_count: 3,
          scored_match_count: 50,
          last_session_at: "2026-12-10T19:00:00+09:00",
          created_at: "2026-08-01T00:00:00Z",
        },
      ],
      recent_sessions: [
        {
          id: 101,
          club_slug: "active-seoul",
          club_name: "강남 랠리",
          title: "12/20 (일) 문수 A코트",
          type: "flash",
          status: "open",
          starts_at: "2026-12-20T10:00:00+09:00",
          ends_at: "2026-12-20T12:00:00+09:00",
          capacity: 8,
          confirmed_count: 5,
          creator_name: "박방장",
          created_at: "2026-12-19T09:00:00+09:00",
        },
      ],
    });

    expect(mapped.users.total).toBe(42);
    expect(mapped.settlements.totalAmount).toBe(840000);
    expect(mapped.recentSessions[0].creatorName).toBe("박방장");
    expect(isClubActiveWithin30Days(mapped.clubHealth[0], nowMs)).toBe(true);
    expect(isClubActiveWithin30Days(mapped.clubHealth[1], nowMs)).toBe(false);

    expect(
      filterAndSortAdminClubs(mapped.clubHealth, {
        filter: "dormant",
        nowMs,
      }).map((c) => c.slug)
    ).toEqual(["dormant-busan"]);

    expect(
      filterAndSortAdminClubs(mapped.clubHealth, {
        filter: "private",
        nowMs,
      }).map((c) => c.slug)
    ).toEqual(["dormant-busan"]);

    expect(
      filterAndSortAdminClubs(mapped.clubHealth, {
        query: "이방장",
        nowMs,
      }).map((c) => c.slug)
    ).toEqual(["ulsan-top"]);

    expect(
      filterAndSortAdminClubs(mapped.clubHealth, {
        sort: "members",
        nowMs,
      }).map((c) => c.slug)
    ).toEqual(["ulsan-top", "active-seoul", "dormant-busan"]);

    expect(
      filterAndSortAdminClubs(mapped.clubHealth, {
        sort: "recent",
        nowMs,
      }).map((c) => c.slug)
    ).toEqual(["active-seoul", "ulsan-top", "dormant-busan"]);
  });

  it("normalizes admin user filters and maps paginated user rows safely", () => {
    expect(normalizeAdminUserFilter("login_today")).toBe("login_today");
    expect(normalizeAdminUserFilter("new_30d")).toBe("new_30d");
    expect(normalizeAdminUserFilter("court_access")).toBe("court_access");
    expect(normalizeAdminUserFilter("invalid")).toBe("all");

    const page = mapRawAdminUsersPage({
      filter: "login_7d",
      query: "서울",
      total_count: 35,
      limit: 30,
      offset: 0,
      has_more: true,
      items: [
        {
          id: "u-1",
          nickname: "영진",
          kakao_name: "조영진",
          email: "test@example.com",
          gender: "M",
          ntrp: "3.5",
          region: "서울",
          created_at: "2026-12-01T01:00:00Z",
          last_sign_in_at: "2026-12-19T10:00:00Z",
          is_platform_admin: true,
          court_access_granted: false,
          has_court_access: true,
          clubs: [
            { slug: "seoul-rally", name: "서울 랠리", role: "owner", nickname: "영진" },
          ],
        },
        {
          id: "u-2",
          nickname: "신규회원",
          kakao_name: "",
          email: "",
          gender: null,
          ntrp: null,
          region: "",
          created_at: "2026-12-19T02:00:00Z",
          last_sign_in_at: null,
          clubs: [],
        },
      ],
    });

    expect(page.filter).toBe("login_7d");
    expect(page.totalCount).toBe(35);
    expect(page.hasMore).toBe(true);
    expect(page.items).toHaveLength(2);
    expect(page.items[0]).toEqual({
      id: "u-1",
      nickname: "영진",
      kakaoName: "조영진",
      email: "test@example.com",
      gender: "M",
      ntrp: 3.5,
      region: "서울",
      createdAt: "2026-12-01T01:00:00Z",
      lastSignInAt: "2026-12-19T10:00:00Z",
      isPlatformAdmin: true,
      courtAccessGranted: false,
      hasCourtAccess: true,
      clubs: [
        { slug: "seoul-rally", name: "서울 랠리", role: "owner", nickname: "영진" },
      ],
    });
    expect(page.items[1].gender).toBeNull();
    expect(page.items[1].ntrp).toBeNull();
    expect(page.items[1].lastSignInAt).toBeNull();
    expect(page.items[1].isPlatformAdmin).toBe(false);
    expect(page.items[1].courtAccessGranted).toBe(false);
    expect(page.items[1].hasCourtAccess).toBe(false);
    expect(page.items[1].clubs).toEqual([]);
  });
});
