"use client";

import { BookOpen, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useDemo } from "@/components/providers/demo-provider";
import { computeClubLedgerSummary } from "@/lib/settlement";
import { cn, formatKRW, getErrorMessage } from "@/lib/utils";
import type {
  ClubLedgerEntry,
  DemoRole,
  LedgerEntryType,
  MembershipDue,
} from "@/types/domain";

const LEDGER_CATEGORIES: Record<LedgerEntryType, string[]> = {
  expense: ["코트비", "볼/용품", "음료/간식", "대회/교류전", "기타 지출"],
  income: ["이월/찬조", "게스트비 잔여", "지원금", "기타 수입"],
};

interface ClubLedgerCardProps {
  slug: string;
  dues: MembershipDue[];
  ledgerEntries: ClubLedgerEntry[];
  role: DemoRole;
  onFeedback: (msg: string | null) => void;
}

export function ClubLedgerCard({
  slug,
  dues,
  ledgerEntries,
  role,
  onFeedback,
}: ClubLedgerCardProps) {
  const { addClubLedgerEntry, deleteClubLedgerEntry } = useDemo();

  const [ledgerFilter, setLedgerFilter] = useState<"all" | LedgerEntryType>("all");
  const [showLedgerForm, setShowLedgerForm] = useState(false);
  const [ledgerEntryType, setLedgerEntryType] = useState<LedgerEntryType>("expense");
  const [ledgerCategory, setLedgerCategory] = useState("코트비");
  const [ledgerTitle, setLedgerTitle] = useState("");
  const [ledgerAmount, setLedgerAmount] = useState(0);
  const [ledgerDate, setLedgerDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [ledgerNote, setLedgerNote] = useState("");
  const [savingLedger, setSavingLedger] = useState(false);

  const ledgerSummary = computeClubLedgerSummary(dues, ledgerEntries);
  const filteredLedgerEntries = ledgerEntries.filter(
    (entry) => ledgerFilter === "all" || entry.entryType === ledgerFilter
  );

  async function handleAddLedgerEntry(e: FormEvent) {
    e.preventDefault();
    if (!ledgerTitle.trim()) {
      onFeedback("장부 항목 내용을 입력해 주세요.");
      return;
    }
    setSavingLedger(true);
    onFeedback(null);
    try {
      await addClubLedgerEntry(slug, {
        entryType: ledgerEntryType,
        category: ledgerCategory,
        title: ledgerTitle,
        amount: ledgerAmount,
        occurredOn: ledgerDate,
        note: ledgerNote,
      });
      setLedgerTitle("");
      setLedgerAmount(0);
      setLedgerNote("");
      setShowLedgerForm(false);
      onFeedback("✅ 회비 장부 내역이 추가되었습니다.");
    } catch (err) {
      onFeedback(getErrorMessage(err, "장부 기록 저장 중 오류가 발생했습니다."));
    } finally {
      setSavingLedger(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <BookOpen className="h-4 w-4 text-teal-700" />
          <h3 className="text-sm font-bold text-slate-900">회비 장부 · 클럽 잔액</h3>
        </div>
        {role === "admin" && (
          <button
            type="button"
            onClick={() => setShowLedgerForm((prev) => !prev)}
            className="inline-flex items-center gap-0.5 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
          >
            <Plus className="h-3 w-3" />
            {showLedgerForm ? "닫기" : "내역 추가"}
          </button>
        )}
      </div>

      <div className="mt-3 rounded-xl bg-gradient-to-br from-teal-900 to-emerald-800 p-3.5 text-white">
        <p className="text-[11px] text-teal-100">현재 클럽 회비 잔액</p>
        <p className="mt-0.5 text-xl font-extrabold text-lime-300">
          {formatKRW(ledgerSummary.balance)}
        </p>
        <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/15 pt-2.5 text-[11px]">
          <div>
            <p className="text-teal-100/80">회비 수입</p>
            <p className="font-bold">{formatKRW(ledgerSummary.paidDuesTotal)}</p>
          </div>
          <div>
            <p className="text-teal-100/80">기타 수입</p>
            <p className="font-bold">{formatKRW(ledgerSummary.extraIncomeTotal)}</p>
          </div>
          <div>
            <p className="text-teal-100/80">총 지출</p>
            <p className="font-bold text-rose-200">
              -{formatKRW(ledgerSummary.expenseTotal)}
            </p>
          </div>
        </div>
      </div>

      {role === "admin" && showLedgerForm && (
        <form
          onSubmit={handleAddLedgerEntry}
          className="mt-3 space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/40 p-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-1.5">
            {(["expense", "income"] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setLedgerEntryType(type);
                  setLedgerCategory(LEDGER_CATEGORIES[type][0]);
                }}
                className={cn(
                  "rounded-lg py-1.5 text-xs font-bold transition",
                  ledgerEntryType === type
                    ? type === "expense"
                      ? "bg-rose-600 text-white"
                      : "bg-teal-700 text-white"
                    : "bg-white text-slate-600 ring-1 ring-slate-200"
                )}
              >
                {type === "expense" ? "지출 기록" : "수입 기록"}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-semibold text-slate-600">
                분류
              </label>
              <select
                aria-label="장부 항목 분류"
                value={ledgerCategory}
                onChange={(e) => setLedgerCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
              >
                {LEDGER_CATEGORIES[ledgerEntryType].map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-600">
                일자
              </label>
              <input
                aria-label="장부 발생 일자"
                type="date"
                value={ledgerDate}
                onChange={(e) => setLedgerDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-[1fr_110px] gap-2">
            <div>
              <label className="block text-[10px] font-semibold text-slate-600">
                내용 *
              </label>
              <input
                aria-label="장부 항목 내용"
                type="text"
                required
                value={ledgerTitle}
                onChange={(e) => setLedgerTitle(e.target.value)}
                placeholder="예: 시합구 1박스 구매"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-600">
                금액(원) *
              </label>
              <input
                aria-label="장부 금액(원)"
                type="number"
                min={0}
                step={10}
                required
                value={ledgerAmount}
                onChange={(e) => setLedgerAmount(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
              />
            </div>
          </div>

          <div className="flex gap-2">
            <input
              aria-label="장부 비고"
              type="text"
              value={ledgerNote}
              onChange={(e) => setLedgerNote(e.target.value)}
              placeholder="비고 (선택)"
              className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
            />
            <button
              type="submit"
              disabled={savingLedger}
              className="shrink-0 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {savingLedger ? "저장 중..." : "저장"}
            </button>
          </div>
        </form>
      )}

      <div className="mt-3 flex items-center gap-1.5">
        {(
          [
            { key: "all", label: "전체" },
            { key: "income", label: "수입" },
            { key: "expense", label: "지출" },
          ] as const
        ).map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setLedgerFilter(f.key)}
            className={cn(
              "rounded-full px-3 py-1 text-[11px] font-semibold transition",
              ledgerFilter === f.key
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <ul className="mt-2.5 divide-y divide-slate-100">
        {ledgerFilter !== "expense" && (
          <li className="flex items-center justify-between gap-2 py-2.5 text-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                  정기회비
                </span>
                <span className="font-bold text-slate-900">
                  월별 회비 납부 합계 (자동 집계)
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                납부 완료 처리된 정기 회비가 자동 합산됩니다
              </p>
            </div>
            <span className="shrink-0 font-bold text-emerald-700">
              +{formatKRW(ledgerSummary.paidDuesTotal)}
            </span>
          </li>
        )}
        {filteredLedgerEntries.map((entry) => (
          <li
            key={entry.id}
            className="flex items-center justify-between gap-2 py-2.5 text-xs"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-[10px] font-bold",
                    entry.entryType === "income"
                      ? "bg-teal-100 text-teal-800"
                      : "bg-rose-100 text-rose-700"
                  )}
                >
                  {entry.category}
                </span>
                <span className="font-bold text-slate-900">{entry.title}</span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {entry.occurredOn}
                {entry.note ? ` · ${entry.note}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span
                className={cn(
                  "font-bold",
                  entry.entryType === "income" ? "text-teal-700" : "text-rose-600"
                )}
              >
                {entry.entryType === "income" ? "+" : "-"}
                {formatKRW(entry.amount)}
              </span>
              {role === "admin" && (
                <button
                  type="button"
                  aria-label={`${entry.title} 장부 내역 삭제`}
                  onClick={() => {
                    void deleteClubLedgerEntry(slug, entry.id).catch((err) =>
                      onFeedback(
                        getErrorMessage(err, "장부 내역 삭제 중 오류가 발생했습니다.")
                      )
                    );
                  }}
                  className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </li>
        ))}
        {filteredLedgerEntries.length === 0 && ledgerFilter === "expense" && (
          <li className="py-4 text-center text-xs text-slate-500">
            등록된 지출 내역이 없습니다.
          </li>
        )}
      </ul>
    </section>
  );
}
