"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Clock, RefreshCw, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  SessionParticipant,
  SetParticipantAttendanceNoticeInput,
} from "@/types/domain";

export interface AttendancePanelPlayerRow {
  participant: SessionParticipant;
  label: string;
}

interface BracketAttendancePanelProps {
  players: AttendancePanelPlayerRow[];
  rounds: number;
  canManageBracket: boolean;
  isBeforePreNoticeDeadline: boolean;
  preNoticeSummaryLabel?: string | null;
  hasMatches: boolean;
  hasScoredMatches: boolean;
  generating: boolean;
  onSetAttendanceNotice: (
    participantId: number,
    input: SetParticipantAttendanceNoticeInput
  ) => Promise<void>;
  onRegenerateWithAttendance: () => void;
}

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
  isBeforePreNoticeDeadline,
  preNoticeSummaryLabel,
  hasMatches,
  hasScoredMatches,
  generating,
  onSetAttendanceNotice,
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
    next: SetParticipantAttendanceNoticeInput
  ) {
    setErrorMsg(null);
    setSavingId(participantId);
    try {
      await onSetAttendanceNotice(participantId, next);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "출결 상태를 저장하지 못했습니다."
      );
    } finally {
      setSavingId(null);
    }
  }

  function handleToggleLate(p: SessionParticipant) {
    const isCurrentlyLate = (p.lateStatus ?? "none") !== "none";
    const isEarlyLeave = (p.earlyLeaveStatus ?? "none") !== "none";
    const nextIsLate = !isCurrentlyLate;
    let nextFrom: number | null = nextIsLate
      ? p.availableFromRound ?? Math.min(2, normalizedRounds)
      : null;
    const nextUntil: number | null = isEarlyLeave
      ? p.availableUntilRound ?? Math.max(1, normalizedRounds - 1)
      : null;

    if (nextFrom != null && nextUntil != null && nextFrom > nextUntil) {
      nextFrom = nextUntil;
    }

    void commitUpdate(p.id, {
      isLate: nextIsLate,
      isEarlyLeave,
      availableFromRound: nextFrom,
      availableUntilRound: nextUntil,
    });
  }

  function handleToggleEarlyLeave(p: SessionParticipant) {
    const isLate = (p.lateStatus ?? "none") !== "none";
    const isCurrentlyEarly = (p.earlyLeaveStatus ?? "none") !== "none";
    const nextIsEarly = !isCurrentlyEarly;
    const nextFrom: number | null = isLate
      ? p.availableFromRound ?? Math.min(2, normalizedRounds)
      : null;
    let nextUntil: number | null = nextIsEarly
      ? p.availableUntilRound ?? Math.max(1, normalizedRounds - 1)
      : null;

    if (nextFrom != null && nextUntil != null && nextUntil < nextFrom) {
      nextUntil = nextFrom;
    }

    void commitUpdate(p.id, {
      isLate,
      isEarlyLeave: nextIsEarly,
      availableFromRound: nextFrom,
      availableUntilRound: nextUntil,
    });
  }

  function handleChangeFromRound(p: SessionParticipant, fromRound: number) {
    const isEarlyLeave = (p.earlyLeaveStatus ?? "none") !== "none";
    const curUntil = p.availableUntilRound ?? null;
    const nextUntil =
      isEarlyLeave && curUntil != null && curUntil < fromRound
        ? fromRound
        : curUntil;

    void commitUpdate(p.id, {
      isLate: true,
      isEarlyLeave,
      availableFromRound: fromRound,
      availableUntilRound: nextUntil,
    });
  }

  function handleChangeUntilRound(p: SessionParticipant, untilRound: number) {
    const isLate = (p.lateStatus ?? "none") !== "none";
    const curFrom = p.availableFromRound ?? null;
    const nextFrom =
      isLate && curFrom != null && curFrom > untilRound ? untilRound : curFrom;

    void commitUpdate(p.id, {
      isLate,
      isEarlyLeave: true,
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
                      "whitespace-nowrap rounded px-1 py-0.2 text-[10px] font-bold",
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
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
            {isBeforePreNoticeDeadline ? (
              <>
                <strong className="text-sky-800">
                  사전 마감 전
                  {preNoticeSummaryLabel ? ` (${preNoticeSummaryLabel})` : ""}
                </strong>
                입니다. 지참·조퇴를 체크하거나 참여자가 모임 상세에서 예정을 등록하면{" "}
                <strong>사전</strong>으로 자동 기록됩니다.
              </>
            ) : (
              <>
                <strong className="text-rose-700">
                  사전 마감 이후
                  {preNoticeSummaryLabel ? ` (${preNoticeSummaryLabel})` : ""}
                </strong>
                입니다. 신규 지참·조퇴 체크 시 <strong>사후</strong>로 자동 기록되며, 마감
                전 미리 등록된 일정은 <strong>사전</strong>으로 유지됩니다.
              </>
            )}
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
              const isLate = lateKind !== "none";
              const isEarlyLeave = earlyKind !== "none";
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
                        <span className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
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
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {/* Late arrival toggle + round */}
                      <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 px-2 py-1">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleToggleLate(participant)}
                          className={cn(
                            "whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                            isLate
                              ? lateKind === "post"
                                ? "bg-rose-600 text-white"
                                : "bg-sky-600 text-white"
                              : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                          )}
                        >
                          {isLate ? "✓ 지참" : "지참"}
                        </button>
                        {isLate && (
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

                      {/* Early leave toggle + round */}
                      <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 px-2 py-1">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleToggleEarlyLeave(participant)}
                          className={cn(
                            "whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                            isEarlyLeave
                              ? earlyKind === "post"
                                ? "bg-rose-600 text-white"
                                : "bg-sky-600 text-white"
                              : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                          )}
                        >
                          {isEarlyLeave ? "✓ 조퇴" : "조퇴"}
                        </button>
                        {isEarlyLeave && (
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
