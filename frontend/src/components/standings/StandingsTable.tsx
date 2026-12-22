import { Link } from "@tanstack/react-router";
import { Avatar } from "@/components/ui/Avatar";
import { ICONS, ToneIcon } from "@/components/ui/Tones";
import type { GroupStanding } from "@/types/statistics.types";

type RowTier = "champion" | "qualified" | "eliminated";

/** Class strings are written in full so Tailwind can detect them. */
const TIERS: Record<
  RowTier,
  {
    wash: string; // row background fade
    bar: string; // left indicator bar
    pos: string; // position number colour
    pts: string; // points colour
    tag: string; // small caption under the team name
    dot: string; // legend dot
    label: string;
  }
> = {
  champion: {
    wash: "bg-linear-to-r from-gold/20 via-gold/[0.06] to-transparent",
    bar: "bg-gold",
    pos: "text-gold",
    pts: "text-gold",
    tag: "text-gold",
    dot: "bg-gold",
    label: "Group Champion",
  },
  qualified: {
    wash: "bg-linear-to-r from-success/[0.12] via-success/[0.03] to-transparent",
    bar: "bg-success",
    pos: "text-success",
    pts: "text-success",
    tag: "text-success",
    dot: "bg-success",
    label: "Qualified",
  },
  eliminated: {
    wash: "",
    bar: "bg-danger/60",
    pos: "text-muted",
    pts: "text-fg",
    tag: "text-danger",
    dot: "bg-danger",
    label: "Eliminated",
  },
};

// Container-query based, so columns follow the card width, not the viewport.
// Narrow:  # | Team | GD | FP | Pts
// ≥ 24rem: # | Team | P | GD | FP | Pts
// ≥ 28rem: # | Team | P W D L | GD | FP | Pts
// ≥ 36rem: # | Team | P W D L GF GA | GD | FP | Pts
const GRID =
  "grid items-center gap-x-1 grid-cols-[1.5rem_minmax(0,1fr)_2.5rem_2.25rem_2.5rem] @sm:grid-cols-[1.75rem_minmax(0,1fr)_2rem_2.5rem_2.25rem_2.5rem] @md:grid-cols-[1.75rem_minmax(0,1fr)_repeat(4,1.75rem)_2.25rem_2.25rem_2.75rem] @xl:grid-cols-[2rem_minmax(0,1fr)_repeat(7,2.75rem)_2.75rem_3.5rem]";

const HIDE_BELOW_SM = "hidden @sm:block"; // P
const HIDE_BELOW_MD = "hidden @md:block"; // W D L
const HIDE_BELOW_XL = "hidden @xl:block"; // GF GA

export function StandingsTable({
  group,
  fairPlayApplicable = true,
  adminMode = false,
  currentTeamId,
}: {
  group: GroupStanding;
  fairPlayApplicable?: boolean;
  adminMode?: boolean;
  currentTeamId?: string;
}) {
  const tierOf = (row: GroupStanding["rows"][number]): RowTier =>
    row.qualified ? (row.position === 1 ? "champion" : "qualified") : "eliminated";

  return (
    <div className="@container grid gap-3">
      <div
        role="table"
        aria-label={`Standings for ${group.groupName}`}
        className="w-full min-w-0"
      >
        {/* Header */}
        <div role="rowgroup">
          <div
            role="row"
            className={`${GRID} border-b border-line px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint`}
          >
            <span role="columnheader" className="text-center">#</span>
            <span role="columnheader">Team</span>
            <span role="columnheader" className={`${HIDE_BELOW_SM} text-center`}>P</span>
            <span role="columnheader" className={`${HIDE_BELOW_MD} text-center`}>W</span>
            <span role="columnheader" className={`${HIDE_BELOW_MD} text-center`}>D</span>
            <span role="columnheader" className={`${HIDE_BELOW_MD} text-center`}>L</span>
            <span role="columnheader" className={`${HIDE_BELOW_XL} text-center`}>GF</span>
            <span role="columnheader" className={`${HIDE_BELOW_XL} text-center`}>GA</span>
            <span role="columnheader" className="text-center">GD</span>
            <span role="columnheader" className="text-center" title="Group Stage Fair Play Score; lower is better">FP</span>
            <span role="columnheader" className="text-center">Pts</span>
          </div>
        </div>

        {/* Rows */}
        <div role="rowgroup" className="mt-1.5 grid gap-1">
          {group.rows.map((row) => {
            const tier = tierOf(row);
            const t = TIERS[tier];
            const isCurrentTeam = currentTeamId === row.team._id;
            const gd = row.goalDifference;

            return (
              <div
                key={row.team._id}
                role="row"
                className={`group relative ${GRID} rounded-xl px-3 py-2.5 transition-colors hover:bg-glass-strong/60 ${t.wash} ${isCurrentTeam ? "ring-1 ring-inset ring-primary/60" : ""}`}
              >
                {/* left indicator bar */}
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-2 left-0 w-1 rounded-full ${t.bar}`}
                />

                {/* Position */}
                <span
                  role="cell"
                  aria-label={`Position ${row.position}, ${t.label}`}
                  className={`flex items-center justify-center font-display text-base tabular ${t.pos}`}
                >
                  {tier === "champion" ? <ToneIcon d={ICONS.trophy} /> : row.position}
                </span>

                {/* Team: logo + name are one link */}
                <div role="cell" className="min-w-0">
                  <Link
                    to={adminMode ? "/admin/teams/$teamId" : "/teams/$teamId"}
                    params={{ teamId: row.team._id }}
                    className="flex min-w-0 items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent @sm:gap-3"
                  >
                    <Avatar
                      name={row.team.name}
                      asset={row.team.logo}
                      className="h-8 w-8 shrink-0 rounded-xl transition-transform duration-200 group-hover:scale-105 @sm:h-9 @sm:w-9"
                    />
                    <span className="min-w-0 leading-tight">
                      <span className="line-clamp-2 wrap-break-word font-semibold text-fg transition-colors group-hover:text-accent">
                        {row.team.name}
                      </span>
                      <span
                        className={`hidden whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.14em] @md:block ${t.tag}`}
                      >
                        {t.label}
                      </span>
                      {isCurrentTeam ? (
                        <span className="block text-[9px] font-bold uppercase tracking-wide text-primary">
                          This team
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </div>

                {/* Stats */}
                <span role="cell" className={`${HIDE_BELOW_SM} text-center tabular text-muted`}>{row.played}</span>
                <span role="cell" className={`${HIDE_BELOW_MD} text-center tabular text-muted`}>{row.won}</span>
                <span role="cell" className={`${HIDE_BELOW_MD} text-center tabular text-muted`}>{row.drawn}</span>
                <span role="cell" className={`${HIDE_BELOW_MD} text-center tabular text-muted`}>{row.lost}</span>
                <span role="cell" className={`${HIDE_BELOW_XL} text-center tabular text-muted`}>{row.goalsFor}</span>
                <span role="cell" className={`${HIDE_BELOW_XL} text-center tabular text-muted`}>{row.goalsAgainst}</span>

                {/* Goal difference */}
                <span
                  role="cell"
                  className={`text-center text-sm font-semibold tabular ${
                    gd > 0 ? "text-success" : gd < 0 ? "text-danger" : "text-muted"
                  }`}
                >
                  {gd > 0 ? `+${gd}` : gd}
                </span>

                {/* Group Stage Fair Play Score */}
                <span role="cell" className="text-center text-sm font-semibold tabular text-muted" title="Group Stage Fair Play Score; lower is better">
                  {fairPlayApplicable ? (row.fairPlayScore ?? 0) : "—"}
                </span>

                {/* Points */}
                <span
                  role="cell"
                  className={`text-center font-display text-xl tabular ${t.pts}`}
                >
                  {row.points}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-muted">
        {(["champion", "qualified", "eliminated"] as const).map((tier) => (
          <li key={tier} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${TIERS[tier].dot}`} />
            {TIERS[tier].label}
          </li>
        ))}
      </ul>
    </div>
  );
}