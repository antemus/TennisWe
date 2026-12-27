import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "이용약관",
  description: `${siteConfig.name} 서비스 이용약관`,
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsPage() {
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
            <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800">
              <FileText className="h-3.5 w-3.5" />
              서비스 이용약관
            </div>
            <h1 className="mt-2.5 text-xl font-extrabold text-slate-900">
              {siteConfig.name} 이용약관
            </h1>
            <p className="mt-1 text-xs text-slate-500">시행일: 2026년 12월 27일</p>
          </header>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">제1조 (목적)</h2>
            <p>
              본 약관은 {siteConfig.name}(이하 &quot;서비스&quot;)가 제공하는 테니스 클럽 및
              오픈채팅방 모임 관리, 대진표 편성, 랭킹 및 정산 보조 기능의 이용과
              관련한 기본 사항을 정합니다.
            </p>
          </section>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">제2조 (계정 및 이용 방법)</h2>
            <ul className="list-disc space-y-1 pl-4">
              <li>
                이용자는 카카오 소셜 로그인을 통해 클럽 생성, 가입 신청, 게스트 신청,
                모임 운영 기능을 이용할 수 있습니다.
              </li>
              <li>
                이용자는 타인의 계정을 도용하거나 허위 정보를 등록해서는 안 되며,
                본인의 닉네임과 입금 확인용 실명 정보를 정확하게 관리해야 합니다.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">제3조 (클럽 운영 및 금지 행위)</h2>
            <ul className="list-disc space-y-1 pl-4">
              <li>
                클럽 내 모임 일정, 참가 자격, 게스트 승인 및 회비 운영 권한은 해당
                클럽의 방장과 운영진에게 있습니다.
              </li>
              <li>
                무단 광고·스팸 게시, 욕설·비방·음란·혐오 표현, 타 회원의 개인정보
                무단 수집·유출, 서비스의 정상적인 운영을 방해하는 자동화 접근 또는
                비정상 요청은 제한될 수 있습니다.
              </li>
              <li>
                이용자는 부적절한 모임 댓글이나 게시물을 앱 내 <strong>신고</strong>{" "}
                기능을 통해 신고할 수 있으며, 클럽 운영진 또는 서비스 관리자는 신고된
                콘텐츠를 검토한 뒤 사전 통보 없이 삭제하거나 이용을 제한할 수 있습니다.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">제4조 (정산 및 책임 제한)</h2>
            <p>
              서비스는 코트비·볼비 1/N 계산 및 입금 확인 기록을 돕는 관리 도구입니다.
              실제 테니스장 예약, 오프라인 모임 진행 및 회원 간 계좌이체 등 금전
              거래는 각 클럽 및 참여자 당사자 간에 직접 이루어지며, 서비스는 당사자 간
              거래에 개입하거나 이를 보증하지 않습니다.
            </p>
          </section>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">제5조 (서비스 변경 및 문의)</h2>
            <p>
              운영 정책 및 기능은 서비스 품질 개선을 위해 변경될 수 있으며, 관련
              문의는{" "}
              <a
                href={`mailto:${siteConfig.contactEmail}`}
                className="font-semibold text-teal-700 underline underline-offset-2"
              >
                {siteConfig.contactEmail}
              </a>
              로 접수해 주시기 바랍니다.
            </p>
          </section>
        </article>

        <footer className="flex flex-wrap items-center justify-center gap-4 pb-4 text-xs text-slate-500">
          <Link href="/privacy" className="hover:text-slate-800 hover:underline">
            개인정보처리방침
          </Link>
          <Link
            href="/account-deletion"
            className="hover:text-slate-800 hover:underline"
          >
            계정 삭제 안내
          </Link>
        </footer>
      </div>
    </main>
  );
}
