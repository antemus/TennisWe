"use client";

import { Check, ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { isValidKakaoPayLink, normalizeKakaoPayLink } from "@/lib/kakaopay";
import { cn, formatKRW } from "@/lib/utils";

interface KakaoPaySendButtonProps {
  link?: string | null;
  amount?: number;
  label?: string;
  compact?: boolean;
  className?: string;
}

export function KakaoPaySendButton({
  link,
  amount,
  label = "카카오페이 송금",
  compact = false,
  className,
}: KakaoPaySendButtonProps) {
  const [copiedNotice, setCopiedNotice] = useState(false);

  useEffect(() => {
    if (!copiedNotice) return;
    const timer = window.setTimeout(() => setCopiedNotice(false), 2600);
    return () => window.clearTimeout(timer);
  }, [copiedNotice]);

  if (!isValidKakaoPayLink(link)) return null;
  const safeUrl = normalizeKakaoPayLink(link);
  const roundedAmount =
    typeof amount === "number" && Number.isFinite(amount) && amount > 0
      ? Math.round(amount)
      : 0;

  async function handleClick() {
    if (roundedAmount > 0 && typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(String(roundedAmount));
        setCopiedNotice(true);
      } catch {
        // Ignore clipboard errors (e.g. non-secure context)
      }
    }
    window.open(safeUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      title={
        roundedAmount > 0
          ? `클릭 시 ${formatKRW(roundedAmount)}이 복사되고 카카오페이 송금 화면이 열립니다.`
          : "카카오페이 송금 화면 열기"
      }
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-amber-300/80 bg-[#FEE500] font-bold text-slate-900 transition hover:bg-[#f5dc00]",
        compact ? "px-2 py-1 text-[10px]" : "px-2.5 py-1.5 text-[11px]",
        className
      )}
    >
      {copiedNotice ? (
        <>
          <Check className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} />
          {roundedAmount > 0 ? `${formatKRW(roundedAmount)} 복사됨` : "열림"}
        </>
      ) : (
        <>
          <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-slate-900 text-[9px] font-black text-[#FEE500]">
            P
          </span>
          {label}
          <ExternalLink className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} />
        </>
      )}
    </button>
  );
}
