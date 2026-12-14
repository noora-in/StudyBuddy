import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  isSupabaseConfigured,
  supabase,
  supabaseConfigError,
} from "../services/supabase.js";
import { api } from "../services/api.js";
import { getApiErrorMessage } from "../services/apiErrors.js";
import { requestEmailChange } from "../services/authActions.js";

const AuthContext = createContext(null);

function requireSupabase() {
  if (!supabase) {
    throw new Error("Add the Supabase settings from frontend/.env.example to frontend/.env.local, then restart Vite.");
  }
  return supabase;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");
  const profileRequestId = useRef(0);

  useEffect(() => {
    if (!supabase) return undefined;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.user) return null;

    const requestId = ++profileRequestId.current;
    setProfileLoading(true);
    setProfileError("");
    try {
      const { data } = await api.get("/api/profile");
      if (requestId === profileRequestId.current) setProfile(data);
      return data;
    } catch (error) {
      if (requestId === profileRequestId.current) {
        setProfileError(
          getApiErrorMessage(error, "Your profile could not be loaded. Please try again."),
        );
      }
      throw error;
    } finally {
      if (requestId === profileRequestId.current) setProfileLoading(false);
    }
  }, [session?.user]);

  useEffect(() => {
    profileRequestId.current += 1;
    if (!session?.user) {
      setProfile(null);
      setProfileLoading(false);
      setProfileError("");
      return;
    }

    refreshProfile().catch(() => {});
  }, [refreshProfile, session?.user]);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      profile,
      profileLoading,
      profileError,
      refreshProfile,
      supabaseConfigError,
      signIn: async (email, password) =>
        requireSupabase().auth.signInWithPassword({ email, password }),
      signUp: async (fullName, email, password) =>
        requireSupabase().auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            emailRedirectTo: `${window.location.origin}/auth/confirm`,
          },
        }),
      signOut: async () => requireSupabase().auth.signOut(),
      signOutLocally: async () =>
        requireSupabase().auth.signOut({ scope: "local" }),
      sendPasswordReset: async (email) =>
        requireSupabase().auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        }),
      updateEmail: async (email) =>
        requestEmailChange(
          requireSupabase().auth,
          email,
          `${window.location.origin}/auth/email-change`,
        ),
      reauthenticate: async () => requireSupabase().auth.reauthenticate(),
      updatePassword: async (password, nonce) =>
        requireSupabase().auth.updateUser(
          nonce ? { password, nonce } : { password },
        ),
    }),
    [loading, profile, profileError, profileLoading, refreshProfile, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return context;
}
