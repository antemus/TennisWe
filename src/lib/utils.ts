import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Gender, MatchFormat, SessionType } from "@/types/domain";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatKRW(amount: number): string {
  return `${new Intl.NumberFormat("ko-KR").format(amount)}원`;
}

export function formatNtrp(ntrp: number): string {
  return ntrp.toFixed(1);
}

export function formatCareer(months: number): string {
  const years = Math.floor(months / 12);
  const rem = months % 12;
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
