"use client";

import { AlertTriangle, CheckCircle2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { KakaoLoginButton } from "@/components/auth/kakao-login-button";
import { useAuth } from "@/components/providers/auth-provider";
import {
  ACCOUNT_DELETE_CONFIRM_TEXT,
  clearUserLocalStorage,
  isAccountDeleteConfirmed,
  type OwnedClubBlocker,
} from "@/lib/account-deletion";

export function AccountDeletionActions() {
  const { user, displayName, isLiveAuth, loading, signOut } = useAuth();
  const [confirmText, setConfirmText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockingClubs, setBlockingClubs] = useState<OwnedClubBlocker[]>([]);
  const [deletedSuccess, setDeletedSuccess] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("deleted") === "1") {
      setDeletedSuccess(true);
    }
  }, []);

  async function handleDelete(e: FormEvent) {
    e.preventDefault();
    if (!user || !isAccountDeleteConfirmed(confirmText)) return;

    setSubmitting(true);
    setError(null);
    setBlockingClubs([]);

    try {
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: confirmText.trim() }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        error?: string;
        ownedClubs?: OwnedClubBlocker[];
      };

      if (!response.ok || !payload.ok) {
        if (payload.code === "OWNED_CLUBS_HAVE_MEMBERS" && Array.isArray(payload.ownedClubs)) {
          setBlockingClubs(payload.ownedClubs);
        }
        setError(payload.error || "계정 삭제 처리 중 오류가 발생했습니다.");
        return;
      }

      clearUserLocalStorage(window.localStorage, user.id);
      await signOut();
      setConfirmText("");
      setDeletedSuccess(true);
    } catch {
      setError("네트워크 오류로 계정 삭제 요청을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setSubmitting(false);
    }
  }

  if (deletedSuccess) {
    return (
      <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
        <div className="flex items-center gap-2 font-bold">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>계정 및 개인정보 삭제가 완료되었습니다.</span>
        </div>
        <p className="leading-relaxed text-emerald-900">
          인증 계정, 프로필, 푸시 구독 정보 및 대기 중인 신청 내역이 모두 삭제되었습니다.
          그동안 이용해 주셔서 감사합니다.
        </p>
        <Link
          href="/"
          className="inline-flex items-center rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-emerald-800"
        >
          홈으로 돌아가기
        </Link>
      </div>
    );
  }

  if (!isLiveAuth) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        현재 체험(데모) 모드로 실행 중입니다. 실제 카카오 계정 탈퇴 및 데이터 삭제는
        정식 서비스 환경에서 로그인 후 바로 처리할 수 있습니다.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
        로그인 상태를 확인하고 있습니다...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
        <p className="font-bold text-slate-900">로그인 후 즉시 계정 삭제</p>
        <p className="leading-relaxed text-slate-600">
          카카오 계정으로 로그인하면 이메일 대기 없이 바로 계정과 개인정보를 삭제할 수 있습니다.
        </p>
        <KakaoLoginButton nextPath="/account-deletion" />
      </div>
    );
  }

  return (
    <form
      onSubmit={handleDelete}
      className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4 text-xs"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
        <div className="space-y-1">
          <p className="font-bold text-rose-900">
            즉시 계정 삭제 ({displayName || "로그인 회원"})
          </p>
          <p className="leading-relaxed text-rose-800">
            삭제를 진행하면 카카오 로그인 연결, 프로필, 연락처 뒤 4자리, 입금 계좌 정보,
            푸시 구독, 맞춤 게스트 알림 조건이 즉시 영구 삭제되며 복구할 수 없습니다.
          </p>
        </div>
      </div>

      <div>
        <label
          htmlFor="account-delete-confirm"
          className="block text-[11px] font-semibold text-rose-900"
        >
          확인을 위해 아래 입력칸에 <strong>{ACCOUNT_DELETE_CONFIRM_TEXT}</strong>를 입력해 주세요.
        </label>
        <input
          id="account-delete-confirm"
          type="text"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          placeholder={ACCOUNT_DELETE_CONFIRM_TEXT}
          className="mt-1.5 w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
        />
      </div>

      {error && (
        <div className="space-y-2 rounded-xl border border-rose-300 bg-white p-3 text-rose-800">
          <p className="font-semibold leading-relaxed">{error}</p>
          {blockingClubs.length > 0 && (
            <ul className="space-y-1 pt-0.5">
              {blockingClubs.map((club) => (
                <li key={club.id}>
                  <Link
                    href={`/c/${club.slug}/settlements`}
                    className="font-bold text-teal-700 underline underline-offset-2 hover:text-teal-900"
                  >
                    {club.name} 관리 화면으로 이동 →
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || !isAccountDeleteConfirmed(confirmText)}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Trash2 className="h-4 w-4" />
        <span>{submitting ? "계정 삭제 처리 중..." : "계정 영구 삭제"}</span>
      </button>
    </form>
  );
}
