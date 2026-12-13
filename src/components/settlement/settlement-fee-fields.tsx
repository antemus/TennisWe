"use client";

import type { SettlementSplitMode } from "@/lib/settlement";
import { formatKRW } from "@/lib/utils";

export interface SettlementFeeValues {
  courtFee: number;
  ballFee: number;
  lightFee: number;
  extraFee: number;
  splitMode: SettlementSplitMode;
  guestFixedFee: number;
  roundingUnit: 10 | 100 | 1000;
  bankInfo: string;
}

interface SettlementFeeFieldsProps {
  values: SettlementFeeValues;
  onChange: (next: SettlementFeeValues) => void;
  title?: string;
  subtitle?: string;
  bankPlaceholder?: string;
}

/**
 * Shared 1/N settlement cost and split-mode input fields used across
 * session creation/editing and the post-session settlement calculator.
 */
export function SettlementFeeFields({
  values,
  onChange,
  title = "1/N 코트비 정산 설정",
  subtitle,
  bankPlaceholder = "예: 카카오뱅크 3333-01-1234567 홍길동",
}: SettlementFeeFieldsProps) {
  const totalAmount =
    Math.max(0, values.courtFee || 0) +
    Math.max(0, values.ballFee || 0) +
    Math.max(0, values.lightFee || 0) +
    Math.max(0, values.extraFee || 0);

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold text-slate-800">{title}</span>
          {subtitle && (
            <p className="text-[10px] font-medium text-slate-500">{subtitle}</p>
          )}
        </div>
        <span className="shrink-0 text-xs font-extrabold text-teal-700">
          합계 {formatKRW(totalAmount)}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            코트 대관비
          </label>
          <input aria-label="코트 대관비"
            type="number"
            min={0}
            step={10}
            value={values.courtFee}
            onChange={(e) =>
              onChange({ ...values, courtFee: Number(e.target.value) })
            }
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            캔볼비
          </label>
          <input aria-label="캔볼비"
            type="number"
            min={0}
            step={10}
            value={values.ballFee}
            onChange={(e) =>
              onChange({ ...values, ballFee: Number(e.target.value) })
            }
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            조명료
          </label>
          <input aria-label="조명료"
            type="number"
            min={0}
            step={10}
            value={values.lightFee}
            onChange={(e) =>
              onChange({ ...values, lightFee: Number(e.target.value) })
            }
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            기타 비용
          </label>
          <input aria-label="기타 비용"
            type="number"
            min={0}
            step={10}
            value={values.extraFee}
            onChange={(e) =>
              onChange({ ...values, extraFee: Number(e.target.value) })
            }
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            분배 방식
          </label>
          <select aria-label="분배 방식"
            value={values.splitMode}
            onChange={(e) => {
              const nextMode = e.target.value as SettlementSplitMode;
              onChange({
                ...values,
                splitMode: nextMode,
                guestFixedFee:
                  nextMode === "equal" ? 0 : values.guestFixedFee,
              });
            }}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-teal-600"
          >
            <option value="equal">전체 균등 1/N</option>
            <option value="guest_fixed">게스트 고정 + 회원 1/N</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            단위 올림
          </label>
          <select aria-label="단위 올림"
            value={values.roundingUnit}
            onChange={(e) =>
              onChange({
                ...values,
                roundingUnit: Number(e.target.value) as 10 | 100 | 1000,
              })
            }
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-teal-600"
          >
            <option value={10}>10원 단위 올림</option>
            <option value={100}>100원 단위 올림</option>
            <option value={1000}>1,000원 단위 올림</option>
          </select>
        </div>
      </div>

      {values.splitMode === "guest_fixed" && (
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            게스트 고정 참가비(원)
          </label>
          <input aria-label="게스트 고정 참가비(원)"
            type="number"
            min={0}
            step={10}
            value={values.guestFixedFee}
            onChange={(e) =>
              onChange({ ...values, guestFixedFee: Number(e.target.value) })
            }
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
          />
        </div>
      )}

      <div>
        <label className="block text-[11px] font-semibold text-slate-600">
          입금 계좌 안내
        </label>
        <input aria-label="입금 계좌 안내"
          type="text"
          value={values.bankInfo}
          onChange={(e) => onChange({ ...values, bankInfo: e.target.value })}
          placeholder={bankPlaceholder}
          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
        />
      </div>
    </div>
  );
}
