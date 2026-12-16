import { Avatar } from "@/components/ui/Avatar";
import { TONES } from "@/components/ui/Tones";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import type { MatchTeamDetails } from "@/utils/matchDetails";
import { groupPenaltyShootoutKicks } from "@/utils/penaltyShootout";
import type { IconType } from "react-icons";
import { MdBackHand, MdClose, MdSportsSoccer } from "react-icons/md";

const iconBtnBase =
  "inline-flex h-6 w-6 items-center justify-center rounded-full border backdrop-blur-md @md:h-7 @md:w-7 transition-all duration-200 active:scale-95 @2xl:hover:scale-110";

const actionBtn =
  `group inline-flex items-center justify-center gap-2 rounded-full border py-1.5 pl-1.5 pr-4 text-sm font-semibold 
  backdrop-blur-md transition-all duration-200 hover:-translate-y-px active:translate-y-0 active:scale-[0.98] 
  focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50`;

/* A standard shootout is 5 kicks each; show empty slots until they are taken. */
const MIN_KICK_SLOTS = 5;

const PencilIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3 w-3 @md:h-3.5 @md:w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
  </svg>
);
const TrashIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3 w-3 @md:h-3.5 @md:w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </svg>
);

/* =====================================================================
 * PENALTY SHOOTOUT
 * ---------------------------------------------------------------------
 *  1. HEADER    title (left) + actions (right)
 *  2. SUMMARY   [ home logo + dots | score | away logo + dots ]
 *               Always shows at least 5 slots per team; untaken kicks are
 *               dashed placeholders, the leading team's score is highlighted.
 *  3. KICK ROWS [ home kick | result icon | away kick ] merged by `sequence`
 *               Each kick shows  Player (home - away)  + result + kick number.
 * ===================================================================== */
type ShootoutKick = ReturnType<typeof groupPenaltyShootoutKicks>["home"][number];

type ShootoutItem = {
  kick: ShootoutKick;
  side: "home" | "away";
  playerName: string;
  homeScore: number;
  awayScore: number;
};

/* goal = green · missed = red · saved = red */
const KICK_META: Record<"scored" | "missed" | "saved", {
  label: string;
  pill: string;
  text: string;
  dot: string;
  Icon: IconType;
}> = {
  scored: {
    label: "Scored",
    pill: "border-success/40 bg-success/10 text-success",
    text: "text-success",
    dot: "bg-success text-success-fg",
    Icon: MdSportsSoccer,
  },
  missed: {
    label: "Missed",
    pill: "border-danger/50 bg-danger/10 text-danger",
    text: "text-danger",
    dot: "bg-danger text-danger-fg",
    Icon: MdClose,
  },
  saved: {
    label: "Saved",
    pill: "border-danger/50 bg-danger/10 text-danger",
    text: "text-danger",
    dot: "bg-danger text-danger-fg",
    Icon: MdBackHand,
  },
};

const kickMeta = (result: string) =>
  KICK_META[result as keyof typeof KICK_META] ?? KICK_META.saved;

/* Goal frame with a result glyph inside:
 * scored = ball (green) · missed = ✕ (red) · saved = hand (red).
 * The colour comes from the parent (currentColor). */
function GoalNetIcon({ result, className = "h-3 w-5.5 @md:h-3.75 @md:w-6.5" }: { result: string; className?: string }) {
  const { Icon } = kickMeta(result);
  return (
    <span className={`relative inline-flex shrink-0 ${className}`} aria-hidden="true">
      <svg viewBox="0 0 28 16" className="h-full w-full" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2.5 14.5V3.5A1.5 1.5 0 0 1 4 2h20a1.5 1.5 0 0 1 1.5 1.5v11" />
      </svg>
      <Icon className={`absolute left-1/2 top-[60%] h-1.75 w-1.75 -translate-x-1/2 -translate-y-1/2 @md:h-2.25 @md:w-2.25 ${result === "saved" ? "rotate-20" : ""}`} />
    </span>
  );
}

/* Numbered result dots for one team, padded with empty slots up to MIN_KICK_SLOTS */
function KickDots({ kicks, align }: { kicks: ShootoutKick[]; align: "start" | "center" | "end" }) {
  const slots = Math.max(MIN_KICK_SLOTS, kicks.length);
  return (
    <div
      className={`flex flex-wrap gap-1 ${
        align === "end" ? "justify-end" : align === "center" ? "justify-center" : "justify-start"
      }`}
    >
      {Array.from({ length: slots }, (_, i) => {
        const kick = kicks[i];
        const base =
          "flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold tabular @md:h-6 @md:w-6 @md:text-[11px]";

        if (!kick) {
          return (
            <span
              key={`slot-${i}`}
              aria-hidden="true"
              className={`${base} border border-dashed border-line/70 font-medium text-faint`}
            >
              {i + 1}
            </span>
          );
        }

        return (
          <span
            key={kick._id}
            title={`${i + 1}. ${kickMeta(kick.result).label}`}
            className={`${base} shadow-sm ${kickMeta(kick.result).dot}`}
          >
            {i + 1}
          </span>
        );
      })}
    </div>
  );
}

/* Split versus banner:
 * [ logo  name                       name  logo ]
 * [       ● ● ● ● ●   PEN 3 - 4   ● ● ● ● ●     ]
 * Home half tinted primary, away half tinted info. Leader gets an accent ring. */
function ShootoutSummary({
  home,
  away,
  homeKicks,
  awayKicks,
  homeScore,
  awayScore,
}: {
  home: MatchTeamDetails;
  away: MatchTeamDetails;
  homeKicks: ShootoutKick[];
  awayKicks: ShootoutKick[];
  homeScore: number;
  awayScore: number;
}) {
  const homeLead = homeScore > awayScore;
  const awayLead = awayScore > homeScore;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-accent/20 bg-surface/40 shadow-sm">
      {/* tinted halves */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-2">
        <div className="bg-linear-to-r from-primary/25 to-transparent" />
        <div className="bg-linear-to-l from-info/25 to-transparent" />
      </div>

      <div className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-3.5 @sm:gap-4 @sm:px-5 @sm:py-5">
        {/* HOME: outer-left */}
        <div className="flex min-w-0 items-center gap-2 @sm:gap-3">
          <span
            className={`h-10 w-10 shrink-0 rounded-xl bg-primary/15 p-1 ring-1 transition-shadow @sm:h-12 @sm:w-12 ${
              homeLead ? "ring-2 ring-accent shadow-glass" : "ring-primary/40"
            }`}
          >
            <Avatar
              name={home.name}
              asset={home.logo}
              className="h-full w-full rounded-lg bg-transparent object-contain ring-0 [&_img]:h-full [&_img]:w-full [&_img]:object-contain"
            />
          </span>
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="line-clamp-2 wrap-break-word text-[11px] font-semibold leading-tight text-fg @sm:text-xs @md:text-sm">
              {home.name}
            </p>
            <KickDots kicks={homeKicks} align="start" />
          </div>
        </div>

        {/* CENTER: score capsule */}
        <div className="flex flex-col items-center gap-1.5">
          <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted @sm:text-[10px]">
            Penalties
          </span>
          <span className="inline-flex items-center rounded-full border border-accent/35 bg-glass-strong px-3.5 py-1.5 font-display text-lg leading-none tabular shadow-sm @sm:px-5 @sm:text-2xl">
            <span className={homeLead ? "text-accent" : "text-fg"}>{homeScore}</span>
            <span className="mx-1.5 text-faint @sm:mx-2.5">-</span>
            <span className={awayLead ? "text-accent" : "text-fg"}>{awayScore}</span>
          </span>
        </div>

        {/* AWAY: outer-right (mirrored) */}
        <div className="flex min-w-0 flex-row-reverse items-center gap-2 text-right @sm:gap-3">
          <span
            className={`h-10 w-10 shrink-0 rounded-xl bg-info/15 p-1 ring-1 transition-shadow @sm:h-12 @sm:w-12 ${
              awayLead ? "ring-2 ring-accent shadow-glass" : "ring-info/40"
            }`}
          >
            <Avatar
              name={away.name}
              asset={away.logo}
              className="h-full w-full rounded-lg bg-transparent object-contain ring-0 [&_img]:h-full [&_img]:w-full [&_img]:object-contain"
            />
          </span>
          <div className="flex min-w-0 flex-col items-end gap-1.5">
            <p className="line-clamp-2 wrap-break-word text-[11px] font-semibold leading-tight text-fg @sm:text-xs @md:text-sm">
              {away.name}
            </p>
            <KickDots kicks={awayKicks} align="end" />
          </div>
        </div>
      </div>
    </div>
  );
}

/* One kick, same layout as TimelineEventRow:  [ home | result icon | away ] */
function ShootoutKickRow({
  item,
  canManage,
  saving,
  onEdit,
  onDelete,
}: {
  item: ShootoutItem;
  canManage: boolean;
  saving: boolean;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const { kick, side, playerName, homeScore, awayScore } = item;
  const m = kickMeta(kick.result);

  const actions = canManage ? (
    <div
      className={
        "flex shrink-0 items-center gap-1.5 transition-opacity duration-200 @2xl:gap-1 " +
        "@2xl:[@media(hover:hover)]:opacity-0 " +
        "@2xl:[@media(hover:hover)]:group-hover:opacity-100 " +
        "@2xl:[@media(hover:hover)]:focus-within:opacity-100"
      }
    >
      <button
        type="button"
        disabled={saving}
        className={`${iconBtnBase} ${TONES.accent.iconBtn} disabled:opacity-50`}
        aria-label={`Edit kick ${kick.sequence} for ${playerName}`}
        onClick={() => onEdit(kick._id)}
      >
        <PencilIcon />
      </button>
      <button
        type="button"
        disabled={saving}
        className={`${iconBtnBase} border-line bg-surface/60 text-muted hover:bg-glass-strong hover:text-danger disabled:opacity-50`}
        aria-label={`Delete kick ${kick.sequence} for ${playerName}`}
        onClick={() => onDelete(kick._id)}
      >
        <TrashIcon />
      </button>
    </div>
  ) : null;

  const homeNumClass = side === "home" ? m.text : "text-muted";
  const awayNumClass = side === "away" ? m.text : "text-muted";

  const card = (
    <div className={`flex min-w-0 flex-col justify-center gap-0.5 ${side === "home" ? "text-right" : "text-left"} min-h-5 @sm:min-h-6 @md:min-h-7`}>
      <p className="line-clamp-2 wrap-break-word text-[11px] font-semibold leading-tight text-fg @sm:text-xs @md:text-sm">
        {playerName}
      </p>
      <p
        className={`flex flex-wrap items-center gap-x-1.5 text-[10px] font-medium leading-tight @sm:text-[11px] @md:text-xs ${
          side === "home" ? "justify-end" : "justify-start"
        }`}
      >
        <span className={m.text}>{m.label}</span>
        <span className="tabular font-semibold">
          <span className="text-faint">(</span>
          <span className={homeNumClass}>{homeScore}</span>
          <span className="text-faint"> - </span>
          <span className={awayNumClass}>{awayScore}</span>
          <span className="text-faint">)</span>
        </span>
      </p>
    </div>
  );

  const sideContent = (
    <div
      className={`flex min-w-0 max-w-full gap-1 ${
        side === "home"
          ? "flex-col-reverse items-end @2xl:flex-row @2xl:items-center @2xl:gap-2"
          : "flex-col items-start @2xl:flex-row @2xl:items-center @2xl:gap-2"
      }`}
    >
      {side === "home" ? (
        <>
          {actions}
          {card}
        </>
      ) : (
        <>
          {card}
          {actions}
        </>
      )}
    </div>
  );

  return (
    <div className="group relative grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-1.5 rounded-lg px-1 py-1.5 transition-colors duration-200 @md:gap-3 @md:py-2 @2xl:hover:bg-surface/40">
      <div className="flex min-w-0 justify-end">{side === "home" ? sideContent : null}</div>

      <div className="relative z-10 flex flex-col items-center gap-0.5">
        <span
          title={`Kick ${kick.sequence}: ${m.label}`}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full border shadow-sm backdrop-blur-md @sm:h-8 @sm:w-8 @md:h-9 @md:w-9 ${m.pill}`}
        >
          <GoalNetIcon result={kick.result} />
        </span>
        <span className="rounded-full bg-surface/80 px-1.5 text-[9px] font-semibold leading-4 tabular text-faint @md:text-[10px]">
          {kick.sequence}
        </span>
      </div>

      <div className="flex min-w-0 justify-start">{side === "away" ? sideContent : null}</div>
    </div>
  );
}

interface PenaltyShootoutSectionProps {
  match: SeasonMatch;
  home: MatchTeamDetails;
  away: MatchTeamDetails;
  canManageShootout: boolean;
  canReopenShootout: boolean;
  onReopenShootout: () => void;
  shootoutPlayers: Array<{ id: string; name: string; seasonTeamId: string }>;
  savingShootoutKick: boolean;
  onAddShootoutKick: () => void;
  onEditShootoutKick: (id: string) => void;
  onDeleteShootoutKick: (id: string) => void;
}

export function PenaltyShootoutSection({
  match,
  home,
  away,
  canManageShootout,
  canReopenShootout,
  onReopenShootout,
  shootoutPlayers,
  savingShootoutKick,
  onAddShootoutKick,
  onEditShootoutKick,
  onDeleteShootoutKick,
}: PenaltyShootoutSectionProps) {
  const tShootout = TONES.accent;
  const shootoutKicksByTeam = groupPenaltyShootoutKicks(
    match.penaltyShootout?.kicks ?? [],
    home.id,
    away.id,
  );
  const homeKicks = [...shootoutKicksByTeam.home].sort((x, y) => x.sequence - y.sequence);
  const awayKicks = [...shootoutKicksByTeam.away].sort((x, y) => x.sequence - y.sequence);
  let runningHome = 0;
  let runningAway = 0;
  const shootoutItems: ShootoutItem[] = [
    ...homeKicks.map((kick) => ({ kick, side: "home" as const })),
    ...awayKicks.map((kick) => ({ kick, side: "away" as const })),
  ]
    .sort((x, y) => x.kick.sequence - y.kick.sequence)
    .map(({ kick, side }) => {
      if (kick.result === "scored") {
        if (side === "home") runningHome++;
        else runningAway++;
      }
      return {
        kick,
        side,
        playerName: shootoutPlayers.find((player) => player.id === kick.playerRef)?.name ?? "Player unavailable",
        homeScore: runningHome,
        awayScore: runningAway,
      };
    });

  return (
    <>
      {/* Penalty shootout: round board. The totals below are deliberately
          separate from the normal-time / extra-time match score above. */}
      {match.penaltyShootout || canManageShootout ? (
        <section
          aria-label="Penalty Shootout"
          className="mt-4 rounded-2xl border border-accent/25 bg-info-fg/85 bg-linear-to-b from-accent/10 to-transparent p-3 shadow-glass backdrop-blur-md @sm:mt-6 @sm:p-5"
        >
          {/* Header: title left, actions right */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 @sm:mb-5">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${tShootout.checkOn}`}
              >
                <GoalNetIcon result="scored" className="h-3.5 w-6" />
              </span>
              <h3 className="text-xs font-semibold tracking-wide text-fg @sm:text-sm">
                Penalty shootout
              </h3>
            </div>

            {canManageShootout || canReopenShootout ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {canReopenShootout ? (
                  <button
                    type="button"
                    onClick={onReopenShootout}
                    disabled={savingShootoutKick}
                    className={`${actionBtn} !pl-3 pr-3 text-xs ${tShootout.cardOff} ${tShootout.text} disabled:opacity-50`}
                  >
                    Reopen shootout
                  </button>
                ) : null}

                {canManageShootout ? (
                  <button
                    type="button"
                    onClick={onAddShootoutKick}
                    disabled={savingShootoutKick}
                    className={`${actionBtn} ${tShootout.cardOff} ${tShootout.text} disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${tShootout.checkOn}`}>
                      <GoalNetIcon result="scored" className="h-3.5 w-6" />
                    </span>
                    Add kick
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Summary: numbered result dots + penalty score */}
          <ShootoutSummary
            home={home}
            away={away}
            homeKicks={homeKicks}
            awayKicks={awayKicks}
            homeScore={match.penaltyShootout?.homeTeamScore ?? 0}
            awayScore={match.penaltyShootout?.awayTeamScore ?? 0}
          />

          {/* Kick timeline: same look as the match event timeline */}
          {shootoutItems.length ? (
            <div className="relative mx-auto mt-4 max-w-2xl @sm:mt-5">
              <div aria-hidden="true" className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-linear-to-b from-transparent via-line to-transparent" />
              <ul className="relative flex flex-col">
                {shootoutItems.map((item) => (
                  <li key={item.kick._id}>
                    <ShootoutKickRow
                      item={item}
                      canManage={canManageShootout}
                      saving={savingShootoutKick}
                      onEdit={onEditShootoutKick}
                      onDelete={onDeleteShootoutKick}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-line px-3 py-5 text-center text-xs text-muted @sm:text-sm">
              {canManageShootout ? "No kicks yet. Use Add kick to record the first one." : "No kicks recorded"}
            </p>
          )}
        </section>
      ) : null}
    </>
  );
}