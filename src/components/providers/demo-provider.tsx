"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/components/providers/auth-provider";
import {
  generateBracketMatches,
  summarizeBracketFairness,
  type BracketFairnessSummary,
  type BracketPlayerInput,
} from "@/lib/bracket/generator";
import {
  addSessionCommentInSnapshot,
  createClubNoticeInSnapshot,
  deleteClubNoticeInSnapshot,
  deleteSessionCommentInSnapshot,
  isValidCommentReportReason,
  updateClubNoticeInSnapshot,
  type CommentReportReason,
} from "@/lib/community";
import {
  buildEmptyClubSnapshot,
  getDemoClubSnapshot,
  migrateLegacyDemoSnapshot,
} from "@/lib/demo-data";
import { MAX_OWNED_CLUBS_PER_USER } from "@/lib/club-directory";
import {
  addManualMatchInSnapshot,
  canManageSessionBracket,
  countSessionScoredMatches,
  deleteMatchInSnapshot,
  isBeforePreNoticeDeadline,
  isMatchScored,
  isSessionMemberBracketEditExpired,
  ntrpToInitialElo,
  recordMatchScoreInSnapshot,
  replaceSessionMatchesInSnapshot,
  replaceUnscoredSessionMatchesInSnapshot,
  setParticipantAttendanceNoticeInSnapshot,
  updateMatchInSnapshot,
  updateParticipantAttendanceInSnapshot,
  type UpsertManualMatchInput,
} from "@/lib/elo";
import {
  applyAutoSessionStatuses,
  cancelParticipationInSnapshot,
  createSessionInSnapshot,
  joinSessionInSnapshot,
  reviewGuestRequestInSnapshot,
  submitGuestRequestInSnapshot,
  updateSessionInSnapshot,
  updateSessionStatusInSnapshot,
  type CreateSessionInput,
  type SubmitGuestRequestInput,
  type UpdateSessionInput,
} from "@/lib/session-engine";
import {
  addClubLedgerEntriesBulkInSnapshot,
  addClubLedgerEntryInSnapshot,
  addMemberToDuesPeriodInSnapshot,
  addSettlementItemInSnapshot,
  applyDepositMatchesInSnapshot,
  applyDuesDepositMatchesInSnapshot,
  bulkUpdatePeriodDuesAmountInSnapshot,
  createMembershipDuesPeriodInSnapshot,
  deleteClubLedgerEntryInSnapshot,
  deleteSettlementItemInSnapshot,
  getBlockingPaidSettlementItems,
  isPostCanceledParticipant,
  removeMembershipDueInSnapshot,
  requestMembershipDuePaymentInSnapshot,
  requestSettlementPaymentInSnapshot,
  toggleMembershipDueInSnapshot,
  toggleSettlementItemPaidInSnapshot,
  updateMembershipDueInSnapshot,
  updateSettlementItemAmountInSnapshot,
  upsertSettlementInSnapshot,
  type CreateLedgerEntryInput,
  type UpsertSettlementInput,
} from "@/lib/settlement";
import {
  addClubLedgerEntriesBulkDb,
  addClubLedgerEntryDb,
  addMatchDb,
  addMemberToDuesPeriodDb,
  addSessionCommentDb,
  addSettlementItemDb,
  adminCancelParticipantDb,
  applyDepositMatchesDb,
  applyDuesDepositMatchesDb,
  bulkUpdatePeriodDuesAmountDb,
  cancelSelfSessionDb,
  createClubLive,
  createClubNoticeDb,
  createMembershipDuesPeriodDb,
  createSessionDb,
  deleteClubLedgerEntryDb,
  deleteClubLive,
  deleteClubNoticeDb,
  deleteMatchDb,
  deleteSessionCommentDb,
  deleteSettlementItemDb,
  fetchClubGateInfoLive,
  fetchClubSnapshotLive,
  fetchClubsLive,
  type ClubGateInfo,
  joinClubLive,
  joinSessionDb,
  recordMatchScoreDb,
  reportSessionCommentDb,
  removeMembershipDueDb,
  replaceBracketDb,
  replaceUnscoredBracketDb,
  requestMembershipDuePaymentDb,
  requestSettlementPaymentDb,
  reviewGuestRequestDb,
  reviewMemberJoinDb,
  setMemberRoleDb,
  setMemberStatusDb,
  setParticipantAttendanceNoticeDb,
  submitGuestRequestDb,
  toggleMembershipDueDb,
  toggleSettlementItemPaidDb,
  transferClubOwnerDb,
  updateClubNoticeDb,
  updateClubSettingsDb,
  updateMatchDb,
  updateMemberProfileDb,
  updateMembershipDueDb,
  updateParticipantAttendanceDb,
  updateSessionDb,
  updateSessionStatusDb,
  updateSettlementItemAmountDb,
  upsertSettlementDb,
} from "@/lib/supabase/club-repository";
import { resolveEffectiveCareerMonths, slugifyClubName } from "@/lib/utils";
import type {
  AttendanceNoticeKind,
  Club,
  ClubMember,
  ClubSnapshot,
  DemoRole,
  Gender,
  Hand,
  Match,
  MatchFormat,
  SessionStatus,
  SetParticipantAttendanceNoticeInput,
  TennisSession,
  UpdateParticipantAttendanceInput,
} from "@/types/domain";

const CUSTOM_CLUBS_KEY = "tenniswe_custom_clubs_v1";
const ROLE_STORAGE_KEY = "tenniswe_demo_role_v1";
const SNAPSHOTS_STORAGE_KEY = "tenniswe_club_snapshots_v1";
const ACTIVE_MEMBER_STORAGE_KEY = "tenniswe_active_member_v1";

export interface CreateClubInput {
  name: string;
  description: string;
  region?: string;
  isPublic?: boolean;
  ownerNickname?: string;
  nicknameRule?: string;
  requireJoinApproval?: boolean;
  allowJoinWithoutInvite?: boolean;
  isRecruitingMembers?: boolean;
  recruitmentNote?: string;
  showRealName?: boolean;
  bankName?: string;
  bankAccount?: string;
  bankHolder?: string;
  kakaopayLink?: string;
}

export interface JoinClubProfileInput {
  nickname: string;
  depositorName?: string;
  inviteCode?: string;
  gender: Gender;
  ntrp: number;
  careerMonths: number;
  hand: Hand;
}

export interface UpdateMemberProfileInput {
  nickname: string;
  depositorName?: string;
  gender?: Gender;
  ntrp?: number;
  careerMonths?: number;
  careerStartYm?: string | null;
  hand?: Hand;
}

export interface UpdateClubSettingsInput {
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

interface DemoContextValue {
  role: DemoRole;
  setRole: (role: DemoRole) => void;
  activeMemberId: number;
  setActiveMemberId: (memberId: number) => void;
  customClubs: Club[];
  liveClubs: Club[];
  loadingClubSlug: string | null;
  refreshLiveClubs: () => Promise<void>;
  ensureLiveClubsLoaded: (options?: { maxAgeMs?: number }) => Promise<void>;
  ensureClubLoaded: (slug: string, options?: { maxAgeMs?: number }) => Promise<void>;
  refreshClub: (
    slug: string,
    options?: { silent?: boolean }
  ) => Promise<ClubSnapshot | null>;
  getClubMode: (slug: string) => "live" | "demo";
  getClubGateInfo: (slug: string) => ClubGateInfo | null;
  getMyMember: (slug: string) => ClubMember | null;
  getEffectiveRole: (slug: string) => DemoRole;
  createClub: (input: CreateClubInput) => Promise<{ club: Club; mode: "live" | "demo" }>;
  createDemoClub: (input: CreateClubInput) => Club;
  deleteClub: (slug: string) => Promise<void>;
  joinClub: (slug: string, profile: JoinClubProfileInput) => Promise<ClubMember>;
  updateClubSettings: (slug: string, input: UpdateClubSettingsInput) => Promise<void>;
  updateMemberProfile: (
    slug: string,
    memberId: number,
    input: UpdateMemberProfileInput
  ) => Promise<ClubMember>;
  reviewMemberJoin: (
    slug: string,
    memberId: number,
    decision: "approved" | "rejected"
  ) => Promise<void>;
  setMemberRole: (
    slug: string,
    memberId: number,
    role: "admin" | "member"
  ) => Promise<void>;
  transferClubOwner: (slug: string, targetMemberId: number) => Promise<void>;
  setMemberStatus: (
    slug: string,
    memberId: number,
    status: "active" | "inactive"
  ) => Promise<void>;
  resolveSnapshot: (slug: string) => ClubSnapshot | null;
  createSession: (slug: string, input: CreateSessionInput) => Promise<TennisSession>;
  createSessionsBatch: (slug: string, inputs: CreateSessionInput[]) => Promise<TennisSession[]>;
  updateSession: (
    slug: string,
    sessionId: number,
    input: UpdateSessionInput
  ) => Promise<TennisSession>;
  updateSessionStatus: (
    slug: string,
    sessionId: number,
    status: SessionStatus,
    cancelReason?: string
  ) => Promise<void>;
  joinSession: (
    slug: string,
    sessionId: number,
    memberId?: number
  ) => Promise<{
    outcome: "confirmed" | "waitlisted" | "already_joined";
    waitlistOrder: number | null;
  }>;
  cancelParticipation: (
    slug: string,
    sessionId: number,
    participantId: number,
    isSelfCancel?: boolean
  ) => Promise<{
    canceledName: string;
    promotedName: string | null;
    cancelNoticeStatus: AttendanceNoticeKind;
  }>;
  submitGuestRequest: (slug: string, input: SubmitGuestRequestInput) => Promise<void>;
  reviewGuestRequest: (
    slug: string,
    requestId: number,
    decision: "approved" | "rejected"
  ) => Promise<{
    requestName: string;
    addedStatus: "confirmed" | "waitlisted" | null;
    waitlistOrder: number | null;
  }>;
  generateBracket: (
    slug: string,
    sessionId: number,
    options: {
      format: MatchFormat;
      rounds: number;
      courtCount: number;
      seed?: number;
      allowOverwriteScored?: boolean;
    }
  ) => Promise<{
    matches: Match[];
    fairness: BracketFairnessSummary;
    generatedCount: number;
    preservedCount: number;
  }>;
  recordMatchScore: (
    slug: string,
    matchId: number,
    teamAScore: number,
    teamBScore: number
  ) => Promise<{
    deltaA: number;
    deltaB: number;
  }>;
  addManualMatch: (
    slug: string,
    sessionId: number,
    input: UpsertManualMatchInput
  ) => Promise<Match>;
  updateBracketMatch: (
    slug: string,
    matchId: number,
    input: UpsertManualMatchInput
  ) => Promise<Match>;
  deleteBracketMatch: (slug: string, matchId: number) => Promise<void>;
  updateParticipantAttendance: (
    slug: string,
    participantId: number,
    input: UpdateParticipantAttendanceInput
  ) => Promise<void>;
  setParticipantAttendanceNotice: (
    slug: string,
    participantId: number,
    input: SetParticipantAttendanceNoticeInput
  ) => Promise<UpdateParticipantAttendanceInput>;
  upsertSettlement: (
    slug: string,
    input: UpsertSettlementInput
  ) => Promise<{
    totalAmount: number;
    itemCount: number;
  }>;
  toggleSettlementItemPaid: (
    slug: string,
    settlementId: number,
    itemId: number
  ) => Promise<void>;
  deleteSettlementItem: (
    slug: string,
    settlementId: number,
    itemId: number
  ) => Promise<void>;
  updateSettlementItemAmount: (
    slug: string,
    settlementId: number,
    itemId: number,
    amount: number
  ) => Promise<void>;
  addSettlementItem: (
    slug: string,
    settlementId: number,
    participantId: number,
    amount: number
  ) => Promise<void>;
  requestSettlementPayment: (
    slug: string,
    settlementId: number,
    itemId: number
  ) => Promise<void>;
  applyDepositMatches: (
    slug: string,
    settlementId: number,
    itemIds: number[]
  ) => Promise<void>;
  toggleMembershipDue: (slug: string, dueId: number) => Promise<void>;
  requestMembershipDuePayment: (slug: string, dueId: number) => Promise<void>;
  updateMembershipDue: (
    slug: string,
    dueId: number,
    input: { amount?: number; note?: string }
  ) => Promise<void>;
  bulkUpdatePeriodDuesAmount: (
    slug: string,
    periodKey: string,
    amount: number,
    onlyUnpaid?: boolean
  ) => Promise<number>;
  addMemberToDuesPeriod: (
    slug: string,
    periodKey: string,
    memberId: number,
    amount: number,
    note?: string
  ) => Promise<void>;
  removeMembershipDue: (slug: string, dueId: number) => Promise<void>;
  applyDuesDepositMatches: (slug: string, dueIds: number[]) => Promise<void>;
  createMembershipDuesPeriod: (
    slug: string,
    periodKey: string,
    amount: number
  ) => Promise<number>;
  addClubLedgerEntry: (slug: string, input: CreateLedgerEntryInput) => Promise<void>;
  addClubLedgerEntriesBulk: (
    slug: string,
    inputs: CreateLedgerEntryInput[]
  ) => Promise<number>;
  deleteClubLedgerEntry: (slug: string, entryId: number) => Promise<void>;
  createClubNotice: (
    slug: string,
    input: { title: string; content: string; isPinned?: boolean }
  ) => Promise<void>;
  updateClubNotice: (
    slug: string,
    noticeId: number,
    input: { title?: string; content?: string; isPinned?: boolean }
  ) => Promise<void>;
  deleteClubNotice: (slug: string, noticeId: number) => Promise<void>;
  addSessionComment: (slug: string, sessionId: number, content: string) => Promise<void>;
  deleteSessionComment: (slug: string, commentId: number) => Promise<void>;
  reportSessionComment: (
    slug: string,
    commentId: number,
    reason: CommentReportReason,
    detail?: string
  ) => Promise<void>;
  resetClubSnapshot: (slug: string) => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const { user, displayName: authDisplayName, isLiveAuth, userProfile } = useAuth();

  const [role, setRoleState] = useState<DemoRole>("admin");
  const [activeMemberId, setActiveMemberIdState] = useState<number>(2);
  const [customClubs, setCustomClubs] = useState<Club[]>([]);
  const [snapshots, setSnapshots] = useState<Record<string, ClubSnapshot>>({});

  const [liveClubs, setLiveClubs] = useState<Club[]>([]);
  const [liveSnapshots, setLiveSnapshots] = useState<Record<string, ClubSnapshot>>({});
  const [liveGateInfos, setLiveGateInfos] = useState<Record<string, ClubGateInfo | null>>({});
  const [liveMyMembers, setLiveMyMembers] = useState<Record<string, ClubMember | null>>({});
  const [loadingClubSlug, setLoadingClubSlug] = useState<string | null>(null);
  const attemptedLiveSlugsRef = useRef<Set<string>>(new Set());
  const loadedSlugsRef = useRef<Set<string>>(new Set());
  const inFlightSlugsRef = useRef<Set<string>>(new Set());
  const lastFetchedAtRef = useRef<Record<string, number>>({});
  const liveClubsInFlightRef = useRef<Promise<void> | null>(null);
  const liveClubsFetchedAtRef = useRef<number>(0);
  const liveSnapshotsRef = useRef<Record<string, ClubSnapshot>>({});
  const mutationVersionRef = useRef<Record<string, number>>({});
  const bgRefreshTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    liveSnapshotsRef.current = liveSnapshots;
  }, [liveSnapshots]);

  useEffect(() => {
    const timers = bgRefreshTimersRef.current;
    return () => {
      Object.values(timers).forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  useEffect(() => {
    try {
      const savedRole = window.localStorage.getItem(ROLE_STORAGE_KEY);
      if (
        savedRole === "admin" ||
        savedRole === "member" ||
        savedRole === "guest" ||
        savedRole === "anonymous"
      ) {
        setRoleState(savedRole);
      }
      const savedMemberId = window.localStorage.getItem(ACTIVE_MEMBER_STORAGE_KEY);
      if (savedMemberId) {
        const parsedId = Number(savedMemberId);
        if (Number.isInteger(parsedId) && parsedId > 0) {
          setActiveMemberIdState(parsedId);
        }
      }
      const rawClubs = window.localStorage.getItem(CUSTOM_CLUBS_KEY);
      if (rawClubs) {
        const parsed = JSON.parse(rawClubs) as Club[];
        if (Array.isArray(parsed)) {
          setCustomClubs(parsed);
        }
      }
      const rawSnapshots = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
      if (rawSnapshots) {
        const parsedSnapshots = JSON.parse(rawSnapshots) as Record<string, ClubSnapshot>;
        if (parsedSnapshots && typeof parsedSnapshots === "object") {
          const demoEntry = parsedSnapshots["gangnam-rally"];
          if (demoEntry) {
            const migrated = migrateLegacyDemoSnapshot(demoEntry);
            if (migrated.changed) {
              const nextSnapshots = {
                ...parsedSnapshots,
                "gangnam-rally": migrated.snapshot,
              };
              setSnapshots(nextSnapshots);
              window.localStorage.setItem(
                SNAPSHOTS_STORAGE_KEY,
                JSON.stringify(nextSnapshots)
              );
              return;
            }
          }
          setSnapshots(parsedSnapshots);
        }
      }
    } catch {
      // Ignore storage access issues in restricted browsers.
    }
  }, []);

  const refreshLiveClubs = useCallback(async () => {
    if (!isLiveAuth) {
      setLiveClubs([]);
      liveClubsFetchedAtRef.current = 0;
      return;
    }
    if (liveClubsInFlightRef.current) {
      return liveClubsInFlightRef.current;
    }
    const task = (async () => {
      try {
        const clubs = await fetchClubsLive();
        liveClubsFetchedAtRef.current = Date.now();
        setLiveClubs(clubs);
      } finally {
        liveClubsInFlightRef.current = null;
      }
    })();
    liveClubsInFlightRef.current = task;
    return task;
  }, [isLiveAuth]);

  const ensureLiveClubsLoaded = useCallback(
    async (options?: { maxAgeMs?: number }) => {
      if (!isLiveAuth) return;
      const maxAgeMs = options?.maxAgeMs ?? 30_000;
      if (
        liveClubsFetchedAtRef.current > 0 &&
        Date.now() - liveClubsFetchedAtRef.current < maxAgeMs
      ) {
        return;
      }
      await refreshLiveClubs();
    },
    [isLiveAuth, refreshLiveClubs]
  );

  useEffect(() => {
    attemptedLiveSlugsRef.current.clear();
    loadedSlugsRef.current.clear();
    inFlightSlugsRef.current.clear();
    lastFetchedAtRef.current = {};
    liveClubsFetchedAtRef.current = 0;
    liveClubsInFlightRef.current = null;
    mutationVersionRef.current = {};
    Object.values(bgRefreshTimersRef.current).forEach((timerId) =>
      window.clearTimeout(timerId)
    );
    bgRefreshTimersRef.current = {};
    setLiveGateInfos({});
  }, [user?.id]);

  const refreshClub = useCallback(
    async (
      slug: string,
      options?: { silent?: boolean }
    ): Promise<ClubSnapshot | null> => {
      if (!isLiveAuth) return null;
      if (inFlightSlugsRef.current.has(slug)) {
        return liveSnapshotsRef.current[slug] ?? null;
      }
      inFlightSlugsRef.current.add(slug);
      const startVersion = mutationVersionRef.current[slug] ?? 0;
      const shouldShowLoading =
        !options?.silent || !loadedSlugsRef.current.has(slug);
      if (shouldShowLoading) {
        setLoadingClubSlug(slug);
      }
      try {
        const res = await fetchClubSnapshotLive(slug, user?.id ?? null);
        if ((mutationVersionRef.current[slug] ?? 0) !== startVersion) {
          // A newer optimistic mutation ran while this fetch was in flight.
          // Keep the optimistic state and schedule one trailing sync.
          const existingTimer = bgRefreshTimersRef.current[slug];
          if (existingTimer) window.clearTimeout(existingTimer);
          bgRefreshTimersRef.current[slug] = window.setTimeout(() => {
            delete bgRefreshTimersRef.current[slug];
            void refreshClub(slug, { silent: true });
          }, 400);
          return liveSnapshotsRef.current[slug] ?? null;
        }
        attemptedLiveSlugsRef.current.add(slug);
        lastFetchedAtRef.current[slug] = Date.now();
        if (res) {
          loadedSlugsRef.current.add(slug);
          liveSnapshotsRef.current = {
            ...liveSnapshotsRef.current,
            [slug]: res.snapshot,
          };
          setLiveSnapshots((prev) => ({ ...prev, [slug]: res.snapshot }));
          setLiveMyMembers((prev) => ({ ...prev, [slug]: res.myMember }));
          setLiveGateInfos((prev) => ({ ...prev, [slug]: null }));
          return res.snapshot;
        } else {
          const gate = await fetchClubGateInfoLive(slug);
          setLiveGateInfos((prev) => ({ ...prev, [slug]: gate }));
          setLiveSnapshots((prev) => {
            if (!(slug in prev)) return prev;
            const next = { ...prev };
            delete next[slug];
            liveSnapshotsRef.current = next;
            return next;
          });
          setLiveMyMembers((prev) => ({ ...prev, [slug]: null }));
          return null;
        }
      } finally {
        inFlightSlugsRef.current.delete(slug);
        if (shouldShowLoading) {
          setLoadingClubSlug((cur) => (cur === slug ? null : cur));
        }
      }
    },
    [isLiveAuth, user?.id]
  );

  const scheduleBackgroundRefresh = useCallback(
    (slug: string, delayMs = 600) => {
      const existing = bgRefreshTimersRef.current[slug];
      if (existing) {
        window.clearTimeout(existing);
      }
      bgRefreshTimersRef.current[slug] = window.setTimeout(() => {
        delete bgRefreshTimersRef.current[slug];
        void refreshClub(slug, { silent: true });
      }, delayMs);
    },
    [refreshClub]
  );

  const runOptimisticLiveMutation = useCallback(
    async (
      slug: string,
      optimisticSnapshot: ClubSnapshot,
      writeDb: () => Promise<void>
    ) => {
      const previousSnapshot =
        liveSnapshotsRef.current[slug] ?? optimisticSnapshot;
      mutationVersionRef.current[slug] =
        (mutationVersionRef.current[slug] ?? 0) + 1;
      liveSnapshotsRef.current = {
        ...liveSnapshotsRef.current,
        [slug]: optimisticSnapshot,
      };
      setLiveSnapshots((prev) => ({ ...prev, [slug]: optimisticSnapshot }));
      try {
        await writeDb();
        scheduleBackgroundRefresh(slug, 600);
      } catch (err) {
        mutationVersionRef.current[slug] =
          (mutationVersionRef.current[slug] ?? 0) + 1;
        liveSnapshotsRef.current = {
          ...liveSnapshotsRef.current,
          [slug]: previousSnapshot,
        };
        setLiveSnapshots((prev) => ({ ...prev, [slug]: previousSnapshot }));
        scheduleBackgroundRefresh(slug, 100);
        throw err;
      }
    },
    [scheduleBackgroundRefresh]
  );

  const ensureClubLoaded = useCallback(
    async (slug: string, options?: { maxAgeMs?: number }) => {
      if (!isLiveAuth) return;
      const maxAgeMs = options?.maxAgeMs ?? 3000;
      const last = lastFetchedAtRef.current[slug] ?? 0;
      const isFresh =
        attemptedLiveSlugsRef.current.has(slug) && Date.now() - last < maxAgeMs;
      if (isFresh) return;
      await refreshClub(slug, { silent: loadedSlugsRef.current.has(slug) });
    },
    [isLiveAuth, refreshClub]
  );

  const persistSnapshots = useCallback((next: Record<string, ClubSnapshot>) => {
    setSnapshots(next);
    try {
      window.localStorage.setItem(SNAPSHOTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const setRole = useCallback((nextRole: DemoRole) => {
    setRoleState(nextRole);
    try {
      window.localStorage.setItem(ROLE_STORAGE_KEY, nextRole);
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const setActiveMemberId = useCallback((memberId: number) => {
    setActiveMemberIdState(memberId);
    try {
      window.localStorage.setItem(ACTIVE_MEMBER_STORAGE_KEY, String(memberId));
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const getClubMode = useCallback(
    (slug: string): "live" | "demo" => {
      if (liveSnapshots[slug]) return "live";
      if (liveGateInfos[slug]) return "live";
      if (liveClubs.some((c) => c.slug === slug)) return "live";
      return "demo";
    },
    [liveSnapshots, liveGateInfos, liveClubs]
  );

  const getClubGateInfo = useCallback(
    (slug: string): ClubGateInfo | null => liveGateInfos[slug] ?? null,
    [liveGateInfos]
  );

  const getMyMember = useCallback(
    (slug: string): ClubMember | null => liveMyMembers[slug] ?? null,
    [liveMyMembers]
  );

  const getEffectiveRole = useCallback(
    (slug: string): DemoRole => {
      if (getClubMode(slug) === "live") {
        if (!user) return "anonymous";
        const me = liveMyMembers[slug];
        if (!me || me.status !== "active") return "guest";
        if (me.role === "owner" || me.role === "admin") return "admin";
        if (me.role === "member") return "member";
        return "guest";
      }
      return role;
    },
    [getClubMode, liveMyMembers, role, user]
  );

  const assertCanManageBracket = useCallback(
    (slug: string, current: ClubSnapshot, sessionId: number) => {
      const effectiveRole = getEffectiveRole(slug);
      const myMemberId =
        getClubMode(slug) === "live"
          ? (liveMyMembers[slug]?.id ?? null)
          : activeMemberId;
      const session = current.sessions.find((s) => s.id === sessionId) ?? null;
      if (
        !canManageSessionBracket({
          role: effectiveRole,
          participants: current.participants,
          sessionId,
          myMemberId,
          session,
        })
      ) {
        if (effectiveRole === "member") {
          if (session?.status === "canceled") {
            throw new Error("취소된 모임은 대진표를 수정할 수 없습니다.");
          }
          if (isSessionMemberBracketEditExpired(session)) {
            throw new Error(
              "모임 종료 후 1일이 지나 경기 기록 및 대진표 수정은 운영진만 가능합니다."
            );
          }
        }
        throw new Error(
          "운영진 또는 해당 모임에 확정 참가한 정회원만 대진표를 수정할 수 있습니다."
        );
      }
      return effectiveRole;
    },
    [activeMemberId, getClubMode, getEffectiveRole, liveMyMembers]
  );

  const resolveSnapshot = useCallback(
    (slug: string): ClubSnapshot | null => {
      let raw: ClubSnapshot | null = null;
      if (liveSnapshots[slug]) raw = liveSnapshots[slug];
      else if (snapshots[slug]) raw = snapshots[slug];
      else {
        const builtIn = getDemoClubSnapshot(slug);
        if (builtIn) raw = builtIn;
        else {
          const custom = customClubs.find((c) => c.slug === slug);
          if (custom) raw = buildEmptyClubSnapshot(custom);
        }
      }
      return raw ? applyAutoSessionStatuses(raw) : null;
    },
    [liveSnapshots, snapshots, customClubs]
  );

  const requireSnapshot = useCallback(
    (slug: string): ClubSnapshot => {
      const current = resolveSnapshot(slug);
      if (!current) throw new Error("클럽 정보를 찾을 수 없습니다.");
      return current;
    },
    [resolveSnapshot]
  );

  const createDemoClub = useCallback(
    (input: CreateClubInput): Club => {
      if (customClubs.length >= MAX_OWNED_CLUBS_PER_USER) {
        throw new Error(
          `방장으로 생성할 수 있는 클럽은 최대 ${MAX_OWNED_CLUBS_PER_USER}개까지입니다. 기존 클럽을 삭제한 뒤 새로 만들어 주세요.`
        );
      }
      const baseSlug = slugifyClubName(input.name);
      const exists =
        baseSlug === "gangnam-rally" || customClubs.some((c) => c.slug === baseSlug);
      const slug = exists ? `${baseSlug}-${Math.floor(100 + Math.random() * 900)}` : baseSlug;

      const created: Club = {
        id: Date.now(),
        slug,
        name: input.name.trim(),
        description:
          input.description.trim() || "오픈채팅방에서 함께 치는 즐거운 테니스 클럽",
        region: input.region?.trim() || "",
        inviteCode: slug.toUpperCase().slice(0, 8),
        isPublic: input.isPublic ?? true,
        bankName: input.bankName?.trim() || "카카오뱅크",
        bankAccount: input.bankAccount?.trim() || "미등록",
        bankHolder: input.bankHolder?.trim() || "총무",
        kakaopayLink: input.kakaopayLink?.trim() || "",
        nicknameRule: input.nicknameRule?.trim() || "",
        requireJoinApproval: Boolean(input.requireJoinApproval),
        allowJoinWithoutInvite: Boolean(input.allowJoinWithoutInvite),
        isRecruitingMembers: Boolean(input.isRecruitingMembers),
        recruitmentNote: input.recruitmentNote?.trim() || "",
        showRealName: Boolean(input.showRealName),
        scoringRules: { win: 3, draw: 1, loss: 0 },
      };

      const nextClubs = [created, ...customClubs];
      setCustomClubs(nextClubs);
      try {
        window.localStorage.setItem(CUSTOM_CLUBS_KEY, JSON.stringify(nextClubs));
      } catch {
        // Ignore storage failures.
      }
      if (input.ownerNickname?.trim()) {
        const initSnap = buildEmptyClubSnapshot(
          created,
          input.ownerNickname.trim(),
          input.bankHolder?.trim() || ""
        );
        persistSnapshots({ ...snapshots, [created.slug]: initSnap });
      }
      return created;
    },
    [customClubs, snapshots, persistSnapshots]
  );

  const createClub = useCallback(
    async (input: CreateClubInput): Promise<{ club: Club; mode: "live" | "demo" }> => {
      if (isLiveAuth) {
        if (!user) {
          throw new Error("새 클럽을 만들려면 먼저 카카오 로그인을 해주세요.");
        }
        const ownerNickname = input.ownerNickname?.trim() || authDisplayName || "방장";
        const club = await createClubLive(
          input,
          user.id,
          ownerNickname,
          authDisplayName || ""
        );
        await refreshLiveClubs();
        await refreshClub(club.slug);
        return { club, mode: "live" };
      }
      const club = createDemoClub(input);
      return { club, mode: "demo" };
    },
    [isLiveAuth, user, authDisplayName, refreshLiveClubs, refreshClub, createDemoClub]
  );

  const deleteClub = useCallback(
    async (slug: string) => {
      if (slug === "gangnam-rally") {
        throw new Error("기본 데모 클럽(강남 랠리방)은 삭제할 수 없습니다.");
      }
      const current = requireSnapshot(slug);

      if (getClubMode(slug) === "live") {
        const myMember = liveMyMembers[slug];
        if (!myMember || myMember.role !== "owner" || myMember.status !== "active") {
          throw new Error("방장만 클럽을 삭제할 수 있습니다.");
        }
        await deleteClubLive(current.club.id);
        setLiveSnapshots((prev) => {
          const next = { ...prev };
          delete next[slug];
          return next;
        });
        setLiveGateInfos((prev) => {
          const next = { ...prev };
          delete next[slug];
          return next;
        });
        setLiveMyMembers((prev) => {
          const next = { ...prev };
          delete next[slug];
          return next;
        });
        loadedSlugsRef.current.delete(slug);
        await refreshLiveClubs();
        return;
      }

      const nextClubs = customClubs.filter((c) => c.slug !== slug);
      setCustomClubs(nextClubs);
      try {
        window.localStorage.setItem(CUSTOM_CLUBS_KEY, JSON.stringify(nextClubs));
      } catch {
        // Ignore storage failures.
      }
      const nextSnapshots = { ...snapshots };
      delete nextSnapshots[slug];
      persistSnapshots(nextSnapshots);
    },
    [
      requireSnapshot,
      getClubMode,
      liveMyMembers,
      refreshLiveClubs,
      customClubs,
      snapshots,
      persistSnapshots,
    ]
  );

  const joinClub = useCallback(
    async (slug: string, profile: JoinClubProfileInput): Promise<ClubMember> => {
      if (!user) throw new Error("카카오 로그인이 필요합니다.");
      const clubId =
        resolveSnapshot(slug)?.club.id ?? liveGateInfos[slug]?.id ?? null;
      if (!clubId) throw new Error("클럽 정보를 찾을 수 없습니다.");
      const member = await joinClubLive(clubId, user.id, profile);
      await Promise.all([refreshClub(slug), refreshLiveClubs()]);
      return member;
    },
    [user, resolveSnapshot, liveGateInfos, refreshClub, refreshLiveClubs]
  );

  const updateClubSettings = useCallback(
    async (slug: string, input: UpdateClubSettingsInput): Promise<void> => {
      const cleanName = input.name.trim();
      if (!cleanName) {
        throw new Error("클럽 이름은 비워둘 수 없습니다.");
      }
      const current = requireSnapshot(slug);
      if (getClubMode(slug) === "live") {
        await updateClubSettingsDb(current.club.id, input);
        await Promise.all([refreshClub(slug), refreshLiveClubs()]);
        return;
      }
      const nextClub: Club = {
        ...current.club,
        name: cleanName,
        description: input.description.trim(),
        region: input.region?.trim() ?? current.club.region ?? "",
        isPublic: input.isPublic ?? current.club.isPublic,
        bankName: input.bankName.trim(),
        bankAccount: input.bankAccount.trim(),
        bankHolder: input.bankHolder.trim(),
        kakaopayLink:
          input.kakaopayLink !== undefined
            ? input.kakaopayLink.trim()
            : current.club.kakaopayLink ?? "",
        nicknameRule: input.nicknameRule.trim(),
        requireJoinApproval: input.requireJoinApproval,
        allowJoinWithoutInvite:
          input.allowJoinWithoutInvite ??
          current.club.allowJoinWithoutInvite ??
          false,
        isRecruitingMembers:
          input.isRecruitingMembers ??
          current.club.isRecruitingMembers ??
          false,
        recruitmentNote:
          input.recruitmentNote !== undefined
            ? input.recruitmentNote.trim()
            : current.club.recruitmentNote ?? "",
        showRealName: input.showRealName ?? current.club.showRealName ?? false,
        preNoticeAmHours:
          input.preNoticeAmHours !== undefined
            ? Math.max(0, Math.min(48, Math.floor(input.preNoticeAmHours)))
            : current.club.preNoticeAmHours ?? 12,
        preNoticePmHours:
          input.preNoticePmHours !== undefined
            ? Math.max(0, Math.min(48, Math.floor(input.preNoticePmHours)))
            : current.club.preNoticePmHours ?? 2,
      };
      const updated: ClubSnapshot = {
        ...current,
        club: nextClub,
      };
      persistSnapshots({ ...snapshots, [slug]: updated });

      if (customClubs.some((c) => c.slug === slug)) {
        const nextCustom = customClubs.map((c) => (c.slug === slug ? nextClub : c));
        setCustomClubs(nextCustom);
        try {
          window.localStorage.setItem(CUSTOM_CLUBS_KEY, JSON.stringify(nextCustom));
        } catch {
          // Ignore storage failures.
        }
      }
    },
    [
      requireSnapshot,
      getClubMode,
      refreshClub,
      refreshLiveClubs,
      snapshots,
      persistSnapshots,
      customClubs,
    ]
  );

  const updateMemberProfile = useCallback(
    async (
      slug: string,
      memberId: number,
      input: UpdateMemberProfileInput
    ): Promise<ClubMember> => {
      const current = requireSnapshot(slug);
      const cleanNickname = input.nickname.trim();
      if (!cleanNickname) {
        throw new Error("닉네임은 비워둘 수 없습니다.");
      }

      if (getClubMode(slug) === "live") {
        const updatedMember = await updateMemberProfileDb(memberId, input);
        await refreshClub(slug);
        return updatedMember;
      }

      const target = current.members.find((m) => m.id === memberId);
      if (!target) throw new Error("회원을 찾을 수 없습니다.");

      const nextCareerStartYm =
        input.careerStartYm !== undefined
          ? input.careerStartYm
          : target.careerStartYm ?? null;

      const nextMember: ClubMember = {
        ...target,
        nickname: cleanNickname,
        depositorName: input.depositorName?.trim() || undefined,
        gender: input.gender ?? target.gender,
        ntrp: input.ntrp ?? target.ntrp,
        careerMonths:
          input.careerStartYm !== undefined || input.careerMonths !== undefined
            ? resolveEffectiveCareerMonths(
                input.careerMonths ?? target.careerMonths,
                nextCareerStartYm
              )
            : target.careerMonths,
        careerStartYm: nextCareerStartYm,
        hand: input.hand ?? target.hand,
      };

      const activeSessionIds = new Set(
        current.sessions
          .filter((s) => s.status === "open" || s.status === "closed")
          .map((s) => s.id)
      );
      const openSettlementIds = new Set(
        current.settlements
          .filter((st) => st.status === "open")
          .map((st) => st.id)
      );
      const allMemberParticipantIds = new Set<number>();

      const nextParticipants = current.participants.map((p) => {
        if (p.memberId === memberId) {
          allMemberParticipantIds.add(p.id);
          if (activeSessionIds.has(p.sessionId)) {
            return {
              ...p,
              displayName: nextMember.nickname,
              gender: nextMember.gender,
              ntrp: nextMember.ntrp,
            };
          }
        }
        return p;
      });

      const nextMatches = current.matches.map((match) => {
        if (!activeSessionIds.has(match.sessionId)) return match;
        let touched = false;
        const players = match.players.map((pl) => {
          if (
            pl.memberId === memberId ||
            allMemberParticipantIds.has(pl.participantId)
          ) {
            touched = true;
            return {
              ...pl,
              memberId,
              displayName: nextMember.nickname,
              ntrp: nextMember.ntrp,
            };
          }
          return pl;
        });
        return touched ? { ...match, players } : match;
      });

      const updated: ClubSnapshot = {
        ...current,
        members: current.members.map((m) => (m.id === memberId ? nextMember : m)),
        participants: nextParticipants,
        matches: nextMatches,
        settlementItems: current.settlementItems.map((si) =>
          openSettlementIds.has(si.settlementId) &&
          allMemberParticipantIds.has(si.participantId)
            ? { ...si, displayName: nextMember.nickname }
            : si
        ),
        membershipDues: current.membershipDues.map((d) =>
          d.memberId === memberId ? { ...d, memberName: nextMember.nickname } : d
        ),
      };
      persistSnapshots({ ...snapshots, [slug]: updated });
      return nextMember;
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const reviewMemberJoin = useCallback(
    async (
      slug: string,
      memberId: number,
      decision: "approved" | "rejected"
    ): Promise<void> => {
      const current = requireSnapshot(slug);
      if (getClubMode(slug) === "live") {
        await reviewMemberJoinDb(memberId, decision);
        await refreshClub(slug);
        return;
      }
      const nextStatus: ClubMember["status"] =
        decision === "approved" ? "active" : "inactive";
      const updated: ClubSnapshot = {
        ...current,
        members: current.members.map((m) =>
          m.id === memberId ? { ...m, status: nextStatus } : m
        ),
      };
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const setMemberRole = useCallback(
    async (
      slug: string,
      memberId: number,
      nextRole: "admin" | "member"
    ): Promise<void> => {
      const current = requireSnapshot(slug);
      if (getClubMode(slug) === "live") {
        await setMemberRoleDb(memberId, nextRole);
        await refreshClub(slug);
        return;
      }
      const target = current.members.find((m) => m.id === memberId);
      if (!target || target.role === "owner") {
        throw new Error("방장 역할은 직접 해제할 수 없습니다.");
      }
      const updated: ClubSnapshot = {
        ...current,
        members: current.members.map((m) =>
          m.id === memberId ? { ...m, role: nextRole } : m
        ),
      };
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const transferClubOwner = useCallback(
    async (slug: string, targetMemberId: number): Promise<void> => {
      const current = requireSnapshot(slug);
      if (getClubMode(slug) === "live") {
        await transferClubOwnerDb(targetMemberId);
        await refreshClub(slug);
        return;
      }
      const target = current.members.find(
        (m) => m.id === targetMemberId && m.status === "active"
      );
      if (!target) throw new Error("위임 대상 회원을 찾을 수 없습니다.");
      const updated: ClubSnapshot = {
        ...current,
        members: current.members.map((m) => {
          if (m.id === targetMemberId) return { ...m, role: "owner" };
          if (m.role === "owner") return { ...m, role: "admin" };
          return m;
        }),
      };
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const setMemberStatus = useCallback(
    async (
      slug: string,
      memberId: number,
      status: "active" | "inactive"
    ): Promise<void> => {
      const current = requireSnapshot(slug);
      if (getClubMode(slug) === "live") {
        await setMemberStatusDb(memberId, status);
        await refreshClub(slug);
        return;
      }
      const target = current.members.find((m) => m.id === memberId);
      if (!target || target.role === "owner") {
        throw new Error("방장 상태는 변경할 수 없습니다.");
      }
      const updated: ClubSnapshot = {
        ...current,
        members: current.members.map((m) =>
          m.id === memberId
            ? { ...m, status, role: status === "inactive" ? "member" : m.role }
            : m
        ),
      };
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const createSession = useCallback(
    async (slug: string, input: CreateSessionInput): Promise<TennisSession> => {
      const current = requireSnapshot(slug);
      const effectiveRole = getEffectiveRole(slug);
      if (effectiveRole !== "admin" && effectiveRole !== "member") {
        throw new Error("정회원 이상만 모임을 개설할 수 있습니다.");
      }

      const cfg = input.feeType === "split_n" ? input.settlementConfig : null;
      const presetBreakdown = cfg
        ? [
            {
              label: `코트 대관비 (${input.courtCount}면)`,
              amount: Math.max(0, Math.floor(cfg.courtFee ?? 0)),
            },
            {
              label: "새 테니스볼",
              amount: Math.max(0, Math.floor(cfg.ballFee ?? 0)),
            },
            {
              label: "야간 조명료",
              amount: Math.max(0, Math.floor(cfg.lightFee ?? 0)),
            },
            {
              label: "기타 비용",
              amount: Math.max(0, Math.floor(cfg.extraFee ?? 0)),
            },
          ].filter((b) => b.amount > 0)
        : [];
      const shouldCreateSettlement =
        input.feeType === "split_n" &&
        Boolean(cfg) &&
        (presetBreakdown.length > 0 ||
          Boolean(cfg?.bankInfo?.trim()) ||
          cfg?.splitMode === "guest_fixed" ||
          (input.guestFee ?? 0) > 0);

      const demoCreatorTag =
        effectiveRole === "admin"
          ? "demo-admin"
          : `demo-member-${activeMemberId}`;

      const normalizedInput: CreateSessionInput = {
        ...input,
        type: effectiveRole === "member" ? "flash" : input.type,
        settlementConfig: null,
        createdBy: user?.id ?? null,
      };

      if (getClubMode(slug) === "live") {
        const newId = await createSessionDb(current.club.id, normalizedInput, user?.id);
        if (shouldCreateSettlement && cfg) {
          const { session: tempSession, snapshot: tempSnap } = createSessionInSnapshot(
            current,
            normalizedInput
          );
          const sessionWithDbId = { ...tempSession, id: newId };
          const snapForSettlement: ClubSnapshot = {
            ...tempSnap,
            sessions: tempSnap.sessions.map((s) =>
              s.id === tempSession.id ? sessionWithDbId : s
            ),
          };
          const { settlement, items } = upsertSettlementInSnapshot(snapForSettlement, {
            sessionId: newId,
            breakdown: presetBreakdown,
            mode:
              cfg.splitMode ??
              ((normalizedInput.guestFee ?? 0) > 0 ? "guest_fixed" : "equal"),
            roundingUnit: cfg.roundingUnit ?? 100,
            roundingMode: "ceil",
            bankInfo: cfg.bankInfo ?? "",
            kakaopayLink: cfg.kakaopayLink ?? current.club.kakaopayLink ?? "",
            guestFixedFee: normalizedInput.guestFee ?? 0,
          });
          await upsertSettlementDb(settlement, items);
        }
        const refreshedSnapshot = await refreshClub(slug, { silent: true });
        const found = refreshedSnapshot?.sessions.find((s) => s.id === newId);
        if (found) return found;
        return {
          ...createSessionInSnapshot(current, normalizedInput).session,
          id: newId,
        };
      }

      const demoCreatorMember =
        effectiveRole === "admin"
          ? current.members.find((m) => m.role === "owner") ??
            current.members.find((m) => m.role === "admin") ??
            null
          : current.members.find((m) => m.id === activeMemberId) ?? null;

      const createdRes = createSessionInSnapshot(current, {
        ...normalizedInput,
        createdBy: user?.id ?? demoCreatorTag,
        createdByMemberId: demoCreatorMember?.id ?? null,
        createdByName: demoCreatorMember?.nickname ?? null,
      });
      let nextSnapshot = createdRes.snapshot;
      if (shouldCreateSettlement && cfg) {
        nextSnapshot = upsertSettlementInSnapshot(nextSnapshot, {
          sessionId: createdRes.session.id,
          breakdown: presetBreakdown,
          mode:
            cfg.splitMode ??
            ((normalizedInput.guestFee ?? 0) > 0 ? "guest_fixed" : "equal"),
          roundingUnit: cfg.roundingUnit ?? 100,
          roundingMode: "ceil",
          bankInfo: cfg.bankInfo ?? "",
          kakaopayLink: cfg.kakaopayLink ?? current.club.kakaopayLink ?? "",
          guestFixedFee: normalizedInput.guestFee ?? 0,
        }).snapshot;
      }
      persistSnapshots({ ...snapshots, [slug]: nextSnapshot });
      return createdRes.session;
    },
    [
      requireSnapshot,
      getEffectiveRole,
      getClubMode,
      activeMemberId,
      user?.id,
      refreshClub,
      snapshots,
      persistSnapshots,
    ]
  );

  const createSessionsBatch = useCallback(
    async (slug: string, inputs: CreateSessionInput[]): Promise<TennisSession[]> => {
      if (inputs.length === 0) return [];
      const current = requireSnapshot(slug);
      const effectiveRole = getEffectiveRole(slug);
      if (effectiveRole !== "admin" && effectiveRole !== "member") {
        throw new Error("정회원 이상만 모임을 개설할 수 있습니다.");
      }

      const demoCreatorTag =
        effectiveRole === "admin"
          ? "demo-admin"
          : `demo-member-${activeMemberId}`;
      const demoCreatorMember =
        effectiveRole === "admin"
          ? current.members.find((m) => m.role === "owner") ??
            current.members.find((m) => m.role === "admin") ??
            null
          : current.members.find((m) => m.id === activeMemberId) ?? null;

      const buildPreset = (input: CreateSessionInput) => {
        const cfg = input.feeType === "split_n" ? input.settlementConfig : null;
        const presetBreakdown = cfg
          ? [
              {
                label: `코트 대관비 (${input.courtCount}면)`,
                amount: Math.max(0, Math.floor(cfg.courtFee ?? 0)),
              },
              {
                label: "새 테니스볼",
                amount: Math.max(0, Math.floor(cfg.ballFee ?? 0)),
              },
              {
                label: "야간 조명료",
                amount: Math.max(0, Math.floor(cfg.lightFee ?? 0)),
              },
              {
                label: "기타 비용",
                amount: Math.max(0, Math.floor(cfg.extraFee ?? 0)),
              },
            ].filter((b) => b.amount > 0)
          : [];
        const shouldCreate =
          input.feeType === "split_n" &&
          Boolean(cfg) &&
          (presetBreakdown.length > 0 ||
            Boolean(cfg?.bankInfo?.trim()) ||
            cfg?.splitMode === "guest_fixed" ||
            (input.guestFee ?? 0) > 0);
        return { cfg, presetBreakdown, shouldCreate };
      };

      if (getClubMode(slug) === "live") {
        const createdIds: number[] = [];
        for (const input of inputs) {
          const { cfg, presetBreakdown, shouldCreate } = buildPreset(input);
          const normalizedInput: CreateSessionInput = {
            ...input,
            type: effectiveRole === "member" ? "flash" : input.type,
            settlementConfig: null,
            createdBy: user?.id ?? null,
          };
          const newId = await createSessionDb(
            current.club.id,
            normalizedInput,
            user?.id
          );
          createdIds.push(newId);
          if (shouldCreate && cfg) {
            const { session: tempSession, snapshot: tempSnap } =
              createSessionInSnapshot(current, normalizedInput);
            const snapForSettlement: ClubSnapshot = {
              ...tempSnap,
              sessions: tempSnap.sessions.map((s) =>
                s.id === tempSession.id ? { ...tempSession, id: newId } : s
              ),
            };
            const { settlement, items } = upsertSettlementInSnapshot(
              snapForSettlement,
              {
                sessionId: newId,
                breakdown: presetBreakdown,
                mode:
                  cfg.splitMode ??
                  ((normalizedInput.guestFee ?? 0) > 0
                    ? "guest_fixed"
                    : "equal"),
                roundingUnit: cfg.roundingUnit ?? 100,
                roundingMode: "ceil",
                bankInfo: cfg.bankInfo ?? "",
                kakaopayLink:
                  cfg.kakaopayLink ?? current.club.kakaopayLink ?? "",
                guestFixedFee: normalizedInput.guestFee ?? 0,
              }
            );
            await upsertSettlementDb(settlement, items);
          }
        }
        const refreshed = await refreshClub(slug, { silent: true });
        return createdIds
          .map((id) => refreshed?.sessions.find((s) => s.id === id))
          .filter((s): s is TennisSession => Boolean(s));
      }

      let nextSnapshot = current;
      const createdSessions: TennisSession[] = [];
      for (const input of inputs) {
        const { cfg, presetBreakdown, shouldCreate } = buildPreset(input);
        const normalizedInput: CreateSessionInput = {
          ...input,
          type: effectiveRole === "member" ? "flash" : input.type,
          settlementConfig: null,
          createdBy: user?.id ?? demoCreatorTag,
          createdByMemberId: demoCreatorMember?.id ?? null,
          createdByName: demoCreatorMember?.nickname ?? null,
        };
        const createdRes = createSessionInSnapshot(nextSnapshot, normalizedInput);
        nextSnapshot = createdRes.snapshot;
        if (shouldCreate && cfg) {
          nextSnapshot = upsertSettlementInSnapshot(nextSnapshot, {
            sessionId: createdRes.session.id,
            breakdown: presetBreakdown,
            mode:
              cfg.splitMode ??
              ((normalizedInput.guestFee ?? 0) > 0 ? "guest_fixed" : "equal"),
            roundingUnit: cfg.roundingUnit ?? 100,
            roundingMode: "ceil",
            bankInfo: cfg.bankInfo ?? "",
            kakaopayLink: cfg.kakaopayLink ?? current.club.kakaopayLink ?? "",
            guestFixedFee: normalizedInput.guestFee ?? 0,
          }).snapshot;
        }
        createdSessions.push(createdRes.session);
      }
      persistSnapshots({ ...snapshots, [slug]: nextSnapshot });
      return createdSessions;
    },
    [
      requireSnapshot,
      getEffectiveRole,
      getClubMode,
      activeMemberId,
      user?.id,
      refreshClub,
      snapshots,
      persistSnapshots,
    ]
  );

  const updateSession = useCallback(
    async (
      slug: string,
      sessionId: number,
      input: UpdateSessionInput
    ): Promise<TennisSession> => {
      const current = requireSnapshot(slug);
      const effectiveRole = getEffectiveRole(slug);
      if (effectiveRole !== "admin" && effectiveRole !== "member") {
        throw new Error("모임을 수정할 권한이 없습니다.");
      }

      const cfg = input.feeType === "split_n" ? input.settlementConfig : null;
      const presetBreakdown = cfg
        ? [
            {
              label: `코트 대관비 (${input.courtCount}면)`,
              amount: Math.max(0, Math.floor(cfg.courtFee ?? 0)),
            },
            {
              label: "새 테니스볼",
              amount: Math.max(0, Math.floor(cfg.ballFee ?? 0)),
            },
            {
              label: "야간 조명료",
              amount: Math.max(0, Math.floor(cfg.lightFee ?? 0)),
            },
            {
              label: "기타 비용",
              amount: Math.max(0, Math.floor(cfg.extraFee ?? 0)),
            },
          ].filter((b) => b.amount > 0)
        : [];
      const existingSession = current.sessions.find((s) => s.id === sessionId);
      const isExistingCanceled = existingSession?.status === "canceled";
      const existingSessionSettlement = current.settlements.find(
        (s) => s.sessionId === sessionId
      );
      const hasBlockingPaidItems = existingSessionSettlement
        ? getBlockingPaidSettlementItems(
            current.settlementItems,
            current.participants,
            existingSessionSettlement.id
          ).length > 0
        : false;
      const shouldSyncSettlement =
        !isExistingCanceled &&
        !hasBlockingPaidItems &&
        input.feeType === "split_n" &&
        Boolean(cfg) &&
        (presetBreakdown.length > 0 ||
          Boolean(cfg?.bankInfo?.trim()) ||
          cfg?.splitMode === "guest_fixed" ||
          (input.guestFee ?? 0) > 0 ||
          Boolean(existingSessionSettlement));

      const normalizedInput: UpdateSessionInput = {
        ...input,
        type: effectiveRole === "member" ? "flash" : input.type,
        settlementConfig: null,
      };

      if (getClubMode(slug) === "live") {
        await updateSessionDb(sessionId, normalizedInput);
        if (shouldSyncSettlement && cfg) {
          const updatedLocal = updateSessionInSnapshot(
            current,
            sessionId,
            normalizedInput
          ).snapshot;
          const existingSettlement = updatedLocal.settlements.find(
            (s) => s.sessionId === sessionId
          );
          const weights: Record<number, number> = {};
          const includedPostCanceledIds: number[] = [];
          if (existingSettlement) {
            const pMap = new Map(updatedLocal.participants.map((p) => [p.id, p]));
            updatedLocal.settlementItems
              .filter((i) => i.settlementId === existingSettlement.id)
              .forEach((i) => {
                weights[i.participantId] = i.weight;
                if (isPostCanceledParticipant(pMap.get(i.participantId))) {
                  includedPostCanceledIds.push(i.participantId);
                }
              });
          }
          const { settlement, items } = upsertSettlementInSnapshot(updatedLocal, {
            sessionId,
            breakdown: presetBreakdown,
            mode:
              cfg.splitMode ??
              ((normalizedInput.guestFee ?? 0) > 0 ? "guest_fixed" : "equal"),
            roundingUnit: cfg.roundingUnit ?? 100,
            roundingMode: "ceil",
            bankInfo: cfg.bankInfo ?? "",
            participantWeights: weights,
            guestFixedFee: normalizedInput.guestFee ?? 0,
            includedPostCanceledIds,
          });
          await upsertSettlementDb(settlement, items);
        }
        const refreshedSnapshot = await refreshClub(slug, { silent: true });
        const found = refreshedSnapshot?.sessions.find((s) => s.id === sessionId);
        if (found) return found;
        return updateSessionInSnapshot(current, sessionId, normalizedInput).session;
      }

      const updatedRes = updateSessionInSnapshot(current, sessionId, normalizedInput);
      let nextSnapshot = updatedRes.snapshot;
      if (shouldSyncSettlement && cfg) {
        const existingSettlement = nextSnapshot.settlements.find(
          (s) => s.sessionId === sessionId
        );
        const weights: Record<number, number> = {};
        const includedPostCanceledIds: number[] = [];
        if (existingSettlement) {
          const pMap = new Map(nextSnapshot.participants.map((p) => [p.id, p]));
          nextSnapshot.settlementItems
            .filter((i) => i.settlementId === existingSettlement.id)
            .forEach((i) => {
              weights[i.participantId] = i.weight;
              if (isPostCanceledParticipant(pMap.get(i.participantId))) {
                includedPostCanceledIds.push(i.participantId);
              }
            });
        }
        nextSnapshot = upsertSettlementInSnapshot(nextSnapshot, {
          sessionId,
          breakdown: presetBreakdown,
          mode:
            cfg.splitMode ??
            ((normalizedInput.guestFee ?? 0) > 0 ? "guest_fixed" : "equal"),
          roundingUnit: cfg.roundingUnit ?? 100,
          roundingMode: "ceil",
          bankInfo: cfg.bankInfo ?? "",
          participantWeights: weights,
          guestFixedFee: normalizedInput.guestFee ?? 0,
          includedPostCanceledIds,
        }).snapshot;
      }
      persistSnapshots({ ...snapshots, [slug]: nextSnapshot });
      return updatedRes.session;
    },
    [
      requireSnapshot,
      getEffectiveRole,
      getClubMode,
      refreshClub,
      snapshots,
      persistSnapshots,
    ]
  );

  const updateSessionStatus = useCallback(
    async (
      slug: string,
      sessionId: number,
      status: SessionStatus,
      cancelReason?: string
    ) => {
      const current = requireSnapshot(slug);
      const updated = updateSessionStatusInSnapshot(
        current,
        sessionId,
        status,
        cancelReason
      );
      if (getClubMode(slug) === "live") {
        await runOptimisticLiveMutation(slug, updated, () =>
          updateSessionStatusDb(sessionId, status, cancelReason)
        );
        return;
      }
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [getClubMode, runOptimisticLiveMutation, requireSnapshot, snapshots, persistSnapshots]
  );

  const joinSession = useCallback(
    async (slug: string, sessionId: number, memberId?: number) => {
      if (getClubMode(slug) === "live") {
        const res = await joinSessionDb(sessionId);
        await refreshClub(slug, { silent: true });
        return { outcome: res.status, waitlistOrder: res.waitlistOrder };
      }
      const current = requireSnapshot(slug);
      const targetMemberId = memberId ?? activeMemberId;
      const result = joinSessionInSnapshot(current, sessionId, targetMemberId);
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return {
        outcome: result.outcome,
        waitlistOrder: result.participant.waitlistOrder ?? null,
      };
    },
    [getClubMode, refreshClub, requireSnapshot, activeMemberId, snapshots, persistSnapshots]
  );

  const cancelParticipation = useCallback(
    async (
      slug: string,
      sessionId: number,
      participantId: number,
      isSelfCancel = false
    ) => {
      const current = requireSnapshot(slug);
      const target = current.participants.find((p) => p.id === participantId);
      const canceledName = target?.displayName ?? "참가자";

      if (getClubMode(slug) === "live") {
        const res = isSelfCancel
          ? await cancelSelfSessionDb(sessionId)
          : await adminCancelParticipantDb(sessionId, participantId);
        await refreshClub(slug, { silent: true });
        return {
          canceledName,
          promotedName: res.promotedDisplayName,
          cancelNoticeStatus: res.cancelNoticeStatus,
        };
      }

      const result = cancelParticipationInSnapshot(current, sessionId, participantId);
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return {
        canceledName: result.canceled.displayName,
        promotedName: result.promoted?.displayName ?? null,
        cancelNoticeStatus: result.canceled.cancelStatus ?? "none",
      };
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const submitGuestRequest = useCallback(
    async (slug: string, input: SubmitGuestRequestInput) => {
      const current = requireSnapshot(slug);
      if (getClubMode(slug) === "live") {
        if (!user) {
          throw new Error("로그인 후 게스트 신청이 가능합니다.");
        }
        await submitGuestRequestDb(current.club.id, input);
        await refreshClub(slug);
        return;
      }
      if (getEffectiveRole(slug) === "anonymous") {
        throw new Error("게스트 신청을 테스트하려면 상단 시점을 '게스트' 이상으로 선택해 주세요.");
      }
      const result = submitGuestRequestInSnapshot(current, {
        ...input,
        userId: input.isProxyByMember ? null : (user?.id ?? null),
      });
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
    },
    [requireSnapshot, getClubMode, getEffectiveRole, user, refreshClub, snapshots, persistSnapshots]
  );

  const reviewGuestRequest = useCallback(
    async (slug: string, requestId: number, decision: "approved" | "rejected") => {
      const current = requireSnapshot(slug);
      if (getClubMode(slug) === "live") {
        const req = current.guestRequests.find((g) => g.id === requestId);
        if (!req) throw new Error("게스트 신청 내역을 찾을 수 없습니다.");
        const session = current.sessions.find((s) => s.id === req.sessionId);
        const confirmedCount = current.participants.filter(
          (p) => p.sessionId === req.sessionId && p.status === "confirmed"
        ).length;
        const res = await reviewGuestRequestDb(
          req,
          decision,
          session?.capacity ?? 8,
          confirmedCount,
          user?.id
        );
        await refreshClub(slug);
        return {
          requestName: req.name,
          addedStatus: res.addedStatus,
          waitlistOrder: res.waitlistOrder,
        };
      }

      const result = reviewGuestRequestInSnapshot(current, requestId, decision);
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return {
        requestName: result.request.name,
        addedStatus: (result.addedParticipant?.status === "waitlisted"
          ? "waitlisted"
          : result.addedParticipant
            ? "confirmed"
            : null) as "confirmed" | "waitlisted" | null,
        waitlistOrder: result.addedParticipant?.waitlistOrder ?? null,
      };
    },
    [requireSnapshot, getClubMode, user?.id, refreshClub, snapshots, persistSnapshots]
  );

  const generateBracket = useCallback(
    async (
      slug: string,
      sessionId: number,
      options: {
        format: MatchFormat;
        rounds: number;
        courtCount: number;
        seed?: number;
        allowOverwriteScored?: boolean;
      }
    ) => {
      const current = requireSnapshot(slug);
      const effectiveRole = assertCanManageBracket(slug, current, sessionId);
      const scoredCount = countSessionScoredMatches(current.matches, sessionId);
      if (scoredCount > 0 && options.allowOverwriteScored && effectiveRole !== "admin") {
        throw new Error("점수가 기록된 대진표 초기화는 운영진만 실행할 수 있습니다.");
      }
      const confirmed = current.participants.filter(
        (p) => p.sessionId === sessionId && p.status === "confirmed"
      );
      const memberMap = new Map(current.members.map((m) => [m.id, m]));

      const players: BracketPlayerInput[] = confirmed.map((p) => {
        const member = p.memberId != null ? memberMap.get(p.memberId) : undefined;
        return {
          participantId: p.id,
          memberId: p.memberId ?? null,
          displayName: p.displayName,
          gender: p.gender,
          ntrp: p.ntrp,
          eloRating: member ? member.eloRating : ntrpToInitialElo(p.ntrp),
          availableFromRound: p.availableFromRound ?? null,
          availableUntilRound: p.availableUntilRound ?? null,
        };
      });

      const startMatchId =
        current.matches.reduce((max, m) => Math.max(max, m.id), 0) + 1;

      if (scoredCount > 0 && !options.allowOverwriteScored) {
        const lockedMatches = current.matches.filter(
          (m) => m.sessionId === sessionId && isMatchScored(m)
        );
        const newMatches = generateBracketMatches(players, {
          sessionId,
          format: options.format,
          rounds: options.rounds,
          courtCount: options.courtCount,
          startMatchId,
          seed: options.seed,
          lockedMatches,
        });
        const combinedMatches = [...lockedMatches, ...newMatches];
        const fairness = summarizeBracketFairness(players, combinedMatches);

        if (getClubMode(slug) === "live") {
          await replaceUnscoredBracketDb(sessionId, newMatches);
          await refreshClub(slug);
          return {
            matches: combinedMatches,
            fairness,
            generatedCount: newMatches.length,
            preservedCount: lockedMatches.length,
          };
        }

        const updated = replaceUnscoredSessionMatchesInSnapshot(
          current,
          sessionId,
          newMatches
        );
        persistSnapshots({ ...snapshots, [slug]: updated });
        return {
          matches: combinedMatches,
          fairness,
          generatedCount: newMatches.length,
          preservedCount: lockedMatches.length,
        };
      }

      const matches = generateBracketMatches(players, {
        sessionId,
        format: options.format,
        rounds: options.rounds,
        courtCount: options.courtCount,
        startMatchId,
        seed: options.seed,
      });

      const fairness = summarizeBracketFairness(players, matches);

      if (getClubMode(slug) === "live") {
        await replaceBracketDb(sessionId, matches);
        await refreshClub(slug);
        return {
          matches,
          fairness,
          generatedCount: matches.length,
          preservedCount: 0,
        };
      }

      const updated = replaceSessionMatchesInSnapshot(current, sessionId, matches);
      persistSnapshots({ ...snapshots, [slug]: updated });
      return {
        matches,
        fairness,
        generatedCount: matches.length,
        preservedCount: 0,
      };
    },
    [
      assertCanManageBracket,
      requireSnapshot,
      getClubMode,
      refreshClub,
      snapshots,
      persistSnapshots,
    ]
  );

  const recordMatchScore = useCallback(
    async (slug: string, matchId: number, teamAScore: number, teamBScore: number) => {
      const current = requireSnapshot(slug);
      const targetMatch = current.matches.find((m) => m.id === matchId);
      if (!targetMatch) {
        throw new Error("경기를 찾을 수 없습니다.");
      }
      assertCanManageBracket(slug, current, targetMatch.sessionId);

      const result = recordMatchScoreInSnapshot(
        current,
        matchId,
        teamAScore,
        teamBScore
      );

      if (getClubMode(slug) === "live") {
        await runOptimisticLiveMutation(slug, result.snapshot, () =>
          recordMatchScoreDb(
            current.club.id,
            targetMatch.sessionId,
            matchId,
            teamAScore,
            teamBScore,
            result.snapshot.members,
            result.match.eloApplied ?? []
          )
        );
        return { deltaA: result.deltaA, deltaB: result.deltaB };
      }

      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return {
        deltaA: result.deltaA,
        deltaB: result.deltaB,
      };
    },
    [
      assertCanManageBracket,
      requireSnapshot,
      getClubMode,
      runOptimisticLiveMutation,
      snapshots,
      persistSnapshots,
    ]
  );

  const addManualMatch = useCallback(
    async (slug: string, sessionId: number, input: UpsertManualMatchInput) => {
      const current = requireSnapshot(slug);
      assertCanManageBracket(slug, current, sessionId);
      const result = addManualMatchInSnapshot(current, sessionId, input);

      if (getClubMode(slug) === "live") {
        await addMatchDb(sessionId, result.created);
        await refreshClub(slug, { silent: true });
        return result.created;
      }

      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return result.created;
    },
    [
      assertCanManageBracket,
      requireSnapshot,
      getClubMode,
      refreshClub,
      snapshots,
      persistSnapshots,
    ]
  );

  const updateBracketMatch = useCallback(
    async (slug: string, matchId: number, input: UpsertManualMatchInput) => {
      const current = requireSnapshot(slug);
      const targetMatch = current.matches.find((m) => m.id === matchId);
      if (!targetMatch) {
        throw new Error("경기를 찾을 수 없습니다.");
      }
      assertCanManageBracket(slug, current, targetMatch.sessionId);

      const result = updateMatchInSnapshot(current, matchId, input);

      if (getClubMode(slug) === "live") {
        await updateMatchDb(
          current.club.id,
          matchId,
          result.match,
          result.snapshot.members
        );
        await refreshClub(slug, { silent: true });
        return result.match;
      }

      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return result.match;
    },
    [
      assertCanManageBracket,
      requireSnapshot,
      getClubMode,
      refreshClub,
      snapshots,
      persistSnapshots,
    ]
  );

  const deleteBracketMatch = useCallback(
    async (slug: string, matchId: number) => {
      const current = requireSnapshot(slug);
      const targetMatch = current.matches.find((m) => m.id === matchId);
      if (!targetMatch) {
        throw new Error("경기를 찾을 수 없습니다.");
      }
      assertCanManageBracket(slug, current, targetMatch.sessionId);

      const updated = deleteMatchInSnapshot(current, matchId);

      if (getClubMode(slug) === "live") {
        await deleteMatchDb(targetMatch.sessionId, matchId);
        await refreshClub(slug, { silent: true });
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [
      assertCanManageBracket,
      requireSnapshot,
      getClubMode,
      refreshClub,
      snapshots,
      persistSnapshots,
    ]
  );

  const updateParticipantAttendance = useCallback(
    async (
      slug: string,
      participantId: number,
      input: UpdateParticipantAttendanceInput
    ) => {
      const current = requireSnapshot(slug);
      const participant = current.participants.find((p) => p.id === participantId);
      if (!participant) {
        throw new Error("참가자 정보를 찾을 수 없습니다.");
      }
      assertCanManageBracket(slug, current, participant.sessionId);

      const updated = updateParticipantAttendanceInSnapshot(
        current,
        participantId,
        input
      );
      const normalized = updated.participants.find((p) => p.id === participantId)!;

      if (getClubMode(slug) === "live") {
        await updateParticipantAttendanceDb(participantId, {
          lateStatus: normalized.lateStatus ?? "none",
          earlyLeaveStatus: normalized.earlyLeaveStatus ?? "none",
          availableFromRound: normalized.availableFromRound ?? null,
          availableUntilRound: normalized.availableUntilRound ?? null,
        });
        await refreshClub(slug);
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [
      assertCanManageBracket,
      requireSnapshot,
      getClubMode,
      refreshClub,
      snapshots,
      persistSnapshots,
    ]
  );

  const setParticipantAttendanceNotice = useCallback(
    async (
      slug: string,
      participantId: number,
      input: SetParticipantAttendanceNoticeInput
    ): Promise<UpdateParticipantAttendanceInput> => {
      const current = requireSnapshot(slug);
      const participant = current.participants.find((p) => p.id === participantId);
      if (!participant) {
        throw new Error("참가자 정보를 찾을 수 없습니다.");
      }
      const session =
        current.sessions.find((s) => s.id === participant.sessionId) ?? null;
      if (!session) {
        throw new Error("모임 정보를 찾을 수 없습니다.");
      }
      if (session.status === "canceled") {
        throw new Error("취소된 모임은 지참·조퇴를 변경할 수 없습니다.");
      }

      const effectiveRole = getEffectiveRole(slug);
      const mode = getClubMode(slug);
      const myMemberId =
        mode === "live" ? (liveMyMembers[slug]?.id ?? null) : activeMemberId;
      const canManage = canManageSessionBracket({
        role: effectiveRole,
        participants: current.participants,
        sessionId: session.id,
        myMemberId,
        session,
      });

      if (!canManage) {
        const isConfirmedSelfMember =
          participant.status === "confirmed" &&
          participant.memberId != null &&
          participant.memberId === myMemberId;
        const guestReq =
          participant.guestRequestId != null
            ? current.guestRequests.find((g) => g.id === participant.guestRequestId)
            : undefined;
        const isConfirmedSelfGuest =
          participant.status === "confirmed" &&
          participant.isGuest &&
          (mode === "demo"
            ? effectiveRole === "guest"
            : Boolean(user?.id && guestReq?.userId === user.id));

        if (
          !(isConfirmedSelfMember || isConfirmedSelfGuest) ||
          !isBeforePreNoticeDeadline(session, current.club)
        ) {
          throw new Error(
            "사전 지참·조퇴 마감 시간 전 본인만 예정을 등록할 수 있습니다."
          );
        }
      }

      const { snapshot: updated, resolved } =
        setParticipantAttendanceNoticeInSnapshot(current, participantId, input);

      if (mode === "live") {
        await setParticipantAttendanceNoticeDb(participantId, input, resolved);
        await refreshClub(slug);
        return resolved;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
      return resolved;
    },
    [
      requireSnapshot,
      getEffectiveRole,
      getClubMode,
      liveMyMembers,
      activeMemberId,
      user?.id,
      refreshClub,
      snapshots,
      persistSnapshots,
    ]
  );

  const upsertSettlement = useCallback(
    async (slug: string, input: UpsertSettlementInput) => {
      const current = requireSnapshot(slug);
      const result = upsertSettlementInSnapshot(current, input);

      if (getClubMode(slug) === "live") {
        await upsertSettlementDb(result.settlement, result.items);
        await refreshClub(slug, { silent: true });
        return {
          totalAmount: result.settlement.totalAmount,
          itemCount: result.items.length,
        };
      }

      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return {
        totalAmount: result.settlement.totalAmount,
        itemCount: result.items.length,
      };
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const toggleSettlementItemPaid = useCallback(
    async (slug: string, settlementId: number, itemId: number) => {
      const current = requireSnapshot(slug);
      const updated = toggleSettlementItemPaidInSnapshot(current, settlementId, itemId);

      if (getClubMode(slug) === "live") {
        const updatedItem = updated.settlementItems.find((i) => i.id === itemId);
        const updatedSettlement = updated.settlements.find((s) => s.id === settlementId);
        await runOptimisticLiveMutation(slug, updated, () =>
          toggleSettlementItemPaidDb(
            settlementId,
            itemId,
            Boolean(updatedItem?.isPaid),
            updatedSettlement?.status === "settled"
          )
        );
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, runOptimisticLiveMutation, snapshots, persistSnapshots]
  );

  const deleteSettlementItem = useCallback(
    async (slug: string, settlementId: number, itemId: number) => {
      const current = requireSnapshot(slug);
      const updated = deleteSettlementItemInSnapshot(current, settlementId, itemId);

      if (getClubMode(slug) === "live") {
        const updatedSettlement = updated.settlements.find((s) => s.id === settlementId);
        await runOptimisticLiveMutation(slug, updated, () =>
          deleteSettlementItemDb(
            settlementId,
            itemId,
            updatedSettlement?.status === "settled"
          )
        );
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, runOptimisticLiveMutation, snapshots, persistSnapshots]
  );

  const updateSettlementItemAmount = useCallback(
    async (
      slug: string,
      settlementId: number,
      itemId: number,
      amount: number
    ) => {
      const current = requireSnapshot(slug);
      const updated = updateSettlementItemAmountInSnapshot(
        current,
        settlementId,
        itemId,
        amount
      );

      if (getClubMode(slug) === "live") {
        await runOptimisticLiveMutation(slug, updated, () =>
          updateSettlementItemAmountDb(itemId, amount)
        );
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, runOptimisticLiveMutation, snapshots, persistSnapshots]
  );

  const addSettlementItem = useCallback(
    async (
      slug: string,
      settlementId: number,
      participantId: number,
      amount: number
    ) => {
      const current = requireSnapshot(slug);
      const result = addSettlementItemInSnapshot(
        current,
        settlementId,
        participantId,
        amount
      );
      if (getClubMode(slug) === "live") {
        const participant = current.participants.find(
          (p) => p.id === participantId
        );
        if (!participant) {
          throw new Error("해당 모임의 참가자를 찾을 수 없습니다.");
        }
        await addSettlementItemDb(settlementId, participant, result.item.amount);
        await refreshClub(slug, { silent: true });
        return;
      }
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const requestSettlementPayment = useCallback(
    async (slug: string, settlementId: number, itemId: number) => {
      const current = requireSnapshot(slug);
      const updated = requestSettlementPaymentInSnapshot(current, settlementId, itemId);
      if (getClubMode(slug) === "live") {
        await runOptimisticLiveMutation(slug, updated, () =>
          requestSettlementPaymentDb(itemId)
        );
        return;
      }
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [getClubMode, runOptimisticLiveMutation, requireSnapshot, snapshots, persistSnapshots]
  );

  const applyDepositMatches = useCallback(
    async (slug: string, settlementId: number, itemIds: number[]) => {
      const current = requireSnapshot(slug);
      const updated = applyDepositMatchesInSnapshot(current, settlementId, itemIds);

      if (getClubMode(slug) === "live") {
        const updatedSettlement = updated.settlements.find((s) => s.id === settlementId);
        await runOptimisticLiveMutation(slug, updated, () =>
          applyDepositMatchesDb(
            settlementId,
            itemIds,
            updatedSettlement?.status === "settled"
          )
        );
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, runOptimisticLiveMutation, snapshots, persistSnapshots]
  );

  const toggleMembershipDue = useCallback(
    async (slug: string, dueId: number) => {
      const current = requireSnapshot(slug);
      const updated = toggleMembershipDueInSnapshot(current, dueId);

      if (getClubMode(slug) === "live") {
        const nextDue = updated.membershipDues.find((d) => d.id === dueId);
        await runOptimisticLiveMutation(slug, updated, () =>
          toggleMembershipDueDb(dueId, Boolean(nextDue?.isPaid))
        );
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, runOptimisticLiveMutation, snapshots, persistSnapshots]
  );

  const applyDuesDepositMatches = useCallback(
    async (slug: string, dueIds: number[]) => {
      if (dueIds.length === 0) return;
      const current = requireSnapshot(slug);
      const updated = applyDuesDepositMatchesInSnapshot(current, dueIds);

      if (getClubMode(slug) === "live") {
        await runOptimisticLiveMutation(slug, updated, () =>
          applyDuesDepositMatchesDb(dueIds)
        );
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, runOptimisticLiveMutation, snapshots, persistSnapshots]
  );

  const requestMembershipDuePayment = useCallback(
    async (slug: string, dueId: number) => {
      const current = requireSnapshot(slug);
      const updated = requestMembershipDuePaymentInSnapshot(current, dueId);

      if (getClubMode(slug) === "live") {
        await runOptimisticLiveMutation(slug, updated, () =>
          requestMembershipDuePaymentDb(dueId)
        );
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, runOptimisticLiveMutation, snapshots, persistSnapshots]
  );

  const updateMembershipDue = useCallback(
    async (
      slug: string,
      dueId: number,
      input: { amount?: number; note?: string }
    ) => {
      const current = requireSnapshot(slug);
      const updated = updateMembershipDueInSnapshot(current, dueId, input);

      if (getClubMode(slug) === "live") {
        await runOptimisticLiveMutation(slug, updated, () =>
          updateMembershipDueDb(dueId, input)
        );
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, runOptimisticLiveMutation, snapshots, persistSnapshots]
  );

  const bulkUpdatePeriodDuesAmount = useCallback(
    async (
      slug: string,
      periodKey: string,
      amount: number,
      onlyUnpaid = true
    ) => {
      const current = requireSnapshot(slug);
      const { snapshot: updated, updatedCount } =
        bulkUpdatePeriodDuesAmountInSnapshot(current, periodKey, amount, onlyUnpaid);

      if (getClubMode(slug) === "live") {
        await bulkUpdatePeriodDuesAmountDb(
          current.club.id,
          periodKey,
          amount,
          onlyUnpaid
        );
        await refreshClub(slug);
        return updatedCount;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
      return updatedCount;
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const addMemberToDuesPeriod = useCallback(
    async (
      slug: string,
      periodKey: string,
      memberId: number,
      amount: number,
      note = ""
    ) => {
      const current = requireSnapshot(slug);
      const { snapshot: updated } = addMemberToDuesPeriodInSnapshot(
        current,
        periodKey,
        memberId,
        amount,
        note
      );

      if (getClubMode(slug) === "live") {
        await addMemberToDuesPeriodDb(
          current.club.id,
          periodKey,
          memberId,
          amount,
          note
        );
        await refreshClub(slug);
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const removeMembershipDue = useCallback(
    async (slug: string, dueId: number) => {
      const current = requireSnapshot(slug);
      const updated = removeMembershipDueInSnapshot(current, dueId);

      if (getClubMode(slug) === "live") {
        await removeMembershipDueDb(dueId);
        await refreshClub(slug);
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const addClubLedgerEntry = useCallback(
    async (slug: string, input: CreateLedgerEntryInput) => {
      const current = requireSnapshot(slug);
      const { snapshot: updated } = addClubLedgerEntryInSnapshot(current, input);

      if (getClubMode(slug) === "live") {
        await addClubLedgerEntryDb(current.club.id, user?.id ?? null, input);
        await refreshClub(slug);
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, user?.id, refreshClub, snapshots, persistSnapshots]
  );

  const addClubLedgerEntriesBulk = useCallback(
    async (slug: string, inputs: CreateLedgerEntryInput[]): Promise<number> => {
      const current = requireSnapshot(slug);
      const { snapshot: updated, created } = addClubLedgerEntriesBulkInSnapshot(
        current,
        inputs
      );

      if (getClubMode(slug) === "live") {
        await addClubLedgerEntriesBulkDb(current.club.id, user?.id ?? null, inputs);
        await refreshClub(slug);
        return created.length;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
      return created.length;
    },
    [requireSnapshot, getClubMode, user?.id, refreshClub, snapshots, persistSnapshots]
  );

  const deleteClubLedgerEntry = useCallback(
    async (slug: string, entryId: number) => {
      const current = requireSnapshot(slug);
      const updated = deleteClubLedgerEntryInSnapshot(current, entryId);

      if (getClubMode(slug) === "live") {
        await deleteClubLedgerEntryDb(entryId);
        await refreshClub(slug);
        return;
      }

      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const createMembershipDuesPeriod = useCallback(
    async (slug: string, periodKey: string, amount: number) => {
      const current = requireSnapshot(slug);
      const result = createMembershipDuesPeriodInSnapshot(current, periodKey, amount);

      if (getClubMode(slug) === "live") {
        await createMembershipDuesPeriodDb(
          current.club.id,
          periodKey,
          current.members,
          amount
        );
        await refreshClub(slug);
        return result.created.length;
      }

      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return result.created.length;
    },
    [requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const createClubNotice = useCallback(
    async (
      slug: string,
      input: { title: string; content: string; isPinned?: boolean }
    ) => {
      if (getEffectiveRole(slug) !== "admin") {
        throw new Error("공지사항은 운영진만 작성할 수 있습니다.");
      }
      const current = requireSnapshot(slug);
      if (getClubMode(slug) === "live") {
        const myMember = liveMyMembers[slug];
        await createClubNoticeDb(current.club.id, {
          ...input,
          authorName: myMember?.nickname || authDisplayName || "운영진",
          authorMemberId: myMember?.id ?? null,
          authorUserId: user?.id ?? null,
        });
        await refreshClub(slug);
        return;
      }
      const author =
        current.members.find((m) => m.id === activeMemberId) ??
        current.members.find((m) => m.role === "owner" || m.role === "admin");
      const { snapshot } = createClubNoticeInSnapshot(current, {
        ...input,
        authorName: author?.nickname || "운영진",
        authorMemberId: author?.id ?? null,
      });
      persistSnapshots({ ...snapshots, [slug]: snapshot });
    },
    [
      getEffectiveRole,
      requireSnapshot,
      getClubMode,
      liveMyMembers,
      authDisplayName,
      user?.id,
      refreshClub,
      activeMemberId,
      snapshots,
      persistSnapshots,
    ]
  );

  const updateClubNotice = useCallback(
    async (
      slug: string,
      noticeId: number,
      input: { title?: string; content?: string; isPinned?: boolean }
    ) => {
      if (getEffectiveRole(slug) !== "admin") {
        throw new Error("공지사항은 운영진만 수정할 수 있습니다.");
      }
      const current = requireSnapshot(slug);
      if (getClubMode(slug) === "live") {
        await updateClubNoticeDb(noticeId, input);
        await refreshClub(slug);
        return;
      }
      const updated = updateClubNoticeInSnapshot(current, noticeId, input);
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [getEffectiveRole, requireSnapshot, getClubMode, refreshClub, snapshots, persistSnapshots]
  );

  const deleteClubNotice = useCallback(
    async (slug: string, noticeId: number) => {
      if (getEffectiveRole(slug) !== "admin") {
        throw new Error("공지사항은 운영진만 삭제할 수 있습니다.");
      }
      const current = requireSnapshot(slug);
      const updated = deleteClubNoticeInSnapshot(current, noticeId);
      if (getClubMode(slug) === "live") {
        await runOptimisticLiveMutation(slug, updated, () =>
          deleteClubNoticeDb(noticeId)
        );
        return;
      }
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [getEffectiveRole, requireSnapshot, getClubMode, runOptimisticLiveMutation, snapshots, persistSnapshots]
  );

  const addSessionComment = useCallback(
    async (slug: string, sessionId: number, content: string) => {
      const effectiveRole = getEffectiveRole(slug);
      if (effectiveRole === "anonymous") {
        throw new Error("댓글을 작성하려면 먼저 로그인해 주세요.");
      }
      const current = requireSnapshot(slug);
      if (getClubMode(slug) === "live") {
        if (!user) {
          throw new Error("댓글을 작성하려면 먼저 카카오 로그인을 해주세요.");
        }
        const myMember = liveMyMembers[slug];
        const isActiveMember = Boolean(myMember && myMember.status === "active");
        const isAdmin = Boolean(
          isActiveMember && (myMember?.role === "owner" || myMember?.role === "admin")
        );
        const myGuestRequest = current.guestRequests.find(
          (g) => g.sessionId === sessionId && g.userId === user.id
        );
        const authorName = isActiveMember
          ? myMember?.nickname || authDisplayName || "회원"
          : myGuestRequest?.name ||
            userProfile.nickname.trim() ||
            authDisplayName ||
            "게스트";

        await addSessionCommentDb(current.club.id, sessionId, {
          content,
          authorName,
          authorMemberId: isActiveMember ? myMember?.id ?? null : null,
          authorUserId: user.id,
          isGuest: !isActiveMember,
          isAdmin,
        });
        await refreshClub(slug, { silent: true });
        return;
      }

      const activeDemoMember =
        effectiveRole === "guest"
          ? null
          : current.members.find((m) => m.id === activeMemberId) ??
            current.members.find((m) => m.status === "active") ??
            null;
      const authorName =
        effectiveRole === "guest"
          ? "게스트 체험"
          : activeDemoMember?.nickname || "회원";

      const { snapshot } = addSessionCommentInSnapshot(current, {
        sessionId,
        content,
        authorName,
        authorMemberId: activeDemoMember?.id ?? null,
        authorUserId: `demo:${effectiveRole}`,
        isGuest: effectiveRole === "guest",
        isAdmin: effectiveRole === "admin",
      });
      persistSnapshots({ ...snapshots, [slug]: snapshot });
    },
    [
      getEffectiveRole,
      requireSnapshot,
      getClubMode,
      user,
      liveMyMembers,
      authDisplayName,
      userProfile.nickname,
      refreshClub,
      activeMemberId,
      snapshots,
      persistSnapshots,
    ]
  );

  const deleteSessionComment = useCallback(
    async (slug: string, commentId: number) => {
      const effectiveRole = getEffectiveRole(slug);
      const current = requireSnapshot(slug);
      if (getClubMode(slug) === "live") {
        const updated = deleteSessionCommentInSnapshot(current, commentId);
        await runOptimisticLiveMutation(slug, updated, () =>
          deleteSessionCommentDb(commentId)
        );
        return;
      }
      const target = (current.sessionComments ?? []).find((c) => c.id === commentId);
      if (!target) return;
      const canDelete =
        effectiveRole === "admin" ||
        target.authorUserId === `demo:${effectiveRole}`;
      if (!canDelete) {
        throw new Error("본인이 작성한 댓글만 삭제할 수 있습니다.");
      }
      const updated = deleteSessionCommentInSnapshot(current, commentId);
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [getEffectiveRole, requireSnapshot, getClubMode, runOptimisticLiveMutation, snapshots, persistSnapshots]
  );

  const reportSessionComment = useCallback(
    async (
      slug: string,
      commentId: number,
      reason: CommentReportReason,
      detail?: string
    ) => {
      const effectiveRole = getEffectiveRole(slug);
      if (effectiveRole === "anonymous") {
        throw new Error("댓글을 신고하려면 먼저 로그인해 주세요.");
      }
      if (!isValidCommentReportReason(reason)) {
        throw new Error("유효한 신고 사유를 선택해 주세요.");
      }
      const current = requireSnapshot(slug);
      const target = (current.sessionComments ?? []).find((c) => c.id === commentId);
      if (getClubMode(slug) === "live") {
        if (!user) {
          throw new Error("댓글을 신고하려면 먼저 카카오 로그인을 해주세요.");
        }
        if (target && target.authorUserId === user.id) {
          throw new Error("본인이 작성한 댓글은 신고할 수 없습니다.");
        }
        await reportSessionCommentDb(commentId, reason, detail);
        return;
      }
      if (target && target.authorUserId === `demo:${effectiveRole}`) {
        throw new Error("본인이 작성한 댓글은 신고할 수 없습니다.");
      }
    },
    [getEffectiveRole, requireSnapshot, getClubMode, user]
  );

  const resetClubSnapshot = useCallback(
    (slug: string) => {
      const next = { ...snapshots };
      delete next[slug];
      persistSnapshots(next);
    },
    [snapshots, persistSnapshots]
  );

  const value = useMemo(
    () => ({
      role,
      setRole,
      activeMemberId,
      setActiveMemberId,
      customClubs,
      liveClubs,
      loadingClubSlug,
      refreshLiveClubs,
      ensureLiveClubsLoaded,
      ensureClubLoaded,
      refreshClub,
      getClubMode,
      getClubGateInfo,
      getMyMember,
      getEffectiveRole,
      createClub,
      createDemoClub,
      deleteClub,
      joinClub,
      updateClubSettings,
      updateMemberProfile,
      reviewMemberJoin,
      setMemberRole,
      transferClubOwner,
      setMemberStatus,
      resolveSnapshot,
      createSession,
      createSessionsBatch,
      updateSession,
      updateSessionStatus,
      joinSession,
      cancelParticipation,
      submitGuestRequest,
      reviewGuestRequest,
      generateBracket,
      recordMatchScore,
      addManualMatch,
      updateBracketMatch,
      deleteBracketMatch,
      updateParticipantAttendance,
      setParticipantAttendanceNotice,
      upsertSettlement,
      toggleSettlementItemPaid,
      deleteSettlementItem,
      updateSettlementItemAmount,
      addSettlementItem,
      requestSettlementPayment,
      applyDepositMatches,
      toggleMembershipDue,
      requestMembershipDuePayment,
      updateMembershipDue,
      bulkUpdatePeriodDuesAmount,
      addMemberToDuesPeriod,
      removeMembershipDue,
      applyDuesDepositMatches,
      createMembershipDuesPeriod,
      addClubLedgerEntry,
      addClubLedgerEntriesBulk,
      deleteClubLedgerEntry,
      createClubNotice,
      updateClubNotice,
      deleteClubNotice,
      addSessionComment,
      deleteSessionComment,
      reportSessionComment,
      resetClubSnapshot,
    }),
    [
      role,
      setRole,
      activeMemberId,
      setActiveMemberId,
      customClubs,
      liveClubs,
      loadingClubSlug,
      refreshLiveClubs,
      ensureLiveClubsLoaded,
      ensureClubLoaded,
      refreshClub,
      getClubMode,
      getClubGateInfo,
      getMyMember,
      getEffectiveRole,
      createClub,
      createDemoClub,
      deleteClub,
      joinClub,
      updateClubSettings,
      updateMemberProfile,
      reviewMemberJoin,
      setMemberRole,
      transferClubOwner,
      setMemberStatus,
      resolveSnapshot,
      createSession,
      createSessionsBatch,
      updateSession,
      updateSessionStatus,
      joinSession,
      cancelParticipation,
      submitGuestRequest,
      reviewGuestRequest,
      generateBracket,
      recordMatchScore,
      addManualMatch,
      updateBracketMatch,
      deleteBracketMatch,
      updateParticipantAttendance,
      setParticipantAttendanceNotice,
      upsertSettlement,
      toggleSettlementItemPaid,
      deleteSettlementItem,
      updateSettlementItemAmount,
      addSettlementItem,
      requestSettlementPayment,
      applyDepositMatches,
      toggleMembershipDue,
      requestMembershipDuePayment,
      updateMembershipDue,
      bulkUpdatePeriodDuesAmount,
      addMemberToDuesPeriod,
      removeMembershipDue,
      applyDuesDepositMatches,
      createMembershipDuesPeriod,
      addClubLedgerEntry,
      addClubLedgerEntriesBulk,
      deleteClubLedgerEntry,
      createClubNotice,
      updateClubNotice,
      deleteClubNotice,
      addSessionComment,
      deleteSessionComment,
      reportSessionComment,
      resetClubSnapshot,
    ]
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) {
    throw new Error("useAuth/useDemo must be used within DemoProvider");
  }
  return ctx;
}
