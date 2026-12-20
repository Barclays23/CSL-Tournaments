import { useEffect, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";

export function AdminRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === "admin";
  const isVerifiedAdmin = isAdmin && user?.emailVerified === true;

  useEffect(() => {
    if (isLoading || isVerifiedAdmin) return;
    if (user?.role === "admin" && user.emailVerified !== true) {
      void navigate({ to: "/profile", replace: true });
      return;
    }
    void navigate({ to: user ? "/" : "/admin/login", replace: true });
  }, [isLoading, isVerifiedAdmin, navigate, user]);

  if (isLoading || !isVerifiedAdmin) {
    return <LoadingSpinner mode="page" label="Checking administrator session" />;
  }

  return <>{children}</>;
}
