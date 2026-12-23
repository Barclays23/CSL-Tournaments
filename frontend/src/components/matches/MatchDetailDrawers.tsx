import type { ComponentProps } from "react";
import { GoalManagementDrawer } from "@/components/matches/GoalManagementDrawer";
import { CardManagementDrawer } from "@/components/matches/CardManagementDrawer";
import { PenaltyShootoutManagementDrawer } from "@/components/matches/PenaltyShootoutManagementDrawer";
import { PenaltyManagementDrawer } from "@/components/matches/PenaltyManagementDrawer";

type GoalDrawerProps = ComponentProps<typeof GoalManagementDrawer>;
type CardDrawerProps = ComponentProps<typeof CardManagementDrawer>;
type ShootoutDrawerProps = ComponentProps<typeof PenaltyShootoutManagementDrawer>;
type PenaltyDrawerProps = ComponentProps<typeof PenaltyManagementDrawer>;
interface MatchDetailDrawersProps { goalProps: GoalDrawerProps; cardProps: CardDrawerProps; shootoutProps: ShootoutDrawerProps; penaltyProps: PenaltyDrawerProps; }

export function MatchDetailDrawers({ goalProps, cardProps, shootoutProps, penaltyProps }: MatchDetailDrawersProps) {
  return (
    <>
      <GoalManagementDrawer {...goalProps} />
      <PenaltyManagementDrawer {...penaltyProps} />
      <CardManagementDrawer {...cardProps} />
      <PenaltyShootoutManagementDrawer key={shootoutProps.open ? "open" : "closed"} {...shootoutProps} />
    </>
  );
}
