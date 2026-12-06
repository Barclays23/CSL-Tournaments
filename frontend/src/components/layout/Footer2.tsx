import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Trophy } from "lucide-react";
import { CslLogo } from "@/components/brand/CslLogo";
import { APP_CONFIG } from "@/constants/app.constants";
import { NAV_ITEMS } from "@/components/layout/userNavItems";
import {
  ICONS,
  TONES,
  ToneGlassSection,
  ToneIcon,
  pillClass,
  type Tone,
} from "@/components/ui/Tones";

/** Link row that takes its border, background and hover from a tone. */
const linkRow = (tone: Tone) =>
  "group flex items-center justify-between gap-2 rounded-xl border px-3 py-2 " +
  "text-sm font-medium text-fg backdrop-blur-md transition-all duration-200 " +
  "hover:translate-x-0.5 " +
  TONES[tone].cardOff;

const arrow = (tone: Tone) =>
  "h-3.5 w-3.5 shrink-0 transition-transform duration-200 " +
  "group-hover:-translate-y-0.5 group-hover:translate-x-0.5 " +
  TONES[tone].text;

export function Footer2() {
  const year = new Date().getFullYear();

  return (
    <footer className="relative mt-16 overflow-hidden border-t border-line bg-glass-strong backdrop-blur-xl">
      {/* Decorative glass glow, built only from theme tokens */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-primary/25 blur-3xl" />
        <div className="absolute -right-20 top-10 h-64 w-64 rounded-full bg-info/15 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-56 w-56 rounded-full bg-gold/10 blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-[1.35fr_0.8fr_0.9fr]">
          {/* Brand: primary */}
          <section
            className={
              "relative grid content-start gap-4 overflow-hidden rounded-card border p-5 sm:col-span-2 lg:col-span-1 " +
              TONES.primary.glass
            }
          >
            <div
              aria-hidden="true"
              className={"pointer-events-none absolute inset-0 " + TONES.primary.glow}
            />
            <Link
              to="/"
              className="relative inline-flex w-fit max-w-full items-center justify-start rounded-xl"
            >
              <CslLogo
                variant="full"
                className="h-16 w-56 max-w-full object-left"
              />
            </Link>
            <p className="relative max-w-xs text-sm leading-6 text-muted">
              The home of CSL Cherukunnu football — bringing fixtures, results,
              news and season standings together.
            </p>
            <div className="relative flex flex-wrap gap-2">
              <span className={pillClass("accent")}>
                <Trophy className="h-4 w-4" />
                Community football. One tournament.
              </span>
              <span className={pillClass("info")}>
                <span className={"h-1.5 w-1.5 rounded-full " + TONES.info.dot} />
                {APP_CONFIG.location}
              </span>
            </div>
          </section>

          {/* Explore: info */}
          <nav aria-label="Footer quick links" className="contents">
            <ToneGlassSection
              tone="info"
              icon={<ToneIcon d={ICONS.list} />}
              title="Explore CSL"
              description="Jump to any page"
              className="rounded-card"
            >
              <ul className="grid gap-2">
                {NAV_ITEMS.map((item) => (
                  <li key={item.label}>
                    <Link
                      to={item.to}
                      hash={"hash" in item ? item.hash : undefined}
                      className={linkRow("info")}
                    >
                      {item.label}
                      <ArrowUpRight className={arrow("info")} />
                    </Link>
                  </li>
                ))}
              </ul>
            </ToneGlassSection>
          </nav>

          {/* Tournament: gold */}
          <ToneGlassSection
            tone="gold"
            icon={<ToneIcon d={ICONS.trophy} />}
            title="Tournament"
            description="Season at a glance"
            className="rounded-card"
          >
            <ul className="grid gap-2">
              <li>
                <Link to="/matches" className={linkRow("gold")}>
                  Fixtures &amp; results
                  <ArrowUpRight className={arrow("gold")} />
                </Link>
              </li>
              <li>
                <Link to="/standings" className={linkRow("gold")}>
                  Season standings
                  <ArrowUpRight className={arrow("gold")} />
                </Link>
              </li>
              <li>
                <Link to="/news" className={linkRow("gold")}>
                  Latest news
                  <ArrowUpRight className={arrow("gold")} />
                </Link>
              </li>
              <li>
                <Link
                  to="/"
                  hash="active-sponsors"
                  className={linkRow("gold")}
                >
                  Our sponsors
                  <ArrowUpRight className={arrow("gold")} />
                </Link>
              </li>
            </ul>
          </ToneGlassSection>
        </div>

        {/* Bottom bar: accent */}
        <div
          className={
            "relative mt-5 flex flex-col gap-3 overflow-hidden rounded-card border px-5 py-4 text-xs sm:flex-row sm:items-center sm:justify-between " +
            TONES.accent.glass
          }
        >
          <div
            aria-hidden="true"
            className={"pointer-events-none absolute inset-0 " + TONES.accent.glow}
          />
          <p className="relative text-muted">
            © {year} {APP_CONFIG.name} ({APP_CONFIG.shortName}). All rights reserved.
          </p>
          <p className={"relative font-semibold " + TONES.accent.text}>
            Built for the {APP_CONFIG.shortName} Football Community.
          </p>
        </div>
      </div>
    </footer>
  );
}