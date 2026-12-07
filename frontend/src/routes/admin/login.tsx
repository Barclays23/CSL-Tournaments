import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const LoginPage = lazyRouteComponent(() => import("@/pages/LoginPage"), "LoginPage");

export const Route = createFileRoute("/admin/login")({
  component: LoginPage,
});
