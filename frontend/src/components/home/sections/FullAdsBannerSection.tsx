import { useState } from "react";

export interface FullAdsBannerSectionProps {
  /** Public path to the banner image. Defaults to the ads folder asset. */
  src?: string;
  /** Accessible description for screen readers. */
  alt?: string;
  /** Optional section heading displayed above the banner. */
  title?: string;
  /** Optional additional classes for layout customization. */
  className?: string;
}

const DEFAULT_BANNER_SRC = "/ads/Full%20Ads%20Banner.png";
const DEFAULT_BANNER_ALT = "Official tournament sponsors and partners banner";


export function FullAdsBannerSection({
  src = DEFAULT_BANNER_SRC,
  alt = DEFAULT_BANNER_ALT,
  title = "Our Partners & Advertisers",
  className = "",
}: FullAdsBannerSectionProps) {
  const [hasError, setHasError] = useState<boolean>(false);

  // Gracefully collapse the section if the asset is missing or fails to load
  if (hasError || !src.trim()) {
    return null;
  }

  return (
    <section
      aria-label={title}
      className={`w-full py-6 sm:py-8 ${className}`.trim()}
    >
      {title ? (
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            {title}
          </h2>
        </div>
      ) : null}

      <div className="w-full overflow-hidden rounded-xl border border-border/60 bg-white p-3 shadow-sm sm:p-5">
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setHasError(true)}
          className="block h-auto w-full object-contain"
        />
      </div>
    </section>
  );
}