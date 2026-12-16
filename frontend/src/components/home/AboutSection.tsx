import { ArrowUpRight, MapPin, Trophy, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { PageContainer } from "@/components/layout/PageContainer";
import { TONES, pillClass } from "@/components/ui/Tones";
import type { Tone } from "@/components/ui/Tones";

type Highlight = {
  icon: LucideIcon;
  tone: Tone;
  title: string;
  description: string;
};

const highlights: Highlight[] = [
  {
    icon: Trophy,
    tone: "gold",
    title: "The competition",
    description:
      "Follow fixtures, match results and standings throughout every season.",
  },
  {
    icon: Users,
    tone: "primary",
    title: "The community",
    description:
      "Celebrate the teams, players, organizers and supporters behind CSL.",
  },
];

/* What the platform keeps in one place */
const topics = ["Teams", "Players", "Fixtures", "Results", "Standings"];

function HighlightCard({ icon: Icon, tone, title, description }: Highlight) {
  const t = TONES[tone];
  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border p-5 transition-transform duration-300 motion-reduce:transition-none sm:p-6 @2xl:hover:-translate-y-0.5 ${t.glass}`}
    >
      <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${t.glow}`} />
      {/* oversized watermark icon */}
      <Icon
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-6 -right-6 h-32 w-32 opacity-[0.07] ${t.text}`}
        strokeWidth={1.25}
      />
      <div className="relative">
        <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${t.chip}`}>
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <h3 className="mt-5 font-display text-2xl leading-tight text-fg">{title}</h3>
        <p className="mt-2 text-sm leading-6 text-muted">{description}</p>
      </div>
    </div>
  );
}

export function AboutSection() {
  const info = TONES.info;

  return (
    <section
      aria-labelledby="about-csl-heading"
      className="relative isolate mt-12 overflow-hidden border-y border-line bg-glass"
    >
      {/* ---------- BACKGROUND ---------- */}
      <div aria-hidden="true" className="pitch-lines pointer-events-none absolute inset-0 -z-10 opacity-40" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-28 -z-10 h-80 w-80 rounded-full bg-primary/15 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-24 -z-10 h-80 w-80 rounded-full bg-accent/10 blur-3xl" />

      <PageContainer className="relative py-14 sm:py-20">
        <div className="grid gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16">
          {/* LEFT: story */}
          <div className="min-w-0">
            <span className={pillClass("accent")}>
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Cherukunnu, Kerala
            </span>

            <h2
              id="about-csl-heading"
              className="mt-5 max-w-xl text-balance font-display text-4xl leading-[1.05] tracking-tight text-fg sm:text-5xl lg:text-6xl"
            >
              More than a tournament.{" "}
              <span className="bg-linear-to-r from-accent to-success bg-clip-text text-transparent">
                It's a community.
              </span>
            </h2>

            <p className="mt-6 max-w-xl text-sm leading-7 text-muted sm:text-base sm:leading-8">
              CSL Cherukunnu brings the local football community together
              through the excitement of competition, teamwork and the love of
              the game. This platform keeps the season connected in one place.
            </p>

            {/* everything kept in one place */}
            <ul className="mt-6 flex flex-wrap gap-2" aria-label="What you can find here">
              {topics.map((topic) => (
                <li key={topic} className={pillClass("info")}>
                  <span className={`h-1.5 w-1.5 rounded-full ${info.dot}`} />
                  {topic}
                </li>
              ))}
            </ul>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/matches"
                className="group inline-flex items-center gap-2 rounded-control bg-accent px-6 py-3 text-sm font-bold text-accent-fg shadow-glass transition duration-200 hover:-translate-y-px hover:brightness-110 active:translate-y-0 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Explore The Fixtures
                <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none" aria-hidden="true" />
              </Link>
              <Link
                to="/standings"
                className="inline-flex items-center gap-2 rounded-control border border-line bg-surface/60 px-6 py-3 text-sm font-semibold text-fg backdrop-blur-md transition duration-200 hover:bg-glass-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                View Standings
              </Link>
            </div>
          </div>

          {/* RIGHT: bento highlights */}
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            {highlights.map((item) => (
              <HighlightCard key={item.title} {...item} />
            ))}

            {/* wide location card */}
            <div
              className={`relative overflow-hidden rounded-2xl border p-5 sm:col-span-2 sm:p-6 ${info.glass}`}
            >
              <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${info.glow}`} />
              <div className="relative flex items-center gap-4">
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${info.chip}`}>
                  <MapPin className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-xl leading-tight text-fg">
                    Rooted in Cherukunnu
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-muted">
                    A local league, played by the neighbourhood and followed by
                    the whole town.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </PageContainer>
    </section>
  );
}