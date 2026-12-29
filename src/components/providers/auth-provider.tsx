"use client";

import type { User } from "@supabase/supabase-js";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  LAST_SEEN_TOUCH_INTERVAL_MS,
  readLastSeenTouchMs,
  shouldTouchLastSeen,
  writeLastSeenTouchMs,
} from "@/lib/last-seen";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isMissingSchemaError } from "@/lib/supabase/client-helper";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  careerStartYmToMonths,
  isValidCareerStartYm,
  resolveEffectiveCareerMonths,
} from "@/lib/utils";
import type { Gender, Hand, UserProfile } from "@/types/domain";

interface AuthContextValue {
  user: User | null;
  displayName: string | null;
  avatarUrl: string | null;
  loading: boolean;
  isLiveAuth: boolean;
  isPlatformAdmin: boolean;
  hasCourtAccess: boolean;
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
  careerStartYm: null,
  hand: "R",
  region: "",
  phoneLast4: "",
  bankInfo: "",
  kakaopayLink: "",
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
    const cachedStartYm = isValidCareerStartYm(parsed.careerStartYm)
      ? parsed.careerStartYm ?? null
      : null;
    const rawMonths =
      typeof parsed.careerMonths === "number" && Number.isFinite(parsed.careerMonths)
        ? parsed.careerMonths
        : null;
    return {
      nickname: typeof parsed.nickname === "string" && parsed.nickname.trim()
        ? parsed.nickname
        : fallbackNickname,
      gender: parsed.gender === "F" || parsed.gender === "O" ? parsed.gender : "M",
      ntrp: typeof parsed.ntrp === "number" && Number.isFinite(parsed.ntrp) ? parsed.ntrp : null,
      careerMonths: cachedStartYm
        ? careerStartYmToMonths(cachedStartYm)
        : rawMonths,
      careerStartYm: cachedStartYm,
      hand: parsed.hand === "L" ? "L" : "R",
      region:
        typeof parsed.region === "string"
          ? parsed.region
          : legacyRegion,
      phoneLast4: typeof parsed.phoneLast4 === "string" ? parsed.phoneLast4 : "",
      bankInfo: typeof parsed.bankInfo === "string" ? parsed.bankInfo : "",
      kakaopayLink:
        typeof parsed.kakaopayLink === "string" ? parsed.kakaopayLink : "",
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

function isSameAuthUser(prev: User | null, next: User | null): boolean {
  if (prev === next) return true;
  if (!prev || !next) return false;
  return prev.id === next.id && prev.updated_at === next.updated_at;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isLiveAuth = isSupabaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(isLiveAuth);
  const [authVerified, setAuthVerified] = useState<boolean>(!isLiveAuth);
  const touchInFlightRef = useRef<boolean>(false);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState<boolean>(false);
  const [hasCourtAccess, setHasCourtAccess] = useState<boolean>(false);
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
      setAuthVerified(true);
      setProfileLoaded(true);
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setLoading(false);
      setAuthVerified(true);
      setProfileLoaded(true);
      return;
    }

    let active = true;

    void (async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!active) return;
        if (session?.user) {
          setUser((prev) => (isSameAuthUser(prev, session.user) ? prev : session.user));
          setLoading(false);
        }
      } catch {
        // Fall through to getUser() verification
      }

      try {
        const { data } = await supabase.auth.getUser();
        if (!active) return;
        const nextUser = data.user ?? null;
        setUser((prev) => (isSameAuthUser(prev, nextUser) ? prev : nextUser));
      } finally {
        if (active) {
          setAuthVerified(true);
          setLoading(false);
        }
      }
    })();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || event === "INITIAL_SESSION") return;
      const nextUser = session?.user ?? null;
      setUser((prev) => (isSameAuthUser(prev, nextUser) ? prev : nextUser));
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        setAuthVerified(true);
      } else if (event === "SIGNED_OUT") {
        setAuthVerified(false);
      }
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
    setAuthVerified(false);
    setIsPlatformAdmin(false);
    setHasCourtAccess(false);
    setUserProfile(EMPTY_PROFILE);
  }, []);

  const userId = user?.id ?? null;

  useEffect(() => {
    if (loading) return;
    if (!isLiveAuth || !userId) {
      setIsPlatformAdmin(false);
      setHasCourtAccess(false);
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setIsPlatformAdmin(false);
      setHasCourtAccess(false);
      return;
    }

    let active = true;
    void (async () => {
      try {
        const [adminRes, courtRes] = await Promise.all([
          supabase.rpc("is_platform_admin"),
          supabase.rpc("has_court_availability_access"),
        ]);
        if (!active) return;
        setIsPlatformAdmin(!adminRes.error && adminRes.data === true);
        setHasCourtAccess(!courtRes.error && courtRes.data === true);
      } catch {
        if (active) {
          setIsPlatformAdmin(false);
          setHasCourtAccess(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [isLiveAuth, loading, userId]);

  useEffect(() => {
    if (
      loading ||
      !authVerified ||
      !isLiveAuth ||
      !userId ||
      typeof window === "undefined"
    ) {
      return;
    }
    if (navigator.webdriver) {
      return;
    }
    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    const touchIfNeeded = async () => {
      if (document.visibilityState !== "visible") return;
      if (touchInFlightRef.current) return;
      const lastMs = readLastSeenTouchMs(window.localStorage, userId);
      if (!shouldTouchLastSeen(lastMs)) {
        return;
      }
      touchInFlightRef.current = true;
      try {
        const { error } = await supabase.rpc("touch_my_last_seen");
        if (!error) {
          writeLastSeenTouchMs(window.localStorage, userId);
        }
      } catch {
        // Keep localStorage unset on failure so subsequent visits retry
      } finally {
        touchInFlightRef.current = false;
      }
    };

    const handleVisibilityOrFocus = () => {
      void touchIfNeeded();
    };

    void touchIfNeeded();
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    const intervalId = window.setInterval(
      handleVisibilityOrFocus,
      LAST_SEEN_TOUCH_INTERVAL_MS
    );

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
  }, [authVerified, isLiveAuth, loading, pathname, userId]);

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
            career_start_ym?: string | null;
            hand?: Hand | null;
            region?: string | null;
            phone_last4?: string | null;
            bank_info?: string | null;
            kakaopay_link?: string | null;
            ntrp_onboarded?: boolean | null;
          };
          const dbNtrp =
            row.ntrp != null && Number.isFinite(Number(row.ntrp))
              ? Number(row.ntrp)
              : null;
          const resolvedStartYm = isValidCareerStartYm(row.career_start_ym)
            ? row.career_start_ym ?? null
            : cached.careerStartYm ?? null;
          const resolvedMonths = resolvedStartYm
            ? careerStartYmToMonths(resolvedStartYm)
            : typeof row.career_months === "number"
              ? row.career_months
              : cached.careerMonths;
          const merged: UserProfile = {
            nickname: row.nickname?.trim() || cached.nickname || fallbackNick,
            gender:
              row.gender === "M" || row.gender === "F" || row.gender === "O"
                ? row.gender
                : cached.gender,
            ntrp: dbNtrp ?? cached.ntrp,
            careerMonths: resolvedMonths,
            careerStartYm: resolvedStartYm,
            hand: row.hand === "L" || row.hand === "R" ? row.hand : cached.hand,
            region:
              typeof row.region === "string" && row.region.trim()
                ? row.region.trim()
                : cached.region,
            phoneLast4:
              typeof row.phone_last4 === "string" && row.phone_last4.trim()
                ? row.phone_last4.trim()
                : cached.phoneLast4,
            bankInfo:
              typeof row.bank_info === "string" && row.bank_info.trim()
                ? row.bank_info.trim()
                : cached.bankInfo ?? "",
            kakaopayLink:
              typeof row.kakaopay_link === "string" && row.kakaopay_link.trim()
                ? row.kakaopay_link.trim()
                : cached.kakaopayLink ?? "",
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
      const nextStartYm =
        patch.careerStartYm !== undefined
          ? isValidCareerStartYm(patch.careerStartYm)
            ? patch.careerStartYm?.trim() ?? null
            : null
          : userProfile.careerStartYm ?? null;
      const nextCareerMonths = nextStartYm
        ? careerStartYmToMonths(nextStartYm)
        : patch.careerMonths !== undefined
          ? patch.careerMonths
          : userProfile.careerMonths;

      const next: UserProfile = {
        ...userProfile,
        ...patch,
        nickname:
          (patch.nickname !== undefined ? patch.nickname : userProfile.nickname).trim() ||
          displayName ||
          "테니스 플레이어",
        careerStartYm: nextStartYm,
        careerMonths: nextCareerMonths,
        region: (patch.region !== undefined ? patch.region : userProfile.region).trim(),
        phoneLast4: (
          patch.phoneLast4 !== undefined ? patch.phoneLast4 : userProfile.phoneLast4
        ).trim(),
        bankInfo: (
          patch.bankInfo !== undefined ? patch.bankInfo : userProfile.bankInfo ?? ""
        ).trim(),
        kakaopayLink: (
          patch.kakaopayLink !== undefined
            ? patch.kakaopayLink
            : userProfile.kakaopayLink ?? ""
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
        career_months:
          next.careerMonths ??
          resolveEffectiveCareerMonths(next.careerMonths, next.careerStartYm),
        hand: next.hand,
        updated_at: new Date().toISOString(),
      };
      const extendedFields = {
        ...coreFields,
        region: next.region,
        phone_last4: next.phoneLast4,
        ntrp_onboarded: next.ntrpOnboarded,
        career_start_ym: next.careerStartYm,
        bank_info: next.bankInfo ?? "",
      };
      const extendedWithPay = {
        ...extendedFields,
        kakaopay_link: next.kakaopayLink ?? "",
      };

      try {
        let { data: updatedRows, error: updateErr } = await supabase
          .from("profiles")
          .update(extendedWithPay)
          .eq("id", user.id)
          .select("id");

        let partialFallback = false;
        let kakaopayMissing = false;
        if (updateErr && updateErr.message.includes("kakaopay_link")) {
          kakaopayMissing = true;
          const retry = await supabase
            .from("profiles")
            .update(extendedFields)
            .eq("id", user.id)
            .select("id");
          updatedRows = retry.data;
          updateErr = retry.error;
        }
        if (
          updateErr &&
          (updateErr.message.includes("career_start_ym") ||
            updateErr.message.includes("bank_info"))
        ) {
          const baseExtended = {
            ...coreFields,
            region: next.region,
            phone_last4: next.phoneLast4,
            ntrp_onboarded: next.ntrpOnboarded,
          };
          const retry = await supabase
            .from("profiles")
            .update(baseExtended)
            .eq("id", user.id)
            .select("id");
          updatedRows = retry.data;
          updateErr = retry.error;
        }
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
            : kakaopayMissing
              ? { id: user.id, ...extendedFields }
              : { id: user.id, ...extendedWithPay };
          let { error: insertErr } = await supabase
            .from("profiles")
            .insert(insertPayload);
          if (insertErr && insertErr.message.includes("kakaopay_link")) {
            const retryInsert = await supabase
              .from("profiles")
              .insert({ id: user.id, ...extendedFields });
            insertErr = retryInsert.error;
          }
          if (
            insertErr &&
            (insertErr.message.includes("career_start_ym") ||
              insertErr.message.includes("bank_info"))
          ) {
            const retryInsert = await supabase.from("profiles").insert({
              id: user.id,
              ...coreFields,
              region: next.region,
              phone_last4: next.phoneLast4,
              ntrp_onboarded: next.ntrpOnboarded,
            });
            insertErr = retryInsert.error;
          }
          if (insertErr) {
            setProfileRevision((prev) => prev + 1);
            return { syncedToDb: false };
          }
        }

        const hasTennisFields =
          patch.gender !== undefined ||
          patch.ntrp !== undefined ||
          patch.careerMonths !== undefined ||
          patch.careerStartYm !== undefined ||
          patch.hand !== undefined;
        if (hasTennisFields) {
          let { error: syncErr } = await supabase.rpc(
            "sync_my_tennis_profile_across_clubs",
            {
              p_gender: next.gender,
              p_ntrp: next.ntrp,
              p_career_months: next.careerMonths,
              p_hand: next.hand,
              p_career_start_ym: next.careerStartYm,
            }
          );
          if (
            syncErr &&
            isMissingSchemaError(syncErr, "sync_my_tennis_profile_across_clubs")
          ) {
            const retrySync = await supabase.rpc(
              "sync_my_tennis_profile_across_clubs",
              {
                p_gender: next.gender,
                p_ntrp: next.ntrp,
                p_career_months: next.careerMonths,
                p_hand: next.hand,
              }
            );
            syncErr = retrySync.error;
          }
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
      isPlatformAdmin,
      hasCourtAccess,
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
      isPlatformAdmin,
      hasCourtAccess,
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
