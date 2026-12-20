import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const SetPasswordPage = lazyRouteComponent(() => import("@/pages/SetPasswordPage"), "SetPasswordPage");

export const Route = createFileRoute("/set-password")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === "string" ? search.token : "",
  }),
  component: SetPasswordPage,
});
