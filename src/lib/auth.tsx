"use client";

import type { WallSettings } from "./editionWall";
import type { PageSettings } from "./pageStyle";
import type { Session, User } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { supabase } from "./supabase";

export type ShowcaseStyle = "fan" | "stacked" | "chaos" | "sleeved" | "binder";

export type Profile = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  is_public: boolean;
  showcase_style: ShowcaseStyle;
  /** Collector card layout in Community; null = same as the showcase. */
  card_style: ShowcaseStyle | null;
  /** Collector card background (src/lib/cardBackgrounds.ts). */
  card_background: string;
  role: "user" | "admin";
  created_at: string;
  /** Country code shown with the collector's offers (e.g. "US"). */
  ships_from?: string | null;
  /** Whether other collectors can ping them about their offers. */
  accepts_interest?: boolean;
} & Partial<PageSettings> &
  Partial<WallSettings>;

type AuthState = {
  /** False until the stored session has been checked on first load. */
  ready: boolean;
  user: User | null;
  profile: Profile | null;
  sendSignInLink: (email: string) => Promise<{ error: string | null }>;
  /** Finish sign-in with the code from the email (works in any browser). */
  verifyCode: (email: string, code: string) => Promise<{ error: string | null }>;
  /** Set when an emailed link was expired or already used. */
  linkError: string | null;
  clearLinkError: () => void;
  /** "global" signs out on every device, not just this browser. */
  signOut: (scope?: "local" | "global") => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/** Where sign-in links land. Includes the GitHub Pages base path. */
export function siteUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return `${window.location.origin}${base}${path}`;
}

/**
 * Supabase sends people back with "#error_code=otp_expired" (or similar) when
 * a sign-in link is stale or was already opened, e.g. by an email app.
 */
function readLinkError(): string | null {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const code = params.get("error_code");
  if (!code && !params.get("error")) return null;
  return code === "otp_expired"
    ? "That sign-in link has expired or was already used. Links only work once, so request a new one, or type the code from the email instead."
    : (params.get("error_description") ??
        "Sign-in didn't work. Please request a new email.");
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const user = session?.user ?? null;

  const loadProfile = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setProfile(null);
      return;
    }
    const { data } = await supabase
      .from("profiles")
      // All columns: your own row. Missing newer columns just come back
      // undefined rather than failing the whole profile.
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    setProfile((data as Profile | null) ?? null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const failedLink = readLinkError();
    // Reads the saved session, and finishes sign-in when arriving from an
    // email link (the client picks the tokens out of the URL).
    supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return;
      setSession(data.session);
      if (failedLink && !data.session) {
        setLinkError(failedLink);
        // Drop the error from the address bar so a reload doesn't repeat it.
        history.replaceState(null, "", location.pathname + location.search);
      }
      await loadProfile(data.session?.user.id);
      if (!cancelled) setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      // Don't await Supabase calls inside this callback (it can deadlock).
      setTimeout(() => loadProfile(next?.user.id), 0);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      profile,
      async sendSignInLink(email) {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: siteUrl("/collection/") },
        });
        return { error: error?.message ?? null };
      },
      async verifyCode(email, code) {
        const { error } = await supabase.auth.verifyOtp({
          email,
          token: code,
          type: "email",
        });
        if (!error) setLinkError(null);
        return { error: error?.message ?? null };
      },
      linkError,
      clearLinkError: () => setLinkError(null),
      async signOut(scope = "local") {
        await supabase.auth.signOut({ scope });
        setProfile(null);
      },
      refreshProfile: () => loadProfile(user?.id),
    }),
    [ready, user, profile, loadProfile, linkError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
