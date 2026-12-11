import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import type { PermissionsMap } from "../types/api";

interface ProtectedRouteProps {
  children: React.ReactNode;
  domain?: keyof PermissionsMap;
  mode?: "read" | "write";
}

export function ProtectedRoute({ children, domain, mode = "read" }: ProtectedRouteProps) {
  const { session, me, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-neutral-200 border-t-purdue-gold-accent" />
          <p className="text-sm text-neutral-500">Loading portal…</p>
        </div>
      </div>
    );
  }

  if (!session || !me) {
    return <Navigate to="/login" replace />;
  }

  if (domain && !me.permissions[domain]?.[mode]) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
