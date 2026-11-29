import type { ComponentProps } from "react";
import { GoalManagementDrawer } from "@/components/matches/GoalManagementDrawer";
import { CardManagementDrawer } from "@/components/matches/CardManagementDrawer";
import { PenaltyShootoutManagementDrawer } from "@/components/matches/PenaltyShootoutManagementDrawer";
import { CompletedMatchCorrectionDrawer } from "@/components/matches/CompletedMatchCorrectionDrawer";

type GoalDrawerProps = ComponentProps<typeof GoalManagementDrawer>;
type CardDrawerProps = ComponentProps<typeof CardManagementDrawer>;
type ShootoutDrawerProps = ComponentProps<typeof PenaltyShootoutManagementDrawer>;
type CorrectionDrawerProps = ComponentProps<typeof CompletedMatchCorrectionDrawer>;
interface MatchDetailDrawersProps { goalProps: GoalDrawerProps; cardProps: CardDrawerProps; shootoutProps: ShootoutDrawerProps; correctionProps: CorrectionDrawerProps | null; }

export function MatchDetailDrawers({ goalProps, cardProps, shootoutProps, correctionProps }: MatchDetailDrawersProps) {
  return (
    <>
      <GoalManagementDrawer {...goalProps} />
      <CardManagementDrawer {...cardProps} />
      <PenaltyShootoutManagementDrawer key={shootoutProps.open ? "open" : "closed"} {...shootoutProps} />
      {correctionProps ? <CompletedMatchCorrectionDrawer {...correctionProps} /> : null}
    </>
  );
}
