import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { ICONS, TONES, ToneHeader, ToneIcon } from "@/components/ui/Tones";
import { readTeam } from "@/components/matches/MatchTeamBadge";
import type { Season } from "@/types/season.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import type { Asset } from "@/types/api.types";
import { STAGE_LABEL } from "@/utils/matchDetails";
import { formatDate, formatTime } from "@/utils/formatDate";

interface MatchDetailsHeaderProps {
  match: SeasonMatch;
  groupName: string | null;
  venueName: string | null;
  venueImage: Asset | null;
  season: Season | undefined;
  seasonId: string;
  adminMode: boolean;
  isAdmin: boolean;
  fixtureManagementHint: string | null;
  seasonDateRange: string;
  showEdit: boolean;
  onEditFixture: () => void;
}

/**
 * The poster sits on a dark green overlay in BOTH themes (pitch-b is the same
 * in light and dark), so text on it is always `primary-fg`, and highlights are
 * solid fills (`bg-accent text-accent-fg`, `bg-gold text-gold-fg`,
 * `bg-primary text-primary-fg`) whose contrast flips correctly with the theme.
 */
const GLASS =
  "border border-primary-fg/20 bg-pitch-b/5 text-primary-fg backdrop-blur-md";

// Soft top-left sheen for the two info cards.
const SHEEN = "bg-linear-to-br from-primary-fg/10 via-transparent to-transparent";

// Small inner pill used inside the info cards.
const INNER_PILL =
  "inline-flex min-w-0 items-center gap-1.5 rounded-xl bg-primary-fg/10 py-1 pl-1 pr-2.5 text-xs font-semibold @sm:text-sm";

// Crest ring + glow per side (theme tokens only; class strings written in full).
const CREST_RING = {
  home: "bg-[conic-gradient(from_160deg,var(--csl-accent),var(--csl-primary),var(--csl-primary-fg),var(--csl-accent))]",
  away: "bg-[conic-gradient(from_160deg,var(--csl-gold),var(--csl-accent),var(--csl-primary-fg),var(--csl-gold))]",
} as const;
const CREST_GLOW = {
  home: "bg-primary/60",
  away: "bg-gold/40",
} as const;

export function MatchDetailsHeader({
  match,
  groupName,
  venueName,
  venueImage,
  season: selectedSeason,
  seasonId,
  adminMode,
  isAdmin,
  fixtureManagementHint,
  seasonDateRange,
  showEdit,
  onEditFixture,
}: MatchDetailsHeaderProps) {
  const tBack = TONES.accent; //   back link
  const tHint = TONES.info; //     admin hint
  const tEdit = TONES.success; //  edit fixture card

  const home = readTeam(match.homeSeasonTeamRef, "Home");
  const away = readTeam(match.awaySeasonTeamRef, "Away");
  const isLive = match.status === "live";
  const isCancelled = match.status === "cancelled";
  const statusLabel = match.status
    .split("_")
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(" ");

  // Team crest: gradient ring + glow + pitch-green plate. Falls back to initials.
  const renderCrest = (team: ReturnType<typeof readTeam>, side: "home" | "away") => {
    const initials = team.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase();
    return (
      <div className="relative shrink-0">
        <span
          aria-hidden="true"
          className={"absolute -inset-2 rounded-full blur-2xl " + CREST_GLOW[side]}
        />
        <div
          className={
            "relative h-16 w-16 rounded-full p-0.75 shadow-glass @sm:h-24 @sm:w-24 @3xl:h-28 @3xl:w-28 " +
            CREST_RING[side]
          }
        >
          <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-linear-to-b from-pitch-a/50 to-pitch-b/50 p-2 ring-1 ring-inset ring-primary-fg/20 @sm:p-3">
            {team.logo ? (
              <img
                src={team.logo}
                alt={`${team.name} logo`}
                className="h-full w-full object-contain drop-shadow-lg"
              />
            ) : (
              <span className="font-display text-xl text-primary-fg @sm:text-3xl">
                {initials}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Slanted name block. Text is aligned toward the centre, where the crests sit.
  const renderName = (team: ReturnType<typeof readTeam>, side: "home" | "away") => (
    <div
      className={
        "relative min-w-0 -skew-x-12 rounded-2xl border border-primary-fg/25 shadow-glass " +
        (side === "home" ? "bg-primary text-primary-fg" : "bg-accent text-accent-fg")
      }
    >
      <div
        className={
          "skew-x-12 px-5 py-3 @sm:px-7 @sm:py-4 " +
          (side === "home" ? "text-center @2xl:text-right" : "text-center @2xl:text-left")
        }
      >
        <p className="min-w-0 wrap-break-word font-display text-xl leading-tight @sm:text-2xl @3xl:text-3xl">
          {team.name}
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Link to Matches Page */}
      <Link
        to={adminMode ? "/admin/matches" : "/matches"}
        search={{ seasonId }}
        className={`inline-flex items-center gap-1.5 rounded-full border py-1.5 pl-2.5 pr-3.5 text-sm font-semibold backdrop-blur-md transition-colors hover:bg-accent/20 ${tBack.pill}`}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
        Back to Matches
      </Link>

      {/* Match Info Banner: matchday poster */}
      <section aria-label="Match information" className="@container mt-3">
        <div className="relative isolate overflow-hidden rounded-4xl border border-primary/40 shadow-glass">
          {/* ── Backdrop: venue photo, or the pitch ─────────────────── */}
          {venueImage ? (
            <img
              src={venueImage.url}
              alt={venueName ? `${venueName} ground` : "Match venue"}
              className="absolute inset-0 -z-30 h-full w-full object-cover"
            />
          ) : (
            <div aria-hidden="true" className="pitch-stripes absolute inset-0 -z-30" />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-20 bg-linear-to-b from-pitch-b/80 via-pitch-b/15 to-pitch-b/55"
          />
          {/* floodlights */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-20 -top-24 -z-10 h-72 w-72 rounded-full bg-primary-fg/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-24 -z-10 h-72 w-72 rounded-full bg-primary-fg/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-32 left-1/2 -z-10 h-64 w-[70%] -translate-x-1/2 rounded-full bg-accent/30 blur-3xl"
          />
          {/* diagonal band */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 hidden w-44 -translate-x-1/2 -skew-x-12 bg-primary-fg/[0.07] @2xl:block"
          />
          {/* giant outlined match number */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 flex select-none items-center justify-center overflow-hidden"
          >
            <span className="font-display text-[8rem] leading-none text-transparent opacity-20 [-webkit-text-stroke-color:var(--csl-primary-fg)] [-webkit-text-stroke-width:2px] @sm:text-[11rem] @3xl:text-[14rem]">
              {match.matchNumber}
            </span>
          </div>

          <div className="px-4 py-4 sm:px-6 sm:py-5">
            {/* Top row: season (left) · stage headline (centre) · schedule (right) */}
            <div className="grid gap-3 @3xl:grid-cols-[1fr_auto_1fr] @3xl:items-start">
              {/* Season + status */}
              {selectedSeason ? (
                <div
                  className={`flex min-w-0 items-center gap-3 rounded-2xl p-2.5 pr-4 @3xl:justify-self-start ${GLASS} ${SHEEN}`}
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gold text-gold-fg shadow-glass ring-2 ring-gold/30">
                    <ToneIcon d={ICONS.trophy} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <h2 className="min-w-0 truncate font-display text-sm leading-tight sm:text-base">
                        {selectedSeason.name}
                      </h2>
                      <span
                        aria-label={`Season status: ${selectedSeason.status}`}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary-fg/10 px-2 py-0.5 text-[10px] font-semibold capitalize @sm:text-[11px]"
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            selectedSeason.status === "active"
                              ? "bg-success"
                              : selectedSeason.status === "upcoming"
                                ? "bg-info"
                                : selectedSeason.status === "completed"
                                  ? "bg-muted"
                                  : selectedSeason.status === "archived"
                                    ? "bg-warning"
                                    : "bg-line"
                          }`}
                        />
                        {selectedSeason.status}
                      </span>
                    </div>
                    <p className="truncate text-[11px] opacity-80 sm:text-xs">
                      Season {selectedSeason.year} · Edition {selectedSeason.seasonNumber}
                    </p>
                    <p className="truncate text-[11px] font-semibold sm:text-xs">
                      {seasonDateRange}
                    </p>
                  </div>
                </div>
              ) : (
                <div aria-hidden="true" className="hidden @3xl:block" />
              )}

              {/* Headline: stage */}
              <div className="text-center">
                <p className="font-display text-3xl uppercase tracking-wide text-primary-fg drop-shadow-lg @sm:text-4xl @3xl:text-5xl">
                  {STAGE_LABEL[match.stage]}
                </p>
                <span aria-hidden="true" className="mx-auto mt-2 block h-1 w-14 rounded-full bg-gold" />
                <p className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm font-semibold text-primary-fg/90">
                  <span>
                    Match {match.matchNumber} · Round {match.roundNumber}
                  </span>
                  {groupName ? (
                    <span className={`rounded-full px-3 py-0.5 text-xs ${GLASS}`}>{groupName}</span>
                  ) : null}
                </p>
              </div>

              {/* Match schedule */}
              <div
                className={`flex min-w-0 max-w-full flex-col gap-1.5 rounded-2xl p-2.5 @3xl:justify-self-end ${GLASS} ${SHEEN}`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={INNER_PILL}>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg">
                      <ToneIcon d={ICONS.calendar} />
                    </span>
                    {formatDate(match.kickoffAt)}
                  </span>
                  <span className={INNER_PILL}>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gold text-gold-fg">
                      <ToneIcon d={ICONS.clock} />
                    </span>
                    {formatTime(match.kickoffAt)}
                  </span>
                </div>
                {venueName ? (
                  <span className={INNER_PILL}>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-fg">
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
                        <circle cx="12" cy="9.5" r="2.5" />
                      </svg>
                    </span>
                    <span className="min-w-0 wrap-break-word">{venueName}</span>
                  </span>
                ) : null}
              </div>
            </div>

            {/* Teams: names on the outside, crests + VS in the middle */}
            <div className="mt-4 grid gap-3 @sm:mt-5 @2xl:grid-cols-[1fr_auto_1fr] @2xl:items-center @2xl:gap-6">
              {renderName(home, "home")}

              <div className="relative z-10 order-first flex items-center justify-center gap-3 @sm:gap-5 @2xl:order-0">
                {renderCrest(home, "home")}

                <div className="flex flex-col items-center gap-1.5">
                  <span className="bg-linear-to-b from-primary-fg to-primary-fg/55 bg-clip-text font-display text-4xl leading-none tracking-wider text-transparent drop-shadow-lg @sm:text-5xl">
                    VS
                  </span>
                  <span className="-skew-x-12 rounded-lg bg-gold px-3 py-0.5 text-gold-fg shadow-glass">
                    <span className="block skew-x-12 font-display text-base @sm:text-xl">
                      {formatTime(match.kickoffAt)}
                    </span>
                  </span>
                  <span
                    className={
                      "inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-bold " +
                      (isCancelled
                        ? "bg-gold text-gold-fg"
                        : isLive
                          ? "bg-accent text-accent-fg"
                          : GLASS)
                    }
                  >
                    {isLive ? (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-fg"
                      />
                    ) : null}
                    {statusLabel}
                  </span>
                </div>

                {renderCrest(away, "away")}
              </div>

              {renderName(away, "away")}
            </div>

          </div>
        </div>
      </section>

      {/* Fixture Management Hint (For Admin) */}
      {adminMode && isAdmin && fixtureManagementHint ? (
        <GlassCard
          className={`relative mt-3 overflow-hidden border p-4 ${tHint.glass} ${tHint.labels}`}
          role="status"
        >
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${tHint.glow}`}
          />
          <div className="relative flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${tHint.divider} ${tHint.chip}`}
              >
                <ToneIcon d={ICONS.info} />
              </span>
              <div>
                <p className={`font-semibold ${tHint.text}`}>
                  Fixture management is currently unavailable
                </p>
                <p className="mt-1 text-sm leading-6 text-muted">
                  {fixtureManagementHint}
                </p>
              </div>
            </div>
            {selectedSeason && selectedSeason.status !== "active" ? (
              <Link
                to="/admin/seasons/$seasonId"
                params={{ seasonId: selectedSeason._id }}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold backdrop-blur-md transition-colors hover:bg-info/20 ${tHint.pill}`}
              >
                Go to Selected Season
              </Link>
            ) : null}
          </div>
        </GlassCard>
      ) : null}

      {/* Edit Fixture */}
      {showEdit ? (
        <GlassCard
          className={`relative mt-3 flex flex-wrap items-center justify-between gap-3 overflow-hidden border p-4 ${tEdit.glass} ${tEdit.labels}`}
        >
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${tEdit.glow}`}
          />
          <ToneHeader
            as="h2"
            tone="success"
            className="relative"
            icon={<ToneIcon d={ICONS.edit} />}
            title="Fixture Details"
            description="Update venue, participants or other fixture information."
          />
          <Button size="sm" variant="surface" onClick={onEditFixture} className="relative">
            Edit Fixture
          </Button>
        </GlassCard>
      ) : null}
    </>
  );
}