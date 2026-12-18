import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from "lucide-react";
import { TONES, type Tone } from "@/components/ui/Tones";

/**
 * Glass note / callout. Keeps the old "muted" | "warning" | "danger" API and
 * also accepts any theme tone ("info" | "gold" | "primary" | "success" | "accent").
 * Save as: src/components/seasons/SeasonDetailsNote.tsx
 */
export type SeasonNoteTone = "muted" | "warning" | "danger" | Tone;

const BASE = "relative flex items-start gap-3 rounded-xl border px-3.5 py-3 text-xs text-muted backdrop-blur-md";

const STATUS_STYLES = {
  muted: { box: "border-line bg-surface/40", chip: "bg-surface text-muted", Icon: Info },
  warning: { box: "border-warning/50 bg-warning/10", chip: "bg-warning/25 text-fg", Icon: AlertTriangle },
  danger: { box: "border-danger/50 bg-danger/10", chip: "bg-danger/20 text-fg", Icon: OctagonAlert },
} as const;

export function SeasonDetailsNote({
  tone = "muted",
  children,
  className = "",
}: {
  tone?: SeasonNoteTone;
  children: ReactNode;
  className?: string;
}) {
  let box: string;
  let chip: string;
  let Icon = Info;

  if (tone === "muted" || tone === "warning" || tone === "danger") {
    ({ box, chip, Icon } = STATUS_STYLES[tone]);
  } else {
    // first two classes of TONES.note are the border + background of the tone
    box = TONES[tone].note.split(" ").slice(0, 2).join(" ");
    chip = TONES[tone].chip;
    if (tone === "success") Icon = CheckCircle2;
  }

  return (
    <div className={BASE + " " + box + " " + className}>
      <span className={"flex h-7 w-7 shrink-0 items-center justify-center rounded-lg " + chip}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 leading-relaxed">{children}</div>
    </div>
  );
}