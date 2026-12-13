"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CalendarDays, MapPin, Plus, Users, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useDemo } from "@/components/providers/demo-provider";
import { CopyButton } from "@/components/ui/copy-button";
import { formatSessionNotice } from "@/lib/kakao-template";
import {
  cn,
  formatKRW,
  formatNtrp,
  formatSessionDate,
  formatSessionTypeLabel,
  formatTimeRange,
} from "@/lib/utils";
import type { SessionType } from "@/types/domain";

type FilterKey = "all" | "flash" | "regular" | "completed";

export default function ClubSessionsPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = params.slug;
  const { getEffectiveRole, resolveSnapshot, createSession } = useDemo();
  const role = getEffectiveRole(slug);

  const [filter, setFilter] = useState<FilterKey>("all");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (role !== "admin") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("create") === "1") {
      setShowCreateForm(true);
    }
  }, [role]);

  const [sessionType, setSessionType] = useState<SessionType>("flash");
  const [title, setTitle] = useState("");
  const [dateStr, setDateStr] = useState("2026-12-22");
  const [startTime, setStartTime] = useState("19:30");
  const [endTime, setEndTime] = useState("22:00");
  const [location, setLocation] = useState("");
  const [courtInfo, setCourtInfo] = useState("1·2번 코트");
  const [courtCount, setCourtCount] = useState(2);
  const [capacity, setCapacity] = useState(8);
  const [minNtrp, setMinNtrp] = useState("2.5");
  const [maxNtrp, setMaxNtrp] = useState("4.0");
  const [memberFee, setMemberFee] = useState(12000);
  const [guestFee, setGuestFee] = useState(16000);
  const [notice, setNotice] = useState("");

  const snapshot = resolveSnapshot(slug);
  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-600">
        클럽 정보를 찾을 수 없습니다.
      </div>
    );
  }

  const { club, sessions, participants } = snapshot;

  const filtered = sessions.filter((s) => {
    if (filter === "all") return true;
    if (filter === "completed") return s.status === "completed";
    return s.type === filter && s.status !== "completed";
  });

  const filters: { key: FilterKey; label: string }[] = [
    { key: "all", label: "전체" },
    { key: "flash", label: "번개" },
    { key: "regular", label: "정기모임" },
    { key: "completed", label: "완료" },
  ];

  async function handleCreateSession(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    try {
      const startsAt = `${dateStr}T${startTime}:00+09:00`;
      const endsAt = `${dateStr}T${endTime}:00+09:00`;
      const input = {
        type: sessionType,
        title,
        startsAt,
        endsAt,
        location,
        courtInfo,
        courtCount,
        capacity,
        minNtrp: minNtrp ? Number(minNtrp) : null,
        maxNtrp: maxNtrp ? Number(maxNtrp) : null,
        memberFee,
        guestFee,
        notice,
      };
      const created = await createSession(slug, input);
      setShowCreateForm(false);
      router.push(`/c/${slug}/sessions/${created.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "모임 생성 중 오류가 발생했습니다.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">모임 일정</h2>
          <p className="text-xs text-slate-500">선착순 정원 & 대기자 자동 관리</p>
        </div>

        {role === "admin" && (
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setShowCreateForm((prev) => !prev);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-teal-800"
          >
            {showCreateForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{showCreateForm ? "닫기" : "모임 만들기"}</span>
          </button>
        )}
      </div>

      {/* Interactive Create Session Form */}
      {role === "admin" && showCreateForm && (
        <form
          onSubmit={handleCreateSession}
          className="space-y-3 rounded-2xl border border-teal-200 bg-white p-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">새 모임 만들기</h3>
            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
              즉시 모집 시작
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { value: "flash", label: "번개" },
                { value: "regular", label: "정기모임" },
                { value: "friendly", label: "친선전" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSessionType(opt.value)}
                className={cn(
                  "rounded-xl py-2 text-xs font-bold transition",
                  sessionType === opt.value
                    ? "bg-teal-700 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">모임 제목 *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 화요 야간 번개 · 잠원한강"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">날짜</label>
              <input
                type="date"
                required
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">시작</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">종료</label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">코트 장소 *</label>
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="예: 반포종합운동장"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">코트 번호</label>
              <input
                type="text"
                value={courtInfo}
                onChange={(e) => setCourtInfo(e.target.value)}
                placeholder="예: 3·4번 코트"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">코트 수</label>
              <input
                type="number"
                min={1}
                max={12}
                value={courtCount}
                onChange={(e) => setCourtCount(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">정원(명)</label>
              <input
                type="number"
                min={2}
                max={48}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">최소 NTRP</label>
              <input
                type="number"
                step="0.5"
                min={1.0}
                max={6.0}
                value={minNtrp}
                onChange={(e) => setMinNtrp(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">최대 NTRP</label>
              <input
                type="number"
                step="0.5"
                min={1.0}
                max={6.0}
                value={maxNtrp}
                onChange={(e) => setMaxNtrp(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">회원 참가비(원)</label>
              <input
                type="number"
                step={1000}
                min={0}
                value={memberFee}
                onChange={(e) => setMemberFee(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">게스트비(원)</label>
              <input
                type="number"
                step={1000}
                min={0}
                value={guestFee}
                onChange={(e) => setGuestFee(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">안내 문구</label>
            <textarea
              rows={2}
              value={notice}
              onChange={(e) => setNotice(e.target.value)}
              placeholder="예: KDK 4게임 노애드, 시작 10분 전 집결"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>

          {formError && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {formError}
            </p>
          )}

          <button
            type="submit"
            className="w-full rounded-xl bg-teal-700 py-2.5 text-xs font-bold text-white transition hover:bg-teal-800"
          >
            모임 등록하고 공지 페이지로 이동
          </button>
        </form>
      )}

      {/* Filter Chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {filters.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFilter(item.key)}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
              filter === item.key
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Session List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
            해당 조건의 모임이 없습니다.
          </div>
        ) : (
          filtered.map((session) => {
            const sessionParticipants = participants.filter(
              (p) => p.sessionId === session.id && p.status !== "canceled"
            );
            const confirmed = sessionParticipants.filter((p) => p.status === "confirmed");
            const waitlisted = sessionParticipants.filter((p) => p.status === "waitlisted");
            const isFull = confirmed.length >= session.capacity;

            const statusBadge =
              session.status === "completed"
                ? { text: "종료", cls: "bg-slate-100 text-slate-600" }
                : session.status === "closed"
                  ? { text: "모집마감", cls: "bg-slate-200 text-slate-700" }
                  : session.status === "canceled"
                    ? { text: "취소됨", cls: "bg-rose-100 text-rose-700" }
                    : isFull
                      ? { text: "대기접수", cls: "bg-amber-100 text-amber-800" }
                      : { text: "모집중", cls: "bg-emerald-100 text-emerald-800" };

            return (
              <article
                key={session.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                      {formatSessionTypeLabel(session.type)}
                    </span>
                    <span
                      className={cn(
                        "rounded-md px-2 py-0.5 text-[11px] font-bold",
                        statusBadge.cls
                      )}
                    >
                      {statusBadge.text}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-slate-500">
                    {session.courtCount}면
                  </span>
                </div>

                <Link href={`/c/${slug}/sessions/${session.id}`} className="mt-2 block">
                  <h3 className="text-base font-bold text-slate-900 hover:text-teal-700">
                    {session.title}
                  </h3>
                </Link>

                <div className="mt-2 space-y-1 text-xs text-slate-600">
                  <p className="flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      {formatSessionDate(session.startsAt)}{" "}
                      {formatTimeRange(session.startsAt, session.endsAt)}
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      {session.location} · {session.courtInfo}
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      확정 {confirmed.length}/{session.capacity}명
                      {waitlisted.length > 0 ? ` (대기 ${waitlisted.length}명)` : ""} · NTRP{" "}
                      {session.minNtrp != null ? formatNtrp(session.minNtrp) : "무관"}~
                      {session.maxNtrp != null ? formatNtrp(session.maxNtrp) : "무관"}
                    </span>
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-xs font-medium text-slate-600">
                    회원 {formatKRW(session.memberFee)} · 게스트 {formatKRW(session.guestFee)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <CopyButton
                      text={formatSessionNotice(club, session, sessionParticipants)}
                      label="공지 복사"
                      variant="ghost"
                    />
                    <Link
                      href={`/c/${slug}/sessions/${session.id}`}
                      className="rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-teal-800"
                    >
                      상세
                    </Link>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
