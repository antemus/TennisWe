"use client";

import { Sparkles, User, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { NtrpGuideHelper } from "@/components/profile/ntrp-guide-helper";
import { useAuth } from "@/components/providers/auth-provider";
import { CareerStartInput } from "@/components/ui/career-start-input";
import { NumericInput } from "@/components/ui/numeric-input";
import { validateKakaoPayLink } from "@/lib/kakaopay";
import {
  KOREA_REGIONS,
  careerMonthsToStartYm,
  careerStartYmToMonths,
} from "@/lib/utils";
import type { Gender, Hand } from "@/types/domain";

function getDismissKey(userId: string) {
  return `tenniswe:onboarding-dismissed:${userId}`;
}

export function FirstLoginProfileModal() {
  const {
    user,
    displayName,
    userProfile,
    profileLoaded,
    profileModalOpen,
    closeProfileModal,
    updateUserProfile,
  } = useAuth();

  const [dismissed, setDismissed] = useState(false);
  const [nickname, setNickname] = useState("");
  const [gender, setGender] = useState<Gender>("M");
  const [ntrp, setNtrp] = useState(2.5);
  const [careerStartYm, setCareerStartYm] = useState(() =>
    careerMonthsToStartYm(12)
  );
  const [careerMonths, setCareerMonths] = useState(12);
  const [hand, setHand] = useState<Hand>("R");
  const [phoneLast4, setPhoneLast4] = useState("");
  const [region, setRegion] = useState("");
  const [bankInfo, setBankInfo] = useState("");
  const [kakaopayLink, setKakaopayLink] = useState("");
  const [kakaopayError, setKakaopayError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) {
      setDismissed(false);
      return;
    }
    try {
      setDismissed(
        window.sessionStorage.getItem(getDismissKey(user.id)) === "1"
      );
    } catch {
      setDismissed(false);
    }
  }, [user]);

  const isOnboardingOpen = Boolean(
    user && profileLoaded && !userProfile.ntrpOnboarded && !dismissed
  );
  const isOpen = Boolean(user && (profileModalOpen || isOnboardingOpen));
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!isOpen || !user) return;
    setNickname(userProfile.nickname || displayName || "");
    setGender(userProfile.gender === "F" ? "F" : "M");
    setNtrp(userProfile.ntrp != null ? userProfile.ntrp : 2.5);
    const resolvedYm =
      userProfile.careerStartYm ||
      careerMonthsToStartYm(userProfile.careerMonths ?? 12);
    setCareerStartYm(resolvedYm);
    setCareerMonths(
      careerStartYmToMonths(resolvedYm) ?? userProfile.careerMonths ?? 12
    );
    setHand(userProfile.hand === "L" ? "L" : "R");
    setPhoneLast4(userProfile.phoneLast4 || "");
    setRegion(userProfile.region || "");
    setBankInfo(userProfile.bankInfo || "");
    setKakaopayLink(userProfile.kakaopayLink || "");
    setKakaopayError(null);
  }, [isOpen, displayName, user, userProfile]);

  // Escape closes the dialog (WCAG 2.1.2 / dialog pattern).
  useEffect(() => {
    if (!isOpen || !userId) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (profileModalOpen) {
        closeProfileModal();
        return;
      }
      try {
        window.sessionStorage.setItem(getDismissKey(userId as string), "1");
      } catch {
        // Ignore storage failures.
      }
      setDismissed(true);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeProfileModal, isOpen, profileModalOpen, userId]);

  if (!isOpen) {
    return null;
  }

  function handleDismiss() {
    if (profileModalOpen) {
      closeProfileModal();
      return;
    }
    if (user) {
      try {
        window.sessionStorage.setItem(getDismissKey(user.id), "1");
      } catch {
        // Ignore
      }
    }
    setDismissed(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const kakaopayValidation = validateKakaoPayLink(kakaopayLink);
    if (!kakaopayValidation.valid) {
      setKakaopayError(kakaopayValidation.error ?? "올바른 카카오페이 링크를 입력해 주세요.");
      return;
    }
    setKakaopayError(null);
    setSaving(true);
    try {
      await updateUserProfile({
        nickname: nickname.trim() || displayName || "테니스 플레이어",
        gender,
        ntrp: ntrp || 2.5,
        careerStartYm,
        careerMonths: careerStartYmToMonths(careerStartYm) ?? careerMonths,
        hand,
        phoneLast4: phoneLast4.trim(),
        region,
        bankInfo: bankInfo.trim(),
        kakaopayLink: kakaopayValidation.normalized,
        ntrpOnboarded: true,
      });
      if (profileModalOpen) {
        closeProfileModal();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="내 테니스 프로필 설정"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-2xs sm:items-center"
    >
      <form
        onSubmit={handleSave}
        className="max-h-[90dvh] w-full max-w-[440px] space-y-3 overflow-y-auto rounded-2xl bg-white p-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
              {profileModalOpen ? (
                <User className="h-3 w-3" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              {profileModalOpen ? "내 프로필" : "첫 로그인 프로필 설정"}
            </span>
            <h2 className="mt-1 text-base font-extrabold text-slate-900">
              {profileModalOpen
                ? "내 테니스 프로필 확인 · 수정"
                : "내 NTRP · 활동 지역을 설정하세요"}
            </h2>
            <p className="text-[11px] text-slate-500">
              {profileModalOpen
                ? "성별 · NTRP · 구력 · 주손을 수정하면 가입된 모든 클럽에 자동 동기화됩니다. (닉네임 · 활동 지역은 별도 유지)"
                : "게스트 신청 시 자동 입력되며, 설정한 지역이 게스트 모집 모임에 기본 적용됩니다."}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={profileModalOpen ? "프로필 닫기" : "나중에 설정"}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              이름 / 닉네임 *
            </label>
            <input aria-label="이름 / 닉네임"
              type="text"
              required
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              성별
            </label>
            <select aria-label="성별"
              value={gender}
              onChange={(e) => setGender(e.target.value as Gender)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold outline-none focus:border-teal-600"
            >
              <option value="M">남성</option>
              <option value="F">여성</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              NTRP *
            </label>
            <NumericInput
              aria-label="NTRP"
              allowDecimal
              emptyWhenZero={false}
              min={1.0}
              max={7.0}
              required
              value={ntrp}
              onValueChange={setNtrp}
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-bold text-teal-900 outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              주손
            </label>
            <select aria-label="주손"
              value={hand}
              onChange={(e) => setHand(e.target.value as Hand)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-semibold outline-none focus:border-teal-600"
            >
              <option value="R">오른손</option>
              <option value="L">왼손</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              연락처 뒤4자리
            </label>
            <input aria-label="연락처 뒤4자리"
              type="text"
              maxLength={4}
              value={phoneLast4}
              onChange={(e) => setPhoneLast4(e.target.value)}
              placeholder="1234"
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <CareerStartInput
          label="테니스 시작 년월 (구력 자동 계산)"
          value={careerStartYm}
          onChange={(nextYm, months) => {
            setCareerStartYm(nextYm);
            setCareerMonths(months);
          }}
        />

        <NtrpGuideHelper
          defaultOpen={!profileModalOpen}
          currentNtrp={ntrp || null}
          onSelect={(val) => setNtrp(val)}
        />

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              활동 지역 (게스트 모집 필터 기본값)
            </label>
            <select aria-label="활동 지역 (게스트 모집 필터 기본값)"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold outline-none focus:border-teal-600"
            >
              <option value="">미설정 (전체 지역)</option>
              {KOREA_REGIONS.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              내 입금 계좌 (번개·친선전 기본값)
            </label>
            <input
              aria-label="내 입금 계좌"
              type="text"
              value={bankInfo}
              onChange={(e) => setBankInfo(e.target.value)}
              placeholder="예: 카카오뱅크 3333-01-1234567 홍길동"
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              내 카카오페이 송금 링크 (선택)
            </label>
            <input
              aria-label="내 카카오페이 송금 링크"
              type="url"
              value={kakaopayLink}
              onChange={(e) => {
                setKakaopayLink(e.target.value);
                if (kakaopayError) setKakaopayError(null);
              }}
              placeholder="https://qr.kakaopay.com/..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
            />
            {kakaopayError ? (
              <p className="mt-1 text-[10px] font-semibold text-rose-600">
                {kakaopayError}
              </p>
            ) : (
              <p className="mt-1 text-[10px] text-slate-500">
                카카오톡 &gt; 카카오페이 &gt; 송금코드 &gt; 링크 복사
              </p>
            )}
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={handleDismiss}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            {profileModalOpen ? "취소" : "나중에"}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 rounded-xl bg-teal-700 py-2.5 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
          >
            {saving
              ? "저장 중..."
              : profileModalOpen
                ? "프로필 저장하기"
                : "프로필 저장하고 시작하기"}
          </button>
        </div>

        {profileModalOpen && (
          <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-slate-100 pt-3 text-[11px] text-slate-400">
            <Link
              href="/privacy"
              onClick={closeProfileModal}
              className="hover:text-slate-700 hover:underline"
            >
              개인정보처리방침
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              href="/terms"
              onClick={closeProfileModal}
              className="hover:text-slate-700 hover:underline"
            >
              이용약관
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              href="/account-deletion"
              onClick={closeProfileModal}
              className="hover:text-slate-700 hover:underline"
            >
              계정 삭제 안내
            </Link>
          </div>
        )}
      </form>
    </div>
  );
}
