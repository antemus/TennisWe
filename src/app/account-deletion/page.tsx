import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail, Trash2 } from "lucide-react";
import { AccountDeletionActions } from "@/components/account/account-deletion-actions";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "계정 및 데이터 삭제 안내",
  description: `${siteConfig.name} 계정 탈퇴 및 개인정보 삭제 요청 절차 안내`,
  alternates: {
    canonical: "/account-deletion",
  },
};

export default function AccountDeletionPage() {
  const mailtoHref = `mailto:${siteConfig.contactEmail}?subject=${encodeURIComponent(
    `[${siteConfig.name}] 계정 및 개인정보 삭제 요청`
  )}&body=${encodeURIComponent(
    "1. 카카오 로그인 닉네임 / 이름:\n2. 가입 또는 활동 중인 클럽명(선택):\n3. 요청 내용: 계정 및 개인정보 삭제를 요청합니다.\n"
  )}`;

  return (
    <main className="min-h-dvh bg-slate-50 px-4 py-6 text-slate-900">
      <div className="mx-auto max-w-[600px] space-y-5">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            홈으로
          </Link>
          <span className="text-xs font-bold text-teal-700">{siteConfig.name}</span>
        </div>

        <article className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xs">
          <header className="border-b border-slate-100 pb-4">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700">
              <Trash2 className="h-3.5 w-3.5" />
              데이터 삭제 안내
            </div>
            <h1 className="mt-2.5 text-xl font-extrabold text-slate-900">
              {siteConfig.name} 계정 및 데이터 삭제 안내
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              이용자는 언제든지 본인 계정과 관련 개인정보의 삭제를 요청할 수 있습니다.
            </p>
          </header>

          <section className="space-y-3 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">1. 앱·웹에서 즉시 삭제하기</h2>
            <p>
              로그인한 이용자는 앱 내 <strong>내 프로필 → 계정 삭제(회원 탈퇴)</strong> 또는
              아래 버튼에서 본인 계정과 개인정보를 즉시 삭제할 수 있습니다.
            </p>
            <AccountDeletionActions />
          </section>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">2. 로그인할 수 없는 경우 이메일로 요청하기</h2>
            <ol className="list-decimal space-y-1.5 pl-4">
              <li>
                아래 <strong>삭제 요청 메일 보내기</strong> 버튼을 누르거나{" "}
                <span className="font-semibold text-teal-700">
                  {siteConfig.contactEmail}
                </span>
                로 메일을 발송해 주세요.
              </li>
              <li>
                본인 확인을 위해 <strong>카카오 로그인 이름/닉네임</strong>과{" "}
                <strong>소속 클럽명</strong>을 함께 적어 주세요.
              </li>
              <li>
                접수 후 본인 확인을 거쳐 <strong>영업일 기준 7일 이내</strong>에
                삭제 처리 및 완료 안내를 회신해 드립니다.
              </li>
            </ol>
            <div className="pt-2">
              <a
                href={mailtoHref}
                className="inline-flex items-center gap-2 rounded-xl border border-teal-700 bg-white px-4 py-2.5 text-xs font-bold text-teal-700 transition hover:bg-teal-50"
              >
                <Mail className="h-4 w-4" />
                삭제 요청 메일 보내기
              </a>
            </div>
          </section>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">
              3. 삭제 및 익명화 처리 범위
            </h2>
            <div className="space-y-2.5">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="font-bold text-slate-900">영구 삭제되는 정보</p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-600">
                  <li>카카오 OAuth 인증 계정 정보 및 식별자</li>
                  <li>
                    클럽 프로필(활동 닉네임, 실명/입금자명, 성별, NTRP, 구력, 주손,
                    활동 지역, 연락처 뒤 4자리, 입금 계좌 정보)
                  </li>
                  <li>대기 중인 클럽 가입 신청 및 게스트 신청 정보</li>
                  <li>웹 푸시 구독 정보·알림 내역·알림 설정</li>
                  <li>맞춤 게스트 알림 조건(관심 지역·지도 좌표/반경·키워드)</li>
                  <li>다른 활동 회원이 없는 본인 단독 소유 클럽</li>
                </ul>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="font-bold text-slate-900">
                  익명화 후 최소 보관될 수 있는 정보
                </p>
                <p className="mt-1 text-slate-600">
                  함께 경기한 다른 클럽 회원의 경기 결과·정산 장부 무결성을 유지하기
                  위해, 개인을 식별할 수 있는 이름·계정 연결 정보를 제거한 뒤 익명
                  기록(&quot;탈퇴 회원&quot;) 형태로만 최소한의 경기/회비 숫자가 남을 수
                  있습니다. (해당 기록까지 삭제가 필요한 경우 클럽 방장과 협의하여 함께
                  삭제할 수 있습니다.)
                </p>
              </div>
            </div>
          </section>
        </article>

        <footer className="flex flex-wrap items-center justify-center gap-4 pb-4 text-xs text-slate-500">
          <Link href="/privacy" className="hover:text-slate-800 hover:underline">
            개인정보처리방침
          </Link>
          <Link href="/terms" className="hover:text-slate-800 hover:underline">
            이용약관
          </Link>
        </footer>
      </div>
    </main>
  );
}
