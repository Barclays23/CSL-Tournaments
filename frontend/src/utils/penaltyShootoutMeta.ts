import type { IconType } from "react-icons";
import { MdBackHand, MdClose, MdSportsSoccer } from "react-icons/md";

/* goal = green · missed = red · saved = red */
export const KICK_META: Record<"scored" | "missed" | "saved", {
  label: string;
  pill: string;
  text: string;
  dot: string;
  Icon: IconType;
}> = {
  scored: {
    label: "Scored",
    pill: "border-success/30 bg-success/5 text-success",
    text: "text-success",
    dot: "bg-success text-success-fg",
    Icon: MdSportsSoccer,
  },
  missed: {
    label: "Missed",
    pill: "border-danger/55 text-danger",
    text: "text-danger",
    dot: "bg-danger text-danger-fg",
    Icon: MdClose,
  },
  saved: {
    label: "Saved",
    pill: "border-danger/55 text-danger",
    text: "text-danger",
    dot: "bg-danger text-danger-fg",
    Icon: MdBackHand,
  },
};

export const kickMeta = (result: string) =>
  KICK_META[result as keyof typeof KICK_META] ?? KICK_META.saved;
