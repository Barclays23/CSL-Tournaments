import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const VerifyEmailPage = lazyRouteComponent(() => import("@/pages/VerifyEmailPage"), "VerifyEmailPage");

export const Route = createFileRoute("/verify-email")({
  validateSearch: (search: Record<string, unknown>) => ({
    email: typeof search.email === "string" ? search.email : "",
  }),
  component: VerifyEmailPage,
});
