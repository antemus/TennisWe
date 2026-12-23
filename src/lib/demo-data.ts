import type {
  Club,
  ClubLedgerEntry,
  ClubMember,
  ClubNotice,
  ClubSnapshot,
  GuestRequest,
  Match,
  MemberStats,
  MembershipDue,
  SessionComment,
  SessionParticipant,
  Settlement,
  SettlementItem,
  TennisSession,
} from "@/types/domain";

const demoClub: Club = {
  id: 1,
  slug: "gangnam-rally",
  name: "강남 랠리방",
  description: "강남·서초 평일 야간 번개 & 주말 정기 복식 오픈채팅방 클럽",
  region: "서울",
  inviteCode: "GN-RALLY",
  isPublic: true,
  bankName: "카카오뱅크",
  bankAccount: "3333-01-9284712",
  bankHolder: "김민수(총무)",
  nicknameRule: "오픈채팅방 닉네임 (예: 이름 또는 닉네임/구력)",
  requireJoinApproval: false,
  allowJoinWithoutInvite: true,
  isRecruitingMembers: true,
  recruitmentNote: "NTRP 2.5~4.0 남녀 정회원 상시 모집 · 주말 정기모임",
  showRealName: false,
  scoringRules: { win: 3, draw: 1, loss: 0 },
};

const demoMembers: ClubMember[] = [
  {
    id: 1,
    clubId: 1,
    nickname: "랠리킹",
    depositorName: "박준영",
    role: "owner",
    gender: "M",
    ntrp: 4.0,
    careerMonths: 62,
    hand: "R",
    eloRating: 1340,
    status: "active",
    wins: 19,
    draws: 2,
    losses: 5,
    attendanceCount: 16,
  },
  {
    id: 2,
    clubId: 1,
    nickname: "서브장인",
    depositorName: "김민수",
    role: "admin",
    gender: "M",
    ntrp: 3.5,
    careerMonths: 44,
    hand: "R",
    eloRating: 1295,
    status: "active",
    wins: 16,
    draws: 3,
    losses: 7,
    attendanceCount: 15,
  },
  {
    id: 3,
    clubId: 1,
    nickname: "포핸드퀸",
    depositorName: "이서연",
    role: "admin",
    gender: "F",
    ntrp: 3.0,
    careerMonths: 36,
    hand: "R",
    eloRating: 1265,
    status: "active",
    wins: 14,
    draws: 4,
    losses: 6,
    attendanceCount: 14,
  },
  {
    id: 4,
    clubId: 1,
    nickname: "스매시썬",
    depositorName: "송태양",
    role: "member",
    gender: "M",
    ntrp: 3.5,
    careerMonths: 48,
    hand: "R",
    eloRating: 1310,
    status: "active",
    wins: 17,
    draws: 1,
    losses: 6,
    attendanceCount: 13,
  },
  {
    id: 5,
    clubId: 1,
    nickname: "발리마스터",
    depositorName: "최우진",
    role: "member",
    gender: "M",
    ntrp: 3.5,
    careerMonths: 40,
    hand: "L",
    eloRating: 1280,
    status: "active",
    wins: 13,
    draws: 2,
    losses: 8,
    attendanceCount: 12,
  },
  {
    id: 6,
    clubId: 1,
    nickname: "슬라이스강",
    depositorName: "강도현",
    role: "member",
    gender: "M",
    ntrp: 3.0,
    careerMonths: 28,
    hand: "R",
    eloRating: 1245,
    status: "active",
    wins: 11,
    draws: 3,
    losses: 9,
    attendanceCount: 11,
  },
  {
    id: 7,
    clubId: 1,
    nickname: "네트요정",
    depositorName: "윤지혜",
    role: "member",
    gender: "F",
    ntrp: 3.0,
    careerMonths: 30,
    hand: "R",
    eloRating: 1230,
    status: "active",
    wins: 10,
    draws: 2,
    losses: 9,
    attendanceCount: 11,
  },
  {
    id: 8,
    clubId: 1,
    nickname: "테린이은",
    depositorName: "정하은",
    role: "member",
    gender: "F",
    ntrp: 2.5,
    careerMonths: 22,
    hand: "R",
    eloRating: 1210,
    status: "active",
    wins: 9,
    draws: 3,
    losses: 10,
    attendanceCount: 10,
  },
  {
    id: 9,
    clubId: 1,
    nickname: "백핸드호",
    depositorName: "한승호",
    role: "member",
    gender: "M",
    ntrp: 2.5,
    careerMonths: 18,
    hand: "R",
    eloRating: 1175,
    status: "active",
    wins: 6,
    draws: 2,
    losses: 11,
    attendanceCount: 9,
  },
  {
    id: 10,
    clubId: 1,
    nickname: "드롭샷빈",
    depositorName: "오수빈",
    role: "member",
    gender: "F",
    ntrp: 2.0,
    careerMonths: 10,
    hand: "R",
    eloRating: 1140,
    status: "active",
    wins: 4,
    draws: 1,
    losses: 10,
    attendanceCount: 7,
  },
];

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function buildKstOffsetIso(
  daysOffset: number,
  timeHHMM: string,
  nowMs = Date.now()
): string {
  const shifted = new Date(nowMs + KST_OFFSET_MS + daysOffset * DAY_MS);
  const datePart = shifted.toISOString().slice(0, 10);
  return `${datePart}T${timeHHMM}:00+09:00`;
}

function buildDynamicDemoSessions(nowMs = Date.now()): TennisSession[] {
  return [
    {
      id: 1,
      clubId: 1,
      type: "flash",
      title: "야간 번개 · 잠원한강",
      startsAt: buildKstOffsetIso(1, "19:30", nowMs),
      endsAt: buildKstOffsetIso(1, "22:00", nowMs),
      location: "잠원한강공원 테니스장",
      locationAddress: "서울 서초구 잠원로 145-57",
      locationLat: 37.5198,
      locationLng: 127.0112,
      courtInfo: "1·2번 코트 (하드)",
      courtCount: 2,
      capacity: 8,
      maleLimit: 4,
      femaleLimit: 4,
      minNtrp: 2.5,
      maxNtrp: 4.0,
      memberFee: 12000,
      guestFee: 16000,
      notice: "KDK 4게임 노애드 로테이션 진행합니다. 시작 10분 전 도착 부탁드려요!",
      status: "open",
      createdBy: "demo-admin",
    },
    {
      id: 2,
      clubId: 1,
      type: "regular",
      title: "주말 정기모임 · 올림픽공원",
      startsAt: buildKstOffsetIso(3, "09:00", nowMs),
      endsAt: buildKstOffsetIso(3, "12:00", nowMs),
      location: "올림픽공원 테니스장",
      locationAddress: "서울 송파구 올림픽로 424",
      locationLat: 37.5159,
      locationLng: 127.1235,
      courtInfo: "3·4·5번 코트 (하드)",
      courtCount: 3,
      capacity: 12,
      maleLimit: null,
      femaleLimit: null,
      minNtrp: 2.0,
      maxNtrp: 4.5,
      memberFee: 15000,
      guestFee: 20000,
      notice: "혼복·남복·여복 한울 로테이션으로 진행합니다. 새 볼 3캔 준비 완료.",
      status: "open",
      createdBy: "demo-admin",
    },
    {
      id: 3,
      clubId: 1,
      type: "flash",
      title: "퇴근 랠리 · 양재시민의숲",
      startsAt: buildKstOffsetIso(-4, "20:00", nowMs),
      endsAt: buildKstOffsetIso(-4, "22:00", nowMs),
      location: "양재시민의숲 테니스장",
      locationAddress: "서울 서초구 매헌로 99",
      locationLat: 37.4706,
      locationLng: 127.0361,
      courtInfo: "2·3번 코트",
      courtCount: 2,
      capacity: 8,
      maleLimit: null,
      femaleLimit: null,
      minNtrp: 2.5,
      maxNtrp: 4.0,
      memberFee: 11000,
      guestFee: 15000,
      notice: "6게임 1세트 노애드 진행 후 정산 완료했습니다.",
      status: "completed",
      createdBy: "demo-admin",
    },
  ];
}

const demoParticipants: SessionParticipant[] = [
  // Session 1: 8 confirmed + 2 waitlisted
  { id: 101, sessionId: 1, memberId: 1, displayName: "랠리킹", gender: "M", ntrp: 4.0, status: "confirmed", isGuest: false },
  { id: 102, sessionId: 1, memberId: 2, displayName: "서브장인", gender: "M", ntrp: 3.5, status: "confirmed", isGuest: false },
  { id: 103, sessionId: 1, memberId: 3, displayName: "포핸드퀸", gender: "F", ntrp: 3.0, status: "confirmed", isGuest: false },
  { id: 104, sessionId: 1, memberId: 4, displayName: "스매시썬", gender: "M", ntrp: 3.5, status: "confirmed", isGuest: false },
  { id: 105, sessionId: 1, memberId: 5, displayName: "발리마스터", gender: "M", ntrp: 3.5, status: "confirmed", isGuest: false },
  { id: 106, sessionId: 1, memberId: 7, displayName: "네트요정", gender: "F", ntrp: 3.0, status: "confirmed", isGuest: false },
  { id: 107, sessionId: 1, memberId: 8, displayName: "테린이은", gender: "F", ntrp: 2.5, status: "confirmed", isGuest: false },
  { id: 108, sessionId: 1, memberId: 6, displayName: "슬라이스강", gender: "M", ntrp: 3.0, status: "confirmed", isGuest: false },
  { id: 109, sessionId: 1, memberId: 9, displayName: "백핸드호", gender: "M", ntrp: 2.5, status: "waitlisted", waitlistOrder: 1, isGuest: false },
  { id: 110, sessionId: 1, memberId: 10, displayName: "드롭샷빈", gender: "F", ntrp: 2.0, status: "waitlisted", waitlistOrder: 2, isGuest: false },

  // Session 2: 9 confirmed / 12 capacity
  { id: 201, sessionId: 2, memberId: 1, displayName: "랠리킹", gender: "M", ntrp: 4.0, status: "confirmed", isGuest: false },
  { id: 202, sessionId: 2, memberId: 2, displayName: "서브장인", gender: "M", ntrp: 3.5, status: "confirmed", isGuest: false },
  { id: 203, sessionId: 2, memberId: 3, displayName: "포핸드퀸", gender: "F", ntrp: 3.0, status: "confirmed", isGuest: false },
  { id: 204, sessionId: 2, memberId: 4, displayName: "스매시썬", gender: "M", ntrp: 3.5, status: "confirmed", isGuest: false },
  { id: 205, sessionId: 2, memberId: 5, displayName: "발리마스터", gender: "M", ntrp: 3.5, status: "confirmed", isGuest: false },
  { id: 206, sessionId: 2, memberId: 6, displayName: "슬라이스강", gender: "M", ntrp: 3.0, status: "confirmed", isGuest: false },
  { id: 207, sessionId: 2, memberId: 7, displayName: "네트요정", gender: "F", ntrp: 3.0, status: "confirmed", isGuest: false },
  { id: 208, sessionId: 2, memberId: 8, displayName: "테린이은", gender: "F", ntrp: 2.5, status: "confirmed", isGuest: false },
  { id: 209, sessionId: 2, memberId: 9, displayName: "백핸드호", gender: "M", ntrp: 2.5, status: "confirmed", isGuest: false },

  // Session 3 (Completed): 8 confirmed (7 members + 1 approved guest)
  { id: 301, sessionId: 3, memberId: 1, displayName: "랠리킹", gender: "M", ntrp: 4.0, status: "confirmed", isGuest: false },
  { id: 302, sessionId: 3, memberId: 2, displayName: "서브장인", gender: "M", ntrp: 3.5, status: "confirmed", isGuest: false, lateStatus: "post", availableFromRound: 2 },
  { id: 303, sessionId: 3, memberId: 3, displayName: "포핸드퀸", gender: "F", ntrp: 3.0, status: "confirmed", isGuest: false },
  { id: 304, sessionId: 3, memberId: 4, displayName: "스매시썬", gender: "M", ntrp: 3.5, status: "confirmed", isGuest: false },
  { id: 305, sessionId: 3, memberId: 5, displayName: "발리마스터", gender: "M", ntrp: 3.5, status: "confirmed", isGuest: false },
  { id: 306, sessionId: 3, memberId: 6, displayName: "슬라이스강", gender: "M", ntrp: 3.0, status: "confirmed", isGuest: false, earlyLeaveStatus: "pre", availableUntilRound: 2 },
  { id: 307, sessionId: 3, memberId: 7, displayName: "네트요정", gender: "F", ntrp: 3.0, status: "confirmed", isGuest: false },
  { id: 308, sessionId: 3, guestRequestId: 901, displayName: "이준호(게스트)", gender: "M", ntrp: 3.0, status: "confirmed", isGuest: true },
];

const demoGuestRequests: GuestRequest[] = [
  {
    id: 1,
    clubId: 1,
    sessionId: 1,
    name: "조현우",
    gender: "M",
    ntrp: 3.0,
    careerMonths: 30,
    phoneLast4: "4821",
    note: "오픈채팅방 보고 신청합니다! 즐겁게 복식 치고 싶습니다.",
    status: "pending",
    createdAt: "2026-12-13T06:40:00+09:00",
  },
  {
    id: 2,
    clubId: 1,
    sessionId: 1,
    name: "서지민",
    gender: "F",
    ntrp: 2.5,
    careerMonths: 18,
    phoneLast4: "7304",
    note: "금요일 야간 게스트 자리 나면 참여 희망합니다.",
    status: "pending",
    createdAt: "2026-12-13T07:10:00+09:00",
  },
];

const demoMatches: Match[] = [
  // Session 3 (Completed KDK 3 Rounds, 2 Courts)
  {
    id: 1,
    sessionId: 3,
    roundNo: 1,
    courtNo: 1,
    format: "kdk",
    teamAScore: 6,
    teamBScore: 4,
    status: "completed",
    players: [
      { participantId: 301, memberId: 1, displayName: "랠리킹", ntrp: 4.0, team: "A", slot: 1 },
      { participantId: 303, memberId: 3, displayName: "포핸드퀸", ntrp: 3.0, team: "A", slot: 2 },
      { participantId: 302, memberId: 2, displayName: "서브장인", ntrp: 3.5, team: "B", slot: 1 },
      { participantId: 307, memberId: 7, displayName: "네트요정", ntrp: 3.0, team: "B", slot: 2 },
    ],
  },
  {
    id: 2,
    sessionId: 3,
    roundNo: 1,
    courtNo: 2,
    format: "kdk",
    teamAScore: 5,
    teamBScore: 5,
    status: "completed",
    players: [
      { participantId: 304, memberId: 4, displayName: "스매시썬", ntrp: 3.5, team: "A", slot: 1 },
      { participantId: 306, memberId: 6, displayName: "슬라이스강", ntrp: 3.0, team: "A", slot: 2 },
      { participantId: 305, memberId: 5, displayName: "발리마스터", ntrp: 3.5, team: "B", slot: 1 },
      { participantId: 308, memberId: null, displayName: "이준호(게스트)", ntrp: 3.0, team: "B", slot: 2 },
    ],
  },
  {
    id: 3,
    sessionId: 3,
    roundNo: 2,
    courtNo: 1,
    format: "kdk",
    teamAScore: 6,
    teamBScore: 3,
    status: "completed",
    players: [
      { participantId: 301, memberId: 1, displayName: "랠리킹", ntrp: 4.0, team: "A", slot: 1 },
      { participantId: 308, memberId: null, displayName: "이준호(게스트)", ntrp: 3.0, team: "A", slot: 2 },
      { participantId: 304, memberId: 4, displayName: "스매시썬", ntrp: 3.5, team: "B", slot: 1 },
      { participantId: 307, memberId: 7, displayName: "네트요정", ntrp: 3.0, team: "B", slot: 2 },
    ],
  },
  {
    id: 4,
    sessionId: 3,
    roundNo: 2,
    courtNo: 2,
    format: "kdk",
    teamAScore: 4,
    teamBScore: 6,
    status: "completed",
    players: [
      { participantId: 302, memberId: 2, displayName: "서브장인", ntrp: 3.5, team: "A", slot: 1 },
      { participantId: 306, memberId: 6, displayName: "슬라이스강", ntrp: 3.0, team: "A", slot: 2 },
      { participantId: 305, memberId: 5, displayName: "발리마스터", ntrp: 3.5, team: "B", slot: 1 },
      { participantId: 303, memberId: 3, displayName: "포핸드퀸", ntrp: 3.0, team: "B", slot: 2 },
    ],
  },
  // Session 1 (Pre-generated KDK Preview)
  {
    id: 5,
    sessionId: 1,
    roundNo: 1,
    courtNo: 1,
    format: "kdk",
    teamAScore: null,
    teamBScore: null,
    status: "scheduled",
    players: [
      { participantId: 101, memberId: 1, displayName: "랠리킹", ntrp: 4.0, team: "A", slot: 1 },
      { participantId: 107, memberId: 8, displayName: "테린이은", ntrp: 2.5, team: "A", slot: 2 },
      { participantId: 102, memberId: 2, displayName: "서브장인", ntrp: 3.5, team: "B", slot: 1 },
      { participantId: 103, memberId: 3, displayName: "포핸드퀸", ntrp: 3.0, team: "B", slot: 2 },
    ],
  },
  {
    id: 6,
    sessionId: 1,
    roundNo: 1,
    courtNo: 2,
    format: "kdk",
    teamAScore: null,
    teamBScore: null,
    status: "scheduled",
    players: [
      { participantId: 104, memberId: 4, displayName: "스매시썬", ntrp: 3.5, team: "A", slot: 1 },
      { participantId: 108, memberId: 6, displayName: "슬라이스강", ntrp: 3.0, team: "A", slot: 2 },
      { participantId: 105, memberId: 5, displayName: "발리마스터", ntrp: 3.5, team: "B", slot: 1 },
      { participantId: 106, memberId: 7, displayName: "네트요정", ntrp: 3.0, team: "B", slot: 2 },
    ],
  },
];

const demoSettlements: Settlement[] = [
  {
    id: 1,
    sessionId: 3,
    clubId: 1,
    totalAmount: 92000,
    breakdown: [
      { label: "코트 대관비 (2면 × 2시간)", amount: 64000 },
      { label: "새 테니스볼 (2캔)", amount: 16000 },
      { label: "야간 조명료", amount: 12000 },
    ],
    roundingUnit: 100,
    bankInfo: "카카오뱅크 3333-01-9284712 김민수(총무)",
    status: "open",
  },
];

const demoSettlementItems: SettlementItem[] = [
  { id: 1, settlementId: 1, participantId: 301, displayName: "랠리킹", weight: 1, amount: 11000, isPaid: true },
  { id: 2, settlementId: 1, participantId: 302, displayName: "서브장인", weight: 1, amount: 11000, isPaid: true },
  { id: 3, settlementId: 1, participantId: 303, displayName: "포핸드퀸", weight: 1, amount: 11000, isPaid: true },
  { id: 4, settlementId: 1, participantId: 304, displayName: "스매시썬", weight: 1, amount: 11000, isPaid: true },
  { id: 5, settlementId: 1, participantId: 305, displayName: "발리마스터", weight: 1, amount: 11000, isPaid: false },
  { id: 6, settlementId: 1, participantId: 306, displayName: "슬라이스강", weight: 1, amount: 11000, isPaid: true },
  { id: 7, settlementId: 1, participantId: 307, displayName: "네트요정", weight: 1, amount: 11000, isPaid: true },
  { id: 8, settlementId: 1, participantId: 308, displayName: "이준호(게스트)", weight: 1, amount: 15000, isPaid: false },
];

const demoMembershipDues: MembershipDue[] = demoMembers.map((member, index) => ({
  id: index + 1,
  clubId: 1,
  periodKey: "2026-12",
  memberId: member.id,
  memberName: member.nickname,
  amount: 30000,
  isPaid: index < 7,
  paymentRequested: index === 7,
  note: index === 0 ? "방장" : "",
}));

const demoLedgerEntries: ClubLedgerEntry[] = [
  {
    id: 1,
    clubId: 1,
    entryType: "income",
    category: "이월/찬조",
    title: "2026년 11월 회비 이월 잔액",
    amount: 350000,
    occurredOn: "2026-12-01",
    note: "전월 총무 인수인계 잔액",
    createdAt: "2026-12-01T09:00:00+09:00",
  },
  {
    id: 2,
    clubId: 1,
    entryType: "expense",
    category: "볼/용품",
    title: "윌슨 US오픈 1박스(24캔) 공동 구매",
    amount: 144000,
    occurredOn: "2026-12-05",
    note: "12월 정기모임·번개용",
    createdAt: "2026-12-05T14:20:00+09:00",
  },
  {
    id: 3,
    clubId: 1,
    entryType: "expense",
    category: "코트비",
    title: "잠원한강 주말 예비 코트 예약",
    amount: 64000,
    occurredOn: "2026-12-08",
    note: "우천 대비 예비 2면",
    createdAt: "2026-12-08T11:00:00+09:00",
  },
  {
    id: 4,
    clubId: 1,
    entryType: "expense",
    category: "음료/간식",
    title: "이온음료 & 바나나 간식",
    amount: 28000,
    occurredOn: "2026-12-09",
    note: "수요 퇴근 랠리 현장 지원",
    createdAt: "2026-12-09T19:10:00+09:00",
  },
];

const demoNotices: ClubNotice[] = [
  {
    id: 1,
    clubId: 1,
    authorMemberId: 1,
    authorName: "랠리킹",
    title: "12월 정기모임 코트 이용 & 회비 입금 안내",
    content:
      "매주 토요일 오전 07:00 양재시민의숲 테니스장 1·2·3번 코트에서 진행됩니다. 정회원은 전월 말일까지 월 회비 입금 부탁드리며, 불참 시 모임 시작 12시간 전까지 취소해 주세요.",
    isPinned: true,
    createdAt: "2026-12-01T10:00:00+09:00",
    updatedAt: "2026-12-01T10:00:00+09:00",
  },
  {
    id: 2,
    clubId: 1,
    authorMemberId: 2,
    authorName: "서브장인",
    title: "신입·게스트 주차 및 시합구 안내",
    content:
      "공영주차장 3시간 할인 적용됩니다(매표소 확인). 시합구는 매주 총무가 윌슨 US오픈 새 캔으로 준비합니다.",
    isPinned: false,
    createdAt: "2026-12-06T18:30:00+09:00",
    updatedAt: "2026-12-06T18:30:00+09:00",
  },
];

const demoSessionComments: SessionComment[] = [
  {
    id: 1,
    sessionId: 1,
    clubId: 1,
    authorMemberId: 2,
    authorName: "서브장인",
    isGuest: false,
    isAdmin: true,
    content: "모임 시작 10분 전까지 1번 코트 앞으로 모여주세요!",
    createdAt: "2026-12-10T18:00:00+09:00",
  },
  {
    id: 2,
    sessionId: 1,
    clubId: 1,
    authorMemberId: null,
    authorName: "나달팬",
    isGuest: true,
    isAdmin: false,
    content: "혹시 야간 코트 주차장 만차일 때 근처 공영주차장 이용 가능할까요?",
    createdAt: "2026-12-10T19:15:00+09:00",
  },
  {
    id: 3,
    sessionId: 1,
    clubId: 1,
    authorMemberId: 1,
    authorName: "랠리킹",
    isGuest: false,
    isAdmin: true,
    content: "네! 바로 옆 서초 공영주차장 이용하시면 도보 3분 거리입니다.",
    createdAt: "2026-12-10T19:22:00+09:00",
  },
];

export function getDemoClubSnapshot(slug: string): ClubSnapshot | null {
  if (slug !== demoClub.slug) {
    return null;
  }
  return {
    club: demoClub,
    members: demoMembers,
    sessions: buildDynamicDemoSessions(),
    participants: demoParticipants,
    guestRequests: demoGuestRequests,
    matches: demoMatches,
    settlements: demoSettlements,
    settlementItems: demoSettlementItems,
    membershipDues: demoMembershipDues,
    ledgerEntries: demoLedgerEntries,
    notices: demoNotices,
    sessionComments: demoSessionComments,
  };
}

/**
 * Upgrades pre-nickname `gangnam-rally` snapshots cached in browser localStorage
 * so existing demo sessions and settings stay intact while member names split
 * into open-chat `nickname` and real `depositorName`.
 */
export function migrateLegacyDemoSnapshot(snapshot: ClubSnapshot): {
  snapshot: ClubSnapshot;
  changed: boolean;
} {
  if (snapshot.club?.slug !== demoClub.slug || !Array.isArray(snapshot.members)) {
    return { snapshot, changed: false };
  }

  const canonicalById = new Map(demoMembers.map((m) => [m.id, m]));
  const upgradedByMemberId = new Map<number, { nickname: string; depositorName: string }>();
  let changed = false;

  const members = snapshot.members.map((member) => {
    const canonical = canonicalById.get(member.id);
    if (
      canonical &&
      canonical.depositorName &&
      !(member.depositorName ?? "").trim() &&
      member.nickname.trim() === canonical.depositorName
    ) {
      upgradedByMemberId.set(member.id, {
        nickname: canonical.nickname,
        depositorName: canonical.depositorName,
      });
      changed = true;
      return {
        ...member,
        nickname: canonical.nickname,
        depositorName: canonical.depositorName,
      };
    }
    return member;
  });

  let clubChanged = false;
  let migratedClub = snapshot.club;
  if (
    migratedClub.isRecruitingMembers === undefined ||
    migratedClub.allowJoinWithoutInvite === undefined ||
    migratedClub.recruitmentNote === undefined
  ) {
    migratedClub = {
      ...migratedClub,
      allowJoinWithoutInvite:
        migratedClub.allowJoinWithoutInvite ?? demoClub.allowJoinWithoutInvite,
      isRecruitingMembers:
        migratedClub.isRecruitingMembers ?? demoClub.isRecruitingMembers,
      recruitmentNote:
        migratedClub.recruitmentNote ?? demoClub.recruitmentNote,
    };
    clubChanged = true;
  }
  const missingCommunity =
    snapshot.notices === undefined || snapshot.sessionComments === undefined;

  const nowMs = Date.now();
  const s1 = snapshot.sessions.find((s) => s.id === 1);
  const s2 = snapshot.sessions.find((s) => s.id === 2);
  const demoDatesExpired = Boolean(
    s1 &&
      s2 &&
      Date.parse(s1.endsAt) <= nowMs &&
      Date.parse(s2.endsAt) <= nowMs
  );
  const freshSessions = demoDatesExpired ? buildDynamicDemoSessions(nowMs) : null;
  const nextSessions = freshSessions
    ? snapshot.sessions.map((s) => {
        if (s.id === 1 || s.id === 2) {
          const fresh = freshSessions.find((f) => f.id === s.id);
          return fresh
            ? {
                ...s,
                title: fresh.title,
                startsAt: fresh.startsAt,
                endsAt: fresh.endsAt,
                status: s.status === "canceled" ? s.status : ("open" as const),
              }
            : s;
        }
        if (s.id === 3) {
          const fresh = freshSessions.find((f) => f.id === 3);
          return fresh
            ? {
                ...s,
                startsAt: fresh.startsAt,
                endsAt: fresh.endsAt,
                status: "completed" as const,
              }
            : s;
        }
        return s;
      })
    : snapshot.sessions;

  if (!changed && !clubChanged && !missingCommunity && !demoDatesExpired) {
    return { snapshot, changed: false };
  }

  const nextNotices = snapshot.notices ?? demoNotices;
  const nextComments = snapshot.sessionComments ?? demoSessionComments;

  if (!changed) {
    return {
      snapshot: {
        ...snapshot,
        club: migratedClub,
        sessions: nextSessions,
        notices: nextNotices,
        sessionComments: nextComments,
      },
      changed: true,
    };
  }

  const memberIdByParticipantId = new Map<number, number>();
  const participants = (snapshot.participants ?? []).map((p) => {
    if (p.memberId != null) {
      memberIdByParticipantId.set(p.id, p.memberId);
      const upgraded = upgradedByMemberId.get(p.memberId);
      if (upgraded && p.displayName.trim() === upgraded.depositorName) {
        return { ...p, displayName: upgraded.nickname };
      }
    }
    return p;
  });

  const matches = (snapshot.matches ?? []).map((match) => ({
    ...match,
    players: match.players.map((player) => {
      const resolvedMemberId =
        player.memberId ?? memberIdByParticipantId.get(player.participantId) ?? null;
      if (resolvedMemberId == null) return player;
      const upgraded = upgradedByMemberId.get(resolvedMemberId);
      if (upgraded && player.displayName.trim() === upgraded.depositorName) {
        return {
          ...player,
          memberId: resolvedMemberId,
          displayName: upgraded.nickname,
        };
      }
      return player.memberId === undefined
        ? { ...player, memberId: resolvedMemberId }
        : player;
    }),
  }));

  const settlementItems = (snapshot.settlementItems ?? []).map((item) => {
    const memberId = memberIdByParticipantId.get(item.participantId);
    if (memberId == null) return item;
    const upgraded = upgradedByMemberId.get(memberId);
    if (upgraded && item.displayName.trim() === upgraded.depositorName) {
      return { ...item, displayName: upgraded.nickname };
    }
    return item;
  });

  const membershipDues = (snapshot.membershipDues ?? []).map((due) => {
    const upgraded = upgradedByMemberId.get(due.memberId);
    if (upgraded && due.memberName.trim() === upgraded.depositorName) {
      return { ...due, memberName: upgraded.nickname };
    }
    return due;
  });

  return {
    snapshot: {
      ...snapshot,
      club: migratedClub,
      members,
      sessions: nextSessions,
      participants,
      matches,
      settlementItems,
      membershipDues,
      notices: nextNotices,
      sessionComments: nextComments,
    },
    changed: true,
  };
}

export function buildEmptyClubSnapshot(
  club: Club,
  ownerNickname = "방장",
  ownerDepositorName = ""
): ClubSnapshot {
  return {
    club,
    members: [
      {
        id: 1,
        clubId: club.id,
        nickname: ownerNickname.trim() || "방장",
        depositorName: ownerDepositorName.trim() || undefined,
        role: "owner",
        gender: "M",
        ntrp: 3.5,
        careerMonths: 36,
        hand: "R",
        eloRating: 1250,
        status: "active",
        wins: 0,
        draws: 0,
        losses: 0,
        attendanceCount: 0,
      },
    ],
    sessions: [],
    participants: [],
    guestRequests: [],
    matches: [],
    settlements: [],
    settlementItems: [],
    membershipDues: [],
    ledgerEntries: [],
    notices: [],
    sessionComments: [],
  };
}

export function computeMemberRankings(
  members: ClubMember[],
  scoringRules: { win: number; draw: number; loss: number },
  sortBy: "elo" | "points" | "winRate" | "attendance" = "elo"
): MemberStats[] {
  const enriched = members
    .filter((member) => member.status === "active")
    .map((member) => {
    const matchesPlayed = member.wins + member.draws + member.losses;
    const points =
      member.wins * scoringRules.win +
      member.draws * scoringRules.draw +
      member.losses * scoringRules.loss;
    const winRate = matchesPlayed > 0 ? Math.round((member.wins / matchesPlayed) * 100) : 0;
    return {
      ...member,
      matchesPlayed,
      points,
      winRate,
      rank: 0,
    };
  });

  enriched.sort((a, b) => {
    if (sortBy === "points") {
      return b.points - a.points || b.eloRating - a.eloRating;
    }
    if (sortBy === "winRate") {
      return b.winRate - a.winRate || b.wins - a.wins;
    }
    if (sortBy === "attendance") {
      return b.attendanceCount - a.attendanceCount || b.eloRating - a.eloRating;
    }
    return b.eloRating - a.eloRating || b.points - a.points;
  });

  return enriched.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}
