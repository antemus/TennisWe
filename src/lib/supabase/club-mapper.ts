import { sortClubNotices } from "@/lib/community";
import { normalizeKakaoPayLink } from "@/lib/kakaopay";
import { resolveAutoSessionStatus } from "@/lib/session-engine";
import { resolveEffectiveCareerMonths } from "@/lib/utils";
import type {
  AttendanceNoticeKind,
  Club,
  ClubLedgerEntry,
  ClubMember,
  ClubNotice,
  ClubRole,
  ClubSnapshot,
  Gender,
  GuestRequest,
  GuestRequestStatus,
  Hand,
  LedgerEntryType,
  Match,
  MatchFormat,
  MatchPlayer,
  MatchStatus,
  MembershipDue,
  ParticipantStatus,
  ScoringRules,
  SessionComment,
  SessionFeeType,
  SessionParticipant,
  SessionSettlementConfig,
  SessionStatus,
  SessionType,
  Settlement,
  SettlementBreakdownItem,
  SettlementItem,
  TennisSession,
} from "@/types/domain";

export interface DbClubRow {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  region?: string | null;
  invite_code: string;
  is_public: boolean;
  bank_name: string | null;
  bank_account: string | null;
  bank_holder: string | null;
  kakaopay_link?: string | null;
  nickname_rule?: string | null;
  require_join_approval?: boolean | null;
  allow_join_without_invite?: boolean | null;
  is_recruiting_members?: boolean | null;
  recruitment_note?: string | null;
  show_real_name?: boolean | null;
  pre_notice_am_hours?: number | null;
  pre_notice_pm_hours?: number | null;
  scoring_rules: Partial<ScoringRules> | null;
}

export interface DbClubMemberRow {
  id: number;
  club_id: number;
  user_id: string | null;
  nickname: string;
  depositor_name?: string | null;
  role: ClubRole;
  gender: Gender;
  ntrp: number | string;
  career_months: number;
  career_start_ym?: string | null;
  hand: Hand;
  elo_rating: number;
  status: "active" | "pending" | "inactive";
}

export interface DbSessionRow {
  id: number;
  club_id: number;
  type: SessionType;
  title: string;
  starts_at: string;
  ends_at: string;
  location: string;
  location_address?: string | null;
  location_lat?: number | null;
  location_lng?: number | null;
  location_map_url?: string | null;
  court_info: string | null;
  court_count: number;
  capacity: number;
  male_limit: number | null;
  female_limit: number | null;
  min_ntrp: number | string | null;
  max_ntrp: number | string | null;
  fee_type?: SessionFeeType | null;
  member_fee: number;
  guest_fee: number;
  notice: string | null;
  status: SessionStatus;
  cancel_reason?: string | null;
  created_by?: string | null;
  guest_recruit?: boolean | null;
  guest_slots?: number | null;
  settlement_config?: SessionSettlementConfig | null;
}

export interface DbSessionParticipantRow {
  id: number;
  session_id: number;
  member_id: number | null;
  guest_request_id: number | null;
  display_name: string;
  gender: Gender;
  ntrp: number | string;
  status: ParticipantStatus;
  waitlist_order: number | null;
  late_status?: AttendanceNoticeKind | null;
  early_leave_status?: AttendanceNoticeKind | null;
  available_from_round?: number | null;
  available_until_round?: number | null;
  cancel_notice_status?: AttendanceNoticeKind | null;
  canceled_at?: string | null;
}

export interface DbGuestRequestRow {
  id: number;
  club_id: number;
  session_id: number;
  user_id?: string | null;
  requested_by?: string | null;
  name: string;
  depositor_name?: string | null;
  gender: Gender;
  ntrp: number | string;
  career_months: number;
  career_start_ym?: string | null;
  phone_last4: string | null;
  note: string | null;
  status: GuestRequestStatus;
  created_at: string;
}

export interface DbMatchPlayerRow {
  participant_id: number;
  team: "A" | "B";
  slot: number;
}

export interface DbMatchRow {
  id: number;
  session_id: number;
  round_no: number;
  court_no: number;
  format: MatchFormat;
  team_a_score: number | null;
  team_b_score: number | null;
  status: MatchStatus;
  match_players?: DbMatchPlayerRow[] | null;
}

export interface DbSettlementRow {
  id: number;
  session_id: number;
  club_id: number;
  total_amount: number;
  breakdown_json: SettlementBreakdownItem[] | null;
  rounding_unit: number;
  bank_info: string | null;
  kakaopay_link?: string | null;
  status: "open" | "settled";
  split_mode?: "equal" | "guest_fixed" | null;
  guest_fixed_fee?: number | null;
}

export interface DbSettlementItemRow {
  id: number;
  settlement_id: number;
  participant_id: number;
  display_name: string;
  weight: number | string;
  amount: number;
  is_paid: boolean;
  payment_requested?: boolean | null;
}

export interface DbMembershipDueRow {
  id: number;
  club_id: number;
  period_key: string;
  member_id: number;
  amount: number;
  is_paid: boolean;
  payment_requested?: boolean | null;
  note?: string | null;
}

export interface DbClubLedgerEntryRow {
  id: number;
  club_id: number;
  entry_type: LedgerEntryType;
  category: string;
  title: string;
  amount: number;
  occurred_on: string;
  note: string | null;
  created_at: string;
}

export interface DbClubNoticeRow {
  id: number;
  club_id: number;
  author_user_id?: string | null;
  author_member_id?: number | null;
  author_name: string;
  title: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbSessionCommentRow {
  id: number;
  session_id: number;
  club_id: number;
  author_user_id?: string | null;
  author_member_id?: number | null;
  author_name: string;
  is_guest: boolean;
  is_admin: boolean;
  content: string;
  created_at: string;
}

export interface DbSessionCreatorRow {
  session_id: number;
  creator_member_id: number | null;
  creator_name: string | null;
}

export interface RawClubBundle {
  club: DbClubRow;
  members: DbClubMemberRow[];
  sessions: DbSessionRow[];
  participants: DbSessionParticipantRow[];
  guestRequests: DbGuestRequestRow[];
  matches: DbMatchRow[];
  settlements: DbSettlementRow[];
  settlementItems: DbSettlementItemRow[];
  membershipDues: DbMembershipDueRow[];
  ledgerEntries?: DbClubLedgerEntryRow[];
  notices?: DbClubNoticeRow[];
  sessionComments?: DbSessionCommentRow[];
  sessionCreators?: DbSessionCreatorRow[];
}

export function mapDbClub(row: DbClubRow): Club {
  const rules = row.scoring_rules ?? {};
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? "",
    region: row.region ?? "",
    inviteCode: row.invite_code,
    isPublic: row.is_public,
    bankName: row.bank_name ?? "",
    bankAccount: row.bank_account ?? "",
    bankHolder: row.bank_holder ?? "",
    kakaopayLink: normalizeKakaoPayLink(row.kakaopay_link),
    nicknameRule: row.nickname_rule ?? "",
    requireJoinApproval: Boolean(row.require_join_approval),
    allowJoinWithoutInvite: Boolean(row.allow_join_without_invite),
    isRecruitingMembers: Boolean(row.is_recruiting_members),
    recruitmentNote: row.recruitment_note ?? "",
    showRealName: Boolean(row.show_real_name),
    preNoticeAmHours:
      typeof row.pre_notice_am_hours === "number" &&
      Number.isFinite(row.pre_notice_am_hours)
        ? Math.max(0, Math.min(48, Math.floor(row.pre_notice_am_hours)))
        : 12,
    preNoticePmHours:
      typeof row.pre_notice_pm_hours === "number" &&
      Number.isFinite(row.pre_notice_pm_hours)
        ? Math.max(0, Math.min(48, Math.floor(row.pre_notice_pm_hours)))
        : 2,
    scoringRules: {
      win: typeof rules.win === "number" ? rules.win : 3,
      draw: typeof rules.draw === "number" ? rules.draw : 1,
      loss: typeof rules.loss === "number" ? rules.loss : 0,
    },
  };
}

export function mapDbSnapshot(bundle: RawClubBundle): ClubSnapshot {
  const club = mapDbClub(bundle.club);

  const guestRequests: GuestRequest[] = bundle.guestRequests.map((row) => ({
    id: row.id,
    clubId: row.club_id,
    sessionId: row.session_id,
    userId: row.user_id ?? null,
    requestedBy: row.requested_by ?? null,
    name: row.name,
    depositorName: row.depositor_name ?? "",
    gender: row.gender,
    ntrp: Number(row.ntrp),
    careerMonths: resolveEffectiveCareerMonths(
      row.career_months,
      row.career_start_ym
    ),
    careerStartYm: row.career_start_ym ?? null,
    phoneLast4: row.phone_last4 ?? "",
    note: row.note ?? "",
    status: row.status,
    createdAt: row.created_at,
  }));

  const guestDepositorByRequestId = new Map(
    guestRequests.map((g) => [g.id, g.depositorName ?? ""])
  );

  const participants: SessionParticipant[] = bundle.participants.map((row) => ({
    id: row.id,
    sessionId: row.session_id,
    memberId: row.member_id,
    guestRequestId: row.guest_request_id,
    displayName: row.display_name,
    depositorName:
      row.guest_request_id != null
        ? guestDepositorByRequestId.get(row.guest_request_id) || undefined
        : undefined,
    gender: row.gender,
    ntrp: Number(row.ntrp),
    status: row.status,
    waitlistOrder: row.waitlist_order,
    isGuest: row.guest_request_id != null && row.member_id == null,
    lateStatus: row.late_status ?? "none",
    earlyLeaveStatus: row.early_leave_status ?? "none",
    availableFromRound:
      row.available_from_round != null ? Number(row.available_from_round) : null,
    availableUntilRound:
      row.available_until_round != null ? Number(row.available_until_round) : null,
    cancelStatus: row.cancel_notice_status ?? "none",
    canceledAt: row.canceled_at ?? null,
  }));

  const participantMap = new Map(participants.map((p) => [p.id, p]));
  const sessionCreatorMap = new Map(
    (bundle.sessionCreators ?? []).map((row) => [row.session_id, row])
  );
  const memberByUserIdMap = new Map<string, DbClubMemberRow>();
  for (const row of bundle.members) {
    if (!row.user_id) continue;
    const prev = memberByUserIdMap.get(row.user_id);
    if (!prev || (prev.status !== "active" && row.status === "active")) {
      memberByUserIdMap.set(row.user_id, row);
    }
  }

  const sessions: TennisSession[] = bundle.sessions.map((row) => {
    const confirmedCount = participants.filter(
      (p) => p.sessionId === row.id && p.status === "confirmed"
    ).length;
    const creatorRow = sessionCreatorMap.get(row.id);
    const fallbackCreator = row.created_by
      ? memberByUserIdMap.get(row.created_by)
      : undefined;
    const createdByMemberId =
      creatorRow?.creator_member_id ?? fallbackCreator?.id ?? null;
    const createdByName =
      creatorRow?.creator_name?.trim() ||
      fallbackCreator?.nickname?.trim() ||
      null;
    return {
      id: row.id,
      clubId: row.club_id,
      type: row.type,
      title: row.title,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      location: row.location,
      locationAddress: row.location_address ?? "",
      locationLat: row.location_lat ?? null,
      locationLng: row.location_lng ?? null,
      locationMapUrl: row.location_map_url ?? "",
      courtInfo: row.court_info ?? "",
      courtCount: row.court_count,
      capacity: row.capacity,
      maleLimit: row.male_limit,
      femaleLimit: row.female_limit,
      minNtrp: row.min_ntrp != null ? Number(row.min_ntrp) : null,
      maxNtrp: row.max_ntrp != null ? Number(row.max_ntrp) : null,
      feeType: row.fee_type ?? "fixed",
      memberFee: row.member_fee,
      guestFee: row.guest_fee,
      notice: row.notice ?? "",
      status: resolveAutoSessionStatus(
        {
          status: row.status,
          startsAt: row.starts_at,
          endsAt: row.ends_at,
          capacity: row.capacity,
        },
        confirmedCount
      ),
      cancelReason: row.cancel_reason ?? "",
      createdBy: row.created_by ?? null,
      createdByMemberId,
      createdByName,
      guestRecruit: Boolean(row.guest_recruit),
      guestSlots: row.guest_slots ?? null,
      settlementConfig: row.settlement_config ?? null,
    };
  });

  const matches: Match[] = bundle.matches.map((row) => {
    const players: MatchPlayer[] = (row.match_players ?? []).map((mp) => {
      const part = participantMap.get(mp.participant_id);
      return {
        participantId: mp.participant_id,
        memberId: part?.memberId ?? null,
        displayName: part?.displayName ?? `참가자 #${mp.participant_id}`,
        ntrp: part?.ntrp ?? 2.5,
        team: mp.team,
        slot: mp.slot === 2 ? 2 : 1,
      };
    });

    return {
      id: row.id,
      sessionId: row.session_id,
      roundNo: row.round_no,
      courtNo: row.court_no,
      format: row.format,
      teamAScore: row.team_a_score,
      teamBScore: row.team_b_score,
      status: row.status,
      players,
    };
  });

  // Compute W/D/L & attendanceCount from real DB records
  const memberStats = new Map<
    number,
    { wins: number; draws: number; losses: number; attendance: number }
  >();
  const ensureStat = (memberId: number) => {
    let s = memberStats.get(memberId);
    if (!s) {
      s = { wins: 0, draws: 0, losses: 0, attendance: 0 };
      memberStats.set(memberId, s);
    }
    return s;
  };

  for (const p of participants) {
    if (p.memberId != null && p.status === "confirmed") {
      ensureStat(p.memberId).attendance += 1;
    }
  }

  for (const m of matches) {
    if (m.status !== "completed" || m.teamAScore == null || m.teamBScore == null) {
      continue;
    }
    const scoreA = m.teamAScore;
    const scoreB = m.teamBScore;
    for (const player of m.players) {
      if (player.memberId == null) continue;
      const st = ensureStat(player.memberId);
      const gf = player.team === "A" ? scoreA : scoreB;
      const ga = player.team === "A" ? scoreB : scoreA;
      if (gf > ga) st.wins += 1;
      else if (gf < ga) st.losses += 1;
      else st.draws += 1;
    }
  }

  const members: ClubMember[] = bundle.members.map((row) => {
    const st = memberStats.get(row.id) ?? {
      wins: 0,
      draws: 0,
      losses: 0,
      attendance: 0,
    };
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
      wins: st.wins,
      draws: st.draws,
      losses: st.losses,
      attendanceCount: st.attendance,
    };
  });

  const memberNameMap = new Map(members.map((m) => [m.id, m.nickname]));

  const settlements: Settlement[] = bundle.settlements.map((row) => ({
    id: row.id,
    sessionId: row.session_id,
    clubId: row.club_id,
    totalAmount: row.total_amount,
    breakdown: Array.isArray(row.breakdown_json) ? row.breakdown_json : [],
    roundingUnit: row.rounding_unit,
    bankInfo: row.bank_info ?? "",
    kakaopayLink: normalizeKakaoPayLink(row.kakaopay_link),
    status: row.status,
    mode: row.split_mode ?? undefined,
    guestFixedFee: row.guest_fixed_fee ?? undefined,
  }));

  const settlementItems: SettlementItem[] = bundle.settlementItems.map((row) => ({
    id: row.id,
    settlementId: row.settlement_id,
    participantId: row.participant_id,
    displayName: row.display_name,
    weight: Number(row.weight),
    amount: row.amount,
    isPaid: row.is_paid,
    paymentRequested: Boolean(row.payment_requested),
  }));

  const membershipDues: MembershipDue[] = bundle.membershipDues.map((row) => ({
    id: row.id,
    clubId: row.club_id,
    periodKey: row.period_key,
    memberId: row.member_id,
    memberName: memberNameMap.get(row.member_id) ?? `회원 #${row.member_id}`,
    amount: row.amount,
    isPaid: row.is_paid,
    paymentRequested: Boolean(row.payment_requested),
    note: row.note ?? "",
  }));

  const ledgerEntries: ClubLedgerEntry[] = (bundle.ledgerEntries ?? []).map((row) => ({
    id: row.id,
    clubId: row.club_id,
    entryType: row.entry_type,
    category: row.category,
    title: row.title,
    amount: row.amount,
    occurredOn: row.occurred_on,
    note: row.note ?? "",
    createdAt: row.created_at,
  }));

  const notices: ClubNotice[] = sortClubNotices(
    (bundle.notices ?? []).map((row) => ({
      id: row.id,
      clubId: row.club_id,
      authorUserId: row.author_user_id ?? null,
      authorMemberId: row.author_member_id ?? null,
      authorName: row.author_name,
      title: row.title,
      content: row.content,
      isPinned: Boolean(row.is_pinned),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))
  );

  const sessionComments: SessionComment[] = (bundle.sessionComments ?? []).map(
    (row) => ({
      id: row.id,
      sessionId: row.session_id,
      clubId: row.club_id,
      authorUserId: row.author_user_id ?? null,
      authorMemberId: row.author_member_id ?? null,
      authorName: row.author_name,
      isGuest: Boolean(row.is_guest),
      isAdmin: Boolean(row.is_admin),
      content: row.content,
      createdAt: row.created_at,
    })
  );

  return {
    club,
    members,
    sessions,
    participants,
    guestRequests,
    matches,
    settlements,
    settlementItems,
    membershipDues,
    ledgerEntries,
    notices,
    sessionComments,
  };
}
