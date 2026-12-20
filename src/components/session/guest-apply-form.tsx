"use client";

import { useEffect, useState, type FormEvent } from "react";
import { KakaoLoginButton } from "@/components/auth/kakao-login-button";
import { PushOptInBanner } from "@/components/notifications/push-opt-in-banner";
import { NtrpGuideHelper } from "@/components/profile/ntrp-guide-helper";
import { useAuth } from "@/components/providers/auth-provider";
import { CareerStartInput } from "@/components/ui/career-start-input";
import { NumericInput } from "@/components/ui/numeric-input";
import { submitGuestRequestDb } from "@/lib/supabase/club-repository";
import {
  careerMonthsToStartYm,
  careerStartYmToMonths,
  formatKRW,
  getErrorMessage,
} from "@/lib/utils";
import type { Gender, SessionFeeType } from "@/types/domain";

interface GuestApplyFormProps {
  clubId: number;
  sessionId: number;
  feeType?: SessionFeeType;
  guestFee: number;
  nextPath?: string;
  onSuccess?: (applicantName: string) => void;
  onCancel?: () => void;
}

export function GuestApplyForm({
  clubId,
  sessionId,
  feeType,
  guestFee,
  nextPath = "/",
  onSuccess,
  onCancel,
}: GuestApplyFormProps) {
  const {
    user,
    displayName,
    userProfile,
    profileLoaded,
    profileRevision,
    updateUserProfile,
  } = useAuth();

  const [name, setName] = useState("");
  const [depositorName, setDepositorName] = useState("");
  const [gender, setGender] = useState<Gender>("M");
  const [ntrp, setNtrp] = useState(3.0);
  const [careerStartYm, setCareerStartYm] = useState(() =>
    careerMonthsToStartYm(24)
  );
  const [careerMonths, setCareerMonths] = useState(24);
  const [phoneLast4, setPhoneLast4] = useState("");
  const [note, setNote] = useState("");
  const [autoFilledForUser, setAutoFilledForUser] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedName, setSubmittedName] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !profileLoaded) return;
    const syncKey = `${user.id}:${profileRevision}`;
    if (autoFilledForUser === syncKey) return;
    setName((prev) => prev || userProfile.nickname || displayName || "");
    setDepositorName((prev) => prev || displayName || "");
    if (userProfile.gender === "M" || userProfile.gender === "F") {
      setGender(userProfile.gender);
    }
    if (userProfile.ntrp != null) {
      setNtrp(userProfile.ntrp);
    }
    if (userProfile.careerStartYm || userProfile.careerMonths != null) {
      const ym =
        userProfile.careerStartYm ||
        careerMonthsToStartYm(userProfile.careerMonths ?? 24);
      setCareerStartYm(ym);
      setCareerMonths(
        careerStartYmToMonths(ym) ?? userProfile.careerMonths ?? 24
      );
    }
    if (userProfile.phoneLast4) {
      setPhoneLast4(userProfile.phoneLast4);
    }
    setAutoFilledForUser(syncKey);
  }, [autoFilledForUser, displayName, profileLoaded, profileRevision, user, userProfile]);

  const submitLabel =
    feeType === "free"
      ? "게스트 신청 제출 (무료)"
      : feeType === "split_n" && guestFee === 0
        ? "게스트 신청 제출 (1/N 정산)"
        : guestFee === 0
          ? "게스트 신청 제출"
          : `게스트 신청 제출 (${formatKRW(guestFee)})`;

  if (!user) {
    return (
      <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950">
        <p className="font-bold">로그인 후 게스트 신청이 가능합니다</p>
        <p className="text-[11px] leading-relaxed text-amber-900">
          게스트 참여 모임의 대진표, 정산 입금 확인 요청, 신청 상태 조회를 위해 카카오 로그인이 필요합니다.
        </p>
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <KakaoLoginButton nextPath={nextPath} />
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              닫기
            </button>
          )}
        </div>
      </div>
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage("이름을 입력해 주세요.");
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    const resolvedMonths = careerStartYmToMonths(careerStartYm) ?? careerMonths;
    try {
      await submitGuestRequestDb(clubId, {
        sessionId,
        name: trimmedName,
        depositorName: depositorName.trim() || displayName || "",
        gender,
        ntrp: ntrp || 3.0,
        careerMonths: resolvedMonths,
        careerStartYm,
        phoneLast4: phoneLast4.trim(),
        note: note.trim(),
      });
      await updateUserProfile({
        gender,
        ntrp: ntrp || 3.0,
        careerStartYm,
        careerMonths: resolvedMonths,
        phoneLast4: phoneLast4.trim(),
      });
      setSubmittedName(trimmedName);
      onSuccess?.(trimmedName);
    } catch (err) {
      setErrorMessage(
        getErrorMessage(err, "게스트 신청에 실패했습니다.")
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedName) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
        <p className="font-bold">
          {submittedName} 님의 게스트 신청이 접수되었습니다.
        </p>
        <p className="mt-1 text-[11px] text-emerald-800">
          운영진 승인 후 확정 명단에 반영됩니다.
        </p>
        <PushOptInBanner context="guest_applied" className="mt-2.5" />
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3"
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-amber-950">
          내 프로필 정보 자동 입력됨
        </span>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_76px] gap-1.5">
        <input
          aria-label="닉네임"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="닉네임 *"
          required
          className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400"
        />
        <input
          aria-label="실명"
          value={depositorName}
          onChange={(e) => setDepositorName(e.target.value)}
          placeholder="실명 (입금확인)"
          className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400"
        />
        <select
          aria-label="성별"
          value={gender}
          onChange={(e) => setGender(e.target.value as Gender)}
          className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-900"
        >
          <option value="M">남</option>
          <option value="F">여</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[11px] font-semibold text-slate-600">
            NTRP
          </label>
          <NumericInput
            aria-label="NTRP"
            allowDecimal
            emptyWhenZero={false}
            min={1.0}
            max={7.0}
            value={ntrp}
            onValueChange={setNtrp}
            className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900"
          />
        </div>
        <div>
          <label className="text-[11px] font-semibold text-slate-600">
            연락처 뒤4자리
          </label>
          <input aria-label="연락처 뒤4자리"
            value={phoneLast4}
            onChange={(e) => setPhoneLast4(e.target.value)}
            maxLength={4}
            placeholder="4821"
            className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900"
          />
        </div>
      </div>

      <CareerStartInput
        compact
        label="구력 시작 년월"
        value={careerStartYm}
        onChange={(nextYm, months) => {
          setCareerStartYm(nextYm);
          setCareerMonths(months);
        }}
      />

      <NtrpGuideHelper
        currentNtrp={ntrp || null}
        onSelect={(val) => setNtrp(val)}
      />

      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="한 줄 메모 (예: 랠리 위주 선호, 지인 소개)"
        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400"
      />

      {errorMessage && (
        <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700">
          {errorMessage}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="flex-1 rounded-xl bg-amber-600 py-2 text-xs font-bold text-white transition hover:bg-amber-700 disabled:opacity-50"
        >
          {submitting ? "제출 중..." : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
          >
            닫기
          </button>
        )}
      </div>
    </form>
  );
}
