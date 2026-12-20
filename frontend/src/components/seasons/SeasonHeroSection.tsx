import { Settings2, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { TONES, pillClass } from "@/components/ui/Tones";
import { SeasonDetailsNote } from "@/components/seasons/SeasonDetailsNote";
import {
  getSeasonStatusLabel,
  getSeasonStatusTone,
  SeasonLifecycleStepper,
} from "@/components/seasons/SeasonDetailsPrimitives";
import type { Season } from "@/types/season.types";

/** Save as: src/components/seasons/SeasonHeroSection.tsx */
export type SeasonLifecycleAction = "upcoming" | "draft" | "active" | "complete" | "archive";

interface SeasonHeroSectionProps {
  selected: Season;
  editable: boolean;
  saving: boolean;
  hasAuctionHistory: boolean;
  hasFixtures: boolean;
  dependenciesExist: boolean;
  canReturnToPreActivation: boolean;
  activationReadinessBlockers: string[];
  upcomingReadinessBlockers: string[];
  completionReadinessBlockers: string[];
  onEdit: () => void;
  onLifecycle: (action: SeasonLifecycleAction) => void;
  onCompleteAuction: () => void;
  onReopenAuction: () => void;
  onDelete: () => void;
}

const toDateInput = (value: string | null | undefined) => (value ? value.slice(0, 10) : "");

function ReadinessNote({
  title,
  description,
  blockers,
  doneText,
}: {
  title: string;
  description: string;
  blockers: string[];
  doneText: string;
}) {
  return (
    <div className="relative mt-3">
      <SeasonDetailsNote tone={blockers.length ? "warning" : "success"}>
        <p className="font-semibold text-fg">{title}</p>
        <p className="mt-1">{description}</p>
        {blockers.length ? (
          <ul className="mt-2 list-disc space-y-0.5 pl-5">
            {blockers.map((item, index) => (
              <li key={item + index}>{item}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 font-medium text-fg">{doneText}</p>
        )}
      </SeasonDetailsNote>
    </div>
  );
}

export function SeasonHeroSection({
  selected,
  editable,
  saving,
  hasAuctionHistory,
  hasFixtures,
  dependenciesExist,
  canReturnToPreActivation,
  activationReadinessBlockers,
  upcomingReadinessBlockers,
  completionReadinessBlockers,
  onEdit,
  onLifecycle,
  onCompleteAuction,
  onReopenAuction,
  onDelete,
}: SeasonHeroSectionProps) {
  const t = TONES.primary;
  return (
    <section className={"relative overflow-hidden rounded-2xl border p-5 sm:p-6 " + t.glass}>
      <div aria-hidden="true" className={"pointer-events-none absolute inset-0 " + t.glow} />
      <div
        aria-hidden="true"
        className="pitch-stripes pointer-events-none absolute inset-x-0 top-0 h-28 opacity-20 mask-[linear-gradient(to_bottom,black,transparent)]"
      />
      <div aria-hidden="true" className="pitch-lines pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full" />

      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-primary/40 bg-primary/25 text-success backdrop-blur-md">
            <Trophy className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-3xl text-fg sm:text-4xl">{selected.name}</h2>
              <Badge tone={getSeasonStatusTone(selected.status)}>{getSeasonStatusLabel(selected.status)}</Badge>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <span className={pillClass("gold")}>Edition {selected.seasonNumber}</span>
              <span className={pillClass("info")}>{selected.year}</span>
              <span className={pillClass("accent")}>
                {selected.startDate ? toDateInput(selected.startDate) : "Start date not set"} –{" "}
                {selected.endDate ? toDateInput(selected.endDate) : "End date not set"}
              </span>
            </div>
          </div>
        </div>
        <Button variant="surface" size="sm" disabled={!editable} onClick={onEdit}>
          <Settings2 className="h-4 w-4" /> Edit configuration
        </Button>
      </div>

      <div className="relative mt-6">
        <SeasonLifecycleStepper current={selected.status} />
      </div>

      <div className={"relative mt-5 flex flex-wrap gap-2 border-t pt-4 " + t.divider}>
        {selected.status === "draft" ? (
          <Button size="sm" disabled={saving} onClick={() => onLifecycle("upcoming")}>
            Move to Upcoming
          </Button>
        ) : null}
        {selected.status === "upcoming" ? (
          <>
            <Button size="sm" variant="surface" disabled={saving || hasAuctionHistory || hasFixtures} onClick={() => onLifecycle("draft")}>
              Return to Draft
            </Button>
            {selected.auctionLifecycleStatus === "in_progress" ? (
              <Button size="sm" disabled={saving} onClick={onCompleteAuction}>
                Complete Auction
              </Button>
            ) : null}
            {selected.auctionLifecycleStatus === "completed" ? (
              <>
                <Badge tone="gold">Auction completed</Badge>
                <Button size="sm" variant="surface" disabled={saving || hasFixtures} onClick={onReopenAuction}>
                  Reopen Auction
                </Button>
              </>
            ) : null}
            <Button size="sm" disabled={saving || activationReadinessBlockers.length > 0} onClick={() => onLifecycle("active")}>
              Activate Season
            </Button>
          </>
        ) : null}
        {selected.status === "active" ? (
          <>
            <Button
              size="sm"
              variant="surface"
              disabled={saving || !canReturnToPreActivation}
              onClick={() => onLifecycle("draft")}
            >
              Return to Draft
            </Button>
            <Button
              size="sm"
              variant="surface"
              disabled={saving || !canReturnToPreActivation || upcomingReadinessBlockers.length > 0}
              onClick={() => onLifecycle("upcoming")}
            >
              Return to Upcoming
            </Button>
            <Button size="sm" variant="danger" disabled={saving} onClick={() => onLifecycle("complete")}>
              Complete Season
            </Button>
          </>
        ) : null}
        {selected.status === "completed" ? (
          <Button size="sm" disabled={saving} onClick={() => onLifecycle("archive")}>
            Archive Season
          </Button>
        ) : null}
        {selected.status === "draft" ? (
          <Button size="sm" variant="danger" disabled={saving || dependenciesExist} onClick={onDelete}>
            Delete empty Draft
          </Button>
        ) : null}
      </div>

      {selected.status === "draft" && dependenciesExist ? (
        <p className="relative mt-3 text-xs text-muted">
          Delete is unavailable because this Draft has linked teams, groups, auction lots or fixtures. Remove the unused
          setup records first.
        </p>
      ) : null}

      {selected.status === "draft" ? (
        <ReadinessNote
          title="To move this season to Upcoming"
          description="Complete the season rules, register at least two teams within the configured team limit, and finish all required group assignments."
          blockers={upcomingReadinessBlockers}
          doneText="The visible setup checks are complete."
        />
      ) : null}
      {selected.status === "upcoming" ? (
        <ReadinessNote
          title="To activate this season"
          description="The auction must be completed, the exact configured number of teams must be eligible, and every participating team must belong to a valid group."
          blockers={activationReadinessBlockers}
          doneText="The visible activation checks are complete."
        />
      ) : null}
      {selected.status === "active" && !canReturnToPreActivation ? (
        <div className="relative mt-3">
          <SeasonDetailsNote tone="warning">
            Returning this Active season to setup will keep all auction lots and the current auction status unchanged.
            You can remove all lots or reset them to Pending with zero price from the Auctions page after the rollback.
            All fixtures and their event history, awards, and completed or eliminated team records must first be cleared.
            Team registrations and unused groups can remain for further setup.
          </SeasonDetailsNote>
        </div>
      ) : null}
      {selected.status === "active" ? (
        <ReadinessNote
          title="To complete this season"
          description="Resolve all fixtures and required audit details, close pending auction work, and assign both Champions and Runner-up honours."
          blockers={completionReadinessBlockers}
          doneText="The visible completion checks are complete."
        />
      ) : null}
      {selected.status === "completed" ? (
        <div className="relative mt-3">
          <SeasonDetailsNote tone="gold">
            Archive this season after its final review. Archived seasons remain available as historical records and are
            permanently read-only.
          </SeasonDetailsNote>
        </div>
      ) : null}
    </section>
  );
}