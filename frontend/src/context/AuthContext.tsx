import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { apiRequest, ApiRequestError } from "../lib/api";
import type { MeResponse } from "../types/api";

interface AuthContextValue {
  session: Session | null;
  me: MeResponse | null;
  loading: boolean;
  authError: string | null;
  refreshMe: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadMe = useCallback(async (activeSession: Session | null) => {
    if (!activeSession) {
      setMe(null);
      setAuthError(null);
      setLoading(false);
      return;
    }

    try {
      setAuthError(null);
      const data = await apiRequest<MeResponse>("/api/v1/me");
      setMe(data);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "account_deactivated") {
        setAuthError("This account has been deactivated. Contact a club officer if you need assistance.");
        await supabase.auth.signOut();
      } else {
        setAuthError(err instanceof Error ? err.message : "Failed to load member profile.");
      }
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      loadMe(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession) {
        setLoading(true);
      }
      loadMe(nextSession);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadMe]);

  const refreshMe = useCallback(async () => {
    await loadMe(session);
  }, [loadMe, session]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setMe(null);
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider value={{ session, me, loading, authError, refreshMe, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
