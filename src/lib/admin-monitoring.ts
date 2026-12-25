import type { SessionStatus, SessionType } from "@/types/domain";

export const LIVE_PRESENCE_CHANNEL = "tenniswe:live-presence";

export function isLivePresenceEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_LIVE_PRESENCE !== "false";
}

export interface LivePresencePayload {
  visitorKey: string;
  isAuthenticated: boolean;
  path: string;
  device: "mobile" | "desktop";
  connectedAt: string;
}

export interface LivePresencePathCount {
  path: string;
  label: string;
  count: number;
}

export interface LivePresenceSummary {
  totalUsers: number;
  totalConnections: number;
  authenticatedUsers: number;
  anonymousUsers: number;
  mobileUsers: number;
  desktopUsers: number;
  topPaths: LivePresencePathCount[];
}

export function normalizePresencePath(rawPathname: string): string {
  const path = (rawPathname || "/").split("?")[0].split("#")[0].trim() || "/";
  if (path === "/") return "/";
  if (path === "/my") return "/my";
  if (path === "/courts" || path.startsWith("/courts/")) return "/courts";
  if (path === "/privacy") return "/privacy";
  if (path === "/terms") return "/terms";
  if (path === "/offline") return "/offline";

  const clubMatch = path.match(/^\/c\/[^/]+(\/.*)?$/);
  if (clubMatch) {
    const rest = clubMatch[1] || "";
    if (!rest || rest === "/") return "/c/[club]";
    if (/^\/sessions\/\d+/.test(rest)) return "/c/[club]/sessions/[id]";
    if (rest.startsWith("/sessions")) return "/c/[club]/sessions";
    if (rest.startsWith("/bracket")) return "/c/[club]/bracket";
    if (rest.startsWith("/ranking")) return "/c/[club]/ranking";
    if (rest.startsWith("/settlements")) return "/c/[club]/settlements";
    if (rest.startsWith("/members")) return "/c/[club]/members";
    return "/c/[club]";
  }

  return "/other";
}

export function formatPresencePathLabel(normalizedPath: string): string {
  switch (normalizedPath) {
    case "/":
      return "홈 · 클럽 탐색";
    case "/my":
      return "내 활동";
    case "/courts":
      return "코트 빈자리 조회";
    case "/c/[club]":
      return "클럽 홈";
    case "/c/[club]/sessions":
      return "모임 일정";
    case "/c/[club]/sessions/[id]":
      return "모임 상세";
    case "/c/[club]/bracket":
      return "대진표";
    case "/c/[club]/ranking":
      return "랭킹";
    case "/c/[club]/settlements":
      return "정산 · 회원";
    case "/c/[club]/members":
      return "회원 프로필";
    case "/privacy":
      return "개인정보 처리방침";
    case "/terms":
      return "이용약관";
    case "/offline":
      return "오프라인";
    default:
      return "기타 화면";
  }
}

export function summarizeLivePresence(
  state: Record<string, unknown[]>
): LivePresenceSummary {
  const visitorMap = new Map<
    string,
    {
      isAuthenticated: boolean;
      device: "mobile" | "desktop";
      path: string;
    }
  >();
  let totalConnections = 0;

  for (const [presenceKey, entries] of Object.entries(state)) {
    if (!Array.isArray(entries)) continue;
    for (const raw of entries) {
      if (!raw || typeof raw !== "object") continue;
      totalConnections += 1;
      const entry = raw as Partial<LivePresencePayload>;
      const visitorKey =
        typeof entry.visitorKey === "string" && entry.visitorKey.trim()
          ? entry.visitorKey.trim()
          : presenceKey;
      const isAuthenticated = Boolean(entry.isAuthenticated);
      const device: "mobile" | "desktop" =
        entry.device === "mobile" ? "mobile" : "desktop";
      const path = normalizePresencePath(
        typeof entry.path === "string" ? entry.path : "/"
      );

      const prev = visitorMap.get(visitorKey);
      if (!prev) {
        visitorMap.set(visitorKey, { isAuthenticated, device, path });
      } else {
        visitorMap.set(visitorKey, {
          isAuthenticated: prev.isAuthenticated || isAuthenticated,
          device: prev.device === "mobile" ? "mobile" : device,
          path,
        });
      }
    }
  }

  let authenticatedUsers = 0;
  let anonymousUsers = 0;
  let mobileUsers = 0;
  let desktopUsers = 0;
  const pathCounts = new Map<string, number>();

  for (const visitor of visitorMap.values()) {
    if (visitor.isAuthenticated) authenticatedUsers += 1;
    else anonymousUsers += 1;

    if (visitor.device === "mobile") mobileUsers += 1;
    else desktopUsers += 1;

    pathCounts.set(visitor.path, (pathCounts.get(visitor.path) ?? 0) + 1);
  }

  const topPaths: LivePresencePathCount[] = Array.from(pathCounts.entries())
    .map(([path, count]) => ({
      path,
      label: formatPresencePathLabel(path),
      count,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ko"));

  return {
    totalUsers: visitorMap.size,
    totalConnections,
    authenticatedUsers,
    anonymousUsers,
    mobileUsers,
    desktopUsers,
    topPaths,
  };
}

export interface AdminUsersStats {
  total: number;
  newToday: number;
  new7d: number;
  new30d: number;
  activeLoginToday: number;
  activeLogin7d: number;
  activeLogin30d: number;
}

export interface AdminClubsStats {
  total: number;
  publicCount: number;
  privateCount: number;
  active30d: number;
  dormantCount: number;
  new30d: number;
}

export interface AdminSessionsStats {
  total: number;
  upcomingActive: number;
  completed: number;
  canceled: number;
  created7d: number;
  created30d: number;
  avgConfirmedPerSession: number;
}

export interface AdminMatchesStats {
  total: number;
  scored: number;
  scored7d: number;
}

export interface AdminGuestsStats {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  created30d: number;
}

export interface AdminSettlementsStats {
  total: number;
  settled: number;
  open: number;
  totalAmount: number;
}

export interface AdminDailyTrendPoint {
  date: string;
  newUsers: number;
  newSessions: number;
  scoredMatches: number;
}

export interface AdminClubHealthRow {
  id: number;
  slug: string;
  name: string;
  region: string;
  isPublic: boolean;
  ownerNickname: string;
  activeMemberCount: number;
  totalSessionCount: number;
  upcomingSessionCount: number;
  scoredMatchCount: number;
  lastSessionAt: string | null;
  createdAt: string;
}

export interface AdminRecentSessionRow {
  id: number;
  clubSlug: string;
  clubName: string;
  title: string;
  type: SessionType;
  status: SessionStatus;
  startsAt: string;
  endsAt: string;
  capacity: number;
  confirmedCount: number;
  creatorName: string;
  createdAt: string;
}

export interface PlatformAdminDashboard {
  generatedAt: string;
  days: number;
  users: AdminUsersStats;
  clubs: AdminClubsStats;
  sessions: AdminSessionsStats;
  matches: AdminMatchesStats;
  guests: AdminGuestsStats;
  settlements: AdminSettlementsStats;
  dailyTrend: AdminDailyTrendPoint[];
  clubHealth: AdminClubHealthRow[];
  recentSessions: AdminRecentSessionRow[];
}

export type AdminClubFilter = "all" | "active_30d" | "dormant" | "private";
export type AdminClubSort = "recent" | "members" | "sessions" | "matches";

export type AdminUserFilter =
  | "all"
  | "login_today"
  | "login_7d"
  | "login_30d"
  | "new_today"
  | "new_7d"
  | "new_30d"
  | "court_access";

export interface AdminUserFilterOption {
  key: AdminUserFilter;
  label: string;
  shortLabel: string;
}

export const ADMIN_USER_FILTER_OPTIONS: AdminUserFilterOption[] = [
  { key: "all", label: "전체 가입자", shortLabel: "전체" },
  { key: "login_today", label: "오늘 접속", shortLabel: "오늘 접속" },
  { key: "login_7d", label: "최근 7일 접속", shortLabel: "7일 접속" },
  { key: "login_30d", label: "최근 30일 접속", shortLabel: "30일 접속" },
  { key: "new_today", label: "오늘 신규 가입", shortLabel: "오늘 가입" },
  { key: "new_7d", label: "최근 7일 신규 가입", shortLabel: "7일 가입" },
  { key: "new_30d", label: "최근 30일 신규 가입", shortLabel: "30일 가입" },
  { key: "court_access", label: "코트 빈자리 권한", shortLabel: "코트 권한" },
];

export interface AdminUserClubBadge {
  slug: string;
  name: string;
  role: "owner" | "admin" | "member" | "guest";
  nickname: string;
}

export interface AdminUserRow {
  id: string;
  nickname: string;
  kakaoName: string;
  email: string;
  gender: "M" | "F" | "O" | null;
  ntrp: number | null;
  region: string;
  createdAt: string;
  lastSignInAt: string | null;
  isPlatformAdmin: boolean;
  courtAccessGranted: boolean;
  hasCourtAccess: boolean;
  clubs: AdminUserClubBadge[];
}

export interface AdminUsersPageResult {
  filter: AdminUserFilter;
  query: string;
  totalCount: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  items: AdminUserRow[];
}

export function normalizeAdminUserFilter(raw: unknown): AdminUserFilter {
  switch (raw) {
    case "login_today":
    case "login_7d":
    case "login_30d":
    case "new_today":
    case "new_7d":
    case "new_30d":
    case "court_access":
      return raw;
    default:
      return "all";
  }
}

export function mapRawAdminUsersPage(raw: unknown): AdminUsersPageResult {
  const root = toRecord(raw);
  const rawItems = Array.isArray(root.items) ? root.items : [];
  const items: AdminUserRow[] = rawItems.map((entry) => {
    const r = toRecord(entry);
    const rawGender = toStr(r.gender);
    const gender: AdminUserRow["gender"] =
      rawGender === "M" || rawGender === "F" || rawGender === "O"
        ? rawGender
        : null;
    const rawNtrp = r.ntrp;
    const ntrpNum =
      rawNtrp === null || rawNtrp === undefined || rawNtrp === ""
        ? null
        : Number(rawNtrp);
    const rawClubs = Array.isArray(r.clubs) ? r.clubs : [];
    const clubs: AdminUserClubBadge[] = rawClubs.map((clubRaw) => {
      const c = toRecord(clubRaw);
      const roleRaw = toStr(c.role, "member");
      const role: AdminUserClubBadge["role"] =
        roleRaw === "owner" || roleRaw === "admin" || roleRaw === "guest"
          ? roleRaw
          : "member";
      return {
        slug: toStr(c.slug),
        name: toStr(c.name),
        role,
        nickname: toStr(c.nickname),
      };
    });

    return {
      id: toStr(r.id),
      nickname: toStr(r.nickname, "테니스 플레이어"),
      kakaoName: toStr(r.kakao_name),
      email: toStr(r.email),
      gender,
      ntrp: ntrpNum !== null && Number.isFinite(ntrpNum) ? ntrpNum : null,
      region: toStr(r.region),
      createdAt: toStr(r.created_at),
      lastSignInAt:
        typeof r.last_sign_in_at === "string" && r.last_sign_in_at
          ? r.last_sign_in_at
          : null,
      isPlatformAdmin: Boolean(r.is_platform_admin),
      courtAccessGranted: Boolean(r.court_access_granted),
      hasCourtAccess: Boolean(r.has_court_access ?? r.is_platform_admin),
      clubs,
    };
  });

  return {
    filter: normalizeAdminUserFilter(root.filter),
    query: toStr(root.query),
    totalCount: Math.max(0, toNum(root.total_count)),
    limit: Math.max(1, toNum(root.limit, 30)),
    offset: Math.max(0, toNum(root.offset, 0)),
    hasMore: Boolean(root.has_more),
    items,
  };
}

function toNum(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function toStr(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export function mapRawAdminDashboard(raw: unknown): PlatformAdminDashboard {
  const root = toRecord(raw);
  const users = toRecord(root.users);
  const clubs = toRecord(root.clubs);
  const sessions = toRecord(root.sessions);
  const matches = toRecord(root.matches);
  const guests = toRecord(root.guests);
  const settlements = toRecord(root.settlements);

  const rawTrend = Array.isArray(root.daily_trend) ? root.daily_trend : [];
  const dailyTrend: AdminDailyTrendPoint[] = rawTrend.map((item) => {
    const r = toRecord(item);
    return {
      date: toStr(r.date),
      newUsers: toNum(r.new_users),
      newSessions: toNum(r.new_sessions),
      scoredMatches: toNum(r.scored_matches),
    };
  });

  const rawClubHealth = Array.isArray(root.club_health) ? root.club_health : [];
  const clubHealth: AdminClubHealthRow[] = rawClubHealth.map((item) => {
    const r = toRecord(item);
    return {
      id: toNum(r.id),
      slug: toStr(r.slug),
      name: toStr(r.name),
      region: toStr(r.region),
      isPublic: Boolean(r.is_public),
      ownerNickname: toStr(r.owner_nickname),
      activeMemberCount: toNum(r.active_member_count),
      totalSessionCount: toNum(r.total_session_count),
      upcomingSessionCount: toNum(r.upcoming_session_count),
      scoredMatchCount: toNum(r.scored_match_count),
      lastSessionAt: typeof r.last_session_at === "string" ? r.last_session_at : null,
      createdAt: toStr(r.created_at),
    };
  });

  const rawRecentSessions = Array.isArray(root.recent_sessions)
    ? root.recent_sessions
    : [];
  const recentSessions: AdminRecentSessionRow[] = rawRecentSessions.map((item) => {
    const r = toRecord(item);
    const typeRaw = toStr(r.type, "flash");
    const statusRaw = toStr(r.status, "open");
    return {
      id: toNum(r.id),
      clubSlug: toStr(r.club_slug),
      clubName: toStr(r.club_name),
      title: toStr(r.title),
      type:
        typeRaw === "regular" || typeRaw === "friendly" ? typeRaw : "flash",
      status:
        statusRaw === "closed" ||
        statusRaw === "completed" ||
        statusRaw === "canceled"
          ? statusRaw
          : "open",
      startsAt: toStr(r.starts_at),
      endsAt: toStr(r.ends_at),
      capacity: toNum(r.capacity),
      confirmedCount: toNum(r.confirmed_count),
      creatorName: toStr(r.creator_name),
      createdAt: toStr(r.created_at),
    };
  });

  return {
    generatedAt: toStr(root.generated_at, new Date().toISOString()),
    days: Math.max(7, toNum(root.days, 14)),
    users: {
      total: toNum(users.total),
      newToday: toNum(users.new_today),
      new7d: toNum(users.new_7d),
      new30d: toNum(users.new_30d),
      activeLoginToday: toNum(users.active_login_today),
      activeLogin7d: toNum(users.active_login_7d),
      activeLogin30d: toNum(users.active_login_30d),
    },
    clubs: {
      total: toNum(clubs.total),
      publicCount: toNum(clubs.public_count),
      privateCount: toNum(clubs.private_count),
      active30d: toNum(clubs.active_30d),
      dormantCount: toNum(clubs.dormant_count),
      new30d: toNum(clubs.new_30d),
    },
    sessions: {
      total: toNum(sessions.total),
      upcomingActive: toNum(sessions.upcoming_active),
      completed: toNum(sessions.completed),
      canceled: toNum(sessions.canceled),
      created7d: toNum(sessions.created_7d),
      created30d: toNum(sessions.created_30d),
      avgConfirmedPerSession: toNum(sessions.avg_confirmed_per_session),
    },
    matches: {
      total: toNum(matches.total),
      scored: toNum(matches.scored),
      scored7d: toNum(matches.scored_7d),
    },
    guests: {
      total: toNum(guests.total),
      pending: toNum(guests.pending),
      approved: toNum(guests.approved),
      rejected: toNum(guests.rejected),
      created30d: toNum(guests.created_30d),
    },
    settlements: {
      total: toNum(settlements.total),
      settled: toNum(settlements.settled),
      open: toNum(settlements.open),
      totalAmount: toNum(settlements.total_amount),
    },
    dailyTrend,
    clubHealth,
    recentSessions,
  };
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function isClubActiveWithin30Days(
  club: Pick<AdminClubHealthRow, "lastSessionAt">,
  nowMs = Date.now()
): boolean {
  if (!club.lastSessionAt) return false;
  const lastMs = Date.parse(club.lastSessionAt);
  if (!Number.isFinite(lastMs)) return false;
  return nowMs - lastMs <= THIRTY_DAYS_MS;
}

export function filterAndSortAdminClubs(
  clubs: readonly AdminClubHealthRow[],
  options: {
    query?: string;
    filter?: AdminClubFilter;
    sort?: AdminClubSort;
    nowMs?: number;
  } = {}
): AdminClubHealthRow[] {
  const q = (options.query ?? "").trim().toLowerCase();
  const filter = options.filter ?? "all";
  const sort = options.sort ?? "recent";
  const nowMs = options.nowMs ?? Date.now();

  const filtered = clubs.filter((club) => {
    if (filter === "active_30d" && !isClubActiveWithin30Days(club, nowMs)) {
      return false;
    }
    if (filter === "dormant" && isClubActiveWithin30Days(club, nowMs)) {
      return false;
    }
    if (filter === "private" && club.isPublic) {
      return false;
    }
    if (q) {
      const hay = `${club.name} ${club.slug} ${club.region} ${club.ownerNickname}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sort === "members") {
      return (
        b.activeMemberCount - a.activeMemberCount ||
        b.totalSessionCount - a.totalSessionCount ||
        a.name.localeCompare(b.name, "ko")
      );
    }
    if (sort === "sessions") {
      return (
        b.totalSessionCount - a.totalSessionCount ||
        b.activeMemberCount - a.activeMemberCount ||
        a.name.localeCompare(b.name, "ko")
      );
    }
    if (sort === "matches") {
      return (
        b.scoredMatchCount - a.scoredMatchCount ||
        b.totalSessionCount - a.totalSessionCount ||
        a.name.localeCompare(b.name, "ko")
      );
    }
    const aTime = Date.parse(a.lastSessionAt || a.createdAt) || 0;
    const bTime = Date.parse(b.lastSessionAt || b.createdAt) || 0;
    return bTime - aTime || a.name.localeCompare(b.name, "ko");
  });
}
