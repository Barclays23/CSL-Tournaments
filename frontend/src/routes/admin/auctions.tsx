import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

const AuctionsPage = lazyRouteComponent(() => import("@/pages/AuctionsPage"), "AuctionsPage");

export const Route = createFileRoute("/admin/auctions")({
  component: AuctionsPage,
});
