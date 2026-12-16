"use client";

import { useEffect, useState, type InputHTMLAttributes } from "react";

/**
 * Strips non-numeric characters and leading zeros (preserving "0" and "0.x").
 */
export function normalizeNumericString(
  raw: string,
  allowDecimal = false
): string {
  if (!raw) return "";
  if (allowDecimal) {
    let cleaned = raw.replace(/[^0-9.]/g, "");
    const firstDot = cleaned.indexOf(".");
    if (firstDot !== -1) {
      cleaned =
        cleaned.slice(0, firstDot + 1) +
        cleaned.slice(firstDot + 1).replace(/\./g, "");
    }
    if (cleaned.startsWith(".")) {
      cleaned = `0${cleaned}`;
    }
    return cleaned.replace(/^0+(?=\d)/, "");
  }
  const digits = raw.replace(/\D/g, "");
  return digits.replace(/^0+(?=\d)/, "");
}

interface NumericInputProps
  extends Omit<
    InputHTMLAttributes<HTMLInputElement>,
    "type" | "value" | "onChange" | "min" | "max"
  > {
  value: number;
  onValueChange: (next: number) => void;
  allowDecimal?: boolean;
  emptyWhenZero?: boolean;
  min?: number;
  max?: number;
}

export function NumericInput({
  value,
  onValueChange,
  allowDecimal = false,
  emptyWhenZero = !allowDecimal,
  min,
  max,
  placeholder,
  onFocus,
  onBlur,
  ...rest
}: NumericInputProps) {
  const formatProp = (v: number) => {
    if (!Number.isFinite(v)) return "";
    if (v === 0 && emptyWhenZero) return "";
    return String(v);
  };

  const [text, setText] = useState<string>(() => formatProp(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (focused) {
      const parsedLocal = text === "" || text === "." ? 0 : Number(text);
      if (parsedLocal === value) return;
    }
    setText(formatProp(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, emptyWhenZero]);

  return (
    <input
      {...rest}
      type="text"
      inputMode={allowDecimal ? "decimal" : "numeric"}
      placeholder={placeholder ?? (emptyWhenZero ? "0" : undefined)}
      value={text}
      onFocus={(e) => {
        setFocused(true);
        if (!allowDecimal && (text === "0" || value === 0)) {
          setText("");
        }
        onFocus?.(e);
      }}
      onChange={(e) => {
        const cleaned = normalizeNumericString(e.target.value, allowDecimal);
        setText(cleaned);
        if (cleaned === "" || cleaned === ".") {
          onValueChange(0);
          return;
        }
        const parsed = Number(cleaned);
        if (Number.isFinite(parsed)) {
          onValueChange(parsed);
        }
      }}
      onBlur={(e) => {
        setFocused(false);
        let next = text === "" || text === "." ? 0 : Number(text);
        if (!Number.isFinite(next)) next = 0;
        if (min != null && (text !== "" || !emptyWhenZero || min > 0) && next < min) {
          next = min;
        }
        if (max != null && next > max) {
          next = max;
        }
        if (next !== value) {
          onValueChange(next);
        }
        setText(formatProp(next));
        onBlur?.(e);
      }}
    />
  );
}

interface NumericStringInputProps
  extends Omit<
    InputHTMLAttributes<HTMLInputElement>,
    "type" | "value" | "onChange"
  > {
  value: string;
  onValueChange: (next: string) => void;
  allowDecimal?: boolean;
}

export function NumericStringInput({
  value,
  onValueChange,
  allowDecimal = false,
  ...rest
}: NumericStringInputProps) {
  return (
    <input
      {...rest}
      type="text"
      inputMode={allowDecimal ? "decimal" : "numeric"}
      value={value}
      onChange={(e) => {
        onValueChange(normalizeNumericString(e.target.value, allowDecimal));
      }}
    />
  );
}
