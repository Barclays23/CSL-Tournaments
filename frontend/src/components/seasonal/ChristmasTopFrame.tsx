import { CHRISTMAS_TOP_FRAME_SRC, IS_CHRISTMAS_ACTIVE } from "@/config/seasonal";



export function ChristmasTopFrame() {
  if (!IS_CHRISTMAS_ACTIVE) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-full z-30 h-12 w-full select-none drop-shadow-[0_6px_10px_rgba(0,0,0,0.45)] sm:h-16 lg:h-20"
      style={{
        backgroundImage: `url("${CHRISTMAS_TOP_FRAME_SRC}")`,
        backgroundRepeat: "repeat-x",
        backgroundPosition: "top center",
        backgroundSize: "auto 100%",
      }}
    />
  );
}