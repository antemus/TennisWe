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
  profileRegion: string;
  profileRegionLoaded: boolean;
  updateProfileRegion: (region: string) => Promise<{ syncedToDb: boolean }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getRegionStorageKey(userId: string): string {
  return `tenniswe:profile-region:${userId}`;
}

function readCachedRegion(userId: string): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(getRegionStorageKey(userId)) ?? "";
  } catch {
    return "";
  }
}

function writeCachedRegion(userId: string, region: string) {
  if (typeof window === "undefined") return;
  try {
    if (region) {
      window.localStorage.setItem(getRegionStorageKey(userId), region);
    } else {
      window.localStorage.removeItem(getRegionStorageKey(userId));
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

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
  const [profileRegion, setProfileRegion] = useState<string>("");
  const [profileRegionLoaded, setProfileRegionLoaded] = useState<boolean>(!isLiveAuth);

  useEffect(() => {
    if (!isLiveAuth) {
      setLoading(false);
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setLoading(false);
      setProfileRegionLoaded(true);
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

  useEffect(() => {
    if (loading) return;
    if (!isLiveAuth || !user) {
      setProfileRegion("");
      setProfileRegionLoaded(true);
      return;
    }

    const cached = readCachedRegion(user.id).trim();
    if (cached) {
      setProfileRegion(cached);
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setProfileRegionLoaded(true);
      return;
    }

    let active = true;
    setProfileRegionLoaded(false);

    void (async () => {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("region")
          .eq("id", user.id)
          .maybeSingle();

        if (!active) return;
        if (!error && data && typeof (data as { region?: unknown }).region === "string") {
          const dbRegion = ((data as { region: string }).region ?? "").trim();
          if (dbRegion) {
            setProfileRegion(dbRegion);
            writeCachedRegion(user.id, dbRegion);
          } else if (!cached) {
            setProfileRegion("");
          }
        }
      } catch {
        // Keep cached region if profiles.region column migration is not applied yet
      } finally {
        if (active) {
          setProfileRegionLoaded(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [isLiveAuth, loading, user]);

  const updateProfileRegion = useCallback(
    async (region: string): Promise<{ syncedToDb: boolean }> => {
      const trimmed = region.trim();
      setProfileRegion(trimmed);
      if (!user) {
        return { syncedToDb: false };
      }

      writeCachedRegion(user.id, trimmed);
      if (!isLiveAuth) {
        return { syncedToDb: false };
      }

      const supabase = createBrowserSupabaseClient();
      if (!supabase) {
        return { syncedToDb: false };
      }

      try {
        const { data: updatedRows, error: updateErr } = await supabase
          .from("profiles")
          .update({
            region: trimmed,
            updated_at: new Date().toISOString(),
          })
          .eq("id", user.id)
          .select("id");

        if (updateErr) {
          return { syncedToDb: false };
        }

        if (!updatedRows || updatedRows.length === 0) {
          const { error: insertErr } = await supabase.from("profiles").insert({
            id: user.id,
            nickname: displayName || "테니스 플레이어",
            region: trimmed,
          });
          if (insertErr) {
            return { syncedToDb: false };
          }
        }
        return { syncedToDb: true };
      } catch {
        return { syncedToDb: false };
      }
    },
    [displayName, isLiveAuth, user]
  );

  const value = useMemo(
    () => ({
      user,
      displayName,
      avatarUrl,
      loading,
      isLiveAuth,
      profileRegion,
      profileRegionLoaded,
      updateProfileRegion,
      signOut,
    }),
    [
      user,
      displayName,
      avatarUrl,
      loading,
      isLiveAuth,
      profileRegion,
      profileRegionLoaded,
      updateProfileRegion,
      signOut,
    ]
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
