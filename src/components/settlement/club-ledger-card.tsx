"use client";

import { BookOpen, Calendar, ClipboardPaste, Plus, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useDemo } from "@/components/providers/demo-provider";
import { LoadMoreFooter } from "@/components/ui/load-more-footer";
import { NumericInput } from "@/components/ui/numeric-input";
import {
  getNextVisibleCount,
  sliceVisibleItems,
} from "@/lib/list-pagination";
import {
  LEDGER_CATEGORIES,
  computeClubLedgerSummary,
  filterDuesByLedgerRange,
  filterLedgerEntriesByPeriod,
  getKstTodayDateString,
  inferLedgerCategory,
  parseLedgerEntriesFromText,
  resolveLedgerPeriodRange,
  type LedgerPeriodPreset,
  type ParsedLedgerLineItem,
} from "@/lib/settlement";
import { cn, formatKRW, getErrorMessage } from "@/lib/utils";
import type {
  ClubLedgerEntry,
  DemoRole,
  LedgerEntryType,
  MembershipDue,
} from "@/types/domain";

const PERIOD_PRESETS: { key: LedgerPeriodPreset; label: string }[] = [
  { key: "this_month", label: "이번 달" },
  { key: "recent_3m", label: "최근 3개월" },
  { key: "this_year", label: "올해" },
  { key: "custom", label: "기간 지정" },
  { key: "all", label: "전체 기간" },
];

interface BulkRowOverride {
  selected?: boolean;
  entryType?: LedgerEntryType;
  category?: string;
}

function getBulkRowKey(item: ParsedLedgerLineItem): string {
  return `${item.lineNumber}:${item.rawLine}`;
}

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
  const { addClubLedgerEntry, addClubLedgerEntriesBulk, deleteClubLedgerEntry } =
    useDemo();

  const [ledgerFilter, setLedgerFilter] = useState<"all" | LedgerEntryType>("all");
  const [periodPreset, setPeriodPreset] = useState<LedgerPeriodPreset>("recent_3m");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [visibleLedgerCount, setVisibleLedgerCount] = useState(15);

  const [showLedgerForm, setShowLedgerForm] = useState(false);
  const [ledgerEntryType, setLedgerEntryType] = useState<LedgerEntryType>("expense");
  const [ledgerCategory, setLedgerCategory] = useState("코트비");
  const [ledgerTitle, setLedgerTitle] = useState("");
  const [ledgerAmount, setLedgerAmount] = useState(0);
  const [ledgerDate, setLedgerDate] = useState(() => getKstTodayDateString());
  const [ledgerNote, setLedgerNote] = useState("");
  const [savingLedger, setSavingLedger] = useState(false);

  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkRawText, setBulkRawText] = useState("");
  const [bulkDefaultType, setBulkDefaultType] = useState<LedgerEntryType>("expense");
  const [bulkDefaultDate, setBulkDefaultDate] = useState(() =>
    getKstTodayDateString()
  );
  const [bulkOverrides, setBulkOverrides] = useState<
    Record<string, BulkRowOverride>
  >({});
  const [savingBulk, setSavingBulk] = useState(false);

  const ledgerSummary = computeClubLedgerSummary(dues, ledgerEntries);
  const activeRange = resolveLedgerPeriodRange(periodPreset, {
    customFrom,
    customTo,
  });
  const hasPeriodFilter = Boolean(activeRange.from || activeRange.to);
  const periodEntries = filterLedgerEntriesByPeriod(ledgerEntries, activeRange);
  const periodDues = filterDuesByLedgerRange(dues, activeRange);
  const periodSummary = computeClubLedgerSummary(periodDues, periodEntries);
  const filteredLedgerEntries = periodEntries.filter(
    (entry) => ledgerFilter === "all" || entry.entryType === ledgerFilter
  );

  const periodRangeLabel =
    activeRange.from && activeRange.to
      ? `${activeRange.from} ~ ${activeRange.to}`
      : activeRange.from
        ? `${activeRange.from} 이후`
        : activeRange.to
          ? `${activeRange.to} 이전`
          : "";

  const parsedBulk =
    showBulkPaste && bulkRawText.trim()
      ? parseLedgerEntriesFromText(bulkRawText, {
          defaultEntryType: bulkDefaultType,
          defaultDate: bulkDefaultDate,
        })
      : { items: [], skippedLines: [] };

  const bulkPreviewRows = parsedBulk.items.map((item) => {
    const key = getBulkRowKey(item);
    const ov = bulkOverrides[key];
    const entryType = ov?.entryType ?? item.entryType;
    const category = ov?.category ?? item.category;
    const selected = ov?.selected ?? true;
    return { item, key, selected, entryType, category };
  });

  const selectedBulkRows = bulkPreviewRows.filter((row) => row.selected);
  const selectedIncomeTotal = selectedBulkRows
    .filter((r) => r.entryType === "income")
    .reduce((sum, r) => sum + r.item.amount, 0);
  const selectedExpenseTotal = selectedBulkRows
    .filter((r) => r.entryType === "expense")
    .reduce((sum, r) => sum + r.item.amount, 0);

  function updateBulkOverride(key: string, patch: BulkRowOverride) {
    setBulkOverrides((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }));
  }

  async function handleBulkSubmit() {
    if (selectedBulkRows.length === 0) {
      onFeedback("등록할 장부 내역을 1건 이상 선택해 주세요.");
      return;
    }
    setSavingBulk(true);
    onFeedback(null);
    try {
      const count = await addClubLedgerEntriesBulk(
        slug,
        selectedBulkRows.map((row) => ({
          entryType: row.entryType,
          category: row.category,
          title: row.item.title,
          amount: row.item.amount,
          occurredOn: row.item.occurredOn,
          note: row.item.note,
        }))
      );
      setBulkRawText("");
      setBulkOverrides({});
      setShowBulkPaste(false);
      onFeedback(`✅ 회비 장부 내역 ${count}건이 일괄 등록되었습니다.`);
    } catch (err) {
      onFeedback(getErrorMessage(err, "장부 일괄 등록 중 오류가 발생했습니다."));
    } finally {
      setSavingBulk(false);
    }
  }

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
    <section className="rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-1.5">
          <BookOpen className="h-4 w-4 shrink-0 text-teal-700" />
          <h3 className="whitespace-nowrap text-sm font-bold text-slate-900">
            회비 장부 · 클럽 잔액
          </h3>
        </div>
        {role === "admin" && (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setShowBulkPaste((prev) => !prev);
                setShowLedgerForm(false);
              }}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
            >
              <ClipboardPaste className="h-3 w-3" />
              {showBulkPaste ? "닫기" : "붙여넣기"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowLedgerForm((prev) => !prev);
                setShowBulkPaste(false);
              }}
              className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
            >
              <Plus className="h-3 w-3" />
              {showLedgerForm ? "닫기" : "내역 추가"}
            </button>
          </div>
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

      {role === "admin" && showBulkPaste && (
        <div className="mt-3 space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/40 p-3 text-xs">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] leading-relaxed text-slate-700">
              엑셀/시트 표나 은행 입출금 알림을 여러 줄 붙여넣으면 날짜·구분·분류·금액을 자동으로 인식합니다.
            </p>
            <button
              type="button"
              aria-label="붙여넣기 닫기"
              onClick={() => setShowBulkPaste(false)}
              className="rounded p-0.5 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="block text-[10px] font-semibold text-slate-600">
                구분 미표기 시 기본값
              </span>
              <div className="mt-1 grid grid-cols-2 gap-1">
                {(["expense", "income"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setBulkDefaultType(t)}
                    className={cn(
                      "rounded-lg py-1 text-[11px] font-bold transition",
                      bulkDefaultType === t
                        ? t === "expense"
                          ? "bg-rose-600 text-white"
                          : "bg-teal-700 text-white"
                        : "bg-white text-slate-600 ring-1 ring-slate-200"
                    )}
                  >
                    {t === "expense" ? "지출" : "수입"}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-600">
                날짜 미표기 시 기본 일자
              </label>
              <input
                aria-label="붙여넣기 기본 일자"
                type="date"
                value={bulkDefaultDate}
                onChange={(e) => setBulkDefaultDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none"
              />
            </div>
          </div>

          <textarea
            aria-label="장부 내역 붙여넣기"
            rows={4}
            value={bulkRawText}
            onChange={(e) => setBulkRawText(e.target.value)}
            placeholder={"예)\n2026-12-05\t지출\t볼/용품\t윌슨 시합구 1박스\t144,000\n12/08 카카오뱅크 출금 64,000원 잠원코트 예약 잔액 286,000원\n12/10 연말 찬조금 입금 50,000원"}
            className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] leading-relaxed outline-none focus:border-teal-600"
          />

          {bulkRawText.trim() && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                <span className="font-bold text-slate-800">
                  인식된 내역 {bulkPreviewRows.length}건
                  {parsedBulk.skippedLines.length > 0 && (
                    <span className="ml-1.5 font-normal text-amber-700">
                      (제외 {parsedBulk.skippedLines.length}줄)
                    </span>
                  )}
                </span>
                {selectedBulkRows.length > 0 && (
                  <span className="text-[10px] text-slate-600">
                    {selectedIncomeTotal > 0 && `수입 +${formatKRW(selectedIncomeTotal)} `}
                    {selectedExpenseTotal > 0 && `지출 -${formatKRW(selectedExpenseTotal)}`}
                  </span>
                )}
              </div>

              {bulkPreviewRows.length > 0 && (
                <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                  {bulkPreviewRows.map(({ item, key, selected, entryType, category }) => (
                    <li
                      key={key}
                      className={cn(
                        "rounded-lg border bg-white p-2 text-[11px] transition",
                        selected ? "border-teal-200" : "border-slate-200 opacity-55"
                      )}
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          aria-label={`${item.title} 선택`}
                          checked={selected}
                          onChange={(e) =>
                            updateBulkOverride(key, { selected: e.target.checked })
                          }
                          className="h-3.5 w-3.5 accent-teal-700"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const nextType: LedgerEntryType =
                              entryType === "expense" ? "income" : "expense";
                            updateBulkOverride(key, {
                              entryType: nextType,
                              category: inferLedgerCategory(
                                nextType,
                                `${item.title} ${item.note}`
                              ),
                            });
                          }}
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[10px] font-bold",
                            entryType === "income"
                              ? "bg-teal-100 text-teal-800"
                              : "bg-rose-100 text-rose-700"
                          )}
                        >
                          {entryType === "income" ? "수입" : "지출"}
                        </button>
                        <select
                          aria-label={`${item.title} 분류`}
                          value={category}
                          onChange={(e) =>
                            updateBulkOverride(key, { category: e.target.value })
                          }
                          className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px] outline-none"
                        >
                          {LEDGER_CATEGORIES[entryType].map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <span className="ml-auto shrink-0 font-bold text-slate-900">
                          {entryType === "income" ? "+" : "-"}
                          {formatKRW(item.amount)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 pl-5 text-[10px] text-slate-600">
                        <span className="truncate font-semibold text-slate-800">
                          {item.title}
                          {item.note ? ` · ${item.note}` : ""}
                        </span>
                        <span className="shrink-0">{item.occurredOn}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {parsedBulk.skippedLines.length > 0 && (
                <div className="rounded-lg bg-amber-50/90 px-2.5 py-1.5 text-[10px] text-amber-800">
                  {parsedBulk.skippedLines.slice(0, 3).map((s) => (
                    <p key={s.lineNumber} className="truncate">
                      · {s.lineNumber}행 제외 ({s.reason}): {s.rawLine}
                    </p>
                  ))}
                  {parsedBulk.skippedLines.length > 3 && (
                    <p>외 {parsedBulk.skippedLines.length - 3}줄 제외됨</p>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={savingBulk || selectedBulkRows.length === 0}
                onClick={handleBulkSubmit}
                className="w-full rounded-lg bg-teal-700 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {savingBulk
                  ? "일괄 등록 중..."
                  : `선택한 ${selectedBulkRows.length}건 일괄 등록`}
              </button>
            </div>
          )}
        </div>
      )}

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
              <NumericInput
                aria-label="장부 금액(원)"
                min={0}
                required
                value={ledgerAmount}
                onValueChange={setLedgerAmount}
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

      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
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
              onClick={() => {
                setLedgerFilter(f.key);
                setVisibleLedgerCount(15);
              }}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold transition",
                ledgerFilter === f.key
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Calendar className="mr-0.5 h-3.5 w-3.5 text-slate-400" />
          {PERIOD_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => {
                setPeriodPreset(p.key);
                setVisibleLedgerCount(15);
              }}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition",
                periodPreset === p.key
                  ? "bg-teal-700 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        {periodPreset === "custom" && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px]">
            <input
              aria-label="조회 시작일"
              type="date"
              value={customFrom}
              onChange={(e) => {
                setCustomFrom(e.target.value);
                setVisibleLedgerCount(15);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] outline-none"
            />
            <span className="text-slate-400">~</span>
            <input
              aria-label="조회 종료일"
              type="date"
              value={customTo}
              onChange={(e) => {
                setCustomTo(e.target.value);
                setVisibleLedgerCount(15);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] outline-none"
            />
            {(customFrom || customTo) && (
              <button
                type="button"
                onClick={() => {
                  setCustomFrom("");
                  setCustomTo("");
                  setVisibleLedgerCount(15);
                }}
                className="ml-auto text-[11px] font-semibold text-slate-500 hover:text-slate-800"
              >
                초기화
              </button>
            )}
          </div>
        )}

        {hasPeriodFilter && (
          <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl border border-teal-100 bg-teal-50/60 px-3 py-1.5 text-[11px]">
            <span className="font-semibold text-teal-900">
              {periodRangeLabel} · {filteredLedgerEntries.length}건
            </span>
            <span className="text-slate-700">
              수입{" "}
              <strong className="text-teal-700">
                +{formatKRW(periodSummary.totalIncome)}
              </strong>{" "}
              · 지출{" "}
              <strong className="text-rose-600">
                -{formatKRW(periodSummary.expenseTotal)}
              </strong>
            </span>
          </div>
        )}
      </div>

      <ul className="mt-2.5 divide-y divide-slate-100">
        {ledgerFilter !== "expense" &&
          (!hasPeriodFilter || periodSummary.paidDuesTotal > 0) && (
            <li className="flex items-center justify-between gap-2 py-2.5 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    정기회비
                  </span>
                  <span className="font-bold text-slate-900">
                    {hasPeriodFilter
                      ? "선택 기간 회비 납부 합계 (자동 집계)"
                      : "월별 회비 납부 합계 (자동 집계)"}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  납부 완료 처리된 정기 회비가 자동 합산됩니다
                </p>
              </div>
              <span className="shrink-0 font-bold text-emerald-700">
                +
                {formatKRW(
                  hasPeriodFilter
                    ? periodSummary.paidDuesTotal
                    : ledgerSummary.paidDuesTotal
                )}
              </span>
            </li>
          )}
        {sliceVisibleItems(filteredLedgerEntries, visibleLedgerCount).visibleItems.map(
          (entry) => (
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
        {filteredLedgerEntries.length === 0 &&
          (ledgerFilter === "expense" ||
            (hasPeriodFilter && periodSummary.paidDuesTotal === 0)) && (
            <li className="py-4 text-center text-xs text-slate-500">
              {hasPeriodFilter
                ? "선택한 기간에 해당하는 장부 내역이 없습니다."
                : "등록된 지출 내역이 없습니다."}
            </li>
          )}
      </ul>
      <LoadMoreFooter
        totalCount={filteredLedgerEntries.length}
        visibleCount={visibleLedgerCount}
        initialCount={15}
        step={15}
        onLoadMore={() =>
          setVisibleLedgerCount((c) =>
            getNextVisibleCount(c, 15, filteredLedgerEntries.length)
          )
        }
        onCollapse={() => setVisibleLedgerCount(15)}
      />
    </section>
  );
}
