import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const UsersPage = lazyRouteComponent(() => import("@/pages/admin/UsersPage"), "UsersPage");
export const Route = createFileRoute("/admin/users")({ component: UsersPage });
