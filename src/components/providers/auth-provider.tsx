"use client";

import type { User } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

interface AuthContextValue {
  user: User | null;
  displayName: string | null;
  avatarUrl: string | null;
  loading: boolean;
  isLiveAuth: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function resolveUserMeta(user: User | null): {
  displayName: string | null;
  avatarUrl: string | null;
} {
  if (!user) return { displayName: null, avatarUrl: null };
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName =
    (typeof meta.nickname === "string" && meta.nickname.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (user.email ? user.email.split("@")[0] : "") ||
    "카카오 회원";

  const avatarUrl =
    (typeof meta.avatar_url === "string" && meta.avatar_url) ||
    (typeof meta.picture === "string" && meta.picture) ||
    null;

  return { displayName: rawName, avatarUrl };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const isLiveAuth = isSupabaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(isLiveAuth);

  useEffect(() => {
    if (!isLiveAuth) {
      setLoading(false);
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    void supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user ?? null);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session?.user) {
        setUser(session.user);
      } else {
        setUser(null);
      }
      void supabase.auth.getUser().then(({ data }) => {
        if (!active) return;
        setUser(data.user ?? null);
      });
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [isLiveAuth]);

  const signOut = useCallback(async () => {
    const supabase = createBrowserSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
  }, []);

  const { displayName, avatarUrl } = useMemo(() => resolveUserMeta(user), [user]);

  const value = useMemo(
    () => ({
      user,
      displayName,
      avatarUrl,
      loading,
      isLiveAuth,
      signOut,
    }),
    [user, displayName, avatarUrl, loading, isLiveAuth, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
