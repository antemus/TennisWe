export const KAKAOPAY_LINK_REGEX =
  /^https:\/\/qr\.kakaopay\.com\/[A-Za-z0-9_-]{4,64}$/;

export interface KakaoPayValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function validateKakaoPayLink(
  raw: string | null | undefined
): KakaoPayValidationResult {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { valid: true, normalized: "" };
  }
  if (!KAKAOPAY_LINK_REGEX.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: "카카오페이 송금 링크는 https://qr.kakaopay.com/... 형식이어야 합니다.",
    };
  }
  return { valid: true, normalized: trimmed };
}

export function isValidKakaoPayLink(raw: string | null | undefined): boolean {
  const trimmed = (raw ?? "").trim();
  return Boolean(trimmed) && KAKAOPAY_LINK_REGEX.test(trimmed);
}

export function normalizeKakaoPayLink(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  return KAKAOPAY_LINK_REGEX.test(trimmed) ? trimmed : "";
}

export function resolveEffectiveKakaoPayLink(
  ...candidates: Array<string | null | undefined>
): string {
  for (const candidate of candidates) {
    const normalized = normalizeKakaoPayLink(candidate);
    if (normalized) return normalized;
  }
  return "";
}
