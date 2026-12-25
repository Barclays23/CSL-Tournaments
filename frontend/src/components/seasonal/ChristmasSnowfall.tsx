import { useEffect, useMemo, useState, type CSSProperties, type SyntheticEvent } from "react";
import {
  CHRISTMAS_FALLING_ASSETS,
  IS_CHRISTMAS_ACTIVE,
  type SeasonalAsset,
} from "@/config/seasonal";

interface FallingParticle {
  readonly id: number;
  readonly asset: SeasonalAsset;
  readonly leftPercent: number;
  readonly durationSec: number;
  readonly delaySec: number;
  readonly driftPx: number;
  readonly spinDeg: number;
  readonly opacity: number;
  readonly scale: number;
}

interface ParticleCSSProperties extends CSSProperties {
  "--drift-x": string;
  "--spin-deg": string;
}

interface BreakpointConfig {
  readonly count: number;
  readonly baseSizePx: number;
}

function getBreakpointConfig(width: number): BreakpointConfig {
  if (width < 640) {
    return { count: 14, baseSizePx: 16 };
  }
  if (width < 1024) {
    return { count: 22, baseSizePx: 20 };
  }
  return { count: 30, baseSizePx: 24 };
}

function randomInRange(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

function generateParticles(
  count: number,
  assets: readonly SeasonalAsset[],
): readonly FallingParticle[] {
  if (assets.length === 0 || count <= 0) {
    return [];
  }

  return Array.from({ length: count }, (_, index): FallingParticle => {
    const asset = assets[Math.floor(Math.random() * assets.length)];
    const durationSec = randomInRange(9, 19);

    return {
      id: index,
      asset,
      leftPercent: randomInRange(1, 97),
      durationSec,
      delaySec: -randomInRange(0, durationSec),
      driftPx: randomInRange(-36, 36),
      spinDeg: randomInRange(-240, 240),
      opacity: randomInRange(0.45, 0.85),
      scale: randomInRange(0.75, 1.2),
    };
  });
}

function useResponsiveConfig(): BreakpointConfig {
  const [config, setConfig] = useState<BreakpointConfig>(() =>
    typeof window !== "undefined"
      ? getBreakpointConfig(window.innerWidth)
      : { count: 20, baseSizePx: 20 },
  );

  useEffect(() => {
    const handleResize = (): void => {
      const next = getBreakpointConfig(window.innerWidth);
      setConfig((prev) =>
        prev.count === next.count && prev.baseSizePx === next.baseSizePx ? prev : next,
      );
    };

    window.addEventListener("resize", handleResize, { passive: true });
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return config;
}

export function ChristmasSnowfall() {
  const { count, baseSizePx } = useResponsiveConfig();

  const particles = useMemo(
    () => (IS_CHRISTMAS_ACTIVE ? generateParticles(count, CHRISTMAS_FALLING_ASSETS) : []),
    [count],
  );

  if (!IS_CHRISTMAS_ACTIVE || particles.length === 0) {
    return null;
  }

  const handleImageError = (event: SyntheticEvent<HTMLImageElement>): void => {
    event.currentTarget.style.display = "none";
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none"
    >
      {particles.map((particle) => {
        const sizePx = Math.round(baseSizePx * particle.scale * particle.asset.sizeMultiplier);

        const style: ParticleCSSProperties = {
          left: `${particle.leftPercent}%`,
          width: `${sizePx}px`,
          height: `${sizePx}px`,
          opacity: particle.opacity,
          animationDuration: `${particle.durationSec}s`,
          animationDelay: `${particle.delaySec}s`,
          "--drift-x": `${particle.driftPx}px`,
          "--spin-deg": `${particle.spinDeg}deg`,
        };

        return (
          <img
            key={particle.id}
            src={particle.asset.src}
            alt={particle.asset.alt}
            loading="lazy"
            decoding="async"
            onError={handleImageError}
            className="christmas-particle absolute top-0 object-contain"
            style={style}
          />
        );
      })}
    </div>
  );
}