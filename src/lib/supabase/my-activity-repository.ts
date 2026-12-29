import { EMPTY_MY_ACTIVITY } from "@/lib/my-activity";
import { resolveAutoSessionStatus } from "@/lib/session-engine";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isMissingSchemaError } from "@/lib/supabase/client-helper";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { formatClubBankInfo } from "@/lib/utils";
import type {
  ClubRole,
  GuestRequestStatus,
  MyActivitySummary,
  MyCreatedSessionActivity,
  MyDueActivity,
  MyGuestRequestActivity,
  MyMembershipActivity,
  MyParticipationActivity,
  MySettlementActivity,
  ParticipantStatus,
  SessionStatus,
  SessionType,
} from "@/types/domain";

interface RawMyMembershipRow {
  member_id: number;
  club_id: number;
  club_slug: string;
  club_name: string;
  club_region?: string | null;
  club_is_public?: boolean;
  nickname: string;
  role: ClubRole;
  ntrp: number | string;
  elo_rating: number;
  status: "active" | "pending" | "inactive";
  joined_at: string;
}

interface RawMyGuestRequestRow {
  id: number;
  club_id: number;
  club_slug: string;
  club_name: string;
  session_id: number;
  session_title: string;
  session_starts_at: string;
  session_ends_at: string;
  session_location?: string | null;
  session_status: SessionStatus;
  name: string;
  status: GuestRequestStatus;
  note?: string | null;
  created_at: string;
}

interface RawMyParticipationRow {
  participant_id: number;
  session_id: number;
  club_id: number;
  club_slug: string;
  club_name: string;
  session_type: SessionType;
  session_title: string;
  starts_at: string;
  ends_at: string;
  location: string;
  court_info?: string | null;
  capacity: number;
  session_status: SessionStatus;
  participant_status: ParticipantStatus;
  waitlist_order?: number | null;
  is_guest: boolean;
  display_name: string;
}

interface RawMySettlementItemRow {
  item_id: number;
  settlement_id: number;
  session_id: number;
  club_id: number;
  club_slug: string;
  club_name: string;
  session_title: string;
  starts_at: string;
  amount: number;
  is_paid: boolean;
  payment_requested?: boolean | null;
  bank_info?: string | null;
  kakaopay_link?: string | null;
  is_guest: boolean;
}

interface RawMyDueRow {
  due_id: number;
  club_id: number;
  club_slug: string;
  club_name: string;
  period_key: string;
  amount: number;
  is_paid: boolean;
  payment_requested?: boolean | null;
  note?: string | null;
  bank_info?: string | null;
  kakaopay_link?: string | null;
}

interface RawMyCreatedSessionRow {
  session_id: number;
  club_id: number;
  club_slug: string;
  club_name: string;
  session_type: SessionType;
  session_title: string;
  starts_at: string;
  ends_at: string;
  location: string;
  court_info?: string | null;
  capacity: number;
  session_status: SessionStatus;
  guest_recruit?: boolean | null;
  guest_slots?: number | null;
  confirmed_count?: number | null;
  waitlisted_count?: number | null;
  pending_guest_count?: number | null;
}

interface RawMyActivityPayload {
  memberships?: RawMyMembershipRow[];
  guest_requests?: RawMyGuestRequestRow[];
  participations?: RawMyParticipationRow[];
  created_sessions?: RawMyCreatedSessionRow[];
  settlement_items?: RawMySettlementItemRow[];
  membership_dues?: RawMyDueRow[];
}

function mapRpcPayload(raw: RawMyActivityPayload): MyActivitySummary {
  const memberships: MyMembershipActivity[] = (raw.memberships ?? []).map((row) => ({
    memberId: row.member_id,
    clubId: row.club_id,
    clubSlug: row.club_slug,
    clubName: row.club_name,
    clubRegion: row.club_region ?? "",
    clubIsPublic: Boolean(row.club_is_public),
    nickname: row.nickname,
    role: row.role,
    ntrp: Number(row.ntrp),
    eloRating: row.elo_rating,
    status: row.status,
    joinedAt: row.joined_at,
  }));

  const guestRequests: MyGuestRequestActivity[] = (raw.guest_requests ?? []).map(
    (row) => ({
      id: row.id,
      clubId: row.club_id,
      clubSlug: row.club_slug,
      clubName: row.club_name,
      sessionId: row.session_id,
      sessionTitle: row.session_title,
      sessionStartsAt: row.session_starts_at,
      sessionEndsAt: row.session_ends_at,
      sessionLocation: row.session_location ?? "",
      sessionStatus: resolveAutoSessionStatus(
        {
          status: row.session_status,
          startsAt: row.session_starts_at,
          endsAt: row.session_ends_at,
          capacity: 999,
        },
        0
      ),
      name: row.name,
      status: row.status,
      note: row.note ?? "",
      createdAt: row.created_at,
    })
  );

  const participations: MyParticipationActivity[] = (raw.participations ?? []).map(
    (row) => ({
      participantId: row.participant_id,
      sessionId: row.session_id,
      clubId: row.club_id,
      clubSlug: row.club_slug,
      clubName: row.club_name,
      sessionType: row.session_type,
      sessionTitle: row.session_title,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      location: row.location,
      courtInfo: row.court_info ?? "",
      capacity: row.capacity,
      sessionStatus: resolveAutoSessionStatus(
        {
          status: row.session_status,
          startsAt: row.starts_at,
          endsAt: row.ends_at,
          capacity: row.capacity,
        },
        0
      ),
      participantStatus: row.participant_status,
      waitlistOrder: row.waitlist_order ?? null,
      isGuest: Boolean(row.is_guest),
      displayName: row.display_name,
    })
  );

  const createdSessions: MyCreatedSessionActivity[] = (
    raw.created_sessions ?? []
  ).map((row) => {
    const confirmedCount = Number(row.confirmed_count ?? 0);
    return {
      sessionId: row.session_id,
      clubId: row.club_id,
      clubSlug: row.club_slug,
      clubName: row.club_name,
      sessionType: row.session_type,
      sessionTitle: row.session_title,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      location: row.location,
      courtInfo: row.court_info ?? "",
      capacity: row.capacity,
      sessionStatus: resolveAutoSessionStatus(
        {
          status: row.session_status,
          startsAt: row.starts_at,
          endsAt: row.ends_at,
          capacity: row.capacity,
        },
        confirmedCount
      ),
      guestRecruit: Boolean(row.guest_recruit),
      guestSlots: row.guest_slots ?? null,
      confirmedCount,
      waitlistedCount: Number(row.waitlisted_count ?? 0),
      pendingGuestCount: Number(row.pending_guest_count ?? 0),
    };
  });

  const settlementItems: MySettlementActivity[] = (raw.settlement_items ?? []).map(
    (row) => ({
      itemId: row.item_id,
      settlementId: row.settlement_id,
      sessionId: row.session_id,
      clubId: row.club_id,
      clubSlug: row.club_slug,
      clubName: row.club_name,
      sessionTitle: row.session_title,
      startsAt: row.starts_at,
      amount: row.amount,
      isPaid: Boolean(row.is_paid),
      paymentRequested: Boolean(row.payment_requested),
      bankInfo: row.bank_info ?? "",
      kakaopayLink: row.kakaopay_link ?? "",
      isGuest: Boolean(row.is_guest),
    })
  );

  const membershipDues: MyDueActivity[] = (raw.membership_dues ?? []).map((row) => ({
    dueId: row.due_id,
    clubId: row.club_id,
    clubSlug: row.club_slug,
    clubName: row.club_name,
    periodKey: row.period_key,
    amount: row.amount,
    isPaid: Boolean(row.is_paid),
    paymentRequested: Boolean(row.payment_requested),
    note: row.note ?? "",
    bankInfo: row.bank_info ?? "",
    kakaopayLink: row.kakaopay_link ?? "",
  }));

  return {
    memberships,
    guestRequests,
    participations,
    createdSessions,
    settlementItems,
    membershipDues,
  };
}

interface FallbackClubRow {
  id: number;
  slug: string;
  name: string;
  region?: string | null;
  is_public: boolean;
  bank_name?: string | null;
  bank_account?: string | null;
  bank_holder?: string | null;
  kakaopay_link?: string | null;
}

interface FallbackMemberRow {
  id: number;
  club_id: number;
  nickname: string;
  role: ClubRole;
  ntrp: number | string;
  elo_rating: number;
  status: "active" | "pending" | "inactive";
  joined_at: string;
}

interface FallbackGuestReqRow {
  id: number;
  club_id: number;
  session_id: number;
  name: string;
  status: GuestRequestStatus;
  note?: string | null;
  created_at: string;
}

interface FallbackSessionRow {
  id: number;
  club_id: number;
  type: SessionType;
  title: string;
  starts_at: string;
  ends_at: string;
  location: string;
  court_info?: string | null;
  capacity: number;
  status: SessionStatus;
}

interface FallbackParticipantRow {
  id: number;
  session_id: number;
  member_id: number | null;
  guest_request_id: number | null;
  display_name: string;
  status: ParticipantStatus;
  waitlist_order: number | null;
}

interface FallbackSettlementRow {
  id: number;
  session_id: number;
  club_id: number;
  bank_info?: string | null;
  kakaopay_link?: string | null;
}

interface FallbackSettlementItemRow {
  id: number;
  settlement_id: number;
  participant_id: number;
  amount: number;
  is_paid: boolean;
  payment_requested?: boolean | null;
}

interface FallbackDueRow {
  id: number;
  club_id: number;
  period_key: string;
  member_id: number;
  amount: number;
  is_paid: boolean;
  payment_requested?: boolean | null;
  note?: string | null;
}

interface FallbackCreatedSessionRow extends FallbackSessionRow {
  guest_recruit?: boolean | null;
  guest_slots?: number | null;
}

async function fetchCreatedSessionsDirect(
  userId: string,
  knownClubs?: Map<number, { slug: string; name: string }>
): Promise<MyCreatedSessionActivity[]> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase || !userId) return [];

  let { data: sessionData, error } = await supabase
    .from("sessions")
    .select(
      "id, club_id, type, title, starts_at, ends_at, location, court_info, capacity, status, guest_recruit, guest_slots"
    )
    .eq("created_by", userId)
    .order("starts_at", { ascending: false });

  if (
    error &&
    (isMissingSchemaError(error, "guest_recruit") ||
      isMissingSchemaError(error, "guest_slots"))
  ) {
    const retry = await supabase
      .from("sessions")
      .select(
        "id, club_id, type, title, starts_at, ends_at, location, court_info, capacity, status"
      )
      .eq("created_by", userId)
      .order("starts_at", { ascending: false });
    sessionData = retry.data as typeof sessionData;
    error = retry.error;
  }

  if (error || !sessionData || sessionData.length === 0) {
    return [];
  }

  const rows = sessionData as FallbackCreatedSessionRow[];
  const clubInfoMap = new Map<number, { slug: string; name: string }>(
    knownClubs ?? []
  );
  const missingClubIds = Array.from(
    new Set(rows.map((r) => r.club_id).filter((id) => !clubInfoMap.has(id)))
  );

  const sessionIds = rows.map((r) => r.id);

  const [clubsRes, partRes, guestRes] = await Promise.all([
    missingClubIds.length > 0
      ? supabase
          .from("clubs")
          .select("id, slug, name")
          .in("id", missingClubIds)
      : Promise.resolve({ data: [] }),
    supabase
      .from("session_participants")
      .select("session_id, status")
      .in("session_id", sessionIds)
      .neq("status", "canceled"),
    supabase
      .from("guest_requests")
      .select("session_id")
      .in("session_id", sessionIds)
      .eq("status", "pending"),
  ]);

  for (const club of (clubsRes.data ?? []) as Array<{
    id: number;
    slug: string;
    name: string;
  }>) {
    clubInfoMap.set(club.id, { slug: club.slug, name: club.name });
  }

  const confirmedCountMap = new Map<number, number>();
  const waitlistedCountMap = new Map<number, number>();
  for (const p of (partRes.data ?? []) as Array<{
    session_id: number;
    status: ParticipantStatus;
  }>) {
    if (p.status === "confirmed") {
      confirmedCountMap.set(
        p.session_id,
        (confirmedCountMap.get(p.session_id) ?? 0) + 1
      );
    } else if (p.status === "waitlisted") {
      waitlistedCountMap.set(
        p.session_id,
        (waitlistedCountMap.get(p.session_id) ?? 0) + 1
      );
    }
  }

  const pendingGuestCountMap = new Map<number, number>();
  for (const g of (guestRes.data ?? []) as Array<{ session_id: number }>) {
    pendingGuestCountMap.set(
      g.session_id,
      (pendingGuestCountMap.get(g.session_id) ?? 0) + 1
    );
  }

  return rows.map((row) => {
    const c = clubInfoMap.get(row.club_id);
    const confirmedCount = confirmedCountMap.get(row.id) ?? 0;
    return {
      sessionId: row.id,
      clubId: row.club_id,
      clubSlug: c?.slug ?? `club-${row.club_id}`,
      clubName: c?.name ?? `클럽 #${row.club_id}`,
      sessionType: row.type,
      sessionTitle: row.title,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      location: row.location,
      courtInfo: row.court_info ?? "",
      capacity: row.capacity,
      sessionStatus: resolveAutoSessionStatus(
        {
          status: row.status,
          startsAt: row.starts_at,
          endsAt: row.ends_at,
          capacity: row.capacity,
        },
        confirmedCount
      ),
      guestRecruit: Boolean(row.guest_recruit),
      guestSlots: row.guest_slots ?? null,
      confirmedCount,
      waitlistedCount: waitlistedCountMap.get(row.id) ?? 0,
      pendingGuestCount: pendingGuestCountMap.get(row.id) ?? 0,
    };
  });
}

async function fetchMyActivityFallback(userId: string): Promise<MyActivitySummary> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return EMPTY_MY_ACTIVITY;

  const [memberRes, guestReqRes, dirRes] = await Promise.all([
    supabase
      .from("club_members")
      .select("id, club_id, nickname, role, ntrp, elo_rating, status, joined_at")
      .eq("user_id", userId)
      .order("joined_at", { ascending: false }),
    supabase
      .from("guest_requests")
      .select("id, club_id, session_id, name, status, note, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase.rpc("list_clubs_directory"),
  ]);

  const memberRows = (memberRes.data ?? []) as FallbackMemberRow[];
  const guestReqRows = (guestReqRes.data ?? []) as FallbackGuestReqRow[];

  const clubMap = new Map<number, FallbackClubRow>();
  if (Array.isArray(dirRes.data)) {
    for (const c of dirRes.data as Array<{
      id: number;
      slug: string;
      name: string;
      region?: string | null;
      is_public: boolean;
    }>) {
      clubMap.set(c.id, {
        id: c.id,
        slug: c.slug,
        name: c.name,
        region: c.region ?? "",
        is_public: Boolean(c.is_public),
      });
    }
  }

  const allClubIds = Array.from(
    new Set([
      ...memberRows.map((m) => m.club_id),
      ...guestReqRows.map((g) => g.club_id),
    ])
  );

  if (allClubIds.length > 0) {
    const clubRes = await supabase
      .from("clubs")
      .select("id, slug, name, region, is_public, bank_name, bank_account, bank_holder, kakaopay_link")
      .in("id", allClubIds);
    let clubRows = clubRes.data;
    if (clubRes.error && isMissingSchemaError(clubRes.error, "kakaopay_link")) {
      const retry = await supabase
        .from("clubs")
        .select("id, slug, name, region, is_public, bank_name, bank_account, bank_holder")
        .in("id", allClubIds);
      clubRows = retry.data as typeof clubRows;
    }
    for (const row of (clubRows ?? []) as FallbackClubRow[]) {
      clubMap.set(row.id, row);
    }
  }

  const activeMemberIds = memberRows
    .filter((m) => m.status === "active")
    .map((m) => m.id);
  const guestReqIds = guestReqRows.map((g) => g.id);

  const partFilters: string[] = [];
  if (activeMemberIds.length > 0) {
    partFilters.push(`member_id.in.(${activeMemberIds.join(",")})`);
  }
  if (guestReqIds.length > 0) {
    partFilters.push(`guest_request_id.in.(${guestReqIds.join(",")})`);
  }

  let participantRows: FallbackParticipantRow[] = [];
  if (partFilters.length > 0) {
    const { data: partData } = await supabase
      .from("session_participants")
      .select("id, session_id, member_id, guest_request_id, display_name, status, waitlist_order")
      .or(partFilters.join(","))
      .neq("status", "canceled");
    participantRows = (partData ?? []) as FallbackParticipantRow[];
  }

  const sessionIds = Array.from(
    new Set([
      ...guestReqRows.map((g) => g.session_id),
      ...participantRows.map((p) => p.session_id),
    ])
  );

  const sessionMap = new Map<number, FallbackSessionRow>();
  if (sessionIds.length > 0) {
    const { data: sessionData } = await supabase
      .from("sessions")
      .select("id, club_id, type, title, starts_at, ends_at, location, court_info, capacity, status")
      .in("id", sessionIds);
    for (const s of (sessionData ?? []) as FallbackSessionRow[]) {
      sessionMap.set(s.id, s);
    }
  }

  const participantIds = participantRows.map((p) => p.id);
  const [settleItemRes, settleRes, duesRes] = await Promise.all([
    participantIds.length > 0
      ? supabase
          .from("settlement_items")
          .select("id, settlement_id, participant_id, amount, is_paid, payment_requested")
          .in("participant_id", participantIds)
      : Promise.resolve({ data: [] }),
    sessionIds.length > 0
      ? (async () => {
          const res = await supabase
            .from("settlements")
            .select("id, session_id, club_id, bank_info, kakaopay_link")
            .in("session_id", sessionIds);
          if (res.error && isMissingSchemaError(res.error, "kakaopay_link")) {
            return supabase
              .from("settlements")
              .select("id, session_id, club_id, bank_info")
              .in("session_id", sessionIds);
          }
          return res;
        })()
      : Promise.resolve({ data: [] }),
    activeMemberIds.length > 0
      ? supabase
          .from("membership_dues")
          .select("id, club_id, period_key, member_id, amount, is_paid, payment_requested, note")
          .in("member_id", activeMemberIds)
          .order("period_key", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const settleMap = new Map(
    ((settleRes.data ?? []) as FallbackSettlementRow[]).map((st) => [st.id, st])
  );
  const participantMap = new Map(participantRows.map((p) => [p.id, p]));

  const memberships: MyMembershipActivity[] = memberRows.map((m) => {
    const c = clubMap.get(m.club_id);
    return {
      memberId: m.id,
      clubId: m.club_id,
      clubSlug: c?.slug ?? `club-${m.club_id}`,
      clubName: c?.name ?? `클럽 #${m.club_id}`,
      clubRegion: c?.region ?? "",
      clubIsPublic: c?.is_public ?? true,
      nickname: m.nickname,
      role: m.role,
      ntrp: Number(m.ntrp),
      eloRating: m.elo_rating,
      status: m.status,
      joinedAt: m.joined_at,
    };
  });

  const guestRequests: MyGuestRequestActivity[] = guestReqRows.map((gr) => {
    const c = clubMap.get(gr.club_id);
    const s = sessionMap.get(gr.session_id);
    return {
      id: gr.id,
      clubId: gr.club_id,
      clubSlug: c?.slug ?? `club-${gr.club_id}`,
      clubName: c?.name ?? `클럽 #${gr.club_id}`,
      sessionId: gr.session_id,
      sessionTitle: s?.title ?? `모임 #${gr.session_id}`,
      sessionStartsAt: s?.starts_at ?? gr.created_at,
      sessionEndsAt: s?.ends_at ?? gr.created_at,
      sessionLocation: s?.location ?? "",
      sessionStatus: s
        ? resolveAutoSessionStatus(
            {
              status: s.status,
              startsAt: s.starts_at,
              endsAt: s.ends_at,
              capacity: s.capacity,
            },
            0
          )
        : "open",
      name: gr.name,
      status: gr.status,
      note: gr.note ?? "",
      createdAt: gr.created_at,
    };
  });

  const participations: MyParticipationActivity[] = participantRows
    .map((p): MyParticipationActivity | null => {
      const s = sessionMap.get(p.session_id);
      if (!s) return null;
      const c = clubMap.get(s.club_id);
      return {
        participantId: p.id,
        sessionId: s.id,
        clubId: s.club_id,
        clubSlug: c?.slug ?? `club-${s.club_id}`,
        clubName: c?.name ?? `클럽 #${s.club_id}`,
        sessionType: s.type,
        sessionTitle: s.title,
        startsAt: s.starts_at,
        endsAt: s.ends_at,
        location: s.location,
        courtInfo: s.court_info ?? "",
        capacity: s.capacity,
        sessionStatus: resolveAutoSessionStatus(
          {
            status: s.status,
            startsAt: s.starts_at,
            endsAt: s.ends_at,
            capacity: s.capacity,
          },
          0
        ),
        participantStatus: p.status,
        waitlistOrder: p.waitlist_order,
        isGuest: p.guest_request_id != null && p.member_id == null,
        displayName: p.display_name,
      };
    })
    .filter((item): item is MyParticipationActivity => item !== null)
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));

  const settlementItems: MySettlementActivity[] = (
    (settleItemRes.data ?? []) as FallbackSettlementItemRow[]
  )
    .map((si): MySettlementActivity | null => {
      const st = settleMap.get(si.settlement_id);
      const part = participantMap.get(si.participant_id);
      const s = st ? sessionMap.get(st.session_id) : undefined;
      if (!st || !s) return null;
      const c = clubMap.get(st.club_id);
      return {
        itemId: si.id,
        settlementId: st.id,
        sessionId: s.id,
        clubId: st.club_id,
        clubSlug: c?.slug ?? `club-${st.club_id}`,
        clubName: c?.name ?? `클럽 #${st.club_id}`,
        sessionTitle: s.title,
        startsAt: s.starts_at,
        amount: si.amount,
        isPaid: Boolean(si.is_paid),
        paymentRequested: Boolean(si.payment_requested),
        bankInfo: st.bank_info ?? "",
        kakaopayLink: st.kakaopay_link || c?.kakaopay_link || "",
        isGuest: Boolean(part && part.guest_request_id != null && part.member_id == null),
      };
    })
    .filter((item): item is MySettlementActivity => item !== null);

  const membershipDues: MyDueActivity[] = (
    (duesRes.data ?? []) as FallbackDueRow[]
  ).map((d) => {
    const c = clubMap.get(d.club_id);
    const bankInfo = c
      ? formatClubBankInfo({
          bankName: c.bank_name ?? "",
          bankAccount: c.bank_account ?? "",
          bankHolder: c.bank_holder ?? "",
        })
      : "";
    return {
      dueId: d.id,
      clubId: d.club_id,
      clubSlug: c?.slug ?? `club-${d.club_id}`,
      clubName: c?.name ?? `클럽 #${d.club_id}`,
      periodKey: d.period_key,
      amount: d.amount,
      isPaid: Boolean(d.is_paid),
      paymentRequested: Boolean(d.payment_requested),
      note: d.note ?? "",
      bankInfo,
      kakaopayLink: c?.kakaopay_link ?? "",
    };
  });

  const createdSessions = await fetchCreatedSessionsDirect(userId, clubMap);

  return {
    memberships,
    guestRequests,
    participations,
    createdSessions,
    settlementItems,
    membershipDues,
  };
}

/**
 * Fetches cross-club personal activity via `get_my_activity()` RPC,
 * falling back to direct RLS-scoped queries if the SQL migration is not yet applied.
 */
export async function fetchMyActivityLive(
  userId: string
): Promise<MyActivitySummary> {
  if (!isSupabaseConfigured() || !userId) {
    return EMPTY_MY_ACTIVITY;
  }

  const supabase = createBrowserSupabaseClient();
  if (!supabase) return EMPTY_MY_ACTIVITY;

  const { data, error } = await supabase.rpc("get_my_activity");
  if (!error && data && typeof data === "object") {
    const raw = data as RawMyActivityPayload;
    const mapped = mapRpcPayload(raw);
    if (Array.isArray(raw.created_sessions)) {
      return mapped;
    }
    const knownClubs = new Map(
      mapped.memberships.map((m) => [
        m.clubId,
        { slug: m.clubSlug, name: m.clubName },
      ])
    );
    const createdSessions = await fetchCreatedSessionsDirect(
      userId,
      knownClubs
    );
    return { ...mapped, createdSessions };
  }

  if (isMissingSchemaError(error, "get_my_activity")) {
    return fetchMyActivityFallback(userId);
  }

  if (error) {
    throw new Error(error.message);
  }

  return EMPTY_MY_ACTIVITY;
}
