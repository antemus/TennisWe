"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  generateBracketMatches,
  summarizeBracketFairness,
  type BracketFairnessSummary,
  type BracketPlayerInput,
} from "@/lib/bracket/generator";
import { buildEmptyClubSnapshot, getDemoClubSnapshot } from "@/lib/demo-data";
import {
  ntrpToInitialElo,
  recordMatchScoreInSnapshot,
  replaceSessionMatchesInSnapshot,
} from "@/lib/elo";
import {
  cancelParticipationInSnapshot,
  createSessionInSnapshot,
  joinSessionInSnapshot,
  reviewGuestRequestInSnapshot,
  submitGuestRequestInSnapshot,
  updateSessionStatusInSnapshot,
  type CreateSessionInput,
  type SubmitGuestRequestInput,
} from "@/lib/session-engine";
import {
  applyDepositMatchesInSnapshot,
  createMembershipDuesPeriodInSnapshot,
  requestSettlementPaymentInSnapshot,
  toggleMembershipDueInSnapshot,
  toggleSettlementItemPaidInSnapshot,
  upsertSettlementInSnapshot,
  type UpsertSettlementInput,
} from "@/lib/settlement";
import { slugifyClubName } from "@/lib/utils";
import type {
  Club,
  ClubSnapshot,
  DemoRole,
  GuestRequest,
  Match,
  MatchFormat,
  MembershipDue,
  SessionParticipant,
  SessionStatus,
  Settlement,
  SettlementItem,
  TennisSession,
} from "@/types/domain";

const CUSTOM_CLUBS_KEY = "tenniswe_custom_clubs_v1";
const ROLE_STORAGE_KEY = "tenniswe_demo_role_v1";
const SNAPSHOTS_STORAGE_KEY = "tenniswe_club_snapshots_v1";
const ACTIVE_MEMBER_STORAGE_KEY = "tenniswe_active_member_v1";

interface CreateClubInput {
  name: string;
  description: string;
  bankName?: string;
  bankAccount?: string;
  bankHolder?: string;
}

interface DemoContextValue {
  role: DemoRole;
  setRole: (role: DemoRole) => void;
  activeMemberId: number;
  setActiveMemberId: (memberId: number) => void;
  customClubs: Club[];
  createDemoClub: (input: CreateClubInput) => Club;
  resolveSnapshot: (slug: string) => ClubSnapshot | null;
  createSession: (slug: string, input: CreateSessionInput) => TennisSession;
  updateSessionStatus: (slug: string, sessionId: number, status: SessionStatus) => void;
  joinSession: (
    slug: string,
    sessionId: number,
    memberId?: number
  ) => {
    participant: SessionParticipant;
    outcome: "confirmed" | "waitlisted" | "already_joined";
  };
  cancelParticipation: (
    slug: string,
    sessionId: number,
    participantId: number
  ) => {
    canceled: SessionParticipant;
    promoted: SessionParticipant | null;
  };
  submitGuestRequest: (slug: string, input: SubmitGuestRequestInput) => GuestRequest;
  reviewGuestRequest: (
    slug: string,
    requestId: number,
    decision: "approved" | "rejected"
  ) => {
    request: GuestRequest;
    addedParticipant: SessionParticipant | null;
  };
  generateBracket: (
    slug: string,
    sessionId: number,
    options: { format: MatchFormat; rounds: number; courtCount: number; seed?: number }
  ) => {
    matches: Match[];
    fairness: BracketFairnessSummary;
  };
  recordMatchScore: (
    slug: string,
    matchId: number,
    teamAScore: number,
    teamBScore: number
  ) => {
    match: Match;
    deltaA: number;
    deltaB: number;
  };
  upsertSettlement: (
    slug: string,
    input: UpsertSettlementInput
  ) => {
    settlement: Settlement;
    items: SettlementItem[];
  };
  toggleSettlementItemPaid: (slug: string, settlementId: number, itemId: number) => void;
  requestSettlementPayment: (slug: string, settlementId: number, itemId: number) => void;
  applyDepositMatches: (slug: string, settlementId: number, itemIds: number[]) => void;
  toggleMembershipDue: (slug: string, dueId: number) => void;
  createMembershipDuesPeriod: (
    slug: string,
    periodKey: string,
    amount: number
  ) => MembershipDue[];
  resetClubSnapshot: (slug: string) => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<DemoRole>("admin");
  const [activeMemberId, setActiveMemberIdState] = useState<number>(2);
  const [customClubs, setCustomClubs] = useState<Club[]>([]);
  const [snapshots, setSnapshots] = useState<Record<string, ClubSnapshot>>({});

  useEffect(() => {
    try {
      const savedRole = window.localStorage.getItem(ROLE_STORAGE_KEY);
      if (savedRole === "admin" || savedRole === "member" || savedRole === "guest") {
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
          setSnapshots(parsedSnapshots);
        }
      }
    } catch {
      // Ignore storage access issues in restricted browsers.
    }
  }, []);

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

  const resolveSnapshot = useCallback(
    (slug: string): ClubSnapshot | null => {
      if (snapshots[slug]) return snapshots[slug];
      const builtIn = getDemoClubSnapshot(slug);
      if (builtIn) return builtIn;
      const custom = customClubs.find((c) => c.slug === slug);
      if (custom) return buildEmptyClubSnapshot(custom);
      return null;
    },
    [snapshots, customClubs]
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
        inviteCode: slug.toUpperCase().slice(0, 8),
        isPublic: true,
        bankName: input.bankName?.trim() || "카카오뱅크",
        bankAccount: input.bankAccount?.trim() || "미등록",
        bankHolder: input.bankHolder?.trim() || "총무",
        scoringRules: { win: 3, draw: 1, loss: 0 },
      };

      const nextClubs = [created, ...customClubs];
      setCustomClubs(nextClubs);
      try {
        window.localStorage.setItem(CUSTOM_CLUBS_KEY, JSON.stringify(nextClubs));
      } catch {
        // Ignore storage failures.
      }
      return created;
    },
    [customClubs]
  );

  const createSession = useCallback(
    (slug: string, input: CreateSessionInput): TennisSession => {
      const current = requireSnapshot(slug);
      const { snapshot: updated, session } = createSessionInSnapshot(current, input);
      persistSnapshots({ ...snapshots, [slug]: updated });
      return session;
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const updateSessionStatus = useCallback(
    (slug: string, sessionId: number, status: SessionStatus) => {
      const current = requireSnapshot(slug);
      const updated = updateSessionStatusInSnapshot(current, sessionId, status);
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const joinSession = useCallback(
    (slug: string, sessionId: number, memberId?: number) => {
      const current = requireSnapshot(slug);
      const targetMemberId = memberId ?? activeMemberId;
      const result = joinSessionInSnapshot(current, sessionId, targetMemberId);
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return { participant: result.participant, outcome: result.outcome };
    },
    [requireSnapshot, activeMemberId, snapshots, persistSnapshots]
  );

  const cancelParticipation = useCallback(
    (slug: string, sessionId: number, participantId: number) => {
      const current = requireSnapshot(slug);
      const result = cancelParticipationInSnapshot(current, sessionId, participantId);
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return { canceled: result.canceled, promoted: result.promoted };
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const submitGuestRequest = useCallback(
    (slug: string, input: SubmitGuestRequestInput) => {
      const current = requireSnapshot(slug);
      const result = submitGuestRequestInSnapshot(current, input);
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return result.request;
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const reviewGuestRequest = useCallback(
    (slug: string, requestId: number, decision: "approved" | "rejected") => {
      const current = requireSnapshot(slug);
      const result = reviewGuestRequestInSnapshot(current, requestId, decision);
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return { request: result.request, addedParticipant: result.addedParticipant };
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const generateBracket = useCallback(
    (
      slug: string,
      sessionId: number,
      options: { format: MatchFormat; rounds: number; courtCount: number; seed?: number }
    ) => {
      const current = requireSnapshot(slug);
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
        };
      });

      const startMatchId =
        current.matches.reduce((max, m) => Math.max(max, m.id), 0) + 1;

      const matches = generateBracketMatches(players, {
        sessionId,
        format: options.format,
        rounds: options.rounds,
        courtCount: options.courtCount,
        startMatchId,
        seed: options.seed,
      });

      const fairness = summarizeBracketFairness(players, matches);
      const updated = replaceSessionMatchesInSnapshot(current, sessionId, matches);
      persistSnapshots({ ...snapshots, [slug]: updated });

      return { matches, fairness };
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const recordMatchScore = useCallback(
    (slug: string, matchId: number, teamAScore: number, teamBScore: number) => {
      const current = requireSnapshot(slug);
      const result = recordMatchScoreInSnapshot(
        current,
        matchId,
        teamAScore,
        teamBScore
      );
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return {
        match: result.match,
        deltaA: result.deltaA,
        deltaB: result.deltaB,
      };
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const upsertSettlement = useCallback(
    (slug: string, input: UpsertSettlementInput) => {
      const current = requireSnapshot(slug);
      const result = upsertSettlementInSnapshot(current, input);
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return { settlement: result.settlement, items: result.items };
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const toggleSettlementItemPaid = useCallback(
    (slug: string, settlementId: number, itemId: number) => {
      const current = requireSnapshot(slug);
      const updated = toggleSettlementItemPaidInSnapshot(current, settlementId, itemId);
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const requestSettlementPayment = useCallback(
    (slug: string, settlementId: number, itemId: number) => {
      const current = requireSnapshot(slug);
      const updated = requestSettlementPaymentInSnapshot(current, settlementId, itemId);
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const applyDepositMatches = useCallback(
    (slug: string, settlementId: number, itemIds: number[]) => {
      const current = requireSnapshot(slug);
      const updated = applyDepositMatchesInSnapshot(current, settlementId, itemIds);
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const toggleMembershipDue = useCallback(
    (slug: string, dueId: number) => {
      const current = requireSnapshot(slug);
      const updated = toggleMembershipDueInSnapshot(current, dueId);
      persistSnapshots({ ...snapshots, [slug]: updated });
    },
    [requireSnapshot, snapshots, persistSnapshots]
  );

  const createMembershipDuesPeriod = useCallback(
    (slug: string, periodKey: string, amount: number) => {
      const current = requireSnapshot(slug);
      const result = createMembershipDuesPeriodInSnapshot(current, periodKey, amount);
      persistSnapshots({ ...snapshots, [slug]: result.snapshot });
      return result.created;
    },
    [requireSnapshot, snapshots, persistSnapshots]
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
      createDemoClub,
      resolveSnapshot,
      createSession,
      updateSessionStatus,
      joinSession,
      cancelParticipation,
      submitGuestRequest,
      reviewGuestRequest,
      generateBracket,
      recordMatchScore,
      upsertSettlement,
      toggleSettlementItemPaid,
      requestSettlementPayment,
      applyDepositMatches,
      toggleMembershipDue,
      createMembershipDuesPeriod,
      resetClubSnapshot,
    }),
    [
      role,
      setRole,
      activeMemberId,
      setActiveMemberId,
      customClubs,
      createDemoClub,
      resolveSnapshot,
      createSession,
      updateSessionStatus,
      joinSession,
      cancelParticipation,
      submitGuestRequest,
      reviewGuestRequest,
      generateBracket,
      recordMatchScore,
      upsertSettlement,
      toggleSettlementItemPaid,
      requestSettlementPayment,
      applyDepositMatches,
      toggleMembershipDue,
      createMembershipDuesPeriod,
      resetClubSnapshot,
    ]
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) {
    throw new Error("useDemo must be used within DemoProvider");
  }
  return ctx;
}
