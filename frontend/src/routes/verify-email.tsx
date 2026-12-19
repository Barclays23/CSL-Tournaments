import { safeReturnPath } from "@/utils/predictionRules";
import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const VerifyEmailPage = lazyRouteComponent(() => import("@/pages/VerifyEmailPage"), "VerifyEmailPage");

export const Route = createFileRoute("/verify-email")({
  validateSearch: (search: Record<string, unknown>) => ({
    email: typeof search.email === "string" ? search.email : "",
    returnTo: safeReturnPath(search.returnTo),
  }),
  component: VerifyEmailPage,
});
