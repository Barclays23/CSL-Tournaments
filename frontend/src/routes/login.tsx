import { safeReturnPath } from "@/utils/predictionRules";
import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const LoginPage = lazyRouteComponent(() => import("@/pages/LoginPage"), "LoginPage");
export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { returnTo?: string } => ({
    returnTo: safeReturnPath(search.returnTo),
  }),
  component: LoginPage,
});
