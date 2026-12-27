import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "개인정보처리방침",
  description: `${siteConfig.name} 개인정보처리방침 및 이용자 정보 보호 안내`,
  alternates: {
    canonical: "/privacy",
  },
};

export default function PrivacyPage() {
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
              <ShieldCheck className="h-3.5 w-3.5" />
              개인정보 보호 안내
            </div>
            <h1 className="mt-2.5 text-xl font-extrabold text-slate-900">
              {siteConfig.name} 개인정보처리방침
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              시행일: 2026년 12월 27일 · 운영자: {siteConfig.operatorName}
            </p>
          </header>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">1. 수집하는 개인정보 항목</h2>
            <p>
              {siteConfig.name}는 테니스 클럽·모임 운영 서비스 제공을 위해 최소한의
              정보만 수집합니다.
            </p>
            <ul className="list-disc space-y-1 pl-4">
              <li>
                <strong>카카오 소셜 로그인 시 수집 항목:</strong> 계정 고유 식별자,
                카카오 닉네임/이름, 프로필 이미지(제공 동의 범위 내)
              </li>
              <li>
                <strong>이용자가 직접 입력하는 프로필·클럽 정보:</strong> 클럽
                활동 닉네임, 실명/입금자명, 성별, NTRP 실력 지수, 테니스 구력(시작
                년월), 주로 쓰는 손, 활동 지역, 연락처 뒤 4자리, 입금 계좌 정보(번개·정산
                안내용)
              </li>
              <li>
                <strong>알림·맞춤 조건 정보:</strong> 웹 푸시 구독 토큰(endpoint 및
                암호화 키), 기기 User-Agent, 알림 수신·방해금지 설정, 맞춤 게스트 모집
                알림 조건(관심 지역·지도 중심 좌표/반경·키워드·요일·시간대·NTRP 범위)
              </li>
              <li>
                <strong>서비스 이용 과정에서 생성되는 정보:</strong> 클럽 가입
                상태, 모임 참석·게스트 신청 내역, 모임 댓글 및 부적절한 댓글 신고
                내역, 경기 대진표·점수·ELO 기록, 1/N 정산 및 회비 납부 상태, 최근 접속
                시각
              </li>
              <li>
                <strong>자동 수집되는 익명화 통계:</strong> 서비스 안정성 및 속도
                개선을 위한 비식별 페이지 조회·성능 지표(Vercel Analytics / Speed
                Insights)
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">2. 개인정보의 수집 및 이용 목적</h2>
            <ul className="list-disc space-y-1 pl-4">
              <li>회원 식별, 로그인 유지 및 부정이용 방지</li>
              <li>클럽 가입 승인, 정회원·게스트 모임 신청 및 대기열 관리</li>
              <li>대진표 편성(NTRP/성별 기준) 및 클럽 내 ELO·승률 랭킹 산출</li>
              <li>모임 1/N 비용 정산, 회비 장부 관리 및 입금자명 대조 확인</li>
              <li>게스트 승인·대기 승격·사전취소 마감 리마인더·맞춤 게스트 모집 등 인앱 및 푸시 알림 발송</li>
              <li>부적절한 콘텐츠 신고 접수·검토 및 커뮤니티 안전 관리</li>
              <li>서비스 품질 개선, 장애 대응, 성능 분석 및 이용자 문의 응대</li>
            </ul>
          </section>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">3. 보유 및 이용 기간</h2>
            <p>
              수집된 개인정보는 서비스 이용 기간 동안 보유하며, 앱 내{" "}
              <strong>내 프로필 → 계정 삭제(회원 탈퇴)</strong> 또는{" "}
              <Link
                href="/account-deletion"
                className="font-semibold text-teal-700 underline underline-offset-2"
              >
                계정 및 데이터 삭제 페이지
              </Link>
              에서 직접 즉시 삭제할 수 있습니다. 이메일로 삭제 요청이 접수되는 경우에도
              본인 확인 후 지체 없이(영업일 기준 최대 7일 이내) 파기합니다. 단, 관계
              법령에 따라 보존할 필요가 있는 경우 해당 기간 동안 보관합니다.
            </p>
          </section>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">4. 개인정보 처리 위탁 및 제3자 제공</h2>
            <p>
              원활한 서비스 운영을 위해 아래와 같이 클라우드 및 인증 인프라를
              이용하며, 법령에 근거하거나 이용자의 별도 동의가 있는 경우를 제외하고
              외부에 개인정보를 판매하거나 무단 제공하지 않습니다.
            </p>
            <ul className="list-disc space-y-1 pl-4">
              <li>
                <strong>Supabase:</strong> 회원 인증 세션 및 클럽/모임 데이터
                데이터베이스 보관
              </li>
              <li>
                <strong>Vercel:</strong> 웹 애플리케이션 호스팅, 전송 구간
                암호화(HTTPS), 비식별 접속·성능 분석(Analytics / Speed Insights)
              </li>
              <li>
                <strong>주식회사 카카오(Kakao):</strong> 카카오 로그인(OAuth) 인증,
                카카오톡 공유 SDK 및 카카오 지도 SDK 연동
              </li>
              <li>
                <strong>브라우저/OS 푸시 전송 서비스(FCM/Web Push):</strong> 이용자가
                알림을 허용한 기기에 대한 푸시 메시지 전달
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">5. 이용자의 권리와 삭제 방법</h2>
            <p>
              이용자는 언제든지 <strong>내 프로필</strong> 및 클럽 내 프로필 화면에서
              본인의 활동 닉네임, 실명, NTRP, 활동 지역, 연락처 뒤 4자리, 입금 계좌,
              알림 설정 등을 열람·수정할 수 있으며, 계정과 개인정보 전체 삭제는 앱 내{" "}
              <strong>내 프로필 → 계정 삭제(회원 탈퇴)</strong> 또는{" "}
              <Link
                href="/account-deletion"
                className="font-semibold text-teal-700 underline underline-offset-2"
              >
                계정 삭제 안내 페이지
              </Link>
              에서 즉시 처리하실 수 있습니다.
            </p>
          </section>

          <section className="space-y-2 text-xs leading-relaxed text-slate-700">
            <h2 className="text-sm font-bold text-slate-900">6. 개인정보 보호 문의처</h2>
            <p>
              개인정보 관련 문의, 열람·정정·삭제 요청은 아래 이메일로 연락해 주세요.
            </p>
            <div className="space-y-1 rounded-2xl bg-slate-50 p-3.5 text-xs font-semibold text-slate-800">
              <p>운영자: {siteConfig.operatorName}</p>
              <p>
                이메일:{" "}
                <a
                  href={`mailto:${siteConfig.contactEmail}`}
                  className="text-teal-700 underline underline-offset-2"
                >
                  {siteConfig.contactEmail}
                </a>
              </p>
            </div>
          </section>
        </article>

        <footer className="flex flex-wrap items-center justify-center gap-4 pb-4 text-xs text-slate-500">
          <Link href="/terms" className="hover:text-slate-800 hover:underline">
            이용약관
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
