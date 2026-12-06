import { useEffect, useState } from "react";
import { TONES, type Tone } from "@/components/ui/Tones";

/** A logo can be a plain URL string or an object like { url, publicId }. */
export type LogoLike =
  | string
  | { url?: string | null; secure_url?: string | null }
  | null
  | undefined;

function logoUrl(value: LogoLike): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value || undefined;
  return value.url || value.secure_url || undefined;
}

/**
 * Asks Cloudinary for a small, auto-format, auto-quality crop of the crest.
 * URLs that are not Cloudinary "/upload/" URLs are returned unchanged.
 */
function optimizeCloudinary(url: string, px: number): string {
  if (!url.includes("/upload/") || url.includes("/upload/f_auto")) return url;
  return url.replace("/upload/", `/upload/f_auto,q_auto,c_fit,w_${px * 2},h_${px * 2}/`);
}

type SeasonTeamLike = {
  displayName?: string;
  logo?: LogoLike;
  logoSnapshot?: LogoLike;
  team?: { name?: string; logo?: LogoLike } | string | null;
};

/**
 * Reads name + logo from a season-team ref.
 * Order: logoSnapshot.url → team.logo (string or { url }) → ref.logo
 */
export function readTeam(ref: unknown, fallback: string): { name: string; logo?: string } {
  if (!ref || typeof ref === "string") return { name: fallback };
  const t = ref as SeasonTeamLike;
  const team = t.team && typeof t.team === "object" ? t.team : undefined;
  return {
    name: t.displayName ?? team?.name ?? fallback,
    logo: logoUrl(t.logoSnapshot) ?? logoUrl(team?.logo) ?? logoUrl(t.logo),
  };
}

const BADGE_SIZES = {
  sm: { cls: "h-7 w-7 text-[10px]", px: 28 },
  md: { cls: "h-10 w-10 text-xs", px: 40 },
  lg: { cls: "h-16 w-16 text-lg", px: 64 },
} as const;

export function TeamBadge({
  name,
  logo,
  tone,
  size = "md",
}: {
  name: string;
  logo?: string;
  tone: Tone;
  size?: keyof typeof BADGE_SIZES;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logo]);
  const { cls, px } = BADGE_SIZES[size];
  const initials =
    name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
  return (
    <span
      className={
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border font-bold " +
        cls + " " + TONES[tone].chip + " " + TONES[tone].divider
      }
    >
      {logo && !failed ? (
        <img
          src={optimizeCloudinary(logo, px)}
          alt={`${name} logo`}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain p-1"
        />
      ) : (
        initials
      )}
    </span>
  );
}