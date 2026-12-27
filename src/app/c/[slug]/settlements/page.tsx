"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowRight, Lock, Users, Wallet } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { ClubLedgerCard } from "@/components/settlement/club-ledger-card";
import { ClubMembersTab } from "@/components/settlement/club-members-tab";
import { DuesManagementSection } from "@/components/settlement/dues-management-section";
import {
  canViewClubMemberCount,
  canViewRealName,
  isClubMemberRole,
} from "@/lib/privacy";
import { cn } from "@/lib/utils";

function SettlementsContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const slug = params.slug;
  const { user } = useAuth();
  const { getClubMode, getMyMember, getEffectiveRole, resolveSnapshot } =
    useDemo();
  const role = getEffectiveRole(slug);
  const mode = getClubMode(slug);
  const myMember = getMyMember(slug);
  const isOwner =
    mode === "live"
      ? myMember?.status === "active" && myMember.role === "owner"
      : role === "admin";

  const initialTab = searchParams.get("tab") === "members" ? "members" : "settlements";
  const [activeTab, setActiveTab] = useState<"settlements" | "members">(initialTab);
  const [settlementFeedback, setSettlementFeedback] = useState<string | null>(null);

  const snapshot = resolveSnapshot(slug);

  useEffect(() => {
    if (searchParams.get("tab") === "members") {
      setActiveTab("members");
    }
  }, [searchParams]);

  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-600">
        클럽 정보를 찾을 수 없습니다.
      </div>
    );
  }

  const { club, members, membershipDues, ledgerEntries = [] } = snapshot;
  const canViewMemberDetails = isClubMemberRole(role);
  const showClubMemberCount = canViewClubMemberCount({
    isAuthenticated: mode === "live" ? Boolean(user) : role !== "anonymous",
    isPublic: club.isPublic,
    isJoinedMember: canViewMemberDetails,
  });
  const showRealNames = canViewRealName(role, club);
  const activeMembers = members.filter((m) => m.status === "active");
  const pendingMembers = members.filter((m) => m.status === "pending");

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
          정기 회비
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
          {showClubMemberCount
            ? `클럽 · 회원 (${activeMembers.length})`
            : "클럽 · 회원"}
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

          <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-300/80 bg-white px-3.5 py-2.5 text-xs shadow-sm">
            <span className="text-slate-600">
              모임별 1/N 코트비 정산은 모임 일정에서 관리할 수 있습니다.
            </span>
            <Link
              href={`/c/${slug}/sessions`}
              className="inline-flex shrink-0 items-center gap-1 font-bold text-teal-700 hover:underline"
            >
              모임 보기
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {!canViewMemberDetails ? (
            <section className="rounded-2xl border border-slate-300/80 bg-white p-5 text-center shadow-sm">
              <Lock className="mx-auto h-6 w-6 text-slate-400" />
              <h3 className="mt-2 text-sm font-bold text-slate-900">
                정회원 전용 정기 회비 관리
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                정기 회비 납부 현황과 누적 미납 내역은 클럽 정회원 로그인 후 열람할 수 있습니다.
              </p>
            </section>
          ) : (
            <>
              <DuesManagementSection
                slug={slug}
                snapshot={snapshot}
                role={role}
                mode={mode}
                myMember={myMember}
                showRealNames={showRealNames}
                onFeedback={setSettlementFeedback}
              />
              <ClubLedgerCard
                slug={slug}
                dues={membershipDues}
                ledgerEntries={ledgerEntries}
                role={role}
                onFeedback={setSettlementFeedback}
              />
            </>
          )}
        </div>
      ) : !canViewMemberDetails ? (
        <section className="rounded-2xl border border-slate-300/80 bg-white p-5 text-center shadow-sm">
          <Lock className="mx-auto h-6 w-6 text-slate-400" />
          <h3 className="mt-2 text-sm font-bold text-slate-900">
            정회원 전용 클럽 · 회원 관리
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            클럽 설정, 회원 목록, NTRP, 입금자 정보는 클럽 정회원 로그인 후 열람할 수 있습니다.
          </p>
        </section>
      ) : (
        <ClubMembersTab
          slug={slug}
          snapshot={snapshot}
          role={role}
          isOwner={isOwner}
          myMember={myMember}
          showRealNames={showRealNames}
        />
      )}
    </div>
  );
}

export default function SettlementsPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
          회비·회원 정보를 불러오는 중...
        </div>
      }
    >
      <SettlementsContent />
    </Suspense>
  );
}
