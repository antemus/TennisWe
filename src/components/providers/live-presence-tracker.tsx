"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import {
  LIVE_PRESENCE_CHANNEL,
  isLivePresenceEnabled,
  normalizePresencePath,
  type LivePresencePayload,
} from "@/lib/admin-monitoring";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const VISITOR_STORAGE_KEY = "tenniswe:anon-visitor-v1";
const TAB_STORAGE_KEY = "tenniswe:presence-tab-v1";

function createRandomKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function getOrCreateStorageKey(storage: Storage, key: string): string {
  try {
    const existing = storage.getItem(key);
    if (existing) return existing;
    const created = createRandomKey();
    storage.setItem(key, created);
    return created;
  } catch {
    return createRandomKey();
  }
}

function detectDeviceType(): "mobile" | "desktop" {
  if (typeof window === "undefined") return "desktop";
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/Mobi|Android|iPhone|iPad|iPod/i.test(ua)) return "mobile";
  return window.innerWidth < 768 ? "mobile" : "desktop";
}

function isBotUserAgent(): boolean {
  if (typeof navigator === "undefined") return false;
  return /bot|crawler|spider|headless|lighthouse/i.test(navigator.userAgent);
}

/**
 * Tracks online presence in memory via Supabase Realtime Presence (zero DB writes).
 * Skips /admin routes, crawlers, and hidden tabs.
 */
export function LivePresenceTracker() {
  const pathname = usePathname() || "/";
  const { user } = useAuth();
  const isAuthenticated = Boolean(user);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const subscribedRef = useRef(false);
  const visitorKeyRef = useRef<string>("");
  const tabKeyRef = useRef<string>("");
  const connectedAtRef = useRef<string>("");
  const latestStateRef = useRef({ pathname, isAuthenticated });

  latestStateRef.current = { pathname, isAuthenticated };

  const shouldTrack =
    isSupabaseConfigured() &&
    isLivePresenceEnabled() &&
    !pathname.startsWith("/admin");

  useEffect(() => {
    if (!shouldTrack || typeof window === "undefined" || isBotUserAgent()) {
      return;
    }

    if (!visitorKeyRef.current) {
      visitorKeyRef.current = getOrCreateStorageKey(
        window.localStorage,
        VISITOR_STORAGE_KEY
      );
    }
    if (!tabKeyRef.current) {
      tabKeyRef.current = getOrCreateStorageKey(
        window.sessionStorage,
        TAB_STORAGE_KEY
      );
    }
    if (!connectedAtRef.current) {
      connectedAtRef.current = new Date().toISOString();
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    let cancelled = false;
    let delayTimer: number | null = null;

    const buildPayload = (): LivePresencePayload => ({
      visitorKey: visitorKeyRef.current,
      isAuthenticated: latestStateRef.current.isAuthenticated,
      path: normalizePresencePath(latestStateRef.current.pathname),
      device: detectDeviceType(),
      connectedAt: connectedAtRef.current,
    });

    const detach = () => {
      subscribedRef.current = false;
      const ch = channelRef.current;
      channelRef.current = null;
      if (ch) {
        try {
          void supabase.removeChannel(ch);
        } catch {
          // Ignore cleanup errors
        }
      }
    };

    const attach = () => {
      if (cancelled || channelRef.current || document.visibilityState !== "visible") {
        return;
      }
      try {
        const ch = supabase.channel(LIVE_PRESENCE_CHANNEL, {
          config: {
            presence: { key: tabKeyRef.current },
          },
        });
        channelRef.current = ch;

        ch.subscribe((status) => {
          if (cancelled || channelRef.current !== ch) return;
          if (status === "SUBSCRIBED") {
            subscribedRef.current = true;
            void ch.track(buildPayload()).catch(() => {
              // Ignore presence track failures silently
            });
          } else if (status === "CHANNEL_ERROR" || status === "CLOSED") {
            subscribedRef.current = false;
          }
        });
      } catch {
        // Never disrupt user experience if Realtime is unavailable
      }
    };

    // Defer initial WebSocket connection so LCP / initial render is unaffected
    delayTimer = window.setTimeout(() => {
      if (document.visibilityState === "visible") {
        attach();
      }
    }, 1000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        attach();
      } else {
        detach();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      if (delayTimer != null) {
        window.clearTimeout(delayTimer);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      detach();
    };
  }, [shouldTrack]);

  // Update tracked route/auth status when navigating while already subscribed
  useEffect(() => {
    if (!shouldTrack || !subscribedRef.current || !channelRef.current) return;
    if (!visitorKeyRef.current || !connectedAtRef.current) return;

    const payload: LivePresencePayload = {
      visitorKey: visitorKeyRef.current,
      isAuthenticated,
      path: normalizePresencePath(pathname),
      device: detectDeviceType(),
      connectedAt: connectedAtRef.current,
    };

    try {
      void channelRef.current.track(payload).catch(() => {
        // Ignore transient track failures
      });
    } catch {
      // Ignore
    }
  }, [isAuthenticated, pathname, shouldTrack]);

  return null;
}
