import { safeReturnPath } from "@/utils/predictionRules";
import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const RegisterPage = lazyRouteComponent(() => import("@/pages/RegisterPage"), "RegisterPage");

export const Route = createFileRoute("/register")({
  validateSearch: (search: Record<string, unknown>): { returnTo?: string } => ({
    returnTo: safeReturnPath(search.returnTo),
  }),
  component: RegisterPage,
});
