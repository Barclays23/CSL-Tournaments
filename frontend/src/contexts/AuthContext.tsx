/* eslint-disable react-refresh/only-export-components -- This module intentionally exports its provider and matching context hook. */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import * as authService from "@/services/authService";
import type { AdminUser } from "@/types/auth.types";
import { errorMessage } from "@/utils/errorHandler";
import { toast } from "sonner";
import { safeReturnPath } from "@/utils/predictionRules";



interface AuthState {
  user: AdminUser | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  login: (email: string, password: string, returnTo?: string) => Promise<void>;
  logout: () => Promise<void>;
  loadCurrentUser: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const sessionExpiryHandled = useRef(false);

  const loadCurrentUser = async () => {
    const response = await authService.getCurrentUser();
    setUser(response.data);
  };

  useEffect(() => {
    let cancelled = false;
    authService
      .getCurrentUser()
      .then((response) => {
        if (!cancelled) setUser(response.data);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      const currentPath = typeof window !== "undefined" ? window.location.pathname : pathname;
      if (!currentPath.startsWith("/admin") || currentPath === "/admin/login" || sessionExpiryHandled.current) return;
      sessionExpiryHandled.current = true;
      setUser(null);
      toast.error("Your admin session has expired. Please log in again.");
      void navigate({ to: "/admin/login", replace: true });
    };
    window.addEventListener("csl-unauthorized", onUnauthorized);
    return () => window.removeEventListener("csl-unauthorized", onUnauthorized);
  }, [navigate, pathname]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === "admin",
      isLoading,
      loadCurrentUser,
      login: async (email, password, returnTo) => {
        const response = await authService.login(email, password);
        sessionExpiryHandled.current = false;
        setUser(response.data);
        toast.success(response.message);
        if (response.data.role === "admin") {
          if (response.data.emailVerified === true) {
            void navigate({ to: "/admin/dashboard" });
          } else {
            toast.warning("Please verify your email address from your Profile page to access the admin panel.");
            void navigate({ to: "/profile", replace: true });
          }
        } else {
          const destination = safeReturnPath(returnTo);
          if (destination) {
            const target = new URL(destination, "https://csl.invalid");
            const search = Object.fromEntries(target.searchParams.entries());
            void navigate({ to: target.pathname as never, search: search as never });
          } else {
            void navigate({ to: "/" });
          }
        }
      },
      logout: async () => {
        try {
          await authService.logout();
        } catch (error) {
          throw new Error(errorMessage(error), { cause: error });
        } finally {
          setUser(null);
          void navigate({ to: "/" });
        }
      },
    }),
    [user, isLoading, navigate],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
