import type { ComponentProps } from "react";
import { GoalManagementDrawer } from "@/components/matches/GoalManagementDrawer";
import { CardManagementDrawer } from "@/components/matches/CardManagementDrawer";
import { PenaltyShootoutManagementDrawer } from "@/components/matches/PenaltyShootoutManagementDrawer";

type GoalDrawerProps = ComponentProps<typeof GoalManagementDrawer>;
type CardDrawerProps = ComponentProps<typeof CardManagementDrawer>;
type ShootoutDrawerProps = ComponentProps<typeof PenaltyShootoutManagementDrawer>;
interface MatchDetailDrawersProps { goalProps: GoalDrawerProps; cardProps: CardDrawerProps; shootoutProps: ShootoutDrawerProps; }

export function MatchDetailDrawers({ goalProps, cardProps, shootoutProps }: MatchDetailDrawersProps) {
  return (
    <>
      <GoalManagementDrawer {...goalProps} />
      <CardManagementDrawer {...cardProps} />
      <PenaltyShootoutManagementDrawer key={shootoutProps.open ? "open" : "closed"} {...shootoutProps} />
    </>
  );
}
