import { useEffect, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";
import { getAdminRouteAccess } from "@/utils/adminRouteAccess";

export function AdminRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const access = getAdminRouteAccess(user, isLoading);

  useEffect(() => {
    if (access === "loading" || access === "allowed") return;

    if (access === "login-required") {
      toast.error("Sign in with an administrator account to access this page.");
      void navigate({ to: "/admin/login", replace: true });
      return;
    }

    if (access === "verification-required") {
      toast.warning("Please verify your email address from your Profile page to access the admin panel.");
      void navigate({ to: "/profile", replace: true });
      return;
    }

    toast.error("Administrator access is required. Your current account does not have administrator privileges.");
    void navigate({ to: "/", replace: true });
  }, [access, navigate]);

  if (access !== "allowed") {
    return <LoadingSpinner mode="page" label="Checking administrator access" />;
  }

  return <>{children}</>;
}
