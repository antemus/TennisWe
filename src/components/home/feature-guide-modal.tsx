"use client";

import { useEffect } from "react";
import {
  CalendarCheck2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Trophy,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

export interface FeatureGuideItem {
  id: string;
  icon: LucideIcon;
  title: string;
  desc: string;
  question: string;
  overview: string;
  highlights: string[];
  steps: string[];
}

export const TENNISWE_FEATURES: FeatureGuideItem[] = [
  {
    id: "club-openchat",
    icon: ShieldCheck,
    title: "오픈채팅방 · 클럽 관리",
    desc: "초대링크·가입 승인제·공지·운영진 권한·공개/비공개 설정 한 번에",
    question:
      "오픈채팅방 닉네임 규칙 안내, 가입 승인, 공지 관리까지 매번 수작업으로 하시나요?",
    overview:
      "카카오톡 오픈채팅방에 맞춰 닉네임 규칙 안내, 가입 승인제, 운영진 권한 위임, 클럽 공지 및 댓글, 공개/비공개 전환까지 클럽 운영의 모든 기본기를 통합 관리합니다.",
    highlights: [
      "초대코드 · 초대링크 공유 및 비공개 클럽 가입 신청 제어",
      "신규 회원 가입 승인제(대기 → 승인/거절) 및 닉네임 양식 안내",
      "방장 · 운영진 · 정회원 역할 관리 및 실명(입금자명) 공개 범위 설정",
      "클럽 공지 고정(핀) · 모임별 댓글 · 사전 지참/조퇴 마감 기준 설정",
    ],
    steps: [
      "홈에서 '+ 새 클럽 만들기'로 방 이름·지역·닉네임 규칙·정산 계좌를 설정합니다.",
      "초대링크를 오픈채팅방 공지에 올려 회원을 모으고, 가입 대기를 승인합니다.",
      "클럽 · 회원 탭에서 운영진 지정, 회원 모집중 배지, 실명 공개 여부를 조정합니다.",
    ],
  },
  {
    id: "sessions-waitlist",
    icon: CalendarCheck2,
    title: "번개·정기모임 & 자동 대기열",
    desc: "선착순 마감, 취소 시 대기 1순위 자동 승격, 카톡 공지 원클릭 복사",
    question:
      "카톡 댓글로 참석자 세고, 취소자 생기면 대기자에게 일일이 연락하고 계신가요?",
    overview:
      "모임 제목만 입력해도 날짜·시간(분 단위 포함)·코트·위치가 자동 채워지며, 정원 마감 시 대기열과 취소 시 자동 승격, 카카오맵 위치 안내까지 매끄럽게 동작합니다.",
    highlights: [
      "모임 제목 스마트 파싱 ('12/20 수 문수15 630-830' 등) 및 카카오맵 코트 선택",
      "정원 도달 시 자동 대기열 등록 및 취소 시 대기 1번 자동 확정",
      "정회원 누구나 번개 모임 등록 및 오픈/마감/종료/취소(사유 포함) 상태 관리",
      "참석자 명단·지도 링크·입금 계좌가 포함된 카카오톡 공지 원클릭 공유",
    ],
    steps: [
      "모임 탭에서 '+ 모임 만들기'를 누르고 제목·정원·참가비 방식을 선택합니다.",
      "공유된 모임 링크에서 회원이 한 번의 탭으로 참석 또는 대기 신청을 합니다.",
      "참가자는 모임 마감 시간 전 사전 지참·조퇴 예정을 직접 등록할 수 있습니다.",
    ],
  },
  {
    id: "bracket-elo",
    icon: Trophy,
    title: "자동 대진표(KDK·한울) & 스코어",
    desc: "코트 현장 매치 생성 · 탭 한 번으로 점수 기록과 랭킹 즉시 반영",
    question:
      "코트 현장에서 지참·조퇴 인원 빼고 대진표 다시 짜느라 경기 시작이 늦어지나요?",
    overview:
      "출전 경기 수를 공정하게 맞추고 파트너 중복을 최소화하는 자동 대진표를 생성하며, 현장에서 지참·조퇴를 체크해 라운드별 가용 인원만 즉시 편성할 수 있습니다.",
    highlights: [
      "KDK · 한울(혼복/밸런스) · ELO 밸런스 · 고정복식 · 단식 5가지 포맷 지원",
      "지참(몇R부터) · 조퇴(몇R까지) 체크 시 라운드에 반영되고 사전/사후 자동 판정",
      "경기 카드에서 빠른 점수 입력, 대진 수정, 기록 보호(점수 입력 후 실수 덮어쓰기 방지)",
      "점수 입력 전에도 '오늘의 모임 순위'에서 배정 경기수·실시간 승점/득실차 확인",
    ],
    steps: [
      "대진표 탭에서 확정 인원과 출결(지참·조퇴)을 확인하고 포맷·라운드를 선택합니다.",
      "'자동 대진표 생성' 후 '대진표 카톡 공유'로 코트 배정을 안내합니다.",
      "경기가 끝날 때마다 점수를 입력하면 오늘의 모임 순위와 클럽 ELO가 자동 업데이트됩니다.",
    ],
  },
  {
    id: "members-guest",
    icon: Users,
    title: "회원·게스트 & 랭킹/ELO",
    desc: "NTRP·구력 관리부터 게스트 신청·승인, 베스트 파트너 통계까지",
    question:
      "게스트 모집·실력 확인부터 클럽 없이 참여할 모임 찾기까지 번거로우셨나요?",
    overview:
      "정회원별 NTRP·구력·주손 관리, 비회원/지인 게스트 모집과 승인 처리, 개인별 베스트 파트너·상대 전적·모임 참여 및 사후 지참/조퇴 이력을 한눈에 볼 수 있습니다.",
    highlights: [
      "정회원 상세 이력: 전적·ELO·파트너 궁합·모임 참여 횟수·사후 지참/조퇴 집계",
      "외부 게스트 신청(본인 프로필 자동 입력) 및 정회원의 지인 게스트 대리 신청 지원",
      "홈 '게스트 모집' 탭에서 지역별 게스트 모집 중인 모임 모아보기",
      "비로그인·게스트 열람 시 클럽 회원 개인정보·실명 보호 마스킹",
    ],
    steps: [
      "모임 생성 시 '게스트 모집'을 켜면 홈의 게스트 모집 피드에 자동으로 노출됩니다.",
      "신청이 들어오면 모임 상세에서 운영진이 바로 승인하거나 거절할 수 있습니다.",
      "랭킹·홈 TOP 3·참석자 명단에서 회원을 눌러 상세 전적과 참여 이력을 확인하세요.",
    ],
  },
  {
    id: "settlement-dues",
    icon: Wallet,
    title: "1/N 코트비 정산 & 회비판",
    desc: "코트비·볼비 자동 분할, 미입금자 안내 카톡 복사와 입금 체크",
    question:
      "모임 끝나고 코트비·볼비 1/N 계산하고, 입금자 대조하느라 매번 엑셀을 켜시나요?",
    overview:
      "코트비·볼비·조명료 등을 입력하면 모임 인원과 게스트 기준에 맞춰 1/N 금액이 자동 계산되며, 월별 정기 회비판과 클럽 회비 장부(수입/지출)까지 투명하게 관리합니다.",
    highlights: [
      "전체 균등 1/N 또는 게스트 고정비 + 회원 1/N 선택, 10원/100원/1,000원 반올림",
      "입금 내역(은행 알림 텍스트) 붙여넣기 자동 매칭 및 회원 '입금했어요' 확인요청",
      "월별 정기 회비판 생성, 전체 미납 현황(장기 미납 표시) 및 미납 안내 카톡 공유",
      "클럽 회비 장부 수입·지출 기록, 엑셀/문자 붙여넣기 일괄 등록 및 잔액 관리",
    ],
    steps: [
      "모임 등록 또는 상세 화면에서 코트비·볼비 등 비용을 입력하면 자동 정산됩니다.",
      "참여자는 홈 '내 활동 모아보기 → 정산·회비'에서 계좌 복사와 입금 확인 요청을 합니다.",
      "운영진은 은행 입금 알림을 붙여넣어 미입금자를 한 번에 일괄 체크할 수 있습니다.",
    ],
  },
];

interface FeatureGuideModalProps {
  featureId: string | null;
  onClose: () => void;
  onSelectFeature: (id: string) => void;
}

export function FeatureGuideModal({
  featureId,
  onClose,
  onSelectFeature,
}: FeatureGuideModalProps) {
  const index = featureId
    ? TENNISWE_FEATURES.findIndex((f) => f.id === featureId)
    : -1;
  const feature = index >= 0 ? TENNISWE_FEATURES[index] : null;

  useEffect(() => {
    if (!feature) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [feature, onClose]);

  if (!feature) return null;

  const Icon = feature.icon;
  const prevFeature =
    TENNISWE_FEATURES[
      (index - 1 + TENNISWE_FEATURES.length) % TENNISWE_FEATURES.length
    ];
  const nextFeature = TENNISWE_FEATURES[(index + 1) % TENNISWE_FEATURES.length];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 p-3 sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="feature-guide-modal-title"
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-teal-900 px-4 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-lime-300">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold tracking-wide text-teal-200">
                TennisWe 기능 안내 ({index + 1}/{TENNISWE_FEATURES.length})
              </p>
              <h3
                id="feature-guide-modal-title"
                className="text-sm font-bold text-white"
              >
                {feature.title}
              </h3>
            </div>
          </div>
          <button
            type="button"
            aria-label="기능 안내 닫기"
            onClick={onClose}
            className="rounded-lg p-1 text-teal-100 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-4 text-xs">
          <div className="space-y-2 rounded-xl border border-teal-100 bg-teal-50/75 p-3.5">
            <p className="flex items-start gap-1.5 text-[13px] leading-snug font-extrabold text-teal-950">
              <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[10px] font-black text-lime-200">
                Q
              </span>
              <span>{feature.question}</span>
            </p>
            <p className="border-t border-teal-200/60 pt-2 leading-relaxed text-slate-700">
              {feature.overview}
            </p>
          </div>

          <div>
            <h4 className="text-[11px] font-bold text-teal-900">주요 제공 기능</h4>
            <ul className="mt-2 space-y-1.5">
              {feature.highlights.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 text-slate-700"
                >
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                  <span className="leading-relaxed">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-[11px] font-bold text-slate-800">이렇게 활용하세요</h4>
            <ol className="mt-2 space-y-1.5">
              {feature.steps.map((step, idx) => (
                <li
                  key={step}
                  className="flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-slate-700"
                >
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[10px] font-bold text-white">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs">
          <button
            type="button"
            onClick={() => onSelectFeature(prevFeature.id)}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            이전
          </button>
          <button
            type="button"
            onClick={onClose}
            className="whitespace-nowrap rounded-lg bg-teal-700 px-4 py-1.5 font-bold text-white hover:bg-teal-800"
          >
            확인
          </button>
          <button
            type="button"
            onClick={() => onSelectFeature(nextFeature.id)}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
          >
            다음
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
