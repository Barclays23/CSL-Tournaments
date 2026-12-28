import { Avatar } from "@/components/ui/Avatar";
import { TONES } from "@/components/ui/Tones";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import type { MatchTeamDetails } from "@/utils/matchDetails";
import { groupPenaltyShootoutKicks } from "@/utils/penaltyShootout";
import { kickMeta } from "@/utils/penaltyShootoutMeta";

const iconBtnBase =
  "inline-flex h-6 w-6 items-center justify-center rounded-full border backdrop-blur-md @md:h-7 @md:w-7 transition-all duration-200 active:scale-95 @2xl:hover:scale-110";

const actionBtn =
  "group inline-flex items-center justify-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-xs font-semibold backdrop-blur-md transition-all duration-200 hover:-translate-y-px active:translate-y-0 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 @sm:gap-2 @sm:py-1.5 @sm:pl-1.5 @sm:pr-4 @sm:text-sm";

type ShootoutKick = ReturnType<typeof groupPenaltyShootoutKicks>["home"][number];
type ShootoutSide = "home" | "away";

interface ShootoutPlayer {
  readonly id: string;
  readonly name: string;
  readonly seasonTeamId: string;
}

interface ShootoutItem {
  readonly kick: ShootoutKick;
  readonly side: ShootoutSide;
  readonly playerName: string;
  readonly homeScore: number;
  readonly awayScore: number;
}

interface GoalNetIconProps {
  readonly result: string;
  readonly className?: string;
}

interface KickDotsProps {
  readonly kicks: readonly ShootoutKick[];
  readonly align: "start" | "center" | "end";
}

interface ShootoutSummaryProps {
  readonly home: MatchTeamDetails;
  readonly away: MatchTeamDetails;
  readonly homeKicks: readonly ShootoutKick[];
  readonly awayKicks: readonly ShootoutKick[];
  readonly homeScore: number;
  readonly awayScore: number;
}

interface ShootoutKickRowProps {
  readonly item: ShootoutItem;
  readonly canManage: boolean;
  readonly saving: boolean;
  readonly onEdit: (id: string) => void;
  readonly onDelete: (id: string) => void;
}

export interface PenaltyShootoutSectionProps {
  readonly match: SeasonMatch;
  readonly home: MatchTeamDetails;
  readonly away: MatchTeamDetails;
  readonly canManageShootout: boolean;
  readonly canReopenShootout: boolean;
  readonly onReopenShootout: () => void;
  readonly shootoutPlayers: ReadonlyArray<ShootoutPlayer>;
  readonly savingShootoutKick: boolean;
  readonly onAddShootoutKick: () => void;
  readonly onEditShootoutKick: (id: string) => void;
  readonly onDeleteShootoutKick: (id: string) => void;
}

/* A standard shootout is 5 kicks each; the first row always shows 5 slots. */
const MIN_KICK_SLOTS = 5;
/* Dots per row. Extra (sudden-death) kicks continue on new rows. */
const KICKS_PER_ROW = 5;

function PencilIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3 w-3 @md:h-3.5 @md:w-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3 w-3 @md:h-3.5 @md:w-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  );
}

function buildShootoutItems(
  homeKicks: readonly ShootoutKick[],
  awayKicks: readonly ShootoutKick[],
  players: ReadonlyArray<ShootoutPlayer>,
): ShootoutItem[] {
  const playerMap = new Map(players.map((player) => [player.id, player.name]));
  let runningHome = 0;
  let runningAway = 0;

  return [
    ...homeKicks.map((kick) => ({ kick, side: "home" as const })),
    ...awayKicks.map((kick) => ({ kick, side: "away" as const })),
  ]
    .sort((a, b) => a.kick.sequence - b.kick.sequence)
    .map(({ kick, side }) => {
      if (kick.result === "scored") {
        if (side === "home") runningHome += 1;
        else runningAway += 1;
      }

      return {
        kick,
        side,
        playerName: playerMap.get(kick.playerRef) ?? "Player unavailable",
        homeScore: runningHome,
        awayScore: runningAway,
      };
    });
}

/* Goal frame with a result glyph inside:
- scored = ball (green) · missed = ✕ (red) · saved = hand (red).
- The colour comes from the parent (currentColor). */
export function GoalNetIcon({
  result,
  className = "h-3 w-5.5 @md:h-3.75 @md:w-6.5",
}: GoalNetIconProps) {
  const { Icon } = kickMeta(result);
  return (
    <span className={`relative inline-flex shrink-0 ${className}`} aria-hidden="true">
      <svg
        viewBox="0 0 28 16"
        className="h-full w-full"
        fill="none"
        stroke="white"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M2.5 14.5V3.5A1.5 1.5 0 0 1 4 2h20a1.5 1.5 0 0 1 1.5 1.5v11" />
      </svg>
      <Icon
        className={`absolute left-1/2 top-[60%] h-1.75 w-1.75 -translate-x-1/2 -translate-y-1/2 @md:h-2.25 @md:w-2.25 ${
          result === "saved" ? "rotate-20" : ""
        }`}
      />
    </span>
  );
}

/* Numbered result dots for one team, 5 per row.
-  - Row 1 always shows 5 slots (empty placeholders until the kicks are taken).
-  - Later rows only show kicks that have actually been taken.
-  - Centered on narrow cards (< @xl), aligned to each team's edge on wide cards (@xl+). */
function KickDots({ kicks, align }: KickDotsProps) {
  const rowCount = Math.max(1, Math.ceil(kicks.length / KICKS_PER_ROW));
  const justify =
    align === "end"
      ? "justify-center @xl:justify-end"
      : align === "center"
        ? "justify-center"
        : "justify-center @xl:justify-start";
  const items =
    align === "end"
      ? "items-center @xl:items-end"
      : align === "center"
        ? "items-center"
        : "items-center @xl:items-start";

  const base =
    "flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold tabular @xs:h-5 @xs:w-5 @xs:text-[10px] @md:h-6 @md:w-6 @md:text-[11px]";

  return (
    <div className={`flex flex-col gap-1 ${items}`}>
      {Array.from({ length: rowCount }, (_, row) => {
        const start = row * KICKS_PER_ROW;
        const end =
          row === 0
            ? MIN_KICK_SLOTS
            : Math.min(start + KICKS_PER_ROW, kicks.length);

        return (
          <div key={`row-${row}`} className={`flex gap-0.5 @xs:gap-1 ${justify}`}>
            {Array.from({ length: end - start }, (_, col) => {
              const i = start + col;
              const kick = kicks[i];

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

              const meta = kickMeta(kick.result);
              return (
                <span
                  key={kick._id}
                  title={`${i + 1}. ${meta.label}`}
                  className={`${base} shadow-sm ${meta.dot}`}
                >
                  {i + 1}
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/* Responsive split versus banner:
- Narrow (< @xl):
-   [ logo ]     PENALTIES     [ logo ]
-   [ name ]       5 - 5       [ name ]
-   -----------------------------------
-   [ ● ● ● ● ● ]   |   [ ● ● ● ● ● ]
-
- Wide (@xl+):
-   [ logo ] name      PENALTIES      name [ logo ]
-            ● ● ● ●     5 - 5     ● ● ● ●
*/
function ShootoutSummary({
  home,
  away,
  homeKicks,
  awayKicks,
  homeScore,
  awayScore,
}: ShootoutSummaryProps) {
  const homeLead = homeScore > awayScore;
  const awayLead = awayScore > homeScore;

  return (
    <div className="relative overflow-hidden rounded-xl border border-accent/20 bg-surface/40">
      {/* Tinted halves */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 grid grid-cols-2"
      >
        <div className="bg-linear-to-r from-primary/25 to-transparent" />
        <div className="bg-linear-to-l from-info/25 to-transparent" />
      </div>

      <div className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 px-2 py-3 @sm:gap-x-3 @sm:px-4 @sm:py-4 @xl:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)_auto] @xl:gap-x-3 @xl:gap-y-1.5">
        {/* HOME LOGO */}
        <span className="col-start-1 row-start-1 h-10 w-10 shrink-0 justify-self-center rounded-xl bg-primary/15 p-1 ring-1 ring-primary/40 @sm:h-11 @sm:w-11 @xl:row-span-2 @xl:h-12 @xl:w-12 @xl:self-center">
          <Avatar
            name={home.name}
            asset={home.logo}
            className="h-full w-full rounded-lg bg-transparent object-contain ring-0 [&_img]:h-full [&_img]:w-full [&_img]:object-contain"
          />
        </span>

        {/* HOME NAME */}
        <p className="col-start-1 row-start-2 line-clamp-2 min-w-0 wrap-break-word text-center text-[11px] font-semibold leading-tight text-fg @sm:text-xs @md:text-sm @xl:col-start-2 @xl:row-start-1 @xl:self-end @xl:text-left">
          {home.name}
        </p>

        {/* CENTER: score capsule */}
        <div className="col-start-2 row-span-2 row-start-1 flex shrink-0 flex-col items-center justify-center gap-1 px-1 @xl:col-start-3 @xl:px-2">
          <span className="whitespace-nowrap text-[9px] font-bold uppercase tracking-[0.14em] text-muted @sm:text-[10px] @sm:tracking-[0.16em]">
            Penalties
          </span>
          <span className="inline-flex items-center whitespace-nowrap rounded-full border border-accent/35 bg-glass-strong px-2.5 py-1 font-display text-lg leading-none tabular shadow-sm @sm:px-3.5 @sm:text-xl @md:px-4 @md:text-2xl">
            <span className={homeLead ? "text-accent" : "text-fg"}>
              {homeScore}
            </span>
            <span className="mx-1 text-faint @sm:mx-1.5 @md:mx-2">-</span>
            <span className={awayLead ? "text-accent" : "text-fg"}>
              {awayScore}
            </span>
          </span>
        </div>

        {/* AWAY LOGO */}
        <span className="col-start-3 row-start-1 h-10 w-10 shrink-0 justify-self-center rounded-xl bg-info/15 p-1 ring-1 ring-info/40 @sm:h-11 @sm:w-11 @xl:col-start-5 @xl:row-span-2 @xl:h-12 @xl:w-12 @xl:self-center">
          <Avatar
            name={away.name}
            asset={away.logo}
            className="h-full w-full rounded-lg bg-transparent object-contain ring-0 [&_img]:h-full [&_img]:w-full [&_img]:object-contain"
          />
        </span>

        {/* AWAY NAME */}
        <p className="col-start-3 row-start-2 line-clamp-2 min-w-0 wrap-break-word text-center text-[11px] font-semibold leading-tight text-fg @sm:text-xs @md:text-sm @xl:col-start-4 @xl:row-start-1 @xl:self-end @xl:text-right">
          {away.name}
        </p>

        {/* KICK DOTS: dedicated 2-column strip below @xl; slots directly under team names at @xl+ */}
        <div className="col-span-3 mt-1.5 grid grid-cols-2 items-start divide-x divide-line/40 border-t border-line/40 pt-2.5 @xl:contents @xl:divide-x-0">
          <div className="flex min-w-0 justify-center pr-1.5 @sm:pr-2 @xl:col-start-2 @xl:row-start-2 @xl:justify-start @xl:self-start @xl:border-0 @xl:p-0">
            <KickDots kicks={homeKicks} align="start" />
          </div>
          <div className="flex min-w-0 justify-center pl-1.5 @sm:pl-2 @xl:col-start-4 @xl:row-start-2 @xl:justify-end @xl:self-start @xl:border-0 @xl:p-0">
            <KickDots kicks={awayKicks} align="end" />
          </div>
        </div>
      </div>
    </div>
  );
}

/* One kick, pinned to its team's outer edge:
-   HOME: [ icon ] [ player + score ] [ edit / delete ]  ........
-   AWAY: ........  [ edit / delete ] [ player + score ] [ icon ]
 */
function ShootoutKickRow({
  item,
  canManage,
  saving,
  onEdit,
  onDelete,
}: ShootoutKickRowProps) {
  const { kick, side, playerName, homeScore, awayScore } = item;
  const meta = kickMeta(kick.result);
  const isHome = side === "home";

  const handleEdit = () => onEdit(kick._id);
  const handleDelete = () => onDelete(kick._id);

  const actions = canManage ? (
    <div
      className={
        "flex shrink-0 items-center gap-1 transition-opacity duration-200 @sm:gap-1.5 @2xl:gap-1 " +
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
        onClick={handleEdit}
      >
        <PencilIcon />
      </button>
      <button
        type="button"
        disabled={saving}
        className={`${iconBtnBase} border-line bg-surface/60 text-muted hover:bg-glass-strong hover:text-danger disabled:opacity-50`}
        aria-label={`Delete kick ${kick.sequence} for ${playerName}`}
        onClick={handleDelete}
      >
        <TrashIcon />
      </button>
    </div>
  ) : null;

  const homeNumClass = isHome ? meta.text : "text-muted";
  const awayNumClass = !isHome ? meta.text : "text-muted";

  /* Result icon: always the outermost element of the row */
  const icon = (
    <span
      title={`Kick ${kick.sequence}: ${meta.label}`}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border backdrop-blur-md @sm:h-8 @sm:w-8 @md:h-9 @md:w-9 ${meta.pill}`}
    >
      <GoalNetIcon result={kick.result} />
    </span>
  );

  /* Player name + running score + result label */
  const card = (
    <div
      className={`flex min-h-5 min-w-0 flex-col justify-center @sm:min-h-6 @md:min-h-7 ${
        isHome ? "text-left" : "text-right"
      }`}
    >
      <p className="line-clamp-2 wrap-break-word text-[11px] font-semibold leading-tight text-fg @sm:text-xs @md:text-sm">
        {playerName}
        <span className="ml-1 inline-block whitespace-nowrap text-[10px] font-semibold tabular @md:text-xs">
          <span className="text-faint">(</span>
          <span className={homeNumClass}>{homeScore}</span>
          <span className="text-faint"> - </span>
          <span className={awayNumClass}>{awayScore}</span>
          <span className="text-faint">)</span>
        </span>
      </p>
      <p
        className={`text-[10px] font-medium leading-tight @sm:text-[11px] @md:text-xs ${meta.text}`}
      >
        {meta.label}
      </p>
    </div>
  );

  /* Text block + actions. Actions sit beside the text on wide screens,
- and below it on small screens. They always point toward the centre. */
  const details = (
    <div
      className={`flex min-w-0 gap-1 ${
        isHome
          ? "flex-col items-start @2xl:flex-row @2xl:items-center @2xl:gap-3"
          : "flex-col items-end @2xl:flex-row-reverse @2xl:items-center @2xl:gap-3"
      }`}
    >
      {card}
      {actions}
    </div>
  );

  return (
    <div className="group relative grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-2.5 py-1 @sm:gap-4 @md:gap-6 @md:py-1.5">
      {/* HOME: icon on the far left, text to its right */}
      <div className="flex min-w-0 items-center justify-start gap-1.5 @sm:gap-2 @md:gap-3">
        {isHome ? (
          <>
            {icon}
            {details}
          </>
        ) : null}
      </div>

      {/* AWAY: icon on the far right, text to its left */}
      <div className="flex min-w-0 items-center justify-end gap-1.5 @sm:gap-2 @md:gap-3">
        {!isHome ? (
          <>
            {details}
            {icon}
          </>
        ) : null}
      </div>
    </div>
  );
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
  if (!match.penaltyShootout && !canManageShootout) {
    return null;
  }

  const tShootout = TONES.accent;
  const shootoutKicksByTeam = groupPenaltyShootoutKicks(
    match.penaltyShootout?.kicks ?? [],
    home.id,
    away.id,
  );
  const homeKicks = [...shootoutKicksByTeam.home].sort(
    (x, y) => x.sequence - y.sequence,
  );
  const awayKicks = [...shootoutKicksByTeam.away].sort(
    (x, y) => x.sequence - y.sequence,
  );
  const shootoutItems = buildShootoutItems(homeKicks, awayKicks, shootoutPlayers);

  return (
    <section
      aria-label="Penalty Shootout"
      className="@container mt-4 rounded-xl border border-accent/25 bg-info-fg/85 bg-linear-to-b from-accent/10 to-transparent p-2.5 shadow-glass backdrop-blur-md @sm:mt-6 @sm:p-4"
    >
      <div className="mb-3 @sm:mb-4">
        <div
          className={
            canManageShootout
              ? "flex flex-wrap items-center justify-between gap-2 @md:grid @md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
              : "flex items-center justify-center"
          }
        >
          {canManageShootout ? (
            <span aria-hidden="true" className="hidden @md:block" />
          ) : null}

          <p className="text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-muted @sm:text-xs">
            Penalty Shootout
          </p>

          {canManageShootout ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onAddShootoutKick}
                disabled={savingShootoutKick}
                className={`${actionBtn} whitespace-nowrap ${tShootout.cardOff} ${tShootout.text} disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full @sm:h-7 @sm:w-7 ${tShootout.checkOn}`}
                >
                  <GoalNetIcon result="scored" className="h-3 w-5 @sm:h-3.5 @sm:w-6" />
                </span>
                Add Kick
              </button>
            </div>
          ) : null}
        </div>

        {canReopenShootout ? (
          <div className="mt-2 flex justify-center">
            <button
              type="button"
              onClick={onReopenShootout}
              disabled={savingShootoutKick}
              className={`${actionBtn} pr-3 text-xs ${tShootout.cardOff} ${tShootout.text} disabled:opacity-50`}
            >
              Reopen Penalty Shootout
            </button>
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
        <div className="relative mx-auto mt-3 max-w-2xl @sm:mt-4">
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-linear-to-b from-transparent via-line to-transparent"
          />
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
        <p className="mt-3 rounded-lg border border-dashed border-line px-2 py-4 text-center text-[10px] text-muted @sm:text-xs">
          No kicks recorded
        </p>
      )}
    </section>
  );
}