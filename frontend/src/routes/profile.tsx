import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const ProfilePage = lazyRouteComponent(() => import("@/pages/ProfilePage"), "ProfilePage");

export const Route = createFileRoute("/profile")({
  component: ProfilePage,
});
