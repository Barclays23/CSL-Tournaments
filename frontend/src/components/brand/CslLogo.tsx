import { APP_CONFIG } from "@/constants/app.constants";
import { cn } from "@/lib/cn";

export type CslLogoVariant = "mark" | "full" | "season";

const LOGO_ALT: Record<CslLogoVariant, string> = {
  mark: "CSL",
  full: APP_CONFIG.name,
  season: `${APP_CONFIG.name} Season 9`,
};

export function CslLogo({
  variant = "full",
  className,
  alt,
}: {
  variant?: CslLogoVariant;
  className?: string;
  alt?: string;
}) {
  return (
    <img
      src={APP_CONFIG.logos[variant]}
      alt={alt ?? LOGO_ALT[variant]}
      className={cn("block shrink-0 object-contain", className)}
      decoding="async"
    />
  );
}
