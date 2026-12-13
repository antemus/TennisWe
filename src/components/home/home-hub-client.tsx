"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Database,
  Plus,
  Sparkles,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { KakaoLoginButton } from "@/components/auth/kakao-login-button";
import { useDemo } from "@/components/providers/demo-provider";
import { siteConfig } from "@/config/site";

interface HomeHubClientProps {
  supabaseConfigured: boolean;
}

const FEATURES = [
  {
    icon: CalendarCheck2,
    title: "번개·정기모임 & 자동 대기열",
    desc: "선착순 마감, 취소 시 대기 1순위 자동 승격, 카톡 공지 원클릭 복사",
  },
  {
    icon: Trophy,
    title: "자동 대진표(KDK·한울) & 스코어",
    desc: "코트 현장에서 탭 한 번으로 경기 점수 기록과 랭킹 즉시 반영",
  },
  {
    icon: Users,
    title: "회원·게스트 & 랭킹/ELO",
    desc: "NTRP·구력 관리부터 비회원 게스트 신청·승인, 베스트 파트너 통계",
  },
  {
    icon: Wallet,
    title: "1/N 코트비 정산 & 회비판",
    desc: "코트비·볼비 자동 분할, 미입금자 안내 카톡 복사와 입금 체크",
  },
];

export function HomeHubClient({ supabaseConfigured }: HomeHubClientProps) {
  const router = useRouter();
  const { customClubs, createDemoClub } = useDemo();

  const [showCreate, setShowCreate] = useState(false);
  const [clubName, setClubName] = useState("");
  const [clubDesc, setClubDesc] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [inviteInput, setInviteInput] = useState("");

  function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!clubName.trim()) return;
    const created = createDemoClub({
      name: clubName,
      description: clubDesc,
      bankAccount,
    });
    setClubName("");
    setClubDesc("");
    setBankAccount("");
    setShowCreate(false);
    router.push(`/c/${created.slug}`);
  }

  function handleInviteGo(e: FormEvent) {
    e.preventDefault();
    const code = inviteInput.trim().toLowerCase();
    if (!code) return;
    if (code === "gn-rally" || code === "gangnam-rally") {
      router.push("/c/gangnam-rally");
      return;
    }
    const matched = customClubs.find(
      (c) => c.slug.toLowerCase() === code || c.inviteCode.toLowerCase() === code
    );
    router.push(`/c/${matched ? matched.slug : code}`);
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[480px] bg-slate-50 shadow-xl shadow-slate-200/70">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-900 via-teal-800 to-emerald-800 px-5 pt-8 pb-7 text-white">
        <div className="absolute -top-10 -right-10 h-40 w-40 rounded-full bg-lime-300/15 blur-2xl" />
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium backdrop-blur-xs">
            <span className="h-2 w-2 rounded-full bg-lime-300" />
            <span>{siteConfig.name} · 가칭</span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-teal-50">
            <Database className="h-3 w-3" />
            {supabaseConfigured ? "Supabase 연결됨" : "로컬 데모 모드"}
          </span>
        </div>

        <h1 className="mt-4 text-2xl leading-snug font-bold tracking-tight">
          테니스 오픈채팅방 운영,
          <br />
          <span className="text-lime-300">공지·대진표·정산</span>을 한 링크로
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-teal-50/90">
          복붙과 수기 정산 없이 초대 링크 하나로 모임 모집부터 코트 현장 KDK 대진표,
          1/N 입금 확인까지 한 번에 처리하세요.
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <Link
            href={`/c/${siteConfig.defaultClubSlug}`}
            className="flex items-center justify-between rounded-2xl bg-lime-300 px-4 py-3.5 text-sm font-bold text-teal-950 shadow-md shadow-teal-950/20 transition hover:bg-lime-200 active:scale-[0.99]"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" />
              데모 클럽 체험하기 (강남 랠리방)
            </span>
            <ArrowRight className="h-4 w-4" />
          </Link>

          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/15"
          >
            <Plus className="h-4 w-4" />
            새 클럽 / 오픈채팅방 만들기
          </button>

          <KakaoLoginButton nextPath={`/c/${siteConfig.defaultClubSlug}`} />
        </div>
      </section>

      <div className="space-y-5 px-4 py-5">
        {/* Create Club Form */}
        {showCreate && (
          <form
            onSubmit={handleCreateSubmit}
            className="rounded-2xl border border-teal-200 bg-white p-4 shadow-xs"
          >
            <h2 className="text-sm font-bold text-slate-900">새 클럽 생성 (데모 즉시 저장)</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              만든 클럽은 브라우저에 저장되며 바로 5개 탭 UI로 이동합니다.
            </p>
            <div className="mt-3 space-y-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  클럽 / 오픈채팅방 이름 *
                </label>
                <input
                  type="text"
                  required
                  value={clubName}
                  onChange={(e) => setClubName(e.target.value)}
                  placeholder="예: 서초 주말 랠리방"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">한 줄 소개</label>
                <input
                  type="text"
                  value={clubDesc}
                  onChange={(e) => setClubDesc(e.target.value)}
                  placeholder="예: NTRP 2.5~3.5 매주 토요일 오전 복식"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  총무 정산 계좌 (선택)
                </label>
                <input
                  type="text"
                  value={bankAccount}
                  onChange={(e) => setBankAccount(e.target.value)}
                  placeholder="예: 3333-01-1234567"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-teal-700 py-2.5 text-sm font-bold text-white transition hover:bg-teal-800"
              >
                클럽 만들고 입장하기
              </button>
            </div>
          </form>
        )}

        {/* My Custom Clubs (if created) */}
        {customClubs.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-bold tracking-wide text-slate-500 uppercase">
              내가 만든 클럽
            </h2>
            <div className="mt-2.5 space-y-2">
              {customClubs.map((club) => (
                <Link
                  key={club.slug}
                  href={`/c/${club.slug}`}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 transition hover:border-teal-200 hover:bg-teal-50/40"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">{club.name}</p>
                    <p className="text-xs text-slate-500">/c/{club.slug}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-teal-700" />
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Invite code quick join */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-bold text-slate-900">초대 코드로 바로 이동</h2>
          <form onSubmit={handleInviteGo} className="mt-2.5 flex gap-2">
            <input
              type="text"
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              placeholder="예: GN-RALLY 또는 슬러그"
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              입장
            </button>
          </form>
        </section>

        {/* Core Features Grid */}
        <section className="space-y-2.5">
          <h2 className="px-1 text-sm font-bold text-slate-900">오픈채팅방 맞춤 5대 기능</h2>
          <div className="grid grid-cols-1 gap-2.5">
            {FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Kakao Auth & Phase Status */}
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
          <div className="flex items-center gap-1.5 font-bold">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <span>Phase 1 완료 상태: 설계 · DB 스키마 · 모바일 PWA 셸</span>
          </div>
          <p className="mt-1.5 leading-relaxed text-emerald-900/85">
            모임·대진표·랭킹은 <strong>비로그인으로 즉시 열람</strong>할 수 있으며,{" "}
            <code className="rounded bg-white/80 px-1 py-0.5">.env.local</code>에 Supabase 키를
            연결하면 Phase 2에서 카카오 로그인 및 실시간 DB 저장이 활성화됩니다.
          </p>
        </section>
      </div>
    </div>
  );
}
