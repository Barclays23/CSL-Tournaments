import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const RegisterPage = lazyRouteComponent(() => import("@/pages/RegisterPage"), "RegisterPage");

export const Route = createFileRoute("/register")({
  component: RegisterPage,
});
