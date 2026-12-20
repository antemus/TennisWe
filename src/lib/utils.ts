import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type {
  Club,
  ClubRole,
  Gender,
  MatchFormat,
  SessionFeeType,
  SessionSettlementConfig,
  SessionType,
  Settlement,
} from "@/types/domain";

export const KOREA_REGIONS = [
  "서울",
  "경기",
  "인천",
  "울산",
  "부산",
  "대구",
  "대전",
  "광주",
  "세종",
  "강원",
  "충북",
  "충남",
  "전북",
  "전남",
  "경북",
  "경남",
  "제주",
  "전국/기타",
] as const;

export function formatSessionFeeSummary(
  session: { feeType?: SessionFeeType; memberFee: number; guestFee: number },
  separator = " · ",
  settlement?: Pick<Settlement, "mode" | "guestFixedFee"> | null
): string {
  if (settlement) {
    if (settlement.mode === "equal") {
      return "1/N 사후 정산";
    }
    if (settlement.mode === "guest_fixed") {
      const fixedGuest = Math.max(0, Math.floor(settlement.guestFixedFee ?? 0));
      return fixedGuest > 0
        ? `1/N 정산${separator}게스트 ${formatKRW(fixedGuest)}`
        : "1/N 사후 정산";
    }
  }
  const feeType = session.feeType ?? "fixed";
  if (feeType === "free") {
    return "비용 없음 (무료)";
  }
  if (feeType === "split_n") {
    return session.guestFee > 0
      ? `1/N 정산${separator}게스트 ${formatKRW(session.guestFee)}`
      : "1/N 사후 정산";
  }
  return `회원 ${formatKRW(session.memberFee)}${separator}게스트 ${formatKRW(session.guestFee)}`;
}

export function getKstTomorrowDateString(nowMs = Date.now()): string {
  const tomorrow = new Date(nowMs + 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(tomorrow);
}

export function extractKstDateTimeParts(iso: string): { date: string; time: string } {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { date: getKstTomorrowDateString(), time: "19:30" };
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(parsed);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const rawHour = get("hour");
  const hour = rawHour === "24" ? "00" : rawHour;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${hour}:${get("minute")}`,
  };
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatKRW(amount: number): string {
  return `${new Intl.NumberFormat("ko-KR").format(amount)}원`;
}

export function formatNtrp(ntrp: number): string {
  return ntrp.toFixed(1);
}

const CAREER_YM_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidCareerStartYm(value: string | null | undefined): boolean {
  if (!value) return false;
  return CAREER_YM_REGEX.test(value.trim());
}

export function careerStartYmToMonths(
  startYm: string | null | undefined,
  now = new Date()
): number | null {
  if (!startYm || !isValidCareerStartYm(startYm)) return null;
  const [yStr, mStr] = startYm.trim().split("-");
  const startYear = Number(yStr);
  const startMonth = Number(mStr);
  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth() + 1;
  return Math.max(0, (nowYear - startYear) * 12 + (nowMonth - startMonth));
}

export function careerMonthsToStartYm(
  months: number | null | undefined,
  now = new Date()
): string {
  const safeMonths = Math.max(0, Math.floor(months ?? 0));
  const totalNowMonths = now.getFullYear() * 12 + now.getMonth();
  const targetTotal = Math.max(1980 * 12, totalNowMonths - safeMonths);
  const year = Math.floor(targetTotal / 12);
  const month = (targetTotal % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function resolveEffectiveCareerMonths(
  careerMonths: number | null | undefined,
  careerStartYm?: string | null,
  now = new Date()
): number {
  const fromYm = careerStartYmToMonths(careerStartYm, now);
  if (fromYm !== null) return fromYm;
  return Math.max(0, Math.floor(careerMonths ?? 0));
}

export function formatCareer(months: number): string {
  const safe = Math.max(0, Math.floor(months || 0));
  const years = Math.floor(safe / 12);
  const rem = safe % 12;
  if (years === 0) return `${rem}개월`;
  if (rem === 0) return `${years}년`;
  return `${years}년 ${rem}개월`;
}

export function formatGenderLabel(gender: Gender): string {
  if (gender === "M") return "남";
  if (gender === "F") return "여";
  return "기타";
}

export function formatSessionTypeLabel(type: SessionType): string {
  if (type === "regular") return "정기모임";
  if (type === "flash") return "번개";
  return "친선전";
}

export function formatMatchFormatLabel(format: MatchFormat): string {
  switch (format) {
    case "kdk":
      return "KDK 복식";
    case "hanul":
      return "한울 로테이션";
    case "balanced":
      return "밸런스 랜덤";
    case "fixed_doubles":
      return "고정팀 복식";
    case "singles":
      return "단식";
  }
}

export function formatSessionDate(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

export function formatTimeRange(startIso: string, endIso: string): string {
  const fmt = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${fmt.format(new Date(startIso))} ~ ${fmt.format(new Date(endIso))}`;
}

export function slugifyClubName(input: string): string {
  const ascii = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (ascii.length >= 3) return ascii;
  return `club-${Math.random().toString(36).slice(2, 7)}`;
}

export function formatLoginIdentity(
  nickname?: string | null,
  realName?: string | null
): string {
  const nick = (nickname ?? "").trim();
  const name = (realName ?? "").trim();
  if (nick && name && nick !== name) {
    return `${nick}(${name})`;
  }
  return nick || name || "회원";
}

export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export function formatClubBankInfo(
  club: Pick<Club, "bankName" | "bankAccount" | "bankHolder">
): string {
  return [club.bankName, club.bankAccount, club.bankHolder]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

export function resolveDefaultSessionBankInfo(
  sessionType: SessionType,
  club: Pick<Club, "bankName" | "bankAccount" | "bankHolder">,
  creatorBankInfo?: string | null
): string {
  if (sessionType === "regular") {
    return formatClubBankInfo(club);
  }
  return (creatorBankInfo ?? "").trim();
}

export function formatClubRoleLabel(role: ClubRole): string {
  switch (role) {
    case "owner":
      return "방장";
    case "admin":
      return "운영진";
    case "member":
      return "정회원";
    case "guest":
      return "게스트";
  }
}

export function sumSettlementConfigTotal(
  config?: SessionSettlementConfig | null
): number {
  if (!config) return 0;
  return (
    (config.courtFee ?? 0) +
    (config.ballFee ?? 0) +
    (config.lightFee ?? 0) +
    (config.extraFee ?? 0)
  );
}
