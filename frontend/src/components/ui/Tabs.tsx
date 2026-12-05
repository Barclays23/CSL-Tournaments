import { cn } from "@/lib/cn";
import { TONES, type Tone } from "@/components/ui/Tones";

export function Tabs({
  tabs,
  value,
  onChange,
  variant = "default",
  ariaLabel,
  tone = "accent",
}: {
  /** Each tab may set its own `tone`; otherwise the `tone` prop is used. */
  tabs: { value: string; label: string; tone?: Tone }[];
  value: string;
  onChange: (value: string) => void;
  variant?: "default" | "switcher";
  ariaLabel?: string;
  tone?: Tone;
}) {
  return (
    <div
      className={cn(
        "flex gap-2 overflow-x-auto pb-1",
        variant === "switcher"
          ? cn("rounded-xl border p-1.5 backdrop-blur-md", TONES[tone].section)
          : "",
      )}
      role="tablist"
      aria-label={ariaLabel}
    >
      {tabs.map((tab) => {
        const selected = tab.value === value;
        const t = TONES[tab.tone ?? tone];
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(tab.value)}
            className={cn(
              "h-11 shrink-0 rounded-full border px-4 text-sm font-semibold backdrop-blur-md transition",
              variant === "switcher"
                ? "flex-1 focus-visible:outline-2 focus-visible:outline-accent"
                : "",
              selected
                ? cn(t.checkOn, "shadow-sm")
                : cn(t.cardOff, t.text),
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}