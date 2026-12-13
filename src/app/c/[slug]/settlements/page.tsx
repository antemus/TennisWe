"use client";

import { useParams, useSearchParams } from "next/navigation";
import {
  Lock,
  Pencil,
  Plus,
  Settings,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { SessionSettlementPanel } from "@/components/settlement/session-settlement-panel";
import { CopyButton } from "@/components/ui/copy-button";
import { formatDuesNotice } from "@/lib/kakao-template";
import { getGuestParticipationInfo, isClubMemberRole } from "@/lib/privacy";
import {
  KOREA_REGIONS,
  cn,
  formatCareer,
  formatGenderLabel,
  formatNtrp,
  formatSessionDate,
} from "@/lib/utils";
import type { Gender } from "@/types/domain";

function SettlementsContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const slug = params.slug;
  const { user } = useAuth();
  const {
    getClubMode,
    getMyMember,
    getEffectiveRole,
    resolveSnapshot,
    reviewGuestRequest,
    toggleMembershipDue,
    createMembershipDuesPeriod,
    updateClubSettings,
    updateMemberProfile,
    reviewMemberJoin,
    setMemberRole,
    transferClubOwner,
    setMemberStatus,
  } = useDemo();
  const role = getEffectiveRole(slug);
  const mode = getClubMode(slug);
  const myMember = getMyMember(slug);
  const isOwner =
    mode === "live"
      ? myMember?.status === "active" && myMember.role === "owner"
      : role === "admin";

  const initialTab = searchParams.get("tab") === "members" ? "members" : "settlements";
  const [activeTab, setActiveTab] = useState<"settlements" | "members">(initialTab);
  const [guestFeedback, setGuestFeedback] = useState<string | null>(null);
  const [memberFeedback, setMemberFeedback] = useState<string | null>(null);
  const [settlementFeedback, setSettlementFeedback] = useState<string | null>(null);

  const snapshot = resolveSnapshot(slug);

  const defaultSessionId =
    snapshot?.settlements[0]?.sessionId ?? snapshot?.sessions[0]?.id ?? 0;
  const [selectedSessionId, setSelectedSessionId] = useState<number>(defaultSessionId);

  // Monthly dues state
  const [selectedPeriod, setSelectedPeriod] = useState<string>("2026-12");
  const [showNewPeriodForm, setShowNewPeriodForm] = useState(false);
  const [newPeriodKey, setNewPeriodKey] = useState("2027-01");
  const [newPeriodAmount, setNewPeriodAmount] = useState(30000);

  // Club settings & member profile edit state
  const [clubNameInput, setClubNameInput] = useState("");
  const [clubDescInput, setClubDescInput] = useState("");
  const [regionInput, setRegionInput] = useState("");
  const [bankNameInput, setBankNameInput] = useState("");
  const [bankAccountInput, setBankAccountInput] = useState("");
  const [bankHolderInput, setBankHolderInput] = useState("");
  const [nicknameRuleInput, setNicknameRuleInput] = useState("");
  const [requireApprovalInput, setRequireApprovalInput] = useState(false);
  const [isPublicInput, setIsPublicInput] = useState(true);
  const [savingClubSettings, setSavingClubSettings] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<number | null>(null);
  const [editMemberNickname, setEditMemberNickname] = useState("");
  const [editMemberDepositor, setEditMemberDepositor] = useState("");
  const [editMemberGender, setEditMemberGender] = useState<Gender>("M");
  const [editMemberNtrp, setEditMemberNtrp] = useState(3.0);
  const [savingMemberEdit, setSavingMemberEdit] = useState(false);

  useEffect(() => {
    if (searchParams.get("tab") === "members") {
      setActiveTab("members");
    }
  }, [searchParams]);

  useEffect(() => {
    if (!snapshot) return;
    setClubNameInput(snapshot.club.name);
    setClubDescInput(snapshot.club.description);
    setRegionInput(snapshot.club.region ?? "");
    setBankNameInput(snapshot.club.bankName);
    setBankAccountInput(snapshot.club.bankAccount);
    setBankHolderInput(snapshot.club.bankHolder);
    setNicknameRuleInput(snapshot.club.nicknameRule ?? "");
    setRequireApprovalInput(Boolean(snapshot.club.requireJoinApproval));
    setIsPublicInput(snapshot.club.isPublic);
  }, [
    snapshot?.club.id,
    snapshot?.club.name,
    snapshot?.club.description,
    snapshot?.club.region,
    snapshot?.club.isPublic,
    snapshot?.club.bankName,
    snapshot?.club.bankAccount,
    snapshot?.club.bankHolder,
    snapshot?.club.nicknameRule,
    snapshot?.club.requireJoinApproval,
  ]);

  useEffect(() => {
    if (!snapshot) return;
    if (!snapshot.sessions.some((s) => s.id === selectedSessionId)) {
      setSelectedSessionId(
        snapshot.settlements[0]?.sessionId ?? snapshot.sessions[0]?.id ?? 0
      );
    }
  }, [snapshot, selectedSessionId]);

  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-600">
        클럽 정보를 찾을 수 없습니다.
      </div>
    );
  }

  const {
    club,
    members,
    sessions,
    participants,
    guestRequests,
    settlements,
    membershipDues,
  } = snapshot;

  const canViewMemberDetails = isClubMemberRole(role);
  const { allowedSessionIds } = getGuestParticipationInfo(snapshot, {
    mode,
    role,
    userId: user?.id,
  });
  const guestParticipatedSessions =
    role === "guest"
      ? sessions.filter((s) => allowedSessionIds.has(s.id))
      : [];

  const selectedSession =
    sessions.find((s) => s.id === selectedSessionId) ??
    guestParticipatedSessions[0] ??
    sessions[0] ??
    null;

  const activeMembers = members.filter((m) => m.status === "active");
  const pendingMembers = members.filter((m) => m.status === "pending");
  const inactiveMembers = members.filter((m) => m.status === "inactive");

  const pendingGuests = guestRequests.filter((g) => g.status === "pending");
  const reviewedGuests = guestRequests.filter((g) => g.status !== "pending");

  const availablePeriods = Array.from(
    new Set(membershipDues.map((d) => d.periodKey))
  ).sort((a, b) => b.localeCompare(a));

  const currentPeriodKey = availablePeriods.includes(selectedPeriod)
    ? selectedPeriod
    : availablePeriods[0] ?? "2026-12";
  const currentPeriodDues = membershipDues.filter(
    (d) => d.periodKey === currentPeriodKey
  );

  async function handleCreateDuesPeriod(e: FormEvent) {
    e.preventDefault();
    setSettlementFeedback(null);
    try {
      const count = await createMembershipDuesPeriod(slug, newPeriodKey, newPeriodAmount);
      setSelectedPeriod(newPeriodKey.trim());
      setShowNewPeriodForm(false);
      setSettlementFeedback(
        `✅ ${newPeriodKey.trim()} 정기 회비판(${count}명)을 생성했습니다.`
      );
    } catch (err) {
      setSettlementFeedback(
        err instanceof Error ? err.message : "회비판 생성 중 오류가 발생했습니다."
      );
    }
  }

  async function handleGuestReview(requestId: number, decision: "approved" | "rejected") {
    try {
      const res = await reviewGuestRequest(slug, requestId, decision);
      if (decision === "rejected") {
        setGuestFeedback(`${res.requestName} 님의 게스트 신청을 거절했습니다.`);
      } else if (res.addedStatus === "confirmed") {
        setGuestFeedback(
          `✅ ${res.requestName} 님이 게스트 참석 확정으로 모임 명단에 추가되었습니다.`
        );
      } else {
        setGuestFeedback(
          `⏳ 정원이 차서 ${res.requestName} 님이 게스트 대기 ${res.waitlistOrder ?? ""}번으로 승인되었습니다.`
        );
      }
    } catch (err) {
      setGuestFeedback(
        err instanceof Error ? err.message : "게스트 처리 중 오류가 발생했습니다."
      );
    }
  }

  async function handleSaveClubSettings(e: FormEvent) {
    e.preventDefault();
    setSavingClubSettings(true);
    setMemberFeedback(null);
    try {
      await updateClubSettings(slug, {
        name: clubNameInput.trim(),
        description: clubDescInput.trim(),
        region: regionInput,
        isPublic: isPublicInput,
        bankName: bankNameInput.trim(),
        bankAccount: bankAccountInput.trim(),
        bankHolder: bankHolderInput.trim(),
        nicknameRule: nicknameRuleInput.trim(),
        requireJoinApproval: requireApprovalInput,
      });
      setMemberFeedback("✅ 클럽 정보 및 운영 설정이 저장되었습니다.");
    } catch (err) {
      setMemberFeedback(
        err instanceof Error ? err.message : "클럽 설정 저장 중 오류가 발생했습니다."
      );
    } finally {
      setSavingClubSettings(false);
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
        err instanceof Error ? err.message : "가입 승인 처리 중 오류가 발생했습니다."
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
      setEditingMemberId(null);
      setMemberFeedback(
        "✅ 회원 정보가 수정되었으며 예정 모임 명단과 미정산 내역에도 반영되었습니다."
      );
    } catch (err) {
      setMemberFeedback(
        err instanceof Error ? err.message : "회원 정보 수정 중 오류가 발생했습니다."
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
        err instanceof Error ? err.message : "운영진 권한 변경 중 오류가 발생했습니다."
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
      setMemberFeedback(
        err instanceof Error ? err.message : "방장 위임 중 오류가 발생했습니다."
      );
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
        err instanceof Error ? err.message : "회원 상태 변경 중 오류가 발생했습니다."
      );
    }
  }

  return (
    <div className="space-y-4">
      {/* Segmented Switch */}
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setActiveTab("settlements")}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition",
            activeTab === "settlements"
              ? "bg-white text-teal-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          )}
        >
          <Wallet className="h-3.5 w-3.5" />
          정산 · 회비
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("members")}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition",
            activeTab === "members"
              ? "bg-white text-teal-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          )}
        >
          <Users className="h-3.5 w-3.5" />
          회원 · 게스트 ({activeMembers.length})
          {pendingMembers.length > 0 && role === "admin" && (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
              +{pendingMembers.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === "settlements" ? (
        <div className="space-y-4">
          {settlementFeedback && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-950">
              {settlementFeedback}
            </div>
          )}

          {/* Guest participated sessions quick-select hint */}
          {role === "guest" && guestParticipatedSessions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-950">
              <span className="font-bold">내 게스트 참여 모임 정산 바로가기</span>
              <div className="flex flex-wrap gap-1.5">
                {guestParticipatedSessions.map((gs) => (
                  <button
                    key={gs.id}
                    type="button"
                    onClick={() => setSelectedSessionId(gs.id)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                      selectedSession?.id === gs.id
                        ? "bg-sky-700 text-white"
                        : "bg-white text-sky-900 ring-1 ring-sky-200 hover:bg-sky-100"
                    )}
                  >
                    {gs.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Session Selector */}
          {sessions.length > 0 && selectedSession && (
            <section className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <label className="block text-[11px] font-semibold text-slate-500">
                정산 대상 모임
              </label>
              <select
                value={selectedSession.id}
                onChange={(e) => setSelectedSessionId(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-teal-600"
              >
                {sessions.map((s) => {
                  const hasSettle = settlements.some((st) => st.sessionId === s.id);
                  return (
                    <option key={s.id} value={s.id}>
                      {s.title} ({formatSessionDate(s.startsAt)}){" "}
                      {hasSettle ? "· 정산등록" : "· 미정산"}
                    </option>
                  );
                })}
              </select>
            </section>
          )}

          {selectedSession ? (
            <SessionSettlementPanel
              slug={slug}
              session={selectedSession}
              snapshot={snapshot}
              role={role}
            />
          ) : (
            <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
              정산할 모임이 아직 없습니다. 모임을 먼저 개설해 주세요.
            </section>
          )}

          {/* Interactive Monthly Membership Dues Board */}
          {!canViewMemberDetails ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-slate-800">
                <Lock className="h-4 w-4 text-slate-500" />
                <h3 className="text-sm font-bold">정기 회비판</h3>
              </div>
              <p className="mt-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                정기 회비 납부 현황은 클럽 정회원만 열람할 수 있습니다.
              </p>
            </section>
          ) : (
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">정기 회비판</h3>
                {availablePeriods.length > 0 && (
                  <select
                    aria-label="회비 기간 선택"
                    value={currentPeriodKey}
                    onChange={(e) => setSelectedPeriod(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-800 outline-none"
                  >
                    {availablePeriods.map((period) => (
                      <option key={period} value={period}>
                        {period}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-teal-700">
                  {currentPeriodDues.filter((d) => d.isPaid).length}/
                  {currentPeriodDues.length}명
                </span>
                {role === "admin" && (
                  <button
                    type="button"
                    onClick={() => setShowNewPeriodForm((prev) => !prev)}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <Plus className="h-3 w-3" />
                    새 월
                  </button>
                )}
              </div>
            </div>

            {role === "admin" && showNewPeriodForm && (
              <form
                onSubmit={handleCreateDuesPeriod}
                className="mt-3 grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-xl border border-teal-200 bg-teal-50/50 p-2.5"
              >
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600">
                    기간 (YYYY-MM)
                  </label>
                  <input
                    type="text"
                    required
                    value={newPeriodKey}
                    onChange={(e) => setNewPeriodKey(e.target.value)}
                    placeholder="2027-01"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600">
                    회비(원)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10}
                    value={newPeriodAmount}
                    onChange={(e) => setNewPeriodAmount(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                >
                  생성
                </button>
              </form>
            )}

            {currentPeriodDues.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">등록된 회비 내역이 없습니다.</p>
            ) : (
              <>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {currentPeriodDues.map((due) => {
                    const cardContent = (
                      <>
                        <span className="font-bold text-slate-900">{due.memberName}</span>
                        <span
                          className={cn(
                            "text-[11px] font-bold",
                            due.isPaid ? "text-emerald-700" : "text-amber-700"
                          )}
                        >
                          {due.isPaid ? "납부" : "미납"}
                        </span>
                      </>
                    );

                    return role === "admin" ? (
                      <button
                        key={due.id}
                        type="button"
                        onClick={() => {
                          void toggleMembershipDue(slug, due.id).catch((err) =>
                            setSettlementFeedback(
                              err instanceof Error
                                ? err.message
                                : "회비 상태 변경 중 오류가 발생했습니다."
                            )
                          );
                        }}
                        className={cn(
                          "flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition active:scale-[0.99]",
                          due.isPaid
                            ? "border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50"
                            : "border-amber-200 bg-amber-50/50 hover:bg-amber-50"
                        )}
                      >
                        {cardContent}
                      </button>
                    ) : (
                      <div
                        key={due.id}
                        className={cn(
                          "flex items-center justify-between rounded-xl border px-3 py-2 text-xs",
                          due.isPaid
                            ? "border-emerald-200 bg-emerald-50/50"
                            : "border-amber-200 bg-amber-50/50"
                        )}
                      >
                        {cardContent}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3">
                  <CopyButton
                    text={formatDuesNotice(club, currentPeriodKey, membershipDues)}
                    label="회비 미납 안내 카톡 복사"
                    variant="secondary"
                    size="sm"
                    className="w-full py-2"
                  />
                </div>
              </>
            )}
          </section>
          )}
        </div>
      ) : !canViewMemberDetails ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 text-center">
          <Lock className="mx-auto h-6 w-6 text-slate-400" />
          <h3 className="mt-2 text-sm font-bold text-slate-900">
            정회원 전용 회원 · 게스트 관리
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            회원 목록, NTRP, 입금자 정보, 게스트 신청 내역은 클럽 정회원 로그인 후 열람할 수 있습니다.
          </p>
        </section>
      ) : (
        <div className="space-y-4">
          {memberFeedback && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs font-semibold text-teal-950">
              {memberFeedback}
            </div>
          )}

          {/* Club Info & Join Approval Settings (Admin Only) */}
          {role === "admin" && (
            <form
              onSubmit={handleSaveClubSettings}
              className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4"
            >
              <div className="flex items-center justify-between">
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
                  회원 닉네임 양식 안내
                </label>
                <input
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
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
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
                          <span className="font-bold text-slate-900">{pm.nickname}</span>
                          {role === "admin" && pm.depositorName && (
                            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
                              입금: {pm.depositorName}
                            </span>
                          )}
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

          {/* Guest Approval Queue */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <UserCheck className="h-4 w-4 text-teal-700" />
                게스트 신청 대기 ({pendingGuests.length}건)
              </h2>
              {role !== "admin" && (
                <span className="text-[11px] text-slate-400">운영진만 승인 가능</span>
              )}
            </div>

            {guestFeedback && (
              <div className="mt-2.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900">
                {guestFeedback}
              </div>
            )}

            {pendingGuests.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">대기 중인 게스트 신청이 없습니다.</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {pendingGuests.map((guest) => {
                  const targetSession = sessions.find((s) => s.id === guest.sessionId);
                  const confirmedCount = participants.filter(
                    (p) => p.sessionId === guest.sessionId && p.status === "confirmed"
                  ).length;
                  const capacity = targetSession?.capacity ?? 8;
                  const isSessionFull = confirmedCount >= capacity;

                  return (
                    <div
                      key={guest.id}
                      className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {guest.name} · {formatGenderLabel(guest.gender)} · NTRP{" "}
                          {formatNtrp(guest.ntrp)}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          구력 {formatCareer(guest.careerMonths)}
                        </span>
                      </div>
                      {targetSession && (
                        <p className="mt-1 text-[11px] font-medium text-teal-800">
                          모임: {targetSession.title} (확정 {confirmedCount}/{capacity})
                        </p>
                      )}
                      {guest.note && <p className="mt-1 text-slate-700">{guest.note}</p>}

                      {role === "admin" && (
                        <div className="mt-2.5 flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleGuestReview(guest.id, "rejected")}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600 transition hover:bg-slate-50"
                          >
                            거절
                          </button>
                          <button
                            type="button"
                            onClick={() => handleGuestReview(guest.id, "approved")}
                            className="rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-teal-800"
                          >
                            {isSessionFull ? "대기 승인" : "확정 승인"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {reviewedGuests.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-3">
                <h3 className="text-xs font-bold text-slate-600">
                  처리 완료된 게스트 신청 ({reviewedGuests.length}건)
                </h3>
                <ul className="mt-2 space-y-1.5">
                  {reviewedGuests.map((guest) => {
                    const targetSession = sessions.find((s) => s.id === guest.sessionId);
                    return (
                      <li
                        key={guest.id}
                        className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900">{guest.name}</span>
                          <span className="ml-1.5 text-[11px] text-slate-500">
                            NTRP {formatNtrp(guest.ntrp)}
                            {targetSession ? ` · ${targetSession.title}` : ""}
                          </span>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold",
                            guest.status === "approved"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-700"
                          )}
                        >
                          {guest.status === "approved" ? "승인됨" : "거절됨"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>

          {/* Member Directory */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-bold text-slate-900">
              정회원 명단 ({activeMembers.length}명)
            </h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {activeMembers.map((member) => {
                const isEditing = editingMemberId === member.id;
                return (
                  <li key={member.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-slate-900">
                            {member.nickname}
                          </span>
                          {member.role !== "member" && (
                            <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                              {member.role === "owner" ? "방장" : "운영진"}
                            </span>
                          )}
                          {role === "admin" &&
                            member.depositorName &&
                            member.depositorName !== member.nickname && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                입금: {member.depositorName}
                              </span>
                            )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatGenderLabel(member.gender)} · 구력{" "}
                          {formatCareer(member.careerMonths)} ·{" "}
                          {member.hand === "L" ? "왼손" : "오른손"}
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
                                value={editMemberGender}
                                onChange={(e) => setEditMemberGender(e.target.value as Gender)}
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
                              <input
                                type="number"
                                step="0.5"
                                min={1.0}
                                max={7.0}
                                value={editMemberNtrp}
                                onChange={(e) => setEditMemberNtrp(Number(e.target.value))}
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
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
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
                      <span className="font-bold text-slate-700">{im.nickname}</span>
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
        </div>
      )}
    </div>
  );
}

export default function SettlementsPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
          정산·회원 정보를 불러오는 중...
        </div>
      }
    >
      <SettlementsContent />
    </Suspense>
  );
}
