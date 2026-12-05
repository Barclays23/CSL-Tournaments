import cslLogoMark from "@/assets/CSL-Logo.png";
import cslLogoFull from "@/assets/CSL-Logo-Name.png";
import cslLogoSeason from "@/assets/CSL-Logo-Name-Season.png";

export const APP_CONFIG = {
  name: "Cherukunnu Super League",
  shortName: "CSL",
  location: "Cherukunnu, Kerala",
  logos: {
    mark: cslLogoMark,
    full: cslLogoFull,
    season: cslLogoSeason,
  },
} as const;
