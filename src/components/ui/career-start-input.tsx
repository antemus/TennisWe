"use client";

import {
  careerMonthsToStartYm,
  careerStartYmToMonths,
  cn,
  formatCareer,
  isValidCareerStartYm,
} from "@/lib/utils";

interface CareerStartInputProps {
  value: string;
  onChange: (nextYm: string, computedMonths: number) => void;
  label?: string;
  showPreview?: boolean;
  compact?: boolean;
  className?: string;
}

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export function CareerStartInput({
  value,
  onChange,
  label = "테니스 시작 (구력)",
  showPreview = true,
  compact = false,
  className,
}: CareerStartInputProps) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const fallbackYm = careerMonthsToStartYm(12, now);
  const safeYm = isValidCareerStartYm(value) ? value : fallbackYm;
  const [yearStr, monthStr] = safeYm.split("-");
  const selectedYear = Number(yearStr);
  const selectedMonth = Number(monthStr);

  const years: number[] = [];
  for (let y = currentYear; y >= 1980; y -= 1) {
    years.push(y);
  }

  const computedMonths = careerStartYmToMonths(safeYm, now) ?? 0;

  function emit(nextYear: number, nextMonth: number) {
    const clampedMonth =
      nextYear === currentYear ? Math.min(nextMonth, currentMonth) : nextMonth;
    const nextYm = `${nextYear}-${String(clampedMonth).padStart(2, "0")}`;
    const months = careerStartYmToMonths(nextYm, now) ?? 0;
    onChange(nextYm, months);
  }

  return (
    <div className={className}>
      {label && (
        <div className="flex items-center justify-between gap-1">
          <label
            className={cn(
              "block font-semibold text-slate-700",
              compact ? "text-[10px] text-slate-600" : "text-[11px]"
            )}
          >
            {label}
          </label>
          {showPreview && (
            <span className="text-[10px] font-bold text-teal-700">
              {formatCareer(computedMonths)}
            </span>
          )}
        </div>
      )}
      <div className="mt-1 grid grid-cols-2 gap-1">
        <select
          aria-label="구력 시작 연도"
          value={selectedYear}
          onChange={(e) => emit(Number(e.target.value), selectedMonth)}
          className={cn(
            "w-full min-w-0 rounded-xl border border-slate-200 bg-white font-semibold text-slate-900 outline-none focus:border-teal-600",
            compact ? "px-1.5 py-1.5 text-[11px]" : "px-2 py-2 text-xs"
          )}
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}년
            </option>
          ))}
        </select>
        <select
          aria-label="구력 시작 월"
          value={selectedMonth}
          onChange={(e) => emit(selectedYear, Number(e.target.value))}
          className={cn(
            "w-full min-w-0 rounded-xl border border-slate-200 bg-white font-semibold text-slate-900 outline-none focus:border-teal-600",
            compact ? "px-1.5 py-1.5 text-[11px]" : "px-2 py-2 text-xs"
          )}
        >
          {MONTHS.map((m) => (
            <option
              key={m}
              value={m}
              disabled={selectedYear === currentYear && m > currentMonth}
            >
              {m}월
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
