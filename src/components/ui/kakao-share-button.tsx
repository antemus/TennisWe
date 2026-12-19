"use client";

import { Check, MessageCircle } from "lucide-react";
import { useState } from "react";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

interface KakaoShareSdk {
  isInitialized: () => boolean;
  init: (key: string) => void;
  Share: {
    sendDefault: (options: {
      objectType: "feed";
      content: {
        title: string;
        description: string;
        imageUrl: string;
        imageWidth?: number;
        imageHeight?: number;
        link: { mobileWebUrl: string; webUrl: string };
      };
      buttons: {
        title: string;
        link: { mobileWebUrl: string; webUrl: string };
      }[];
    }) => void;
  };
}

declare global {
  interface Window {
    Kakao?: KakaoShareSdk;
  }
}

let kakaoSdkLoadPromise: Promise<KakaoShareSdk | null> | null = null;

function loadKakaoSdk(): Promise<KakaoShareSdk | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.Kakao) return Promise.resolve(window.Kakao);
  if (kakaoSdkLoadPromise) return kakaoSdkLoadPromise;

  kakaoSdkLoadPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-kakao-sdk="true"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(window.Kakao ?? null));
      existing.addEventListener("error", () => resolve(null));
      return;
    }

    const script = document.createElement("script");
    script.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js";
    script.async = true;
    script.dataset.kakaoSdk = "true";
    script.onload = () => resolve(window.Kakao ?? null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });

  return kakaoSdkLoadPromise;
}

async function copyFallback(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
  }
}

export interface KakaoShareButtonProps {
  title: string;
  description: string;
  text: string;
  url?: string;
  imageUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  buttonTitle?: string;
  label?: string;
  variant?: "kakao" | "primary" | "secondary" | "ghost";
  size?: "sm" | "md";
  className?: string;
}

export function KakaoShareButton({
  title,
  description,
  text,
  url,
  imageUrl,
  imageWidth = 1200,
  imageHeight = 630,
  buttonTitle = "자세히 보기",
  label = "카톡 공유",
  variant = "kakao",
  size = "sm",
  className,
}: KakaoShareButtonProps) {
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  async function handleShare() {
    if (sharing) return;
    setSharing(true);

    const origin =
      typeof window !== "undefined" ? window.location.origin : siteConfig.siteUrl;
    const resolvedUrl = url
      ? url.startsWith("http")
        ? url
        : `${origin}${url}`
      : typeof window !== "undefined"
        ? window.location.href
        : siteConfig.siteUrl;
    const resolvedImage = imageUrl
      ? imageUrl.startsWith("http")
        ? imageUrl
        : `${origin}${imageUrl}`
      : `${origin}/opengraph-image`;
    const resolvedText = text.replaceAll(siteConfig.siteUrl, origin);

    const flash = (msg: string) => {
      setStatusLabel(msg);
      window.setTimeout(() => setStatusLabel(null), 2000);
    };

    try {
      const kakaoKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY?.trim();
      if (kakaoKey) {
        const sdk = await loadKakaoSdk();
        if (sdk) {
          if (!sdk.isInitialized()) {
            sdk.init(kakaoKey);
          }
          sdk.Share.sendDefault({
            objectType: "feed",
            content: {
              title,
              description,
              imageUrl: resolvedImage,
              imageWidth,
              imageHeight,
              link: { mobileWebUrl: resolvedUrl, webUrl: resolvedUrl },
            },
            buttons: [
              {
                title: buttonTitle,
                link: { mobileWebUrl: resolvedUrl, webUrl: resolvedUrl },
              },
            ],
          });
          flash("카톡 공유 열림");
          return;
        }
      }

      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          await navigator.share({
            title,
            text: resolvedText,
            url: resolvedUrl,
          });
          flash("공유 완료");
          return;
        } catch (err) {
          if (err instanceof Error && err.name === "AbortError") {
            return;
          }
        }
      }

      await copyFallback(resolvedText);
      flash("복사됨! 카톡에 붙여넣기");
    } finally {
      setSharing(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      disabled={sharing}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl font-bold whitespace-nowrap transition active:scale-[0.98] disabled:opacity-60",
        size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm",
        variant === "kakao" &&
          "bg-[#FEE500] text-[#191919] shadow-xs hover:bg-[#F5DC00]",
        variant === "primary" &&
          "bg-teal-700 text-white shadow-xs hover:bg-teal-800",
        variant === "secondary" &&
          "border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100",
        variant === "ghost" &&
          "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
        statusLabel && "border-emerald-300 bg-emerald-50 text-emerald-800",
        className
      )}
    >
      {statusLabel ? (
        <Check className="h-3.5 w-3.5" />
      ) : (
        <MessageCircle className="h-3.5 w-3.5" />
      )}
      <span>{statusLabel ?? label}</span>
    </button>
  );
}
