import { CHRISTMAS_GARLAND_SRC, IS_CHRISTMAS_ACTIVE } from "@/config/seasonal";

export function ChristmasGarland() {
  if (!IS_CHRISTMAS_ACTIVE) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-full -mt-1 z-30 h-14 w-full select-none drop-shadow-[0_4px_6px_rgba(0,0,0,0.45)] sm:h-16 lg:h-20"
      style={{
        backgroundImage: `url("${CHRISTMAS_GARLAND_SRC}")`,
        backgroundRepeat: "repeat-x",
        backgroundPosition: "center",
        backgroundSize: "auto 260%",
      }}
    />
  );
}