import {
  MAX_OWNED_CLUBS_PER_USER,
  sortDirectoryClubs,
} from "@/lib/club-directory";
import { ntrpToInitialElo } from "@/lib/elo";
import { normalizeKakaoPayLink } from "@/lib/kakaopay";
import type {
  CreateSessionInput,
  SubmitGuestRequestInput,
  UpdateSessionInput,
} from "@/lib/session-engine";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  getSupabaseClientOrThrow,
  isMissingSchemaError,
  type BrowserSupabaseClient,
} from "@/lib/supabase/client-helper";
import {
  mapDbClub,
  mapDbSnapshot,
  type DbClubLedgerEntryRow,
  type DbClubMemberRow,
  type DbClubNoticeRow,
  type DbClubRow,
  type DbGuestRequestRow,
  type DbMatchRow,
  type DbMembershipDueRow,
  type DbSessionCommentRow,
  type DbSessionCreatorRow,
  type DbSessionParticipantRow,
  type DbSessionRow,
  type DbSettlementItemRow,
  type DbSettlementRow,
} from "@/lib/supabase/club-mapper";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { triggerNotificationDispatch } from "@/lib/supabase/notification-repository";
import { resolveEffectiveCareerMonths, slugifyClubName } from "@/lib/utils";
import type {
  AttendanceNoticeKind,
  Club,
  ClubMember,
  ClubRole,
  ClubSnapshot,
  Gender,
  GuestRecruitSessionItem,
  GuestRequest,
  Hand,
  Match,
  MatchEloImpact,
  SessionFeeType,
  SessionParticipant,
  SessionStatus,
  SessionType,
  SetParticipantAttendanceNoticeInput,
  Settlement,
  SettlementItem,
  UpdateParticipantAttendanceInput,
} from "@/types/domain";

export {
  addClubLedgerEntriesBulkDb,
  addClubLedgerEntryDb,
  addMemberToDuesPeriodDb,
  applyDuesDepositMatchesDb,
  bulkUpdatePeriodDuesAmountDb,
  createMembershipDuesPeriodDb,
  deleteClubLedgerEntryDb,
  removeMembershipDueDb,
  requestMembershipDuePaymentDb,
  toggleMembershipDueDb,
  updateMembershipDueDb,
} from "@/lib/supabase/dues-repository";

export {
  addSessionCommentDb,
  createClubNoticeDb,
  deleteClubNoticeDb,
  deleteSessionCommentDb,
  reportSessionCommentDb,
  updateClubNoticeDb,
} from "@/lib/supabase/community-repository";

const getClientOrThrow = getSupabaseClientOrThrow;

interface DirectoryClubRow {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  region: string | null;
  is_public: boolean;
  require_join_approval: boolean;
  allow_join_without_invite?: boolean;
  is_recruiting_members?: boolean;
  recruitment_note?: string | null;
  member_count: number | null;
  my_role: ClubRole | null;
  my_status: "active" | "pending" | "inactive" | null;
  created_at?: string;
  session_count?: number;
  last_session_at?: string | null;
  is_directory_hidden?: boolean;
}

export async function fetchClubsLive(): Promise<Club[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return [];

  const { data: dirData, error: dirErr } = await supabase.rpc("list_clubs_directory");
  if (!dirErr && Array.isArray(dirData)) {
    const mapped: Club[] = (dirData as DirectoryClubRow[]).map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description ?? "",
      region: row.region ?? "",
      inviteCode: "",
      isPublic: Boolean(row.is_public),
      bankName: "",
      bankAccount: "",
      bankHolder: "",
      requireJoinApproval: Boolean(row.require_join_approval),
      allowJoinWithoutInvite: Boolean(row.allow_join_without_invite),
      isRecruitingMembers: Boolean(row.is_recruiting_members),
      recruitmentNote: row.recruitment_note ?? "",
      memberCount:
        typeof row.member_count === "number" ? row.member_count : undefined,
      myRole: row.my_role ?? null,
      myMemberStatus: row.my_status ?? null,
      createdAt: row.created_at,
      sessionCount: row.session_count,
      lastSessionAt: row.last_session_at ?? null,
      isDirectoryHidden:
        typeof row.is_directory_hidden === "boolean"
          ? row.is_directory_hidden
          : undefined,
      scoringRules: { win: 3, draw: 1, loss: 0 },
    }));
    return sortDirectoryClubs(mapped);
  }

  const { data, error } = await supabase
    .from("clubs")
    .select("*")
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  return (data as DbClubRow[]).map(mapDbClub);
}

const CLUB_MEMBER_PUBLIC_COLUMNS =
  "id, club_id, user_id, nickname, role, gender, ntrp, career_months, hand, elo_rating, status";

interface RawPublicClubMemberRow {
  id: number;
  club_id: number;
  user_id: string | null;
  nickname: string;
  depositor_name?: string | null;
  role: ClubRole;
  gender: Gender;
  ntrp: number | string;
  career_months: number;
  hand: Hand;
  elo_rating: number;
  status: "active" | "pending" | "inactive";
}

function toDbClubMemberRow(row: RawPublicClubMemberRow): DbClubMemberRow {
  return {
    id: row.id,
    club_id: row.club_id,
    user_id: row.user_id,
    nickname: row.nickname,
    depositor_name: row.depositor_name ?? null,
    role: row.role,
    gender: row.gender,
    ntrp: row.ntrp,
    career_months: row.career_months,
    hand: row.hand,
    elo_rating: row.elo_rating,
    status: row.status,
  };
}

async function fetchClubMemberRows(
  supabase: BrowserSupabaseClient,
  clubId: number
): Promise<DbClubMemberRow[]> {
  const { data: rpcData, error: rpcErr } = await supabase.rpc("list_club_members", {
    p_club_id: clubId,
  });

  if (!rpcErr && Array.isArray(rpcData)) {
    return rpcData as DbClubMemberRow[];
  }

  if (!isMissingSchemaError(rpcErr, "list_club_members")) {
    return [];
  }

  // Fallback for environments where 202612130013_protect_member_real_names.sql is not yet applied
  const { data: legacyRows, error: legacyErr } = await supabase
    .from("club_members")
    .select(`${CLUB_MEMBER_PUBLIC_COLUMNS}, depositor_name`)
    .eq("club_id", clubId)
    .order("elo_rating", { ascending: false })
    .returns<RawPublicClubMemberRow[]>();

  if (!legacyErr && Array.isArray(legacyRows)) {
    return legacyRows.map(toDbClubMemberRow);
  }

  if (legacyErr?.code === "42501") {
    const { data: safeRows } = await supabase
      .from("club_members")
      .select(CLUB_MEMBER_PUBLIC_COLUMNS)
      .eq("club_id", clubId)
      .order("elo_rating", { ascending: false })
      .returns<RawPublicClubMemberRow[]>();
    return (safeRows ?? []).map(toDbClubMemberRow);
  }

  return [];
}

async function fetchClubSessionCreators(
  supabase: BrowserSupabaseClient,
  clubId: number
): Promise<DbSessionCreatorRow[]> {
  const { data, error } = await supabase.rpc("list_club_session_creators", {
    p_club_id: clubId,
  });
  if (error || !Array.isArray(data)) {
    return [];
  }
  return data as DbSessionCreatorRow[];
}

async function fetchClubGuestRequestRows(
  supabase: BrowserSupabaseClient,
  clubId: number
): Promise<DbGuestRequestRow[]> {
  const { data: rpcRows, error: rpcErr } = await supabase.rpc(
    "list_club_guest_requests",
    { p_club_id: clubId }
  );
  if (!rpcErr && Array.isArray(rpcRows)) {
    return rpcRows as DbGuestRequestRow[];
  }

  const { data } = await supabase
    .from("guest_requests")
    .select("*")
    .eq("club_id", clubId)
    .order("created_at", { ascending: false });
  return (data ?? []) as DbGuestRequestRow[];
}

export async function fetchClubSnapshotLive(
  slug: string,
  currentUserId?: string | null
): Promise<{ snapshot: ClubSnapshot; myMember: ClubMember | null } | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return null;

  const { data: clubRow, error: clubError } = await supabase
    .from("clubs")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (clubError || !clubRow) return null;
  const club = clubRow as DbClubRow;

  try {
    await supabase.rpc("sync_club_session_statuses", { p_club_id: club.id });
  } catch {
    // Ignore if 202612130011_auto_session_status.sql is not yet applied
  }

  const [
    memberRows,
    sessionsRes,
    sessionCreatorRows,
    duesRes,
    settlementsRes,
    guestRows,
    ledgerRes,
    noticesRes,
  ] = await Promise.all([
    fetchClubMemberRows(supabase, club.id),
    supabase
      .from("sessions")
      .select("*")
      .eq("club_id", club.id)
      .order("starts_at", { ascending: false }),
    fetchClubSessionCreators(supabase, club.id),
    supabase
      .from("membership_dues")
      .select("*")
      .eq("club_id", club.id)
      .order("period_key", { ascending: false }),
    supabase
      .from("settlements")
      .select("*")
      .eq("club_id", club.id)
      .order("id", { ascending: false }),
    fetchClubGuestRequestRows(supabase, club.id),
    supabase
      .from("club_ledger_entries")
      .select("*")
      .eq("club_id", club.id)
      .order("occurred_on", { ascending: false })
      .order("id", { ascending: false }),
    supabase
      .from("club_notices")
      .select("*")
      .eq("club_id", club.id)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  const sessionRows = (sessionsRes.data ?? []) as DbSessionRow[];
  const sessionIds = sessionRows.map((s) => s.id);
  const settlementRows = (settlementsRes.data ?? []) as DbSettlementRow[];
  const settlementIds = settlementRows.map((s) => s.id);

  let participantRows: DbSessionParticipantRow[] = [];
  let matchRows: DbMatchRow[] = [];
  let commentRows: DbSessionCommentRow[] = [];
  let settlementItemRows: DbSettlementItemRow[] = [];

  if (sessionIds.length > 0 || settlementIds.length > 0) {
    const [partRes, matchRes, commentsRes, itemRes] = await Promise.all([
      sessionIds.length > 0
        ? supabase
            .from("session_participants")
            .select("*")
            .in("session_id", sessionIds)
            .order("id", { ascending: true })
        : Promise.resolve({ data: [] as DbSessionParticipantRow[] }),
      sessionIds.length > 0
        ? supabase
            .from("matches")
            .select("*, match_players(participant_id, team, slot)")
            .in("session_id", sessionIds)
            .order("round_no", { ascending: true })
            .order("court_no", { ascending: true })
        : Promise.resolve({ data: [] as DbMatchRow[] }),
      sessionIds.length > 0
        ? supabase
            .from("session_comments")
            .select("*")
            .in("session_id", sessionIds)
            .order("created_at", { ascending: true })
        : Promise.resolve({ data: [] as DbSessionCommentRow[], error: null }),
      settlementIds.length > 0
        ? supabase
            .from("settlement_items")
            .select("*")
            .in("settlement_id", settlementIds)
            .order("id", { ascending: true })
        : Promise.resolve({ data: [] as DbSettlementItemRow[] }),
    ]);
    participantRows = (partRes.data ?? []) as DbSessionParticipantRow[];
    matchRows = (matchRes.data ?? []) as DbMatchRow[];
    commentRows = commentsRes.error
      ? []
      : ((commentsRes.data ?? []) as DbSessionCommentRow[]);
    settlementItemRows = (itemRes.data ?? []) as DbSettlementItemRow[];
  }

  const snapshot = mapDbSnapshot({
    club,
    members: memberRows,
    sessions: sessionRows,
    participants: participantRows,
    guestRequests: guestRows,
    matches: matchRows,
    settlements: settlementRows,
    settlementItems: settlementItemRows,
    membershipDues: (duesRes.data ?? []) as DbMembershipDueRow[],
    ledgerEntries: ledgerRes.error
      ? []
      : ((ledgerRes.data ?? []) as DbClubLedgerEntryRow[]),
    notices: noticesRes.error
      ? []
      : ((noticesRes.data ?? []) as DbClubNoticeRow[]),
    sessionComments: commentRows,
    sessionCreators: sessionCreatorRows,
  });

  const myMember = currentUserId
    ? snapshot.members.find(
        (m) =>
          m.userId === currentUserId &&
          (m.status === "active" || m.status === "pending")
      ) ?? null
    : null;

  return { snapshot, myMember };
}

function mapDbMemberRow(row: DbClubMemberRow): ClubMember {
  return {
    id: row.id,
    clubId: row.club_id,
    userId: row.user_id,
    nickname: row.nickname,
    depositorName: row.depositor_name ?? "",
    role: row.role,
    gender: row.gender,
    ntrp: Number(row.ntrp),
    careerMonths: resolveEffectiveCareerMonths(
      row.career_months,
      row.career_start_ym
    ),
    careerStartYm: row.career_start_ym ?? null,
    hand: row.hand,
    eloRating: row.elo_rating,
    status: row.status,
    wins: 0,
    draws: 0,
    losses: 0,
    attendanceCount: 0,
  };
}

export interface ClubGateInfo {
  id: number;
  slug: string;
  name: string;
  description: string;
  region: string;
  isPublic: boolean;
  nicknameRule: string;
  requireJoinApproval: boolean;
  allowJoinWithoutInvite: boolean;
  isRecruitingMembers: boolean;
  recruitmentNote: string;
  myStatus: "none" | "pending" | "active" | "inactive";
}

export async function fetchClubGateInfoLive(
  slugOrCode: string
): Promise<ClubGateInfo | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return null;

  const trimmed = slugOrCode.trim();
  if (!trimmed) return null;

  const { data, error } = await supabase.rpc("get_club_gate_info", {
    p_slug_or_code: trimmed,
  });

  if (error || !data) return null;
  const raw = data as {
    id?: number;
    slug?: string;
    name?: string;
    description?: string;
    region?: string;
    is_public?: boolean;
    nickname_rule?: string;
    require_join_approval?: boolean;
    allow_join_without_invite?: boolean;
    is_recruiting_members?: boolean;
    recruitment_note?: string;
    my_status?: string;
  };
  if (!raw.id || !raw.slug || !raw.name) return null;
  const status: ClubGateInfo["myStatus"] =
    raw.my_status === "active" ||
    raw.my_status === "pending" ||
    raw.my_status === "inactive"
      ? raw.my_status
      : "none";
  return {
    id: raw.id,
    slug: raw.slug,
    name: raw.name,
    description: raw.description ?? "",
    region: raw.region ?? "",
    isPublic: Boolean(raw.is_public),
    nicknameRule: raw.nickname_rule ?? "",
    requireJoinApproval: Boolean(raw.require_join_approval),
    allowJoinWithoutInvite: Boolean(raw.allow_join_without_invite),
    isRecruitingMembers: Boolean(raw.is_recruiting_members),
    recruitmentNote: raw.recruitment_note ?? "",
    myStatus: status,
  };
}

export async function createClubLive(
  input: {
    name: string;
    description: string;
    region?: string;
    isPublic?: boolean;
    bankName?: string;
    bankAccount?: string;
    bankHolder?: string;
    kakaopayLink?: string;
    nicknameRule?: string;
    requireJoinApproval?: boolean;
    allowJoinWithoutInvite?: boolean;
    isRecruitingMembers?: boolean;
    recruitmentNote?: string;
    showRealName?: boolean;
  },
  userId: string,
  ownerNickname: string,
  ownerDepositorName?: string
): Promise<Club> {
  const supabase = getClientOrThrow();
  const { count: ownedCount, error: countErr } = await supabase
    .from("club_members")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("role", "owner")
    .eq("status", "active");

  if (!countErr && (ownedCount ?? 0) >= MAX_OWNED_CLUBS_PER_USER) {
    throw new Error(
      `한 계정당 방장으로 운영할 수 있는 클럽은 최대 ${MAX_OWNED_CLUBS_PER_USER}개까지입니다. 기존 클럽을 삭제하거나 방장을 위임한 뒤 새로 만들어 주세요.`
    );
  }

  const baseSlug = slugifyClubName(input.name);
  const uniqueSuffix = Math.random().toString(36).slice(2, 6);
  const slug = `${baseSlug}-${uniqueSuffix}`;
  const inviteCode = `${baseSlug.replace(/-/g, "").toUpperCase().slice(0, 4)}-${uniqueSuffix.toUpperCase()}`;

  const cleanOwnerNickname = ownerNickname.trim() || "방장";
  const cleanDepositor = ownerDepositorName?.trim() || null;

  const baseInsertPayload = {
    slug,
    name: input.name.trim(),
    description:
      input.description.trim() || "오픈채팅방에서 함께 치는 즐거운 테니스 클럽",
    region: input.region?.trim() || "",
    invite_code: inviteCode,
    is_public: input.isPublic ?? true,
    bank_name: input.bankName?.trim() || "카카오뱅크",
    bank_account: input.bankAccount?.trim() || "",
    bank_holder: input.bankHolder?.trim() || cleanDepositor || cleanOwnerNickname,
    nickname_rule: input.nicknameRule?.trim() || "",
    require_join_approval: Boolean(input.requireJoinApproval),
    show_real_name: Boolean(input.showRealName),
    created_by: userId,
  };

  const extendedClubInsert = {
    ...baseInsertPayload,
    allow_join_without_invite: Boolean(input.allowJoinWithoutInvite),
    is_recruiting_members: Boolean(input.isRecruitingMembers),
    recruitment_note: input.recruitmentNote?.trim() || "",
  };
  const normalizedKakaopay = normalizeKakaoPayLink(input.kakaopayLink);

  let { data: clubData, error: clubErr } = await supabase
    .from("clubs")
    .insert({
      ...extendedClubInsert,
      kakaopay_link: normalizedKakaopay,
    })
    .select("*")
    .single();

  if (clubErr && isMissingSchemaError(clubErr, "kakaopay_link")) {
    const retryRes = await supabase
      .from("clubs")
      .insert(extendedClubInsert)
      .select("*")
      .single();
    clubData = retryRes.data;
    clubErr = retryRes.error;
  }

  if (
    clubErr &&
    (isMissingSchemaError(clubErr, "allow_join_without_invite") ||
      isMissingSchemaError(clubErr, "is_recruiting_members") ||
      isMissingSchemaError(clubErr, "recruitment_note"))
  ) {
    const retryRes = await supabase
      .from("clubs")
      .insert(baseInsertPayload)
      .select("*")
      .single();
    clubData = retryRes.data;
    clubErr = retryRes.error;
  }

  if (clubErr || !clubData) {
    const msg = clubErr?.message ?? "클럽 생성에 실패했습니다.";
    if (msg.includes("nickname_rule") || msg.includes("require_join_approval")) {
      throw new Error(
        `클럽 생성 스키마 오류(${msg}). Supabase SQL Editor에서 202612130004_openchat_identity_and_approval.sql을 실행해 주세요.`
      );
    }
    throw new Error(msg);
  }

  const { error: memberErr } = await supabase.from("club_members").insert({
    club_id: clubData.id,
    user_id: userId,
    nickname: cleanOwnerNickname,
    depositor_name: cleanDepositor,
    role: "owner",
    gender: "O",
    ntrp: 3.0,
    career_months: 24,
    hand: "R",
    elo_rating: ntrpToInitialElo(3.0),
    status: "active",
  });

  if (memberErr) {
    throw new Error(`클럽 방장 등록 오류: ${memberErr.message}`);
  }

  return mapDbClub(clubData as DbClubRow);
}

export async function deleteClubLive(clubId: number): Promise<void> {
  const supabase = getClientOrThrow();
  const { error: rpcErr } = await supabase.rpc("delete_club_as_owner", {
    p_club_id: clubId,
  });
  if (!rpcErr) return;

  if (!isMissingSchemaError(rpcErr, "delete_club_as_owner")) {
    throw new Error(rpcErr.message);
  }

  const { error: delErr } = await supabase
    .from("clubs")
    .delete()
    .eq("id", clubId);
  if (delErr) {
    throw new Error(
      `클럽 삭제 오류(${delErr.message}). Supabase SQL Editor에서 202612140003_club_lifecycle_management.sql을 실행해 주세요.`
    );
  }
}

export async function joinClubLive(
  clubId: number,
  _userId: string,
  profile: {
    nickname: string;
    depositorName?: string;
    inviteCode?: string;
    gender: Gender;
    ntrp: number;
    careerMonths: number;
    hand: Hand;
  }
): Promise<ClubMember> {
  const supabase = getClientOrThrow();
  const cleanNickname = profile.nickname.trim();
  if (!cleanNickname) {
    throw new Error("오픈채팅방에서 사용 중인 닉네임을 입력해 주세요.");
  }

  const { data, error } = await supabase.rpc("join_club", {
    p_club_id: clubId,
    p_nickname: cleanNickname,
    p_depositor_name: profile.depositorName?.trim() || null,
    p_gender: profile.gender,
    p_ntrp: profile.ntrp,
    p_career_months: Math.max(0, Math.floor(profile.careerMonths)),
    p_hand: profile.hand,
    p_invite_code: profile.inviteCode?.trim() || null,
  });

  if (error || !data) {
    const msg = error?.message ?? "클럽 가입에 실패했습니다.";
    if (msg.includes("join_club") || msg.includes("p_invite_code")) {
      throw new Error(
        `가입 RPC 오류(${msg}). Supabase SQL Editor에서 202612130006_private_club_access_rpc.sql을 실행해 주세요.`
      );
    }
    throw new Error(msg);
  }

  const row = data as Partial<DbClubMemberRow>;
  if (!row.id) {
    throw new Error(
      "가입 정보가 DB에 저장되지 않았습니다. 최신 SQL 마이그레이션을 확인해 주세요."
    );
  }
  return mapDbMemberRow(row as DbClubMemberRow);
}

export async function updateClubSettingsDb(
  clubId: number,
  input: {
    name: string;
    description: string;
    region?: string;
    isPublic?: boolean;
    bankName: string;
    bankAccount: string;
    bankHolder: string;
    kakaopayLink?: string;
    nicknameRule: string;
    requireJoinApproval: boolean;
    allowJoinWithoutInvite?: boolean;
    isRecruitingMembers?: boolean;
    recruitmentNote?: string;
    showRealName?: boolean;
    preNoticeAmHours?: number;
    preNoticePmHours?: number;
  }
): Promise<void> {
  const supabase = getClientOrThrow();
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error("클럽 이름은 비워둘 수 없습니다.");
  }

  const basePatch = {
    name: cleanName,
    description: input.description.trim(),
    region: input.region?.trim() ?? "",
    is_public: input.isPublic ?? true,
    bank_name: input.bankName.trim(),
    bank_account: input.bankAccount.trim(),
    bank_holder: input.bankHolder.trim(),
    nickname_rule: input.nicknameRule.trim(),
    require_join_approval: input.requireJoinApproval,
    show_real_name: Boolean(input.showRealName),
    updated_at: new Date().toISOString(),
  };

  const amHours =
    typeof input.preNoticeAmHours === "number" &&
    Number.isFinite(input.preNoticeAmHours)
      ? Math.max(0, Math.min(48, Math.floor(input.preNoticeAmHours)))
      : 12;
  const pmHours =
    typeof input.preNoticePmHours === "number" &&
    Number.isFinite(input.preNoticePmHours)
      ? Math.max(0, Math.min(48, Math.floor(input.preNoticePmHours)))
      : 2;

  const extendedWithoutPreNotice = {
    ...basePatch,
    allow_join_without_invite: Boolean(input.allowJoinWithoutInvite),
    is_recruiting_members: Boolean(input.isRecruitingMembers),
    recruitment_note: input.recruitmentNote?.trim() ?? "",
  };
  const extendedWithPreNotice = {
    ...extendedWithoutPreNotice,
    pre_notice_am_hours: amHours,
    pre_notice_pm_hours: pmHours,
  };
  const hasKakaopayPatch = input.kakaopayLink !== undefined;
  const normalizedKakaopay = normalizeKakaoPayLink(input.kakaopayLink);

  let { error } = await supabase
    .from("clubs")
    .update(
      hasKakaopayPatch
        ? { ...extendedWithPreNotice, kakaopay_link: normalizedKakaopay }
        : extendedWithPreNotice
    )
    .eq("id", clubId);

  if (error && isMissingSchemaError(error, "kakaopay_link")) {
    const retryRes = await supabase
      .from("clubs")
      .update(extendedWithPreNotice)
      .eq("id", clubId);
    error = retryRes.error;
  }

  if (
    error &&
    (isMissingSchemaError(error, "pre_notice_am_hours") ||
      isMissingSchemaError(error, "pre_notice_pm_hours"))
  ) {
    const retryRes = await supabase
      .from("clubs")
      .update(extendedWithoutPreNotice)
      .eq("id", clubId);
    error = retryRes.error;
  }

  if (
    error &&
    (isMissingSchemaError(error, "allow_join_without_invite") ||
      isMissingSchemaError(error, "is_recruiting_members") ||
      isMissingSchemaError(error, "recruitment_note"))
  ) {
    const retryRes = await supabase
      .from("clubs")
      .update(basePatch)
      .eq("id", clubId);
    error = retryRes.error;
  }
  if (error) {
    if (error.message.includes("show_real_name")) {
      throw new Error(
        `실명 공개 설정 스키마 오류(${error.message}). Supabase SQL Editor에서 202612130012_club_show_real_name.sql을 실행해 주세요.`
      );
    }
    throw new Error(
      `클럽 정보 저장 오류(${error.message}). 202612130004_openchat_identity_and_approval.sql 적용 여부를 확인하세요.`
    );
  }
}

export async function updateMemberProfileDb(
  memberId: number,
  input: {
    nickname: string;
    depositorName?: string;
    gender?: Gender;
    ntrp?: number;
    careerMonths?: number;
    careerStartYm?: string | null;
    hand?: Hand;
  }
): Promise<ClubMember> {
  const supabase = getClientOrThrow();
  const cleanNickname = input.nickname.trim();
  if (!cleanNickname) {
    throw new Error("닉네임은 비워둘 수 없습니다.");
  }

  const baseRpcArgs = {
    p_member_id: memberId,
    p_nickname: cleanNickname,
    p_depositor_name: input.depositorName?.trim() || null,
    p_gender: input.gender ?? null,
    p_ntrp: input.ntrp ?? null,
    p_career_months:
      input.careerMonths != null ? Math.max(0, Math.floor(input.careerMonths)) : null,
    p_hand: input.hand ?? null,
  };

  let { data, error } = await supabase.rpc("update_club_member_profile", {
    ...baseRpcArgs,
    ...(input.careerStartYm !== undefined
      ? { p_career_start_ym: input.careerStartYm || null }
      : {}),
  });

  if (error && isMissingSchemaError(error, "update_club_member_profile")) {
    const retry = await supabase.rpc("update_club_member_profile", baseRpcArgs);
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    throw new Error(
      error?.message ??
        "프로필 수정에 실패했습니다. 202612130004_openchat_identity_and_approval.sql 적용 여부를 확인하세요."
    );
  }

  return mapDbMemberRow(data as DbClubMemberRow);
}

export async function reviewMemberJoinDb(
  memberId: number,
  decision: "approved" | "rejected"
): Promise<ClubMember> {
  const supabase = getClientOrThrow();
  const { data, error } = await supabase.rpc("review_club_member_join", {
    p_member_id: memberId,
    p_decision: decision,
  });

  if (error || !data) {
    throw new Error(
      error?.message ??
        "가입 승인 처리에 실패했습니다. 202612130004_openchat_identity_and_approval.sql 적용 여부를 확인하세요."
    );
  }

  return mapDbMemberRow(data as DbClubMemberRow);
}

async function callMemberLifecycleRpc(
  rpcName: "set_club_member_role" | "transfer_club_owner" | "set_club_member_status",
  params: Record<string, unknown>,
  fallbackError: string
): Promise<ClubMember> {
  const supabase = getClientOrThrow();
  const { data, error } = await supabase.rpc(rpcName, params);
  if (error || !data) {
    const msg = error?.message ?? fallbackError;
    if (msg.includes(rpcName)) {
      throw new Error(
        `운영진 관리 RPC 오류(${msg}). Supabase SQL Editor에서 202612130005_staff_management_rpcs.sql을 실행해 주세요.`
      );
    }
    throw new Error(msg);
  }
  return mapDbMemberRow(data as DbClubMemberRow);
}

export function setMemberRoleDb(
  memberId: number,
  role: "admin" | "member"
): Promise<ClubMember> {
  return callMemberLifecycleRpc(
    "set_club_member_role",
    { p_member_id: memberId, p_role: role },
    "운영진 권한 변경에 실패했습니다."
  );
}

export function transferClubOwnerDb(targetMemberId: number): Promise<ClubMember> {
  return callMemberLifecycleRpc(
    "transfer_club_owner",
    { p_target_member_id: targetMemberId },
    "방장 위임에 실패했습니다."
  );
}

export function setMemberStatusDb(
  memberId: number,
  status: "active" | "inactive"
): Promise<ClubMember> {
  return callMemberLifecycleRpc(
    "set_club_member_status",
    { p_member_id: memberId, p_status: status },
    "회원 상태 변경에 실패했습니다."
  );
}

function resolveDbSessionFeeFields(input: {
  feeType?: SessionFeeType;
  memberFee: number;
  guestFee: number;
}) {
  const feeType: SessionFeeType = input.feeType ?? "fixed";
  if (feeType === "free") {
    return { fee_type: "free", member_fee: 0, guest_fee: 0 };
  }
  if (feeType === "split_n") {
    return {
      fee_type: "split_n",
      member_fee: 0,
      guest_fee: Math.max(0, Math.floor(input.guestFee || 0)),
    };
  }
  return {
    fee_type: "fixed",
    member_fee: Math.max(0, Math.floor(input.memberFee || 0)),
    guest_fee: Math.max(0, Math.floor(input.guestFee || 0)),
  };
}

export async function createSessionDb(
  clubId: number,
  input: CreateSessionInput,
  userId?: string | null
): Promise<number> {
  const supabase = getClientOrThrow();
  const feeFields = resolveDbSessionFeeFields(input);
  const basePayload = {
    club_id: clubId,
    type: input.type,
    title: input.title.trim(),
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    location: input.location.trim(),
    court_info: input.courtInfo.trim(),
    court_count: input.courtCount,
    capacity: input.capacity,
    min_ntrp: input.minNtrp ?? null,
    max_ntrp: input.maxNtrp ?? null,
    ...feeFields,
    guest_recruit: Boolean(input.guestRecruit),
    guest_slots: input.guestSlots ?? null,
    settlement_config: input.settlementConfig ?? {},
    notice: input.notice ?? "",
    status: "open",
    created_by: userId ?? null,
  };
  const mapFields = {
    location_address: input.locationAddress?.trim() || "",
    location_lat: input.locationLat ?? null,
    location_lng: input.locationLng ?? null,
    location_map_url: input.locationMapUrl?.trim() || "",
  };

  let { data, error } = await supabase
    .from("sessions")
    .insert({ ...basePayload, ...mapFields })
    .select("id")
    .single();

  if (
    error &&
    (isMissingSchemaError(error, "location_address") ||
      isMissingSchemaError(error, "location_lat") ||
      isMissingSchemaError(error, "location_lng") ||
      isMissingSchemaError(error, "location_map_url"))
  ) {
    const retry = await supabase
      .from("sessions")
      .insert(basePayload)
      .select("id")
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    const msg = error?.message ?? "모임 생성에 실패했습니다.";
    if (
      msg.includes("guest_recruit") ||
      msg.includes("settlement_config") ||
      msg.includes("guest_slots")
    ) {
      throw new Error(
        `모임 생성 스키마 오류(${msg}). Supabase SQL Editor에서 202612130008_guest_recruit_and_settlement_config.sql을 실행해 주세요.`
      );
    }
    if (msg.includes("fee_type") || msg.includes("row-level security")) {
      throw new Error(
        `모임 생성 오류(${msg}). 202612130007_directory_region_session_features.sql 적용 여부를 확인하세요.`
      );
    }
    throw new Error(msg);
  }
  const createdSessionId = data.id as number;
  triggerNotificationDispatch({ sessionId: createdSessionId, clubId });
  return createdSessionId;
}

export async function updateSessionDb(
  sessionId: number,
  input: UpdateSessionInput
): Promise<void> {
  const supabase = getClientOrThrow();
  const feeFields = resolveDbSessionFeeFields(input);
  const basePayload = {
    type: input.type,
    title: input.title.trim(),
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    location: input.location.trim(),
    court_info: input.courtInfo.trim(),
    court_count: input.courtCount,
    capacity: input.capacity,
    min_ntrp: input.minNtrp ?? null,
    max_ntrp: input.maxNtrp ?? null,
    ...feeFields,
    guest_recruit: Boolean(input.guestRecruit),
    guest_slots: input.guestSlots ?? null,
    settlement_config: input.settlementConfig ?? {},
    notice: (input.notice ?? "").trim(),
    updated_at: new Date().toISOString(),
  };
  const mapFields = {
    ...(input.locationAddress !== undefined
      ? { location_address: input.locationAddress.trim() }
      : {}),
    ...(input.locationLat !== undefined
      ? { location_lat: input.locationLat }
      : {}),
    ...(input.locationLng !== undefined
      ? { location_lng: input.locationLng }
      : {}),
    ...(input.locationMapUrl !== undefined
      ? { location_map_url: input.locationMapUrl.trim() }
      : {}),
  };

  let { error } = await supabase
    .from("sessions")
    .update({ ...basePayload, ...mapFields })
    .eq("id", sessionId);

  if (
    error &&
    (isMissingSchemaError(error, "location_address") ||
      isMissingSchemaError(error, "location_lat") ||
      isMissingSchemaError(error, "location_lng") ||
      isMissingSchemaError(error, "location_map_url"))
  ) {
    const retry = await supabase
      .from("sessions")
      .update(basePayload)
      .eq("id", sessionId);
    error = retry.error;
  }

  if (error) {
    throw new Error(error.message);
  }
  triggerNotificationDispatch({ sessionId });
}

interface RawGuestRecruitRow {
  id: number;
  club_id: number;
  club_slug: string;
  club_name: string;
  club_region: string | null;
  club_is_public: boolean;
  type: SessionType;
  title: string;
  starts_at: string;
  ends_at: string;
  location: string;
  location_address?: string | null;
  location_lat?: number | string | null;
  location_lng?: number | string | null;
  location_map_url?: string | null;
  court_info: string | null;
  court_count: number;
  capacity: number;
  guest_slots: number | null;
  min_ntrp: number | string | null;
  max_ntrp: number | string | null;
  fee_type: SessionFeeType | null;
  member_fee: number;
  guest_fee: number;
  notice: string | null;
  confirmed_count: number;
}

function toFiniteCoord(value: number | string | null | undefined): number | null {
  if (value == null || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function mapGuestRecruitRow(row: RawGuestRecruitRow): GuestRecruitSessionItem {
  return {
    locationAddress: row.location_address ?? "",
    locationLat: toFiniteCoord(row.location_lat),
    locationLng: toFiniteCoord(row.location_lng),
    locationMapUrl: row.location_map_url ?? "",
    id: row.id,
    clubId: row.club_id,
    clubSlug: row.club_slug,
    clubName: row.club_name,
    clubRegion: row.club_region ?? "",
    clubIsPublic: Boolean(row.club_is_public),
    type: row.type,
    title: row.title,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    location: row.location,
    courtInfo: row.court_info ?? "",
    courtCount: row.court_count,
    capacity: row.capacity,
    guestSlots: row.guest_slots ?? null,
    minNtrp: row.min_ntrp != null ? Number(row.min_ntrp) : null,
    maxNtrp: row.max_ntrp != null ? Number(row.max_ntrp) : null,
    feeType: row.fee_type ?? "fixed",
    memberFee: row.member_fee,
    guestFee: row.guest_fee,
    notice: row.notice ?? "",
    confirmedCount: row.confirmed_count ?? 0,
  };
}

export async function fetchGuestRecruitSessionsLive(): Promise<
  GuestRecruitSessionItem[]
> {
  if (!isSupabaseConfigured()) return [];
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return [];

  const { data, error } = await supabase.rpc("list_guest_recruit_sessions");
  if (error || !Array.isArray(data)) return [];
  return (data as RawGuestRecruitRow[]).map(mapGuestRecruitRow);
}

export async function fetchPublicGuestSessionLive(
  slug: string,
  sessionId: number
): Promise<GuestRecruitSessionItem | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase.rpc("get_public_guest_session", {
    p_slug: slug.trim(),
    p_session_id: sessionId,
  });
  if (error || !data) return null;
  const raw = data as Partial<RawGuestRecruitRow>;
  if (!raw.id || !raw.club_id) return null;
  return mapGuestRecruitRow(raw as RawGuestRecruitRow);
}

export async function updateSessionStatusDb(
  sessionId: number,
  status: SessionStatus,
  cancelReason?: string
): Promise<void> {
  const supabase = getClientOrThrow();

  if (status === "canceled") {
    const { data: settlementRow, error: sQueryErr } = await supabase
      .from("settlements")
      .select("id")
      .eq("session_id", sessionId)
      .maybeSingle();
    if (sQueryErr) throw new Error(sQueryErr.message);

    if (settlementRow?.id) {
      const { count: paidCount, error: paidErr } = await supabase
        .from("settlement_items")
        .select("*", { count: "exact", head: true })
        .eq("settlement_id", settlementRow.id)
        .eq("is_paid", true);
      if (paidErr) throw new Error(paidErr.message);

      if ((paidCount ?? 0) > 0) {
        throw new Error(
          "이미 입금 완료된 정산 내역이 있어 모임을 취소할 수 없습니다. 환불 확인 후 해당 항목을 '미입금'으로 변경하거나 삭제한 뒤 다시 시도해 주세요."
        );
      }

      const { error: delItemsErr } = await supabase
        .from("settlement_items")
        .delete()
        .eq("settlement_id", settlementRow.id);
      if (delItemsErr) throw new Error(delItemsErr.message);

      const { error: delSettlementErr } = await supabase
        .from("settlements")
        .delete()
        .eq("id", settlementRow.id);
      if (delSettlementErr) throw new Error(delSettlementErr.message);
    }
  }

  const nextReason = status === "canceled" ? (cancelReason ?? "").trim() : "";
  const updatedAt = new Date().toISOString();

  let { error } = await supabase
    .from("sessions")
    .update({ status, cancel_reason: nextReason, updated_at: updatedAt })
    .eq("id", sessionId);

  if (error && isMissingSchemaError(error, "cancel_reason")) {
    const retry = await supabase
      .from("sessions")
      .update({ status, updated_at: updatedAt })
      .eq("id", sessionId);
    error = retry.error;
  }

  if (error) throw new Error(error.message);
  triggerNotificationDispatch({ sessionId });
}

export async function joinSessionDb(
  sessionId: number
): Promise<{ status: "confirmed" | "waitlisted"; waitlistOrder: number | null }> {
  const supabase = getClientOrThrow();
  const { data, error } = await supabase.rpc("join_session", {
    p_session_id: sessionId,
  });
  if (error || !data) {
    throw new Error(error?.message ?? "모임 참석 신청에 실패했습니다.");
  }
  const row = data as Partial<DbSessionParticipantRow>;
  if (!row.id || (row.status !== "confirmed" && row.status !== "waitlisted")) {
    throw new Error(
      "참석 신청이 DB에 저장되지 않았습니다. Supabase SQL Editor에서 최신 마이그레이션(202612130003_fix_join_session_rpc.sql)을 실행해 주세요."
    );
  }
  return {
    status: row.status,
    waitlistOrder: row.waitlist_order ?? null,
  };
}

export async function cancelSelfSessionDb(
  sessionId: number
): Promise<{
  promotedDisplayName: string | null;
  cancelNoticeStatus: AttendanceNoticeKind;
}> {
  const supabase = getClientOrThrow();
  const { data, error } = await supabase.rpc("cancel_session", {
    p_session_id: sessionId,
  });
  if (error) {
    throw new Error(error.message);
  }
  const result = (data ?? {}) as {
    promoted_display_name?: string | null;
    cancel_notice_status?: AttendanceNoticeKind | null;
  };
  if (result.promoted_display_name || result.cancel_notice_status === "post") {
    triggerNotificationDispatch({ sessionId });
  }
  return {
    promotedDisplayName: result.promoted_display_name ?? null,
    cancelNoticeStatus: result.cancel_notice_status ?? "none",
  };
}

export async function adminCancelParticipantDb(
  sessionId: number,
  participantId: number
): Promise<{
  promotedDisplayName: string | null;
  cancelNoticeStatus: AttendanceNoticeKind;
}> {
  const supabase = getClientOrThrow();

  const { data: rpcData, error: rpcErr } = await supabase.rpc(
    "admin_cancel_participant",
    {
      p_session_id: sessionId,
      p_participant_id: participantId,
    }
  );
  if (!rpcErr && rpcData) {
    const res = rpcData as {
      promoted_display_name?: string | null;
      cancel_notice_status?: AttendanceNoticeKind | null;
    };
    if (res.promoted_display_name || res.cancel_notice_status === "post") {
      triggerNotificationDispatch({ sessionId });
    }
    return {
      promotedDisplayName: res.promoted_display_name ?? null,
      cancelNoticeStatus: res.cancel_notice_status ?? "none",
    };
  }
  if (rpcErr && !isMissingSchemaError(rpcErr, "admin_cancel_participant")) {
    throw new Error(rpcErr.message);
  }

  const { data: target, error: tErr } = await supabase
    .from("session_participants")
    .select("*")
    .eq("id", participantId)
    .eq("session_id", sessionId)
    .single();

  if (tErr || !target) {
    throw new Error(tErr?.message ?? "참가자를 찾을 수 없습니다.");
  }

  const wasConfirmed = target.status === "confirmed";
  const { error: uErr } = await supabase
    .from("session_participants")
    .update({
      status: "canceled",
      waitlist_order: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", participantId);

  if (uErr) throw new Error(uErr.message);

  let promotedDisplayName: string | null = null;
  if (wasConfirmed) {
    const { data: waitlisted } = await supabase
      .from("session_participants")
      .select("*")
      .eq("session_id", sessionId)
      .eq("status", "waitlisted")
      .order("waitlist_order", { ascending: true })
      .order("joined_at", { ascending: true })
      .limit(1);

    const first = waitlisted?.[0] as DbSessionParticipantRow | undefined;
    if (first) {
      const { error: pErr } = await supabase
        .from("session_participants")
        .update({
          status: "confirmed",
          waitlist_order: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", first.id);
      if (pErr) throw new Error(pErr.message);
      promotedDisplayName = first.display_name;
    }
  }

  if (wasConfirmed && !promotedDisplayName) {
    const [{ data: sessRow }, { count: confirmedAfter }] = await Promise.all([
      supabase
        .from("sessions")
        .select("status, capacity, starts_at, ends_at")
        .eq("id", sessionId)
        .single(),
      supabase
        .from("session_participants")
        .select("*", { count: "exact", head: true })
        .eq("session_id", sessionId)
        .eq("status", "confirmed"),
    ]);

    const sessInfo = sessRow as {
      status?: string;
      capacity?: number;
      starts_at?: string;
      ends_at?: string;
    } | null;
    if (
      sessInfo?.status === "closed" &&
      (confirmedAfter ?? 0) < (sessInfo.capacity ?? 0) &&
      sessInfo.starts_at &&
      Date.parse(sessInfo.starts_at) > Date.now() &&
      sessInfo.ends_at &&
      Date.parse(sessInfo.ends_at) > Date.now()
    ) {
      await supabase
        .from("sessions")
        .update({ status: "open", updated_at: new Date().toISOString() })
        .eq("id", sessionId);
    }
  }

  if (promotedDisplayName) {
    triggerNotificationDispatch({ sessionId });
  }
  return { promotedDisplayName, cancelNoticeStatus: "none" };
}

export async function submitGuestRequestDb(
  clubId: number,
  input: SubmitGuestRequestInput
): Promise<void> {
  const supabase = getClientOrThrow();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 후 게스트 신청이 가능합니다.");
  }

  if (!input.isProxyByMember) {
    const { data: existingReqs } = await supabase
      .from("guest_requests")
      .select("id, status")
      .eq("session_id", input.sessionId)
      .eq("user_id", user.id)
      .in("status", ["pending", "approved"])
      .limit(1);

    const existingReq = existingReqs?.[0] as
      | { id: number; status: "pending" | "approved" }
      | undefined;
    if (existingReq) {
      throw new Error(
        existingReq.status === "approved"
          ? "이미 이 모임에 게스트로 승인되었습니다."
          : "이미 이 모임에 게스트 신청을 제출했습니다. 운영진 승인을 기다려 주세요."
      );
    }
  }

  const basePayload = {
    club_id: clubId,
    session_id: input.sessionId,
    name: input.name.trim(),
    gender: input.gender,
    ntrp: input.ntrp,
    career_months: resolveEffectiveCareerMonths(
      input.careerMonths,
      input.careerStartYm
    ),
    phone_last4: input.phoneLast4,
    note: input.note,
  };
  const cleanDepositor = input.depositorName?.trim() || null;
  const cleanCareerStartYm = input.careerStartYm?.trim() || null;
  const insertUserId = input.isProxyByMember ? null : user.id;

  let { error } = await supabase.from("guest_requests").insert({
    ...basePayload,
    depositor_name: cleanDepositor,
    career_start_ym: cleanCareerStartYm,
    user_id: insertUserId,
    requested_by: user.id,
  });

  if (error && isMissingSchemaError(error, "requested_by")) {
    const retry = await supabase.from("guest_requests").insert({
      ...basePayload,
      depositor_name: cleanDepositor,
      career_start_ym: cleanCareerStartYm,
      user_id: insertUserId,
    });
    error = retry.error;
  }

  if (error && isMissingSchemaError(error, "career_start_ym")) {
    const retry = await supabase.from("guest_requests").insert({
      ...basePayload,
      depositor_name: cleanDepositor,
      user_id: insertUserId,
    });
    error = retry.error;
  }

  if (error && isMissingSchemaError(error, "depositor_name")) {
    const retry = await supabase.from("guest_requests").insert({
      ...basePayload,
      user_id: insertUserId,
    });
    error = retry.error;
  }

  if (error && isMissingSchemaError(error, "user_id")) {
    const retry = await supabase.from("guest_requests").insert(basePayload);
    error = retry.error;
  }

  if (error) {
    if (
      input.isProxyByMember &&
      error.message.toLowerCase().includes("row-level security")
    ) {
      throw new Error(
        "정회원 대리(지인) 게스트 신청 권한이 DB에 아직 반영되지 않았습니다. Supabase SQL Editor에서 202612170001_member_proxy_guest_request.sql 및 202612180001_cancel_notice_and_session_status.sql을 실행해 주세요."
      );
    }
    throw new Error(error.message);
  }
  triggerNotificationDispatch({ sessionId: input.sessionId, clubId });
}

export async function reviewGuestRequestDb(
  request: GuestRequest,
  decision: "approved" | "rejected",
  capacity: number,
  confirmedCount: number,
  reviewerId?: string | null
): Promise<{ addedStatus: "confirmed" | "waitlisted" | null; waitlistOrder: number | null }> {
  const supabase = getClientOrThrow();

  const { error: revErr } = await supabase
    .from("guest_requests")
    .update({
      status: decision,
      reviewed_by: reviewerId ?? null,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", request.id);

  if (revErr) throw new Error(revErr.message);
  if (decision === "rejected") {
    triggerNotificationDispatch({ sessionId: request.sessionId, clubId: request.clubId });
    return { addedStatus: null, waitlistOrder: null };
  }

  const status = confirmedCount < capacity ? "confirmed" : "waitlisted";
  let waitlistOrder: number | null = null;
  if (status === "waitlisted") {
    const { data: existingWait } = await supabase
      .from("session_participants")
      .select("waitlist_order")
      .eq("session_id", request.sessionId)
      .eq("status", "waitlisted")
      .order("waitlist_order", { ascending: false })
      .limit(1);
    const maxOrder = (existingWait?.[0]?.waitlist_order as number | null | undefined) ?? 0;
    waitlistOrder = maxOrder + 1;
  }

  const { error: partErr } = await supabase.from("session_participants").insert({
    session_id: request.sessionId,
    guest_request_id: request.id,
    display_name: `${request.name}(게스트)`,
    gender: request.gender,
    ntrp: request.ntrp,
    status,
    waitlist_order: waitlistOrder,
  });

  if (partErr) throw new Error(partErr.message);
  if (status === "confirmed" && confirmedCount + 1 >= capacity) {
    await supabase
      .from("sessions")
      .update({ status: "closed", updated_at: new Date().toISOString() })
      .eq("id", request.sessionId)
      .eq("status", "open");
  }
  triggerNotificationDispatch({ sessionId: request.sessionId, clubId: request.clubId });
  return { addedStatus: status, waitlistOrder };
}

const BRACKET_MIGRATION_HINT =
  "202612140002_member_participant_bracket_edit.sql 적용 여부를 확인하세요.";

async function rollbackMatchEloInDb(
  supabase: BrowserSupabaseClient,
  sessionId: number,
  matchIds: number[]
): Promise<void> {
  if (matchIds.length === 0) return;

  const { error: rpcErr } = await supabase.rpc("rollback_match_elo", {
    p_session_id: sessionId,
    p_match_ids: matchIds,
  });
  if (!rpcErr) return;

  if (!isMissingSchemaError(rpcErr, "rollback_match_elo")) {
    throw new Error(rpcErr.message);
  }

  const { data: rhRows, error: rhErr } = await supabase
    .from("rating_history")
    .select("member_id, delta")
    .in("match_id", matchIds);

  if (rhErr) {
    if (!isMissingSchemaError(rhErr, "rating_history")) {
      throw new Error(rhErr.message);
    }
    return;
  }

  if (!rhRows || rhRows.length === 0) return;

  const deltaByMember = new Map<number, number>();
  for (const row of rhRows as { member_id: number; delta: number }[]) {
    deltaByMember.set(
      row.member_id,
      (deltaByMember.get(row.member_id) ?? 0) + row.delta
    );
  }

  const memberIds = Array.from(deltaByMember.keys());
  if (memberIds.length > 0) {
    const { data: memberRows } = await supabase
      .from("club_members")
      .select("id, elo_rating")
      .in("id", memberIds);

    for (const member of (memberRows ?? []) as {
      id: number;
      elo_rating: number;
    }[]) {
      const appliedDelta = deltaByMember.get(member.id) ?? 0;
      if (appliedDelta === 0) continue;
      await supabase
        .from("club_members")
        .update({ elo_rating: member.elo_rating - appliedDelta })
        .eq("id", member.id);
    }
  }

  await supabase.from("rating_history").delete().in("match_id", matchIds);
}

async function applyMatchEloInDb(
  supabase: BrowserSupabaseClient,
  clubId: number,
  matchId: number,
  updatedMembers: ClubMember[],
  eloImpacts: MatchEloImpact[]
): Promise<void> {
  if (eloImpacts.length === 0) return;

  const { error: rpcErr } = await supabase.rpc("apply_match_elo", {
    p_match_id: matchId,
    p_impacts: eloImpacts.map((imp) => ({
      memberId: imp.memberId,
      delta: imp.delta,
    })),
  });
  if (!rpcErr) return;

  if (!isMissingSchemaError(rpcErr, "apply_match_elo")) {
    throw new Error(rpcErr.message);
  }

  for (const imp of eloImpacts) {
    const member = updatedMembers.find((m) => m.id === imp.memberId);
    if (!member) continue;
    await supabase
      .from("club_members")
      .update({ elo_rating: member.eloRating })
      .eq("id", member.id);

    await supabase.from("rating_history").insert({
      club_id: clubId,
      member_id: member.id,
      match_id: matchId,
      elo_before: member.eloRating - imp.delta,
      elo_after: member.eloRating,
      delta: imp.delta,
    });
  }
}

async function insertMatchRowWithPlayers(
  supabase: BrowserSupabaseClient,
  sessionId: number,
  match: Match
): Promise<number> {
  const { data: inserted, error: mErr } = await supabase
    .from("matches")
    .insert({
      session_id: sessionId,
      round_no: match.roundNo,
      court_no: match.courtNo,
      format: match.format,
      team_a_score: match.teamAScore ?? null,
      team_b_score: match.teamBScore ?? null,
      status: match.status,
    })
    .select("id")
    .single();

  if (mErr || !inserted) {
    throw new Error(
      `${mErr?.message ?? "경기 저장에 실패했습니다."} (${BRACKET_MIGRATION_HINT})`
    );
  }

  const playerRows = match.players.map((p) => ({
    match_id: inserted.id,
    participant_id: p.participantId,
    team: p.team,
    slot: p.slot,
  }));

  const { error: pErr } = await supabase.from("match_players").insert(playerRows);
  if (pErr) throw new Error(pErr.message);
  return inserted.id;
}

export async function replaceBracketDb(
  sessionId: number,
  matches: Match[]
): Promise<void> {
  const supabase = getClientOrThrow();

  const { data: existingMatches } = await supabase
    .from("matches")
    .select("id")
    .eq("session_id", sessionId);
  const existingIds = (existingMatches ?? []).map(
    (row: { id: number }) => row.id
  );

  await rollbackMatchEloInDb(supabase, sessionId, existingIds);

  const { error: delErr } = await supabase
    .from("matches")
    .delete()
    .eq("session_id", sessionId);
  if (delErr) {
    throw new Error(
      `대진표 초기화 오류(${delErr.message}). ${BRACKET_MIGRATION_HINT}`
    );
  }

  for (const match of matches) {
    await insertMatchRowWithPlayers(supabase, sessionId, match);
  }
}

export async function replaceUnscoredBracketDb(
  sessionId: number,
  newUnscoredMatches: Match[]
): Promise<void> {
  const supabase = getClientOrThrow();

  const { data: existingMatches, error: fetchErr } = await supabase
    .from("matches")
    .select("id, status, team_a_score, team_b_score")
    .eq("session_id", sessionId);

  if (fetchErr) {
    throw new Error(
      `대진표 조회 오류(${fetchErr.message}). ${BRACKET_MIGRATION_HINT}`
    );
  }

  const unscoredIds = (
    (existingMatches ?? []) as Array<{
      id: number;
      status: string;
      team_a_score: number | null;
      team_b_score: number | null;
    }>
  )
    .filter(
      (row) =>
        row.status !== "completed" &&
        row.team_a_score == null &&
        row.team_b_score == null
    )
    .map((row) => row.id);

  if (unscoredIds.length > 0) {
    const { error: delErr } = await supabase
      .from("matches")
      .delete()
      .in("id", unscoredIds);
    if (delErr) {
      throw new Error(
        `남은 경기 초기화 오류(${delErr.message}). ${BRACKET_MIGRATION_HINT}`
      );
    }
  }

  for (const match of newUnscoredMatches) {
    await insertMatchRowWithPlayers(supabase, sessionId, match);
  }
}

export async function addMatchDb(
  sessionId: number,
  match: Match
): Promise<void> {
  const supabase = getClientOrThrow();
  await insertMatchRowWithPlayers(supabase, sessionId, match);
}

export async function updateMatchDb(
  clubId: number,
  oldMatchId: number,
  updatedMatch: Match,
  updatedMembers: ClubMember[]
): Promise<void> {
  const supabase = getClientOrThrow();
  await rollbackMatchEloInDb(supabase, updatedMatch.sessionId, [oldMatchId]);

  const { error: delErr } = await supabase
    .from("matches")
    .delete()
    .eq("id", oldMatchId);
  if (delErr) {
    throw new Error(
      `경기 수정 오류(${delErr.message}). ${BRACKET_MIGRATION_HINT}`
    );
  }

  const newMatchId = await insertMatchRowWithPlayers(
    supabase,
    updatedMatch.sessionId,
    updatedMatch
  );

  await applyMatchEloInDb(
    supabase,
    clubId,
    newMatchId,
    updatedMembers,
    updatedMatch.eloApplied ?? []
  );
}

export async function deleteMatchDb(
  sessionId: number,
  matchId: number
): Promise<void> {
  const supabase = getClientOrThrow();
  await rollbackMatchEloInDb(supabase, sessionId, [matchId]);

  const { error } = await supabase.from("matches").delete().eq("id", matchId);
  if (error) {
    throw new Error(
      `경기 삭제 오류(${error.message}). ${BRACKET_MIGRATION_HINT}`
    );
  }
}

export async function recordMatchScoreDb(
  clubId: number,
  sessionId: number,
  matchId: number,
  teamAScore: number,
  teamBScore: number,
  updatedMembers: ClubMember[],
  eloImpacts: MatchEloImpact[]
): Promise<void> {
  const supabase = getClientOrThrow();

  await rollbackMatchEloInDb(supabase, sessionId, [matchId]);

  const { error: mErr } = await supabase
    .from("matches")
    .update({
      team_a_score: teamAScore,
      team_b_score: teamBScore,
      status: "completed",
      updated_at: new Date().toISOString(),
    })
    .eq("id", matchId);

  if (mErr) {
    throw new Error(`${mErr.message} (${BRACKET_MIGRATION_HINT})`);
  }

  await applyMatchEloInDb(
    supabase,
    clubId,
    matchId,
    updatedMembers,
    eloImpacts
  );
}

export async function upsertSettlementDb(
  settlement: Settlement,
  items: SettlementItem[]
): Promise<void> {
  const supabase = getClientOrThrow();

  const corePayload = {
    session_id: settlement.sessionId,
    club_id: settlement.clubId,
    total_amount: settlement.totalAmount,
    breakdown_json: settlement.breakdown,
    rounding_unit: settlement.roundingUnit,
    bank_info: settlement.bankInfo,
    status: settlement.status,
    updated_at: new Date().toISOString(),
  };

  const splitPayload = {
    ...corePayload,
    split_mode: settlement.mode ?? "equal",
    guest_fixed_fee: settlement.guestFixedFee ?? 0,
  };
  const normalizedKakaopay = normalizeKakaoPayLink(settlement.kakaopayLink);

  let { data: saved, error: sErr } = await supabase
    .from("settlements")
    .upsert(
      {
        ...splitPayload,
        kakaopay_link: normalizedKakaopay,
      },
      { onConflict: "session_id" }
    )
    .select("id")
    .single();

  if (sErr && isMissingSchemaError(sErr, "kakaopay_link")) {
    const retry = await supabase
      .from("settlements")
      .upsert(splitPayload, { onConflict: "session_id" })
      .select("id")
      .single();
    saved = retry.data;
    sErr = retry.error;
  }

  if (
    sErr &&
    (sErr.message.includes("split_mode") || sErr.message.includes("guest_fixed_fee"))
  ) {
    const retry = await supabase
      .from("settlements")
      .upsert(corePayload, { onConflict: "session_id" })
      .select("id")
      .single();
    saved = retry.data;
    sErr = retry.error;
  }

  if (sErr || !saved) {
    throw new Error(sErr?.message ?? "정산 저장에 실패했습니다.");
  }

  if (items.length > 0) {
    const rows = items.map((item) => ({
      settlement_id: saved.id,
      participant_id: item.participantId,
      display_name: item.displayName,
      weight: item.weight,
      amount: item.amount,
      is_paid: item.isPaid,
      paid_at: item.isPaid ? new Date().toISOString() : null,
    }));

    const { error: iErr } = await supabase
      .from("settlement_items")
      .upsert(rows, { onConflict: "settlement_id,participant_id" });
    if (iErr) throw new Error(iErr.message);

    const keepParticipantIds = items
      .map((item) => item.participantId)
      .filter((id) => Number.isInteger(id) && id > 0);
    if (keepParticipantIds.length > 0) {
      await supabase
        .from("settlement_items")
        .delete()
        .eq("settlement_id", saved.id)
        .not("participant_id", "in", `(${keepParticipantIds.join(",")})`);
    }
  } else {
    await supabase
      .from("settlement_items")
      .delete()
      .eq("settlement_id", saved.id);
  }

  const resolvedGuestFee =
    settlement.mode === "guest_fixed"
      ? Math.max(0, Math.floor(settlement.guestFixedFee ?? 0))
      : 0;
  const sessionSyncUpdatedAt = new Date().toISOString();

  const { error: sessionSyncErr } = await supabase
    .from("sessions")
    .update({
      fee_type: "split_n",
      member_fee: 0,
      guest_fee: resolvedGuestFee,
      settlement_config: {},
      updated_at: sessionSyncUpdatedAt,
    })
    .eq("id", settlement.sessionId);

  if (
    sessionSyncErr &&
    (isMissingSchemaError(sessionSyncErr, "fee_type") ||
      isMissingSchemaError(sessionSyncErr, "settlement_config"))
  ) {
    await supabase
      .from("sessions")
      .update({
        member_fee: 0,
        guest_fee: resolvedGuestFee,
        updated_at: sessionSyncUpdatedAt,
      })
      .eq("id", settlement.sessionId);
  }
}

export async function toggleSettlementItemPaidDb(
  settlementId: number,
  itemId: number,
  nextPaid: boolean,
  allPaidAfter: boolean
): Promise<void> {
  const supabase = getClientOrThrow();
  const { error } = await supabase
    .from("settlement_items")
    .update({
      is_paid: nextPaid,
      payment_requested: nextPaid ? false : undefined,
      paid_at: nextPaid ? new Date().toISOString() : null,
    })
    .eq("id", itemId);
  if (error) throw new Error(error.message);

  await supabase
    .from("settlements")
    .update({
      status: allPaidAfter ? "settled" : "open",
      updated_at: new Date().toISOString(),
    })
    .eq("id", settlementId);
}

export async function deleteSettlementItemDb(
  settlementId: number,
  itemId: number,
  allPaidAfter: boolean
): Promise<void> {
  const supabase = getClientOrThrow();
  const { error } = await supabase
    .from("settlement_items")
    .delete()
    .eq("id", itemId)
    .eq("settlement_id", settlementId);
  if (error) throw new Error(error.message);

  await supabase
    .from("settlements")
    .update({
      status: allPaidAfter ? "settled" : "open",
      updated_at: new Date().toISOString(),
    })
    .eq("id", settlementId);
}

export async function updateSettlementItemAmountDb(
  itemId: number,
  amount: number
): Promise<void> {
  const supabase = getClientOrThrow();
  const { error } = await supabase
    .from("settlement_items")
    .update({ amount: Math.max(0, Math.floor(amount)) })
    .eq("id", itemId);
  if (error) throw new Error(error.message);
}

export async function addSettlementItemDb(
  settlementId: number,
  participant: Pick<SessionParticipant, "id" | "displayName">,
  amount: number
): Promise<void> {
  const supabase = getClientOrThrow();
  const { error } = await supabase.from("settlement_items").upsert(
    {
      settlement_id: settlementId,
      participant_id: participant.id,
      display_name: participant.displayName,
      weight: 1,
      amount: Math.max(0, Math.floor(amount || 0)),
      is_paid: false,
      paid_at: null,
    },
    { onConflict: "settlement_id,participant_id" }
  );
  if (error) throw new Error(error.message);

  await supabase
    .from("settlements")
    .update({
      status: "open",
      updated_at: new Date().toISOString(),
    })
    .eq("id", settlementId);
}

export async function requestSettlementPaymentDb(itemId: number): Promise<void> {
  const supabase = getClientOrThrow();
  const { error } = await supabase.rpc("request_settlement_payment", {
    p_item_id: itemId,
  });
  if (error) {
    throw new Error(
      `입금 확인 요청 오류(${error.message}). 202612130002_live_policies.sql 적용 여부를 확인하세요.`
    );
  }
}

export async function applyDepositMatchesDb(
  settlementId: number,
  itemIds: number[],
  allPaidAfter: boolean
): Promise<void> {
  const supabase = getClientOrThrow();
  const { error } = await supabase
    .from("settlement_items")
    .update({
      is_paid: true,
      payment_requested: false,
      paid_at: new Date().toISOString(),
    })
    .in("id", itemIds);
  if (error) throw new Error(error.message);

  await supabase
    .from("settlements")
    .update({
      status: allPaidAfter ? "settled" : "open",
      updated_at: new Date().toISOString(),
    })
    .eq("id", settlementId);
}

export async function updateParticipantAttendanceDb(
  participantId: number,
  input: UpdateParticipantAttendanceInput
): Promise<void> {
  const supabase = getClientOrThrow();
  const { error } = await supabase.rpc("update_participant_attendance", {
    p_participant_id: participantId,
    p_late_status: input.lateStatus,
    p_early_leave_status: input.earlyLeaveStatus,
    p_available_from_round: input.availableFromRound,
    p_available_until_round: input.availableUntilRound,
  });

  if (!error) return;

  if (
    isMissingSchemaError(error, "update_participant_attendance") ||
    error.message.includes("Could not find the function")
  ) {
    const { error: fallbackErr } = await supabase
      .from("session_participants")
      .update({
        late_status: input.lateStatus,
        early_leave_status: input.earlyLeaveStatus,
        available_from_round: input.availableFromRound,
        available_until_round: input.availableUntilRound,
      })
      .eq("id", participantId);

    if (!fallbackErr) return;

    if (
      isMissingSchemaError(fallbackErr, "late_status") ||
      isMissingSchemaError(fallbackErr, "early_leave_status") ||
      isMissingSchemaError(fallbackErr, "available_from_round") ||
      isMissingSchemaError(fallbackErr, "available_until_round")
    ) {
      throw new Error(
        "참가자 지참/조퇴 컬럼이 DB에 아직 반영되지 않았습니다. Supabase SQL Editor에서 202612160003_participant_attendance_flags.sql을 실행해 주세요."
      );
    }
    throw new Error(fallbackErr.message);
  }

  throw new Error(error.message);
}

export async function setParticipantAttendanceNoticeDb(
  participantId: number,
  input: SetParticipantAttendanceNoticeInput,
  fallbackResolved: UpdateParticipantAttendanceInput
): Promise<void> {
  const supabase = getClientOrThrow();
  const { error } = await supabase.rpc("set_participant_attendance_notice", {
    p_participant_id: participantId,
    p_is_late: input.isLate,
    p_is_early_leave: input.isEarlyLeave,
    p_available_from_round: input.availableFromRound,
    p_available_until_round: input.availableUntilRound,
  });

  if (!error) return;

  if (
    isMissingSchemaError(error, "set_participant_attendance_notice") ||
    error.message.includes("Could not find the function")
  ) {
    await updateParticipantAttendanceDb(participantId, fallbackResolved);
    return;
  }

  throw new Error(error.message);
}
