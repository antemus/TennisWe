export type ClubRole = "owner" | "admin" | "member" | "guest";
export type DemoRole = "admin" | "member" | "guest" | "anonymous";
export type Gender = "M" | "F" | "O";
export type Hand = "R" | "L";
export type SessionType = "regular" | "flash" | "friendly";
export type SessionStatus = "open" | "closed" | "completed" | "canceled";
export type ParticipantStatus = "confirmed" | "waitlisted" | "canceled";
export type GuestRequestStatus = "pending" | "approved" | "rejected";
export type MatchFormat = "kdk" | "hanul" | "balanced" | "fixed_doubles" | "singles";
export type MatchStatus = "scheduled" | "in_progress" | "completed";
export type SessionFeeType = "free" | "split_n" | "fixed";
export type AttendanceNoticeKind = "none" | "pre" | "post";

export interface ScoringRules {
  win: number;
  draw: number;
  loss: number;
}

export interface Club {
  id: number;
  slug: string;
  name: string;
  description: string;
  region?: string;
  inviteCode: string;
  isPublic: boolean;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
  kakaopayLink?: string;
  nicknameRule?: string;
  requireJoinApproval?: boolean;
  allowJoinWithoutInvite?: boolean;
  isRecruitingMembers?: boolean;
  recruitmentNote?: string;
  showRealName?: boolean;
  memberCount?: number;
  myRole?: ClubRole | null;
  myMemberStatus?: "active" | "pending" | "inactive" | null;
  createdAt?: string;
  sessionCount?: number;
  lastSessionAt?: string | null;
  isDirectoryHidden?: boolean;
  preNoticeAmHours?: number;
  preNoticePmHours?: number;
  scoringRules: ScoringRules;
}

export interface ClubMember {
  id: number;
  clubId: number;
  userId?: string | null;
  nickname: string;
  depositorName?: string;
  role: ClubRole;
  gender: Gender;
  ntrp: number;
  careerMonths: number;
  careerStartYm?: string | null;
  hand: Hand;
  eloRating: number;
  status: "active" | "pending" | "inactive";
  wins: number;
  draws: number;
  losses: number;
  attendanceCount: number;
}

export interface TennisSession {
  id: number;
  clubId: number;
  type: SessionType;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  locationAddress?: string;
  locationLat?: number | null;
  locationLng?: number | null;
  locationMapUrl?: string;
  courtInfo: string;
  courtCount: number;
  capacity: number;
  maleLimit?: number | null;
  femaleLimit?: number | null;
  minNtrp?: number | null;
  maxNtrp?: number | null;
  feeType?: SessionFeeType;
  memberFee: number;
  guestFee: number;
  notice: string;
  status: SessionStatus;
  cancelReason?: string;
  createdBy?: string | null;
  createdByMemberId?: number | null;
  createdByName?: string | null;
  guestRecruit?: boolean;
  guestSlots?: number | null;
  settlementConfig?: SessionSettlementConfig | null;
}

export interface SessionSettlementConfig {
  courtFee?: number;
  ballFee?: number;
  lightFee?: number;
  extraFee?: number;
  splitMode?: "equal" | "guest_fixed";
  roundingUnit?: 10 | 100 | 1000;
  bankInfo?: string;
  kakaopayLink?: string;
}

export interface UserProfile {
  nickname: string;
  gender: Gender;
  ntrp: number | null;
  careerMonths: number | null;
  careerStartYm?: string | null;
  hand: Hand;
  region: string;
  phoneLast4: string;
  bankInfo?: string;
  kakaopayLink?: string;
  ntrpOnboarded: boolean;
}

export interface GuestRecruitSessionItem {
  id: number;
  clubId: number;
  clubSlug: string;
  clubName: string;
  clubRegion: string;
  clubIsPublic: boolean;
  type: SessionType;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  locationAddress?: string;
  locationLat?: number | null;
  locationLng?: number | null;
  locationMapUrl?: string;
  courtInfo: string;
  courtCount: number;
  capacity: number;
  guestSlots: number | null;
  minNtrp: number | null;
  maxNtrp: number | null;
  feeType: SessionFeeType;
  memberFee: number;
  guestFee: number;
  notice: string;
  confirmedCount: number;
}

export interface SessionParticipant {
  id: number;
  sessionId: number;
  memberId?: number | null;
  guestRequestId?: number | null;
  displayName: string;
  depositorName?: string;
  gender: Gender;
  ntrp: number;
  status: ParticipantStatus;
  waitlistOrder?: number | null;
  isGuest: boolean;
  lateStatus?: AttendanceNoticeKind;
  earlyLeaveStatus?: AttendanceNoticeKind;
  availableFromRound?: number | null;
  availableUntilRound?: number | null;
  cancelStatus?: AttendanceNoticeKind;
  canceledAt?: string | null;
}

export interface UpdateParticipantAttendanceInput {
  lateStatus: AttendanceNoticeKind;
  earlyLeaveStatus: AttendanceNoticeKind;
  availableFromRound: number | null;
  availableUntilRound: number | null;
}

export interface SetParticipantAttendanceNoticeInput {
  isLate: boolean;
  isEarlyLeave: boolean;
  availableFromRound: number | null;
  availableUntilRound: number | null;
}

export interface GuestRequest {
  id: number;
  clubId: number;
  sessionId: number;
  userId?: string | null;
  requestedBy?: string | null;
  name: string;
  depositorName?: string;
  gender: Gender;
  ntrp: number;
  careerMonths: number;
  careerStartYm?: string | null;
  phoneLast4: string;
  note: string;
  status: GuestRequestStatus;
  createdAt: string;
}

export interface MatchPlayer {
  participantId: number;
  memberId?: number | null;
  displayName: string;
  ntrp: number;
  team: "A" | "B";
  slot: 1 | 2;
}

export interface MatchEloImpact {
  memberId: number;
  delta: number;
  result: "W" | "D" | "L";
}

export interface Match {
  id: number;
  sessionId: number;
  roundNo: number;
  courtNo: number;
  format: MatchFormat;
  teamAScore: number | null;
  teamBScore: number | null;
  status: MatchStatus;
  players: MatchPlayer[];
  eloApplied?: MatchEloImpact[];
}

export interface SettlementBreakdownItem {
  label: string;
  amount: number;
}

export interface Settlement {
  id: number;
  sessionId: number;
  clubId: number;
  totalAmount: number;
  breakdown: SettlementBreakdownItem[];
  roundingUnit: number;
  bankInfo: string;
  kakaopayLink?: string;
  status: "open" | "settled";
  mode?: "equal" | "guest_fixed";
  guestFixedFee?: number;
}

export interface SettlementItem {
  id: number;
  settlementId: number;
  participantId: number;
  displayName: string;
  weight: number;
  amount: number;
  isPaid: boolean;
  paymentRequested?: boolean;
}

export interface MembershipDue {
  id: number;
  clubId: number;
  periodKey: string;
  memberId: number;
  memberName: string;
  amount: number;
  isPaid: boolean;
  paymentRequested?: boolean;
  note?: string;
}

export type LedgerEntryType = "income" | "expense";

export interface ClubLedgerEntry {
  id: number;
  clubId: number;
  entryType: LedgerEntryType;
  category: string;
  title: string;
  amount: number;
  occurredOn: string;
  note?: string;
  createdAt: string;
}

export interface MemberStats extends ClubMember {
  matchesPlayed: number;
  points: number;
  winRate: number;
  rank: number;
}

export interface ClubNotice {
  id: number;
  clubId: number;
  authorUserId?: string | null;
  authorMemberId?: number | null;
  authorName: string;
  title: string;
  content: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SessionComment {
  id: number;
  sessionId: number;
  clubId: number;
  authorUserId?: string | null;
  authorMemberId?: number | null;
  authorName: string;
  isGuest: boolean;
  isAdmin: boolean;
  content: string;
  createdAt: string;
}

export interface ClubSnapshot {
  club: Club;
  members: ClubMember[];
  sessions: TennisSession[];
  participants: SessionParticipant[];
  guestRequests: GuestRequest[];
  matches: Match[];
  settlements: Settlement[];
  settlementItems: SettlementItem[];
  membershipDues: MembershipDue[];
  ledgerEntries?: ClubLedgerEntry[];
  notices?: ClubNotice[];
  sessionComments?: SessionComment[];
}

export interface MyMembershipActivity {
  memberId: number;
  clubId: number;
  clubSlug: string;
  clubName: string;
  clubRegion: string;
  clubIsPublic: boolean;
  nickname: string;
  role: ClubRole;
  ntrp: number;
  eloRating: number;
  status: "active" | "pending" | "inactive";
  joinedAt: string;
}

export interface MyGuestRequestActivity {
  id: number;
  clubId: number;
  clubSlug: string;
  clubName: string;
  sessionId: number;
  sessionTitle: string;
  sessionStartsAt: string;
  sessionEndsAt: string;
  sessionLocation: string;
  sessionStatus: SessionStatus;
  name: string;
  status: GuestRequestStatus;
  note: string;
  createdAt: string;
}

export interface MyParticipationActivity {
  participantId: number;
  sessionId: number;
  clubId: number;
  clubSlug: string;
  clubName: string;
  sessionType: SessionType;
  sessionTitle: string;
  startsAt: string;
  endsAt: string;
  location: string;
  locationAddress?: string;
  locationLat?: number | null;
  locationLng?: number | null;
  locationMapUrl?: string;
  courtInfo: string;
  capacity: number;
  sessionStatus: SessionStatus;
  participantStatus: ParticipantStatus;
  waitlistOrder?: number | null;
  isGuest: boolean;
  displayName: string;
}

export interface MySettlementActivity {
  itemId: number;
  settlementId: number;
  sessionId: number;
  clubId: number;
  clubSlug: string;
  clubName: string;
  sessionTitle: string;
  startsAt: string;
  amount: number;
  isPaid: boolean;
  paymentRequested: boolean;
  bankInfo: string;
  kakaopayLink?: string;
  isGuest: boolean;
}

export interface MyDueActivity {
  dueId: number;
  clubId: number;
  clubSlug: string;
  clubName: string;
  periodKey: string;
  amount: number;
  isPaid: boolean;
  paymentRequested: boolean;
  note: string;
  bankInfo: string;
  kakaopayLink?: string;
}

export interface MyCreatedSessionActivity {
  sessionId: number;
  clubId: number;
  clubSlug: string;
  clubName: string;
  sessionType: SessionType;
  sessionTitle: string;
  startsAt: string;
  endsAt: string;
  location: string;
  locationAddress?: string;
  locationLat?: number | null;
  locationLng?: number | null;
  locationMapUrl?: string;
  courtInfo: string;
  capacity: number;
  sessionStatus: SessionStatus;
  guestRecruit: boolean;
  guestSlots?: number | null;
  confirmedCount: number;
  waitlistedCount: number;
  pendingGuestCount: number;
}

export interface MyActivitySummary {
  memberships: MyMembershipActivity[];
  guestRequests: MyGuestRequestActivity[];
  participations: MyParticipationActivity[];
  createdSessions: MyCreatedSessionActivity[];
  settlementItems: MySettlementActivity[];
  membershipDues: MyDueActivity[];
}

export type NotificationType =
  | "guest_request_created"
  | "guest_request_approved"
  | "guest_request_rejected"
  | "waitlist_promoted"
  | "session_canceled"
  | "session_updated"
  | "session_created"
  | "session_pre_cancel_reminder"
  | "post_cancel_notice"
  | "guest_recruit_match"
  | "court_slot_opened";

export interface AppNotification {
  id: number;
  userId: string;
  clubId: number | null;
  sessionId: number | null;
  type: NotificationType;
  title: string;
  body: string;
  url: string;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferences {
  pushEnabled: boolean;
  notifyGuestEvents: boolean;
  notifyWaitlistPromoted: boolean;
  notifySessionChanges: boolean;
  notifySessionReminders: boolean;
  notifySessionCreated: boolean;
  notifyGuestRecruitAlerts: boolean;
  notifyCourtAlerts: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: number;
  quietHoursEnd: number;
}

export type GuestAlertTimeSlot = "am" | "pm" | "eve";

export interface GuestAlertSubscription {
  id: number;
  userId: string;
  label: string;
  isActive: boolean;
  region: string;
  courtKeyword: string;
  centerName: string;
  centerAddress: string;
  centerLat: number | null;
  centerLng: number | null;
  radiusKm: number;
  daysOfWeek: number[];
  timeSlots: GuestAlertTimeSlot[];
  matchMyNtrp: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PushEnvironment =
  | "supported"
  | "kakao_inapp"
  | "ios_safari_tab"
  | "unsupported";

export type CourtAlertPeriod = "morning" | "afternoon" | "evening";

export interface CourtAlertSubscription {
  id: number;
  userId: string;
  label: string;
  isActive: boolean;
  facilityIds: string[];
  indoorOnly: boolean;
  targetDates: string[];
  daysOfWeek: number[];
  lookaheadDays: number;
  periods: CourtAlertPeriod[];
  createdAt: string;
  updatedAt: string;
}
