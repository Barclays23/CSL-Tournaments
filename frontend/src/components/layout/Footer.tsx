import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Trophy } from "lucide-react";
import { CslLogo } from "@/components/brand/CslLogo";
import { APP_CONFIG } from "@/constants/app.constants";
import { NAV_ITEMS } from "@/components/layout/userNavItems";
import { ICONS, TONES, ToneIcon, pillClass, type Tone } from "@/components/ui/Tones";
import type { ReactNode } from "react";

/* Full class strings so Tailwind can detect them. */
const LINK_HOVER: Record<Tone, string> = {
  info: "hover:text-info",
  gold: "hover:text-gold",
  primary: "hover:text-success",
  success: "hover:text-success",
  accent: "hover:text-accent",
};

/** Original uppercase column heading + a small tone icon chip. */
function ColumnTitle({ tone, icon, children }: { tone: Tone; icon: string; children: ReactNode }) {
  const t = TONES[tone];
  return (
    <h2 className={"flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] " + t.text}>
      <span className={"flex h-6 w-6 items-center justify-center rounded-lg " + t.chip}>
        <ToneIcon d={icon} />
      </span>
      {children}
    </h2>
  );
}

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="relative mt-16 overflow-hidden border-t border-line bg-glass backdrop-blur-xl">
      {/* soft tone glows + top edge light */}
      <div aria-hidden="true" className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-accent/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 -top-24 h-64 w-64 rounded-full bg-info/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-gold/10 blur-3xl" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-accent/0 via-accent/70 to-gold/0"
      />

      <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.35fr_0.8fr_0.9fr]">
          <div>
            <Link
              to="/"
              className="inline-flex w-fit max-w-full items-center justify-start rounded-xl"
            >
              <CslLogo variant="full" className="h-16 w-56 max-w-full object-left" />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-6 text-muted">
              The home of CSL Cherukunnu football — bringing fixtures, results,
              news and season standings together.
            </p>
            <div className={"mt-5 " + pillClass("accent")}>
              <Trophy className="h-4 w-4" />
              Community football. One tournament.
            </div>
          </div>

          <nav aria-label="Footer quick links">
            <ColumnTitle tone="info" icon={ICONS.list}>
              Explore CSL
            </ColumnTitle>
            <ul className="mt-4 space-y-3">
              {NAV_ITEMS.map((item) => (
                <li key={item.label}>
                  <Link
                    to={item.to}
                    hash={"hash" in item ? item.hash : undefined}
                    className={
                      "inline-flex items-center gap-1 text-sm text-fg transition-colors " +
                      LINK_HOVER.info
                    }
                  >
                    {item.label}
                    <ArrowUpRight className={"h-3.5 w-3.5 " + TONES.info.text} />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <ColumnTitle tone="gold" icon={ICONS.trophy}>
              Tournament
            </ColumnTitle>
            <ul className="mt-4 space-y-3 text-sm">
              <li>
                <Link to="/matches" className={"text-fg transition-colors " + LINK_HOVER.gold}>
                  Fixtures & results
                </Link>
              </li>
              <li>
                <Link to="/standings" className={"text-fg transition-colors " + LINK_HOVER.gold}>
                  Season standings
                </Link>
              </li>
              <li>
                <Link to="/news" className={"text-fg transition-colors " + LINK_HOVER.gold}>
                  Latest Nnews
                </Link>
              </li>
              <li>
                <Link
                  to="/"
                  hash="active-sponsors"
                  className={"text-fg transition-colors " + LINK_HOVER.gold}
                >
                  Our sponsors
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-line pt-5 text-xs text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {APP_CONFIG.name}. All rights reserved.
          </p>
          <p className={pillClass("success") + " w-fit"}>
            Built for the {APP_CONFIG.shortName} Football Community.
          </p>
        </div>
      </div>
    </footer>
  );
}