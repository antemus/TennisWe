"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Clock, RefreshCw, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  AttendanceNoticeKind,
  SessionParticipant,
  UpdateParticipantAttendanceInput,
} from "@/types/domain";

export interface AttendancePanelPlayerRow {
  participant: SessionParticipant;
  label: string;
}

interface BracketAttendancePanelProps {
  players: AttendancePanelPlayerRow[];
  rounds: number;
  canManageBracket: boolean;
  hasMatches: boolean;
  hasScoredMatches: boolean;
  generating: boolean;
  onUpdateAttendance: (
    participantId: number,
    input: UpdateParticipantAttendanceInput
  ) => Promise<void>;
  onRegenerateWithAttendance: () => void;
}

const NOTICE_OPTIONS: { value: AttendanceNoticeKind; label: string }[] = [
  { value: "none", label: "없음" },
  { value: "pre", label: "사전" },
  { value: "post", label: "사후" },
];

export function formatParticipantAttendanceTags(
  p: Pick<
    SessionParticipant,
    "lateStatus" | "earlyLeaveStatus" | "availableFromRound" | "availableUntilRound"
  >
): { key: "late" | "early"; text: string; isPost: boolean }[] {
  const tags: { key: "late" | "early"; text: string; isPost: boolean }[] = [];
  const late = p.lateStatus ?? "none";
  const early = p.earlyLeaveStatus ?? "none";
  if (late !== "none") {
    const prefix = late === "pre" ? "사전 지참" : "사후 지참";
    tags.push({
      key: "late",
      text: `${prefix} ${p.availableFromRound ?? 2}R~`,
      isPost: late === "post",
    });
  }
  if (early !== "none") {
    const prefix = early === "pre" ? "사전 조퇴" : "사후 조퇴";
    tags.push({
      key: "early",
      text: p.availableUntilRound
        ? `${prefix} ~${p.availableUntilRound}R`
        : prefix,
      isPost: early === "post",
    });
  }
  return tags;
}

export function BracketAttendancePanel({
  players,
  rounds,
  canManageBracket,
  hasMatches,
  hasScoredMatches,
  generating,
  onUpdateAttendance,
  onRegenerateWithAttendance,
}: BracketAttendancePanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const normalizedRounds = Math.max(2, Math.min(10, rounds));
  const latePlayers = players.filter(
    ({ participant }) => (participant.lateStatus ?? "none") !== "none"
  );
  const earlyPlayers = players.filter(
    ({ participant }) => (participant.earlyLeaveStatus ?? "none") !== "none"
  );
  const flaggedPlayers = players.filter(
    ({ participant }) =>
      (participant.lateStatus ?? "none") !== "none" ||
      (participant.earlyLeaveStatus ?? "none") !== "none"
  );

  const lateRoundOptions = Array.from(
    { length: Math.max(1, normalizedRounds - 1) },
    (_, idx) => idx + 2
  );
  const earlyRoundOptions = Array.from(
    { length: Math.max(1, normalizedRounds - 1) },
    (_, idx) => idx + 1
  );

  async function commitUpdate(
    participantId: number,
    next: UpdateParticipantAttendanceInput
  ) {
    setErrorMsg(null);
    setSavingId(participantId);
    try {
      await onUpdateAttendance(participantId, next);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "출결 상태를 저장하지 못했습니다."
      );
    } finally {
      setSavingId(null);
    }
  }

  function handleChangeLateKind(
    p: SessionParticipant,
    kind: AttendanceNoticeKind
  ) {
    const earlyKind = p.earlyLeaveStatus ?? "none";
    let nextFrom: number | null =
      kind === "none" ? null : p.availableFromRound ?? Math.min(2, normalizedRounds);
    const nextUntil: number | null =
      earlyKind === "none" ? null : p.availableUntilRound ?? Math.max(1, normalizedRounds - 1);

    if (nextFrom != null && nextUntil != null && nextFrom > nextUntil) {
      nextFrom = nextUntil;
    }

    void commitUpdate(p.id, {
      lateStatus: kind,
      earlyLeaveStatus: earlyKind,
      availableFromRound: nextFrom,
      availableUntilRound: nextUntil,
    });
  }

  function handleChangeEarlyKind(
    p: SessionParticipant,
    kind: AttendanceNoticeKind
  ) {
    const lateKind = p.lateStatus ?? "none";
    const nextFrom: number | null =
      lateKind === "none" ? null : p.availableFromRound ?? Math.min(2, normalizedRounds);
    let nextUntil: number | null =
      kind === "none"
        ? null
        : p.availableUntilRound ?? Math.max(1, normalizedRounds - 1);

    if (nextFrom != null && nextUntil != null && nextUntil < nextFrom) {
      nextUntil = nextFrom;
    }

    void commitUpdate(p.id, {
      lateStatus: lateKind,
      earlyLeaveStatus: kind,
      availableFromRound: nextFrom,
      availableUntilRound: nextUntil,
    });
  }

  function handleChangeFromRound(p: SessionParticipant, fromRound: number) {
    const earlyKind = p.earlyLeaveStatus ?? "none";
    const curUntil = p.availableUntilRound ?? null;
    const nextUntil =
      earlyKind !== "none" && curUntil != null && curUntil < fromRound
        ? fromRound
        : curUntil;

    void commitUpdate(p.id, {
      lateStatus: p.lateStatus ?? "pre",
      earlyLeaveStatus: earlyKind,
      availableFromRound: fromRound,
      availableUntilRound: nextUntil,
    });
  }

  function handleChangeUntilRound(p: SessionParticipant, untilRound: number) {
    const lateKind = p.lateStatus ?? "none";
    const curFrom = p.availableFromRound ?? null;
    const nextFrom =
      lateKind !== "none" && curFrom != null && curFrom > untilRound
        ? untilRound
        : curFrom;

    void commitUpdate(p.id, {
      lateStatus: lateKind,
      earlyLeaveStatus: p.earlyLeaveStatus ?? "pre",
      availableFromRound: nextFrom,
      availableUntilRound: untilRound,
    });
  }

  return (
    <section className="rounded-2xl border border-slate-300/80 bg-white p-3.5 shadow-sm">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
          <Clock className="h-4 w-4 shrink-0 text-teal-700" />
          <span className="whitespace-nowrap text-xs font-bold text-slate-900">
            참가자 출결 체크 (지참 · 조퇴)
          </span>
          {flaggedPlayers.length === 0 ? (
            <span className="whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
              전원 정상 출석
            </span>
          ) : (
            <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
              지참 {latePlayers.length}명 · 조퇴 {earlyPlayers.length}명
            </span>
          )}
        </div>
        <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[11px] font-semibold text-slate-500">
          <span>{expanded ? "접기" : "체크하기"}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {!expanded && flaggedPlayers.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {flaggedPlayers.map(({ participant, label }) => {
            const tags = formatParticipantAttendanceTags(participant);
            return (
              <span
                key={participant.id}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-[11px] font-semibold text-slate-800"
              >
                <span>{label}</span>
                {tags.map((tag) => (
                  <span
                    key={tag.key}
                    className={cn(
                      "rounded px-1 py-0.2 text-[10px] font-bold",
                      tag.isPost
                        ? "bg-rose-100 text-rose-800"
                        : "bg-sky-100 text-sky-800"
                    )}
                  >
                    {tag.text}
                  </span>
                ))}
              </span>
            );
          })}
        </div>
      )}

      {expanded && (
        <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-2.5">
          <p className="text-[11px] leading-relaxed text-slate-500">
            <strong>사전</strong>(미리 연락한 지참/조퇴)과{" "}
            <strong>사후</strong>(당일·연락 없는 지참/조퇴)를 구분해 기록하며,
            참여 가능 라운드에 맞춰 대진표에 반영됩니다. 회원 이력에는{" "}
            <strong>사후 지참·조퇴</strong> 횟수가 집계됩니다.
          </p>

          {errorMsg && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800">
              {errorMsg}
            </p>
          )}

          <ul className="divide-y divide-slate-100">
            {players.map(({ participant, label }) => {
              const lateKind = participant.lateStatus ?? "none";
              const earlyKind = participant.earlyLeaveStatus ?? "none";
              const tags = formatParticipantAttendanceTags(participant);
              const isSaving = savingId === participant.id;

              const currentFrom =
                participant.availableFromRound ?? Math.min(2, normalizedRounds);
              const currentUntil =
                participant.availableUntilRound ??
                Math.max(1, normalizedRounds - 1);

              const fromOptions = Array.from(
                new Set([...lateRoundOptions, currentFrom])
              ).sort((a, b) => a - b);
              const untilOptions = Array.from(
                new Set([...earlyRoundOptions, currentUntil])
              ).sort((a, b) => a - b);

              return (
                <li
                  key={participant.id}
                  className={cn("py-2.5 text-xs", isSaving && "opacity-60")}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900">{label}</span>
                      {participant.isGuest && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                          게스트
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {tags.length === 0 ? (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                          정상 출석
                        </span>
                      ) : (
                        tags.map((tag) => (
                          <span
                            key={tag.key}
                            className={cn(
                              "whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold",
                              tag.isPost
                                ? "bg-rose-100 text-rose-800"
                                : "bg-sky-100 text-sky-800"
                            )}
                          >
                            {tag.text}
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  {canManageBracket && (
                    <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                      {/* Late arrival controls */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-slate-50 px-2.5 py-1.5">
                        <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-slate-600">
                          지참
                        </span>
                        <div className="flex items-center gap-1">
                          {NOTICE_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={isSaving}
                              onClick={() =>
                                handleChangeLateKind(participant, opt.value)
                              }
                              className={cn(
                                "whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold transition",
                                lateKind === opt.value
                                  ? opt.value === "post"
                                    ? "bg-rose-600 text-white"
                                    : opt.value === "pre"
                                      ? "bg-sky-600 text-white"
                                      : "bg-slate-800 text-white"
                                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                          {lateKind !== "none" && (
                            <select
                              aria-label={`${label} 지참 참여 시작 라운드`}
                              disabled={isSaving}
                              value={currentFrom}
                              onChange={(e) =>
                                handleChangeFromRound(
                                  participant,
                                  Number(e.target.value)
                                )
                              }
                              className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-bold text-slate-800 outline-none"
                            >
                              {fromOptions.map((r) => (
                                <option key={r} value={r}>
                                  {r}R부터
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>

                      {/* Early leave controls */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-slate-50 px-2.5 py-1.5">
                        <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-slate-600">
                          조퇴
                        </span>
                        <div className="flex items-center gap-1">
                          {NOTICE_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={isSaving}
                              onClick={() =>
                                handleChangeEarlyKind(participant, opt.value)
                              }
                              className={cn(
                                "whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold transition",
                                earlyKind === opt.value
                                  ? opt.value === "post"
                                    ? "bg-rose-600 text-white"
                                    : opt.value === "pre"
                                      ? "bg-sky-600 text-white"
                                      : "bg-slate-800 text-white"
                                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                          {earlyKind !== "none" && (
                            <select
                              aria-label={`${label} 조퇴 참여 종료 라운드`}
                              disabled={isSaving}
                              value={currentUntil}
                              onChange={(e) =>
                                handleChangeUntilRound(
                                  participant,
                                  Number(e.target.value)
                                )
                              }
                              className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-bold text-slate-800 outline-none"
                            >
                              {untilOptions.map((r) => (
                                <option key={r} value={r}>
                                  {r}R까지
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {canManageBracket && flaggedPlayers.length > 0 && (
            <div className="pt-1">
              {!hasScoredMatches ? (
                <button
                  type="button"
                  disabled={generating}
                  onClick={onRegenerateWithAttendance}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
                >
                  {hasMatches ? (
                    <RefreshCw className="h-3.5 w-3.5" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {generating
                      ? "생성 중..."
                      : `출결 반영해 대진표 ${hasMatches ? "다시 섞기" : "생성하기"}`}
                  </span>
                </button>
              ) : (
                <p className="rounded-xl bg-amber-50/80 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                  점수가 입력된 경기가 있어 자동 재편성은 잠겨 있습니다. 아래 경기 카드의{" "}
                  <strong>출결 확인</strong> 배지가 뜬 예정 경기를 <strong>대진 수정</strong>으로
                  교체해 주세요.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
