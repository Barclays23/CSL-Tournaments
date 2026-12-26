export interface SeasonalAsset {
  readonly id: string;
  readonly src: string;
  readonly alt: string;
  readonly sizeMultiplier: number;
}

export const IS_CHRISTMAS_ACTIVE = false;

export const CHRISTMAS_GARLAND_SRC = "/christmas/hanging-garland.png";
export const CHRISTMAS_TOP_FRAME_SRC = "/christmas/top-frame.png";


export const CHRISTMAS_FALLING_ASSETS: readonly SeasonalAsset[] = [
  { id: "star", src: "/christmas/star.png", alt: "", sizeMultiplier: 1.0 },
  { id: "snowflake", src: "/christmas/snowflake.png", alt: "", sizeMultiplier: 1.05 },
  { id: "bauble", src: "/christmas/bauble.png", alt: "", sizeMultiplier: 0.95 },
  { id: "snow", src: "/christmas/snow.png", alt: "", sizeMultiplier: 1.0 },
] as const;