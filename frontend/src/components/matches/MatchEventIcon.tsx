import { MdSportsSoccer } from "react-icons/md";
import { GoalNetIcon } from "@/components/matches/PenaltyShootoutSection";
import { TbRectangleVerticalFilled } from "react-icons/tb";

export type MatchEventKind = "goal" | "penalty_goal" | "penalty_saved" | "penalty_missed" | "own_goal" | "yellow_card" | "red_card" | "second_yellow";

const LABELS: Record<MatchEventKind, string> = {
  goal: "Goal",
  penalty_goal: "Penalty goal",
  penalty_saved: "Penalty saved",
  penalty_missed: "Penalty missed",
  own_goal: "Own goal",
  yellow_card: "Yellow card",
  red_card: "Red card",
  second_yellow: "Second yellow card",
};

/**
 * Shared match-event iconography.
 * Uses the project's existing lucide-react dependency and theme colour tokens.
 */
export function MatchEventIcon({
  kind,
  className = "h-5 w-5",
}: {
  kind: MatchEventKind;
  className?: string;
}) {
  const label = LABELS[kind];

  const icon = (() => {
    switch (kind) {
      case "goal":
        // return <IoFootball className={className} aria-hidden="true" />;
        return <MdSportsSoccer className={className} aria-hidden="true" />;

      case "penalty_goal":
        return <GoalNetIcon result="scored" className="h-4 w-7" />;
      case "penalty_saved":
        return <GoalNetIcon result="saved" className="h-4 w-7" />;
      case "penalty_missed":
        return <GoalNetIcon result="missed" className="h-4 w-7" />;

      case "own_goal":
        return <MdSportsSoccer className={className} aria-hidden="true" />;

      case "yellow_card":
        return <TbRectangleVerticalFilled className={`${className} rotate-15 scale-y-130 scale-x-120`} fill="currentColor" aria-hidden="true" />;

      case "red_card":
        return <TbRectangleVerticalFilled className={`${className} rotate-15 scale-y-130 scale-x-120`} fill="currentColor" aria-hidden="true" />;
        
      case "second_yellow":
        return (
          <span className={`relative inline-flex ${className}`} aria-hidden="true">
            <TbRectangleVerticalFilled className="absolute left-0 top-0 h-[85%] w-[85%] fill-warning text-warning rotate-10 scale-y-150 scale-x-140" />
            <TbRectangleVerticalFilled className="absolute bottom-0 right-0 h-[85%] w-[85%] fill-danger text-danger stroke-bg rotate-20 scale-y-150 scale-x-140" />
          </span>
        );
    }
  })();

  const tone = kind === "penalty_goal"
    ? "text-success"
    : kind === "own_goal" || kind === "red_card" || kind === "penalty_saved" || kind === "penalty_missed"
      ? "text-danger"
      : kind === "goal"
        ? "text-fg"
        : kind === "yellow_card"
          ? "text-warning"
          : "";

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 ${tone}`}
    >
      {icon}
    </span>
  );
}
