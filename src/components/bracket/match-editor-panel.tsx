"use client";

import { AlertTriangle, Check, Trash2 } from "lucide-react";
import { useState } from "react";
import type { UpsertManualMatchInput } from "@/lib/elo";
import { cn, formatNtrp, getErrorMessage } from "@/lib/utils";
import type { MatchFormat } from "@/types/domain";

export interface BracketEditablePlayerOption {
  participantId: number;
  label: string;
  ntrp: number;
}

interface MatchEditorPanelProps {
  mode: "create" | "edit";
  formatOptions: { value: MatchFormat; label: string }[];
  roundOptions: number[];
  courtOptions: number[];
  playerOptions: BracketEditablePlayerOption[];
  initialRoundNo: number;
  initialCourtNo: number;
  initialFormat: MatchFormat;
  initialTeamAIds: number[];
  initialTeamBIds: number[];
  isScored?: boolean;
  onSave: (input: UpsertManualMatchInput) => Promise<void>;
  onDelete?: () => Promise<void>;
  onCancel: () => void;
}

export function MatchEditorPanel({
  mode,
  formatOptions,
  roundOptions,
  courtOptions,
  playerOptions,
  initialRoundNo,
  initialCourtNo,
  initialFormat,
  initialTeamAIds,
  initialTeamBIds,
  isScored = false,
  onSave,
  onDelete,
  onCancel,
}: MatchEditorPanelProps) {
  const [roundNo, setRoundNo] = useState(initialRoundNo);
  const [courtNo, setCourtNo] = useState(initialCourtNo);
  const [format, setFormat] = useState<MatchFormat>(initialFormat);
  const [teamAIds, setTeamAIds] = useState<number[]>(initialTeamAIds);
  const [teamBIds, setTeamBIds] = useState<number[]>(initialTeamBIds);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const mergedRounds = Array.from(new Set([...roundOptions, initialRoundNo])).sort(
    (a, b) => a - b
  );
  const mergedCourts = Array.from(new Set([...courtOptions, initialCourtNo])).sort(
    (a, b) => a - b
  );

  function handleFormatChange(nextFormat: MatchFormat) {
    setFormat(nextFormat);
    setLocalError(null);

    if (nextFormat === "singles") {
      setTeamAIds((prev) => prev.slice(0, 1));
      setTeamBIds((prev) => prev.slice(0, 1));
      return;
    }

    if (teamAIds.length < 2 || teamBIds.length < 2) {
      const used = new Set([...teamAIds.slice(0, 1), ...teamBIds.slice(0, 1)]);
      const nextUnused = () => {
        const found = playerOptions.find((p) => !used.has(p.participantId));
        if (!found) return null;
        used.add(found.participantId);
        return found.participantId;
      };

      const nextA = [...teamAIds];
      if (nextA.length < 2) {
        const fillA = nextUnused();
        if (fillA != null) nextA.push(fillA);
      }
      const nextB = [...teamBIds];
      if (nextB.length < 2) {
        const fillB = nextUnused();
        if (fillB != null) nextB.push(fillB);
      }
      setTeamAIds(nextA.slice(0, 2));
      setTeamBIds(nextB.slice(0, 2));
    }
  }

  function handlePlayerSelect(
    team: "A" | "B",
    slotIdx: number,
    nextParticipantId: number
  ) {
    setLocalError(null);
    const currentId =
      team === "A" ? teamAIds[slotIdx] : teamBIds[slotIdx];
    if (currentId === nextParticipantId) return;

    const idxInA = teamAIds.indexOf(nextParticipantId);
    const idxInB = teamBIds.indexOf(nextParticipantId);

    const nextA = [...teamAIds];
    const nextB = [...teamBIds];

    if (team === "A") {
      if (idxInA >= 0) {
        nextA[idxInA] = currentId;
      } else if (idxInB >= 0) {
        nextB[idxInB] = currentId;
      }
      nextA[slotIdx] = nextParticipantId;
    } else {
      if (idxInB >= 0) {
        nextB[idxInB] = currentId;
      } else if (idxInA >= 0) {
        nextA[idxInA] = currentId;
      }
      nextB[slotIdx] = nextParticipantId;
    }

    setTeamAIds(nextA);
    setTeamBIds(nextB);
  }

  async function handleSubmit() {
    setLocalError(null);
    setSaving(true);
    try {
      await onSave({
        roundNo,
        courtNo,
        format,
        teamAParticipantIds: teamAIds,
        teamBParticipantIds: teamBIds,
      });
    } catch (err) {
      setLocalError(getErrorMessage(err, "대진 저장 중 오류가 발생했습니다."));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!onDelete) return;
    if (isScored && !confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setLocalError(null);
    setDeleting(true);
    try {
      await onDelete();
    } catch (err) {
      setLocalError(getErrorMessage(err, "경기 삭제 중 오류가 발생했습니다."));
    } finally {
      setDeleting(false);
    }
  }

  const teamSize = format === "singles" ? 1 : 2;
  const requiredMinPlayers = teamSize * 2;
  const hasEnoughPlayers =
    playerOptions.length >= requiredMinPlayers &&
    teamAIds.length === teamSize &&
    teamBIds.length === teamSize;

  return (
    <div className="mt-3 space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/40 p-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-bold text-teal-900">
          {mode === "create" ? "새 경기 직접 추가" : "대진 · 선수 수정"}
        </span>
        <span className="text-[10px] text-slate-500">
          다른 슬롯 선수를 고르면 자동 맞교환됩니다
        </span>
      </div>

      {isScored && (
        <div className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span>
            점수가 기록된 경기입니다. 저장 시 기존 ELO가 원복되고 변경된 선수 기준으로 다시 반영됩니다.
          </span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5">
        <div>
          <label className="block text-[10px] font-semibold text-slate-600">
            라운드
          </label>
          <select
            aria-label="경기 라운드"
            value={roundNo}
            onChange={(e) => setRoundNo(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold outline-none"
          >
            {mergedRounds.map((r) => (
              <option key={r} value={r}>
                R{r}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-semibold text-slate-600">
            코트
          </label>
          <select
            aria-label="경기 코트"
            value={courtNo}
            onChange={(e) => setCourtNo(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold outline-none"
          >
            {mergedCourts.map((c) => (
              <option key={c} value={c}>
                {c}번 코트
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-semibold text-slate-600">
            방식
          </label>
          <select
            aria-label="경기 방식"
            value={format}
            onChange={(e) => handleFormatChange(e.target.value as MatchFormat)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold outline-none"
          >
            {formatOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!hasEnoughPlayers ? (
        <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800">
          {teamSize === 1
            ? "단식 경기를 구성하려면 확정 참가자가 최소 2명 필요합니다."
            : "복식 경기를 구성하려면 확정 참가자가 최소 4명 필요합니다."}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5 rounded-xl bg-white p-2 ring-1 ring-teal-200/80">
            <p className="text-[10px] font-bold text-teal-800">TEAM A</p>
            {teamAIds.map((pid, idx) => (
              <select
                key={`a-${idx}`}
                aria-label={`A팀 선수 ${idx + 1}`}
                value={pid}
                onChange={(e) =>
                  handlePlayerSelect("A", idx, Number(e.target.value))
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-900 outline-none focus:border-teal-600"
              >
                {playerOptions.map((opt) => (
                  <option key={opt.participantId} value={opt.participantId}>
                    {opt.label} ({formatNtrp(opt.ntrp)})
                  </option>
                ))}
              </select>
            ))}
          </div>

          <div className="space-y-1.5 rounded-xl bg-white p-2 ring-1 ring-slate-200">
            <p className="text-[10px] font-bold text-slate-600">TEAM B</p>
            {teamBIds.map((pid, idx) => (
              <select
                key={`b-${idx}`}
                aria-label={`B팀 선수 ${idx + 1}`}
                value={pid}
                onChange={(e) =>
                  handlePlayerSelect("B", idx, Number(e.target.value))
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-900 outline-none focus:border-teal-600"
              >
                {playerOptions.map((opt) => (
                  <option key={opt.participantId} value={opt.participantId}>
                    {opt.label} ({formatNtrp(opt.ntrp)})
                  </option>
                ))}
              </select>
            ))}
          </div>
        </div>
      )}

      {localError && (
        <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
          {localError}
        </p>
      )}

      {confirmDelete && isScored && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800">
          정말 삭제하시겠습니까? 점수 기록과 ELO 변동이 함께 원복됩니다.
        </p>
      )}

      <div className="flex items-center justify-between gap-2 pt-0.5">
        {mode === "edit" && onDelete ? (
          <button
            type="button"
            disabled={saving || deleting}
            onClick={() => void handleDelete()}
            className={cn(
              "inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-60",
              confirmDelete
                ? "bg-rose-600 text-white hover:bg-rose-700"
                : "border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
            )}
          >
            <Trash2 className="h-3 w-3" />
            <span>
              {deleting
                ? "삭제 중..."
                : confirmDelete
                  ? "삭제 확정"
                  : "경기 삭제"}
            </span>
          </button>
        ) : (
          <span />
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={saving || deleting}
            onClick={onCancel}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            취소
          </button>
          <button
            type="button"
            disabled={saving || deleting || !hasEnoughPlayers}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{saving ? "저장 중..." : mode === "create" ? "경기 추가" : "대진 저장"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
