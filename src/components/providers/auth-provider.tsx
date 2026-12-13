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
import { isMissingSchemaError } from "@/lib/supabase/client-helper";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Gender, Hand, UserProfile } from "@/types/domain";

interface AuthContextValue {
  user: User | null;
  displayName: string | null;
  avatarUrl: string | null;
  loading: boolean;
  isLiveAuth: boolean;
  userProfile: UserProfile;
  profileLoaded: boolean;
  profileRevision: number;
  profileModalOpen: boolean;
  openProfileModal: () => void;
  closeProfileModal: () => void;
  updateUserProfile: (patch: Partial<UserProfile>) => Promise<{ syncedToDb: boolean }>;
  profileRegion: string;
  profileRegionLoaded: boolean;
  updateProfileRegion: (region: string) => Promise<{ syncedToDb: boolean }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const EMPTY_PROFILE: UserProfile = {
  nickname: "",
  gender: "M",
  ntrp: null,
  careerMonths: null,
  hand: "R",
  region: "",
  phoneLast4: "",
  ntrpOnboarded: false,
};

function getProfileStorageKey(userId: string): string {
  return `tenniswe:profile:${userId}`;
}

function getLegacyRegionStorageKey(userId: string): string {
  return `tenniswe:profile-region:${userId}`;
}

function readCachedProfile(userId: string, fallbackNickname: string): UserProfile {
  const base: UserProfile = {
    ...EMPTY_PROFILE,
    nickname: fallbackNickname,
  };
  if (typeof window === "undefined") return base;
  try {
    const raw = window.localStorage.getItem(getProfileStorageKey(userId));
    const legacyRegion = window.localStorage.getItem(getLegacyRegionStorageKey(userId)) ?? "";
    if (!raw) {
      return { ...base, region: legacyRegion };
    }
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      nickname: typeof parsed.nickname === "string" && parsed.nickname.trim()
        ? parsed.nickname
        : fallbackNickname,
      gender: parsed.gender === "F" || parsed.gender === "O" ? parsed.gender : "M",
      ntrp: typeof parsed.ntrp === "number" && Number.isFinite(parsed.ntrp) ? parsed.ntrp : null,
      careerMonths:
        typeof parsed.careerMonths === "number" && Number.isFinite(parsed.careerMonths)
          ? parsed.careerMonths
          : null,
      hand: parsed.hand === "L" ? "L" : "R",
      region:
        typeof parsed.region === "string"
          ? parsed.region
          : legacyRegion,
      phoneLast4: typeof parsed.phoneLast4 === "string" ? parsed.phoneLast4 : "",
      ntrpOnboarded: Boolean(parsed.ntrpOnboarded),
    };
  } catch {
    return base;
  }
}

function writeCachedProfile(userId: string, profile: UserProfile) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getProfileStorageKey(userId), JSON.stringify(profile));
    if (profile.region) {
      window.localStorage.setItem(getLegacyRegionStorageKey(userId), profile.region);
    } else {
      window.localStorage.removeItem(getLegacyRegionStorageKey(userId));
    }
  } catch {
    // Ignore storage quota or private mode errors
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
  const [userProfile, setUserProfile] = useState<UserProfile>(EMPTY_PROFILE);
  const [profileLoaded, setProfileLoaded] = useState<boolean>(!isLiveAuth);
  const [profileRevision, setProfileRevision] = useState<number>(0);
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);

  const openProfileModal = useCallback(() => {
    setProfileModalOpen(true);
  }, []);

  const closeProfileModal = useCallback(() => {
    setProfileModalOpen(false);
  }, []);

  useEffect(() => {
    if (!isLiveAuth) {
      setLoading(false);
      setProfileLoaded(true);
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setLoading(false);
      setProfileLoaded(true);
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
    setUserProfile(EMPTY_PROFILE);
  }, []);

  const { displayName, avatarUrl } = useMemo(() => resolveUserMeta(user), [user]);

  useEffect(() => {
    if (loading) return;
    if (!isLiveAuth || !user) {
      setUserProfile(EMPTY_PROFILE);
      setProfileLoaded(true);
      return;
    }

    const fallbackNick = displayName || "테니스 플레이어";
    const cached = readCachedProfile(user.id, fallbackNick);
    setUserProfile(cached);

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setProfileLoaded(true);
      return;
    }

    let active = true;
    setProfileLoaded(false);

    void (async () => {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", user.id)
          .maybeSingle();

        if (!active) return;
        if (!error && data) {
          const row = data as {
            nickname?: string | null;
            gender?: Gender | null;
            ntrp?: number | string | null;
            career_months?: number | null;
            hand?: Hand | null;
            region?: string | null;
            phone_last4?: string | null;
            ntrp_onboarded?: boolean | null;
          };
          const dbNtrp =
            row.ntrp != null && Number.isFinite(Number(row.ntrp))
              ? Number(row.ntrp)
              : null;
          const merged: UserProfile = {
            nickname: row.nickname?.trim() || cached.nickname || fallbackNick,
            gender:
              row.gender === "M" || row.gender === "F" || row.gender === "O"
                ? row.gender
                : cached.gender,
            ntrp: dbNtrp ?? cached.ntrp,
            careerMonths:
              typeof row.career_months === "number"
                ? row.career_months
                : cached.careerMonths,
            hand: row.hand === "L" || row.hand === "R" ? row.hand : cached.hand,
            region:
              typeof row.region === "string" && row.region.trim()
                ? row.region.trim()
                : cached.region,
            phoneLast4:
              typeof row.phone_last4 === "string" && row.phone_last4.trim()
                ? row.phone_last4.trim()
                : cached.phoneLast4,
            ntrpOnboarded:
              Boolean(row.ntrp_onboarded) ||
              cached.ntrpOnboarded ||
              dbNtrp != null,
          };
          setUserProfile(merged);
          writeCachedProfile(user.id, merged);
        }
      } catch {
        // Keep cached profile if schema migration is pending
      } finally {
        if (active) {
          setProfileLoaded(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [displayName, isLiveAuth, loading, user]);

  const updateUserProfile = useCallback(
    async (patch: Partial<UserProfile>): Promise<{ syncedToDb: boolean }> => {
      const next: UserProfile = {
        ...userProfile,
        ...patch,
        nickname:
          (patch.nickname !== undefined ? patch.nickname : userProfile.nickname).trim() ||
          displayName ||
          "테니스 플레이어",
        region: (patch.region !== undefined ? patch.region : userProfile.region).trim(),
        phoneLast4: (
          patch.phoneLast4 !== undefined ? patch.phoneLast4 : userProfile.phoneLast4
        ).trim(),
      };
      setUserProfile(next);

      if (!user) {
        return { syncedToDb: false };
      }

      writeCachedProfile(user.id, next);
      if (!isLiveAuth) {
        return { syncedToDb: false };
      }

      const supabase = createBrowserSupabaseClient();
      if (!supabase) {
        return { syncedToDb: false };
      }

      const coreFields = {
        nickname: next.nickname,
        gender: next.gender,
        ntrp: next.ntrp,
        career_months: next.careerMonths,
        hand: next.hand,
        updated_at: new Date().toISOString(),
      };
      const extendedFields = {
        ...coreFields,
        region: next.region,
        phone_last4: next.phoneLast4,
        ntrp_onboarded: next.ntrpOnboarded,
      };

      try {
        let { data: updatedRows, error: updateErr } = await supabase
          .from("profiles")
          .update(extendedFields)
          .eq("id", user.id)
          .select("id");

        let partialFallback = false;
        if (
          updateErr &&
          (updateErr.message.includes("region") ||
            updateErr.message.includes("phone_last4") ||
            updateErr.message.includes("ntrp_onboarded"))
        ) {
          partialFallback = true;
          const retry = await supabase
            .from("profiles")
            .update(coreFields)
            .eq("id", user.id)
            .select("id");
          updatedRows = retry.data;
          updateErr = retry.error;
        }

        if (updateErr) {
          return { syncedToDb: false };
        }

        if (!updatedRows || updatedRows.length === 0) {
          const insertPayload = partialFallback
            ? { id: user.id, ...coreFields }
            : { id: user.id, ...extendedFields };
          const { error: insertErr } = await supabase
            .from("profiles")
            .insert(insertPayload);
          if (insertErr) {
            setProfileRevision((prev) => prev + 1);
            return { syncedToDb: false };
          }
        }

        const hasTennisFields =
          patch.gender !== undefined ||
          patch.ntrp !== undefined ||
          patch.careerMonths !== undefined ||
          patch.hand !== undefined;
        if (hasTennisFields) {
          const { error: syncErr } = await supabase.rpc(
            "sync_my_tennis_profile_across_clubs",
            {
              p_gender: next.gender,
              p_ntrp: next.ntrp,
              p_career_months: next.careerMonths,
              p_hand: next.hand,
            }
          );
          if (
            syncErr &&
            !isMissingSchemaError(syncErr, "sync_my_tennis_profile_across_clubs")
          ) {
            // Non-critical cross-club sync fallback
          }
        }

        setProfileRevision((prev) => prev + 1);
        return { syncedToDb: !partialFallback };
      } catch {
        setProfileRevision((prev) => prev + 1);
        return { syncedToDb: false };
      }
    },
    [displayName, isLiveAuth, user, userProfile]
  );

  const updateProfileRegion = useCallback(
    (region: string) => updateUserProfile({ region }),
    [updateUserProfile]
  );

  const value = useMemo(
    () => ({
      user,
      displayName,
      avatarUrl,
      loading,
      isLiveAuth,
      userProfile,
      profileLoaded,
      profileRevision,
      profileModalOpen,
      openProfileModal,
      closeProfileModal,
      updateUserProfile,
      profileRegion: userProfile.region,
      profileRegionLoaded: profileLoaded,
      updateProfileRegion,
      signOut,
    }),
    [
      user,
      displayName,
      avatarUrl,
      loading,
      isLiveAuth,
      userProfile,
      profileLoaded,
      profileRevision,
      profileModalOpen,
      openProfileModal,
      closeProfileModal,
      updateUserProfile,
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
