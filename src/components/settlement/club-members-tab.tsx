"use client";

import { AlertTriangle, KeyRound, Pencil, Settings, Trash2, UserCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { CopyButton } from "@/components/ui/copy-button";
import { NumericInput } from "@/components/ui/numeric-input";
import { validateKakaoPayLink } from "@/lib/kakaopay";
import {
  DEFAULT_PRE_NOTICE_AM_HOURS,
  DEFAULT_PRE_NOTICE_PM_HOURS,
  PRE_NOTICE_AM_HOUR_OPTIONS,
  PRE_NOTICE_PM_HOUR_OPTIONS,
  computeClubAttendanceSummaryMap,
} from "@/lib/elo";
import { formatMemberDisplayName } from "@/lib/privacy";
import {
  KOREA_REGIONS,
  formatCareer,
  formatClubRoleLabel,
  formatGenderLabel,
  formatNtrp,
  getErrorMessage,
  resolveEffectiveCareerMonths,
} from "@/lib/utils";
import type { ClubMember, ClubSnapshot, DemoRole, Gender } from "@/types/domain";

interface ClubMembersTabProps {
  slug: string;
  snapshot: ClubSnapshot;
  role: DemoRole;
  isOwner: boolean;
  myMember: ClubMember | null;
  showRealNames: boolean;
}

export function ClubMembersTab({
  slug,
  snapshot,
  role,
  isOwner,
  myMember,
  showRealNames,
}: ClubMembersTabProps) {
  const router = useRouter();
  const { updateUserProfile } = useAuth();
  const {
    updateClubSettings,
    deleteClub,
    updateMemberProfile,
    reviewMemberJoin,
    setMemberRole,
    transferClubOwner,
    setMemberStatus,
  } = useDemo();

  const [memberFeedback, setMemberFeedback] = useState<string | null>(null);
  const [clubNameInput, setClubNameInput] = useState("");
  const [clubDescInput, setClubDescInput] = useState("");
  const [regionInput, setRegionInput] = useState("");
  const [bankNameInput, setBankNameInput] = useState("");
  const [bankAccountInput, setBankAccountInput] = useState("");
  const [bankHolderInput, setBankHolderInput] = useState("");
  const [kakaopayLinkInput, setKakaopayLinkInput] = useState("");
  const [nicknameRuleInput, setNicknameRuleInput] = useState("");
  const [requireApprovalInput, setRequireApprovalInput] = useState(false);
  const [isPublicInput, setIsPublicInput] = useState(true);
  const [allowJoinWithoutInviteInput, setAllowJoinWithoutInviteInput] = useState(false);
  const [isRecruitingMembersInput, setIsRecruitingMembersInput] = useState(false);
  const [recruitmentNoteInput, setRecruitmentNoteInput] = useState("");
  const [showRealNameInput, setShowRealNameInput] = useState(false);
  const [preNoticeAmHoursInput, setPreNoticeAmHoursInput] = useState<number>(
    DEFAULT_PRE_NOTICE_AM_HOURS
  );
  const [preNoticePmHoursInput, setPreNoticePmHoursInput] = useState<number>(
    DEFAULT_PRE_NOTICE_PM_HOURS
  );
  const [savingClubSettings, setSavingClubSettings] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<number | null>(null);
  const [editMemberNickname, setEditMemberNickname] = useState("");
  const [editMemberDepositor, setEditMemberDepositor] = useState("");
  const [editMemberGender, setEditMemberGender] = useState<Gender>("M");
  const [editMemberNtrp, setEditMemberNtrp] = useState(3.0);
  const [savingMemberEdit, setSavingMemberEdit] = useState(false);
  const [showDeleteBox, setShowDeleteBox] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState("");
  const [deletingClub, setDeletingClub] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { club, members } = snapshot;
  const activeMembers = members.filter((m) => m.status === "active");
  const pendingMembers = members.filter((m) => m.status === "pending");
  const inactiveMembers = members.filter((m) => m.status === "inactive");
  const attendanceMap = computeClubAttendanceSummaryMap(snapshot);

  useEffect(() => {
    setClubNameInput(club.name);
    setClubDescInput(club.description);
    setRegionInput(club.region ?? "");
    setBankNameInput(club.bankName);
    setBankAccountInput(club.bankAccount);
    setBankHolderInput(club.bankHolder);
    setKakaopayLinkInput(club.kakaopayLink ?? "");
    setNicknameRuleInput(club.nicknameRule ?? "");
    setRequireApprovalInput(Boolean(club.requireJoinApproval));
    setIsPublicInput(club.isPublic);
    setAllowJoinWithoutInviteInput(Boolean(club.allowJoinWithoutInvite));
    setIsRecruitingMembersInput(Boolean(club.isRecruitingMembers));
    setRecruitmentNoteInput(club.recruitmentNote ?? "");
    setShowRealNameInput(Boolean(club.showRealName));
    setPreNoticeAmHoursInput(club.preNoticeAmHours ?? DEFAULT_PRE_NOTICE_AM_HOURS);
    setPreNoticePmHoursInput(club.preNoticePmHours ?? DEFAULT_PRE_NOTICE_PM_HOURS);
  }, [
    club.id,
    club.name,
    club.description,
    club.region,
    club.isPublic,
    club.bankName,
    club.bankAccount,
    club.bankHolder,
    club.kakaopayLink,
    club.nicknameRule,
    club.requireJoinApproval,
    club.allowJoinWithoutInvite,
    club.isRecruitingMembers,
    club.recruitmentNote,
    club.showRealName,
    club.preNoticeAmHours,
    club.preNoticePmHours,
  ]);

  async function handleSaveClubSettings(e: FormEvent) {
    e.preventDefault();
    setSavingClubSettings(true);
    setMemberFeedback(null);
    try {
      const kakaopayValidation = validateKakaoPayLink(kakaopayLinkInput);
      if (!kakaopayValidation.valid) {
        throw new Error(kakaopayValidation.error);
      }
      await updateClubSettings(slug, {
        name: clubNameInput.trim(),
        description: clubDescInput.trim(),
        region: regionInput,
        isPublic: isPublicInput,
        bankName: bankNameInput.trim(),
        bankAccount: bankAccountInput.trim(),
        bankHolder: bankHolderInput.trim(),
        kakaopayLink: kakaopayValidation.normalized,
        nicknameRule: nicknameRuleInput.trim(),
        requireJoinApproval: requireApprovalInput,
        allowJoinWithoutInvite: !isPublicInput ? allowJoinWithoutInviteInput : false,
        isRecruitingMembers: isRecruitingMembersInput,
        recruitmentNote: isRecruitingMembersInput ? recruitmentNoteInput.trim() : "",
        showRealName: showRealNameInput,
        preNoticeAmHours: preNoticeAmHoursInput,
        preNoticePmHours: preNoticePmHoursInput,
      });
      setMemberFeedback("✅ 클럽 정보 및 운영 설정이 저장되었습니다.");
    } catch (err) {
      setMemberFeedback(
        getErrorMessage(err, "클럽 설정 저장 중 오류가 발생했습니다.")
      );
    } finally {
      setSavingClubSettings(false);
    }
  }

  async function handleDeleteClub() {
    if (deleteConfirmName.trim() !== club.name.trim()) return;
    setDeletingClub(true);
    setDeleteError(null);
    try {
      await deleteClub(slug);
      router.push("/");
    } catch (err) {
      setDeleteError(
        getErrorMessage(err, "클럽 삭제 중 오류가 발생했습니다.")
      );
      setDeletingClub(false);
    }
  }

  async function handleReviewMemberJoin(
    memberId: number,
    nickname: string,
    decision: "approved" | "rejected"
  ) {
    setMemberFeedback(null);
    try {
      await reviewMemberJoin(slug, memberId, decision);
      setMemberFeedback(
        decision === "approved"
          ? `✅ ${nickname} 님의 정회원 가입을 승인했습니다.`
          : `${nickname} 님의 가입 신청을 거절했습니다.`
      );
    } catch (err) {
      setMemberFeedback(
        getErrorMessage(err, "가입 승인 처리 중 오류가 발생했습니다.")
      );
    }
  }

  async function handleSaveMemberEdit(e: FormEvent, memberId: number) {
    e.preventDefault();
    setSavingMemberEdit(true);
    setMemberFeedback(null);
    try {
      await updateMemberProfile(slug, memberId, {
        nickname: editMemberNickname.trim(),
        depositorName: editMemberDepositor.trim(),
        gender: editMemberGender,
        ntrp: editMemberNtrp,
      });
      if (myMember && myMember.id === memberId) {
        await updateUserProfile({
          gender: editMemberGender,
          ntrp: editMemberNtrp,
        });
      }
      setEditingMemberId(null);
      setMemberFeedback(
        "✅ 회원 정보가 수정되었으며 예정 모임 명단과 미정산 내역에도 반영되었습니다."
      );
    } catch (err) {
      setMemberFeedback(
        getErrorMessage(err, "회원 정보 수정 중 오류가 발생했습니다.")
      );
    } finally {
      setSavingMemberEdit(false);
    }
  }

  async function handleToggleAdminRole(
    memberId: number,
    nickname: string,
    currentRole: "admin" | "member"
  ) {
    const nextRole = currentRole === "admin" ? "member" : "admin";
    setMemberFeedback(null);
    try {
      await setMemberRole(slug, memberId, nextRole);
      setMemberFeedback(
        nextRole === "admin"
          ? `✅ ${nickname} 님을 운영진으로 임명했습니다.`
          : `${nickname} 님의 운영진 권한을 해제했습니다.`
      );
    } catch (err) {
      setMemberFeedback(
        getErrorMessage(err, "운영진 권한 변경 중 오류가 발생했습니다.")
      );
    }
  }

  async function handleTransferOwner(memberId: number, nickname: string) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `${nickname} 님에게 방장을 위임하시겠습니까? 위임 후 회원님은 운영진으로 전환됩니다.`
      )
    ) {
      return;
    }
    setMemberFeedback(null);
    try {
      await transferClubOwner(slug, memberId);
      setEditingMemberId(null);
      setMemberFeedback(
        `👑 ${nickname} 님에게 방장을 위임했습니다. 회원님은 운영진으로 전환되었습니다.`
      );
    } catch (err) {
      setMemberFeedback(getErrorMessage(err, "방장 위임 중 오류가 발생했습니다."));
    }
  }

  async function handleToggleMemberStatus(
    memberId: number,
    nickname: string,
    nextStatus: "active" | "inactive"
  ) {
    if (
      nextStatus === "inactive" &&
      typeof window !== "undefined" &&
      !window.confirm(
        `${nickname} 님을 비활성(내보내기) 처리하시겠습니까? 과거 경기·정산 기록은 유지됩니다.`
      )
    ) {
      return;
    }
    setMemberFeedback(null);
    try {
      await setMemberStatus(slug, memberId, nextStatus);
      setEditingMemberId(null);
      setMemberFeedback(
        nextStatus === "inactive"
          ? `${nickname} 님을 비활성 처리했습니다. (기록 보존)`
          : `✅ ${nickname} 님을 정회원으로 재활성화했습니다.`
      );
    } catch (err) {
      setMemberFeedback(
        getErrorMessage(err, "회원 상태 변경 중 오류가 발생했습니다.")
      );
    }
  }

  return (
    <div className="space-y-4">
      {memberFeedback && (
        <div className="rounded-2xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs font-semibold text-teal-950">
          {memberFeedback}
        </div>
      )}

      {/* Club Invite Code (Admin Only) */}
      {role === "admin" && club.inviteCode && (
        <section className="space-y-2.5 rounded-2xl border border-teal-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <KeyRound className="h-4 w-4 text-teal-700" />
              클럽 초대코드
            </h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              {!club.isPublic ? "비공개 클럽 · 운영진 전용" : "운영진 전용"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-teal-100 bg-teal-50/70 px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-teal-800">초대코드</p>
              <p className="truncate font-mono text-base font-extrabold tracking-wider text-teal-950">
                {club.inviteCode}
              </p>
            </div>
            <CopyButton text={club.inviteCode} label="코드 복사" />
          </div>
        </section>
      )}

      {/* Club Info & Join Approval Settings (Admin Only) */}
      {role === "admin" && (
        <form
          onSubmit={handleSaveClubSettings}
          className="space-y-2.5 rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Settings className="h-4 w-4 text-teal-700" />
              클럽 정보 · 운영 설정
            </h2>
            <span className="text-[11px] text-slate-400">운영진 전용</span>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              클럽 / 오픈채팅방 이름 *
            </label>
            <input
              aria-label="클럽 / 오픈채팅방 이름"
              type="text"
              required
              value={clubNameInput}
              onChange={(e) => setClubNameInput(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              한 줄 소개
            </label>
            <input
              aria-label="한 줄 소개"
              type="text"
              value={clubDescInput}
              onChange={(e) => setClubDescInput(e.target.value)}
              placeholder="예: NTRP 2.5~3.5 매주 주말 모임"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              활동 지역
            </label>
            <select
              aria-label="활동 지역"
              value={regionInput}
              onChange={(e) => setRegionInput(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-teal-600"
            >
              <option value="">지역 선택 (선택)</option>
              {KOREA_REGIONS.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                총무 은행
              </label>
              <input
                aria-label="총무 은행"
                type="text"
                value={bankNameInput}
                onChange={(e) => setBankNameInput(e.target.value)}
                placeholder="카카오뱅크"
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                정산 계좌번호
              </label>
              <input
                aria-label="정산 계좌번호"
                type="text"
                value={bankAccountInput}
                onChange={(e) => setBankAccountInput(e.target.value)}
                placeholder="3333-01-..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                예금주
              </label>
              <input
                aria-label="예금주"
                type="text"
                value={bankHolderInput}
                onChange={(e) => setBankHolderInput(e.target.value)}
                placeholder="총무 성명"
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              카카오페이 송금 링크 (선택)
            </label>
            <input
              aria-label="카카오페이 송금 링크"
              type="url"
              value={kakaopayLinkInput}
              onChange={(e) => setKakaopayLinkInput(e.target.value)}
              placeholder="https://qr.kakaopay.com/..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
            />
            {kakaopayLinkInput.trim() &&
            !validateKakaoPayLink(kakaopayLinkInput).valid ? (
              <p className="mt-1 text-[10px] font-semibold text-rose-600">
                {validateKakaoPayLink(kakaopayLinkInput).error}
              </p>
            ) : (
              <p className="mt-1 text-[10px] text-slate-500">
                카카오톡 &gt; 카카오페이 &gt; 송금코드 &gt; 링크 복사
              </p>
            )}
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              회원 닉네임 양식 안내
            </label>
            <input
              aria-label="회원 닉네임 양식 안내"
              type="text"
              value={nicknameRuleInput}
              onChange={(e) => setNicknameRuleInput(e.target.value)}
              placeholder="예: 이름/출생연도/성별 (민수/90/남)"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-teal-600"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={requireApprovalInput}
              onChange={(e) => setRequireApprovalInput(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            <span>
              <strong>가입 승인제</strong> 켜기 (신규 가입 신청을 운영진이 확인 후 승인)
            </span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={!isPublicInput}
              onChange={(e) => setIsPublicInput(!e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            <span>
              <strong>비공개 클럽</strong>으로 전환 (회원 외 입장 불가 · 초대코드로만 가입)
            </span>
          </label>
          {!isPublicInput && (
            <label className="ml-3 flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={allowJoinWithoutInviteInput}
                onChange={(e) => setAllowJoinWithoutInviteInput(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>
                <strong>초대코드 없이 가입 신청 허용</strong> (운영진 승인 후 입장)
              </span>
            </label>
          )}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={isRecruitingMembersInput}
                onChange={(e) => setIsRecruitingMembersInput(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>
                <strong>신규 회원 모집중</strong> 배지 표시 (홈 클럽 목록에 표시)
              </span>
            </label>
            {isRecruitingMembersInput && (
              <input
                aria-label="회원 모집 안내 문구"
                type="text"
                value={recruitmentNoteInput}
                onChange={(e) => setRecruitmentNoteInput(e.target.value)}
                placeholder="예: NTRP 2.5~4.0 남녀 정회원 모집 · 매주 토요일 오전"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
            )}
          </div>
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={showRealNameInput}
              onChange={(e) => setShowRealNameInput(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            <span>
              <strong>회원 실명(입금자명) 공개</strong>
              <span className="mt-0.5 block text-[11px] text-slate-500">
                회원 목록·입금 현황·랭킹 등에 &apos;닉네임(실명)&apos;으로 표시합니다.
                비공개로 설정해도 운영진에게는 실명이 표시됩니다.
              </span>
            </span>
          </label>
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
            <p className="font-bold text-slate-900">사전 지참 · 조퇴 · 취소 마감 기준</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  오전 모임 (00:00~11:59)
                </label>
                <select
                  aria-label="오전 모임 사전 지참 조퇴 마감 기준"
                  value={preNoticeAmHoursInput}
                  onChange={(e) => setPreNoticeAmHoursInput(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-600"
                >
                  {Array.from(
                    new Set([...PRE_NOTICE_AM_HOUR_OPTIONS, preNoticeAmHoursInput])
                  )
                    .sort((a, b) => a - b)
                    .map((h) => (
                      <option key={h} value={h}>
                        {h === 0 ? "모임 시작 직전 (0시간 전)" : `시작 ${h}시간 전`}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  오후 모임 (12:00~23:59)
                </label>
                <select
                  aria-label="오후 모임 사전 지참 조퇴 마감 기준"
                  value={preNoticePmHoursInput}
                  onChange={(e) => setPreNoticePmHoursInput(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-600"
                >
                  {Array.from(
                    new Set([...PRE_NOTICE_PM_HOUR_OPTIONS, preNoticePmHoursInput])
                  )
                    .sort((a, b) => a - b)
                    .map((h) => (
                      <option key={h} value={h}>
                        {h === 0 ? "모임 시작 직전 (0시간 전)" : `시작 ${h}시간 전`}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">
              설정 시간 전에 등록·체크·취소하면 <strong>사전</strong>으로, 이후에 새로 체크하거나
              참석 취소하면 <strong>사후</strong>로 자동 분류됩니다. (예: 오전 07:00 모임 12시간 전 →
              전날 19:00)
            </p>
          </div>
          <button
            type="submit"
            disabled={savingClubSettings}
            className="w-full rounded-xl bg-slate-900 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            {savingClubSettings ? "저장 중..." : "클럽 정보 저장"}
          </button>
        </form>
      )}

      {/* Pending Member Join Approval Queue */}
      {(pendingMembers.length > 0 || club.requireJoinApproval) && (
        <section className="rounded-2xl border border-amber-300/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <UserCheck className="h-4 w-4 text-amber-600" />
              정회원 가입 승인 대기 ({pendingMembers.length}명)
            </h2>
            {role !== "admin" && (
              <span className="text-[11px] text-slate-400">운영진만 승인 가능</span>
            )}
          </div>
          {pendingMembers.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              승인 대기 중인 가입 신청이 없습니다.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {pendingMembers.map((pm) => (
                <div
                  key={pm.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900">
                        {formatMemberDisplayName(
                          pm.nickname,
                          pm.depositorName,
                          showRealNames
                        )}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {formatGenderLabel(pm.gender)} · NTRP {formatNtrp(pm.ntrp)}
                    </p>
                  </div>
                  {role === "admin" && (
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleReviewMemberJoin(pm.id, pm.nickname, "rejected")
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                      >
                        거절
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleReviewMemberJoin(pm.id, pm.nickname, "approved")
                        }
                        className="rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-800"
                      >
                        승인
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Member Directory */}
      <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
        <h2 className="border-b border-slate-100 pb-2.5 text-sm font-bold text-slate-900">
          정회원 명단 ({activeMembers.length}명)
        </h2>
        <ul className="mt-3 divide-y divide-slate-100">
          {activeMembers.map((member) => {
            const isEditing = editingMemberId === member.id;
            const attendance = attendanceMap.get(member.id);
            return (
              <li key={member.id} className="py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/c/${slug}/members/${member.id}`}
                        className="text-sm font-bold text-slate-900 hover:text-teal-700 hover:underline"
                      >
                        {formatMemberDisplayName(
                          member.nickname,
                          member.depositorName,
                          showRealNames
                        )}
                      </Link>
                      {member.role !== "member" && (
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                          {formatClubRoleLabel(member.role)}
                        </span>
                      )}
                      {attendance && (
                        <span className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          참여 {attendance.participationCount}회
                        </span>
                      )}
                      {attendance && attendance.postLateCount > 0 && (
                        <span className="whitespace-nowrap rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                          사후 지참 {attendance.postLateCount}회
                        </span>
                      )}
                      {attendance && attendance.postEarlyLeaveCount > 0 && (
                        <span className="whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                          사후 조퇴 {attendance.postEarlyLeaveCount}회
                        </span>
                      )}
                      {attendance && attendance.postCancelCount > 0 && (
                        <span className="whitespace-nowrap rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                          사후 취소 {attendance.postCancelCount}회
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {formatGenderLabel(member.gender)} · 구력{" "}
                      {formatCareer(
                        resolveEffectiveCareerMonths(
                          member.careerMonths,
                          member.careerStartYm
                        )
                      )}{" "}
                      · {member.hand === "L" ? "왼손" : "오른손"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800">
                      NTRP {formatNtrp(member.ntrp)}
                    </span>
                    {role === "admin" && (
                      <button
                        type="button"
                        aria-label={`${member.nickname} 정보 수정`}
                        onClick={() => {
                          if (isEditing) {
                            setEditingMemberId(null);
                          } else {
                            setEditingMemberId(member.id);
                            setEditMemberNickname(member.nickname);
                            setEditMemberDepositor(member.depositorName ?? "");
                            setEditMemberGender(member.gender);
                            setEditMemberNtrp(member.ntrp);
                          }
                        }}
                        className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>관리</span>
                      </button>
                    )}
                  </div>
                </div>

                {role === "admin" && isEditing && (
                  <div className="mt-2.5 space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/40 p-2.5 text-xs">
                    <form
                      onSubmit={(e) => void handleSaveMemberEdit(e, member.id)}
                      className="space-y-2"
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">
                            오픈채팅 닉네임 *
                          </label>
                          <input
                            aria-label="오픈채팅 닉네임"
                            type="text"
                            required
                            value={editMemberNickname}
                            onChange={(e) => setEditMemberNickname(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-teal-600"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">
                            입금자명 (정산 확인용)
                          </label>
                          <input
                            aria-label="입금자명 (정산 확인용)"
                            type="text"
                            value={editMemberDepositor}
                            onChange={(e) => setEditMemberDepositor(e.target.value)}
                            placeholder="실명/송금명"
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-teal-600"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-[1fr_1fr_auto_auto] items-end gap-1.5">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">
                            성별
                          </label>
                          <select
                            aria-label="성별"
                            value={editMemberGender}
                            onChange={(e) =>
                              setEditMemberGender(e.target.value as Gender)
                            }
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                          >
                            <option value="M">남</option>
                            <option value="F">여</option>
                            <option value="O">기타</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">
                            NTRP
                          </label>
                          <NumericInput
                            aria-label="NTRP"
                            allowDecimal
                            emptyWhenZero={false}
                            min={1.0}
                            max={7.0}
                            value={editMemberNtrp}
                            onValueChange={setEditMemberNtrp}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingMemberId(null)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600"
                        >
                          취소
                        </button>
                        <button
                          type="submit"
                          disabled={savingMemberEdit}
                          className="rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                        >
                          {savingMemberEdit ? "저장..." : "저장"}
                        </button>
                      </div>
                    </form>

                    {member.role !== "owner" && member.id !== myMember?.id && (
                      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-teal-200/70 pt-2">
                        <span className="text-[10px] font-semibold text-slate-500">
                          권한 · 상태 관리
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {isOwner && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleAdminRole(
                                    member.id,
                                    member.nickname,
                                    member.role === "admin" ? "admin" : "member"
                                  )
                                }
                                className="rounded-lg border border-teal-300 bg-white px-2 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-50"
                              >
                                {member.role === "admin" ? "운영진 해제" : "운영진 임명"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleTransferOwner(member.id, member.nickname)
                                }
                                className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                              >
                                방장 위임
                              </button>
                            </>
                          )}
                          {(isOwner || (role === "admin" && member.role === "member")) && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleToggleMemberStatus(
                                  member.id,
                                  member.nickname,
                                  "inactive"
                                )
                              }
                              className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                            >
                              내보내기
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Inactive Members (Admin Only) */}
      {role === "admin" && inactiveMembers.length > 0 && (
        <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="text-sm font-bold text-slate-700">
              비활성 회원 ({inactiveMembers.length}명)
            </h2>
            <span className="text-[11px] text-slate-400">과거 기록 보존됨</span>
          </div>
          <ul className="mt-2.5 divide-y divide-slate-100">
            {inactiveMembers.map((im) => (
              <li
                key={im.id}
                className="flex items-center justify-between gap-2 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-slate-700">
                    {formatMemberDisplayName(
                      im.nickname,
                      im.depositorName,
                      showRealNames
                    )}
                  </span>
                  <span className="ml-1.5 text-[11px] text-slate-400">
                    {formatGenderLabel(im.gender)} · NTRP {formatNtrp(im.ntrp)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleToggleMemberStatus(im.id, im.nickname, "active")
                  }
                  className="shrink-0 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                >
                  재활성화
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Owner-Only Club Deletion Zone */}
      {isOwner && slug !== "gangnam-rally" && (
        <section className="rounded-2xl border border-rose-300 bg-rose-50/50 p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-rose-900">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                클럽 폐쇄 · 삭제
              </h2>
              <p className="mt-0.5 text-[11px] text-rose-700">
                방장만 클럽을 삭제할 수 있으며 삭제 후 데이터는 복구할 수 없습니다.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowDeleteBox((prev) => !prev);
                setDeleteConfirmName("");
                setDeleteError(null);
              }}
              className="shrink-0 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
            >
              {showDeleteBox ? "접기" : "클럽 삭제..."}
            </button>
          </div>

          {showDeleteBox && (
            <div className="mt-3 space-y-2.5 rounded-xl border border-rose-200 bg-white p-3 text-xs">
              <p className="leading-relaxed text-slate-700">
                이 클럽의 모든 모임 일정, 대진표, 정산·회비 장부, 회원 기록이 영구 삭제됩니다.
                계속하려면 클럽 이름{" "}
                <strong className="text-rose-700">{club.name}</strong> 을 아래에 똑같이 입력해 주세요.
              </p>
              <input
                aria-label="삭제 확인용 클럽 이름"
                type="text"
                value={deleteConfirmName}
                onChange={(e) => setDeleteConfirmName(e.target.value)}
                placeholder={club.name}
                className="w-full rounded-xl border border-rose-200 px-3 py-2 text-xs outline-none focus:border-rose-500"
              />
              {deleteError && (
                <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
                  {deleteError}
                </p>
              )}
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteBox(false);
                    setDeleteConfirmName("");
                    setDeleteError(null);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={
                    deletingClub || deleteConfirmName.trim() !== club.name.trim()
                  }
                  onClick={() => void handleDeleteClub()}
                  className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{deletingClub ? "삭제 중..." : "클럽 영구 삭제"}</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
