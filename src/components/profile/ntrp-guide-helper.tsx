"use client";

import { HelpCircle } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export interface NtrpGuideAnswers {
  experience: 0 | 1 | 2 | 3;
  rally: 0 | 1 | 2 | 3;
  serveAndMatch: 0 | 1 | 2 | 3;
}

export interface NtrpRecommendation {
  ntrp: number;
  label: string;
  summary: string;
}

const NTRP_TABLE: { ntrp: number; label: string; desc: string }[] = [
  { ntrp: 1.5, label: "입문", desc: "레슨·구력 6개월 미만, 랠리 연결 연습 중" },
  { ntrp: 2.0, label: "초보", desc: "기본 스트로크는 치지만 랠리가 짧고 서브 불안정" },
  { ntrp: 2.5, label: "초중급", desc: "느린 랠리 연결 가능, 세컨드 서브·간단한 복식 진행" },
  { ntrp: 3.0, label: "중급", desc: "포핸드·백핸드 방향 조절 가능, 코트 앞뒤 이동 숙지" },
  { ntrp: 3.5, label: "중상급", desc: "안정적 랠리·발리·네트플레이 가능, 동호인 주력 레벨" },
  { ntrp: 4.0, label: "상급", desc: "스핀·슬라이스·강서브 구사, 대회 입상 및 전술 운영" },
  { ntrp: 4.5, label: "최상급", desc: "빠른 템포의 공격적 플레이, 오픈부/선수급 동호인" },
];

export function calculateRecommendedNtrp(
  answers: NtrpGuideAnswers
): NtrpRecommendation {
  const score = answers.experience + answers.rally + answers.serveAndMatch;
  if (score <= 1) {
    return {
      ntrp: 1.5,
      label: "1.5 (입문)",
      summary: "기초 폼과 랠리 연결을 익히는 입문 단계입니다.",
    };
  }
  if (score <= 3) {
    return {
      ntrp: 2.0,
      label: "2.0 (초보)",
      summary: "기본 스트로크로 짧은 랠리와 게임 규칙을 익히는 단계입니다.",
    };
  }
  if (score <= 4) {
    return {
      ntrp: 2.5,
      label: "2.5 (초중급)",
      summary: "느린 볼 랠리가 이어지며 복식 게임을 시작하는 단계입니다.",
    };
  }
  if (score <= 6) {
    return {
      ntrp: 3.0,
      label: "3.0 (중급)",
      summary: "포·백핸드 방향 조절과 안정적인 복식 게임이 가능합니다.",
    };
  }
  if (score <= 7) {
    return {
      ntrp: 3.5,
      label: "3.5 (중상급)",
      summary: "안정적 랠리·발리·서브를 고루 갖춘 동호인 주력 레벨입니다.",
    };
  }
  if (score <= 8) {
    return {
      ntrp: 4.0,
      label: "4.0 (상급)",
      summary: "구종 변화와 네트 장악으로 경기를 주도하는 상급 레벨입니다.",
    };
  }
  return {
    ntrp: 4.5,
    label: "4.5 (최상급)",
    summary: "빠른 페이스와 강한 서브·스트로크의 최상급 동호인 레벨입니다.",
  };
}

interface NtrpGuideHelperProps {
  currentNtrp?: number | null;
  onSelect: (ntrp: number) => void;
  defaultOpen?: boolean;
}

export function NtrpGuideHelper({
  currentNtrp,
  onSelect,
  defaultOpen = false,
}: NtrpGuideHelperProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [tab, setTab] = useState<"quiz" | "table">("quiz");
  const [answers, setAnswers] = useState<NtrpGuideAnswers>({
    experience: 1,
    rally: 1,
    serveAndMatch: 1,
  });

  const rec = calculateRecommendedNtrp(answers);

  return (
    <div className="rounded-xl border border-teal-200/80 bg-teal-50/40 p-2.5">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between text-left text-[11px] font-bold text-teal-900"
      >
        <span className="inline-flex items-center gap-1.5">
          <HelpCircle className="h-3.5 w-3.5 text-teal-700" />
          NTRP 간단 판단 (내 실력 쉽게 찾기)
        </span>
        <span className="text-[10px] font-semibold text-teal-700">
          {open ? "접기" : "열기"}
        </span>
      </button>

      {open && (
        <div className="mt-2.5 space-y-2.5 border-t border-teal-100 pt-2.5">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-white p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setTab("quiz")}
              className={cn(
                "rounded-md py-1 transition",
                tab === "quiz"
                  ? "bg-teal-700 text-white"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              3문항 자가 체크
            </button>
            <button
              type="button"
              onClick={() => setTab("table")}
              className={cn(
                "rounded-md py-1 transition",
                tab === "table"
                  ? "bg-teal-700 text-white"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              레벨 기준표
            </button>
          </div>

          {tab === "quiz" ? (
            <div className="space-y-2 text-[11px]">
              <div>
                <label className="block font-semibold text-slate-700">
                  1. 구력 · 레슨 경험
                </label>
                <select aria-label="1. 구력 · 레슨 경험"
                  value={answers.experience}
                  onChange={(e) =>
                    setAnswers((p) => ({
                      ...p,
                      experience: Number(e.target.value) as 0 | 1 | 2 | 3,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium"
                >
                  <option value={0}>6개월 미만 (입문/초보)</option>
                  <option value={1}>6개월 ~ 1년 반</option>
                  <option value={2}>1년 반 ~ 3년</option>
                  <option value={3}>3년 이상 (꾸준한 게임 경험)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700">
                  2. 랠리 · 스트로크 수준
                </label>
                <select aria-label="2. 랠리 · 스트로크 수준"
                  value={answers.rally}
                  onChange={(e) =>
                    setAnswers((p) => ({
                      ...p,
                      rally: Number(e.target.value) as 0 | 1 | 2 | 3,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium"
                >
                  <option value={0}>공 맞추기/넘기기 위주, 5구 이상 랠리 어려움</option>
                  <option value={1}>느린 공 랠리는 이어가지만 방향·강도 조절 미숙</option>
                  <option value={2}>안정적 포/백핸드 랠리 + 기본 발리/로브 가능</option>
                  <option value={3}>스핀·슬라이스 구종 변화와 공격적 발리 구사</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700">
                  3. 서브 · 경기 운영
                </label>
                <select aria-label="3. 서브 · 경기 운영"
                  value={answers.serveAndMatch}
                  onChange={(e) =>
                    setAnswers((p) => ({
                      ...p,
                      serveAndMatch: Number(e.target.value) as 0 | 1 | 2 | 3,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium"
                >
                  <option value={0}>언더서브 또는 더블폴트가 잦음</option>
                  <option value={1}>세컨드 서브로 게임 진행 가능 (복식 위치 연습중)</option>
                  <option value={2}>첫/세컨드 서브 구분, 복식 포메이션·네트 대시 가능</option>
                  <option value={3}>코스 공략 강서브·리턴과 전술적 포인트 운영</option>
                </select>
              </div>

              <div className="rounded-lg border border-teal-200 bg-white p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-teal-900">
                      추천 NTRP: {rec.label}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-600">
                      {rec.summary}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelect(rec.ntrp)}
                    className="shrink-0 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
                  >
                    {rec.ntrp.toFixed(1)} 적용
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <ul className="space-y-1">
              {NTRP_TABLE.map((row) => {
                const selected = currentNtrp === row.ntrp;
                return (
                  <li key={row.ntrp}>
                    <button
                      type="button"
                      onClick={() => onSelect(row.ntrp)}
                      className={cn(
                        "flex w-full items-start justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition",
                        selected
                          ? "border-teal-500 bg-white ring-1 ring-teal-500"
                          : "border-slate-200 bg-white hover:border-teal-300"
                      )}
                    >
                      <span className="shrink-0 font-extrabold text-teal-800">
                        {row.ntrp.toFixed(1)} ({row.label})
                      </span>
                      <span className="text-[10px] text-slate-600">{row.desc}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
