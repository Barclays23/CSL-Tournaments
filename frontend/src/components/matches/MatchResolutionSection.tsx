import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import {
  ICONS,
  TONES,
  ToneHeader,
  ToneIcon,
  fieldClass,
  pillClass,
  type Tone,
} from "@/components/ui/Tones";
import { getVenues } from "@/services/venueService";
import { resolveSeasonMatch, resumeResolvedSeasonMatch } from "@/services/seasonMatchService";
import type { Venue } from "@/types/venue.types";
import type { ResolveSeasonMatchWrite, SeasonMatch } from "@/types/seasonMatch.types";
import { refId } from "@/utils/refs";

type Decision = ResolveSeasonMatchWrite["decision"];

function decisionLabel(decision: string): string {
  return decision.split("_").map(part => part[0]?.toUpperCase() + part.slice(1)).join(" ");
}

/* ------------------------------------------------------------------ */
/* Team helpers                                                        */
/* ------------------------------------------------------------------ */

/** A logo can be a plain URL string or an object like { url, publicId }. */
type LogoLike = string | { url?: string | null; secure_url?: string | null } | null | undefined;

function logoUrl(value: LogoLike): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value || undefined;
  return value.url || value.secure_url || undefined;
}

/**
 * Asks Cloudinary for a small, auto-format, auto-quality crop of the crest.
 * URLs that are not Cloudinary "/upload/" URLs are returned unchanged.
 */
function optimizeCloudinary(url: string, px: number): string {
  if (!url.includes("/upload/") || url.includes("/upload/f_auto")) return url;
  return url.replace("/upload/", `/upload/f_auto,q_auto,c_fit,w_${px * 2},h_${px * 2}/`);
}

type SeasonTeamLike = {
  displayName?: string;
  logo?: LogoLike;
  logoSnapshot?: LogoLike;
  team?: { name?: string; logo?: LogoLike } | string | null;
};

/**
 * Reads name + logo from a season-team ref.
 * Order: logoSnapshot.url → team.logo (string or { url }) → ref.logo
 */
function readTeam(ref: unknown, fallback: string): { name: string; logo?: string } {
  if (!ref || typeof ref === "string") return { name: fallback };
  const t = ref as SeasonTeamLike;
  const team = t.team && typeof t.team === "object" ? t.team : undefined;
  return {
    name: t.displayName ?? team?.name ?? fallback,
    logo: logoUrl(t.logoSnapshot) ?? logoUrl(team?.logo) ?? logoUrl(t.logo),
  };
}

const BADGE_SIZES = {
  sm: { cls: "h-7 w-7 text-[10px]", px: 28 },
  md: { cls: "h-10 w-10 text-xs", px: 40 },
  lg: { cls: "h-16 w-16 text-lg", px: 64 },
} as const;

function TeamBadge({ name, logo, tone, size = "md" }: {
  name: string;
  logo?: string;
  tone: Tone;
  size?: keyof typeof BADGE_SIZES;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logo]);
  const { cls, px } = BADGE_SIZES[size];
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join("") || "?";
  return (
    <span
      className={
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border font-bold " +
        cls + " " + TONES[tone].chip + " " + TONES[tone].divider
      }
    >
      {logo && !failed ? (
        <img
          src={optimizeCloudinary(logo, px)}
          alt={`${name} logo`}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain p-1"
        />
      ) : (
        initials
      )}
    </span>
  );
}

function TeamInline({ name, logo, tone }: { name: string; logo?: string; tone: Tone }) {
  return (
    <span className="inline-flex items-center gap-2">
      <TeamBadge name={name} logo={logo} tone={tone} size="sm" />
      <span className="font-semibold text-fg">{name}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Decision metadata — each choice owns a tone                         */
/* ------------------------------------------------------------------ */

const DECISION_META: Record<Decision, { tone: Tone; icon: string; title: string; hint: string }> = {
  reschedule: { tone: "info", icon: ICONS.calendar, title: "Reschedule Match", hint: "Give the cancelled fixture a new kickoff" },
  resume: { tone: "primary", icon: ICONS.clock, title: "Resume", hint: "Continue from the saved score and clock" },
  replay: { tone: "accent", icon: ICONS.flag, title: "Replay", hint: "Archive this attempt and restart at 0–0" },
  official_result: { tone: "gold", icon: ICONS.trophy, title: "Official Result", hint: "Committee awards a final score" },
  void: { tone: "success", icon: ICONS.alert, title: "Void Match", hint: "No points, goals or stats awarded" },
};

const glassBase = "relative overflow-hidden rounded-2xl border p-4 sm:p-5 ";

function Glow({ tone }: { tone: Tone }) {
  return <div aria-hidden="true" className={"pointer-events-none absolute inset-0 " + TONES[tone].glow} />;
}

function Stat({ tone, label, children }: { tone: Tone; label: string; children: ReactNode }) {
  return (
    <div className={"grid gap-1 rounded-xl border px-3 py-2.5 " + TONES[tone].cardOff}>
      <p className={"text-[11px] font-semibold uppercase tracking-[0.14em] " + TONES[tone].text}>{label}</p>
      <div className="text-sm text-fg">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

export function MatchResolutionSection({ seasonId, match, isAdmin, onMatchUpdated }: {
  seasonId: string;
  match: SeasonMatch;
  isAdmin: boolean;
  onMatchUpdated: (match: SeasonMatch) => void;
}) {
  const [decision, setDecision] = useState<Decision>(match.status === "cancelled" ? "reschedule" : "resume");
  const [reason, setReason] = useState("");
  const [kickoffAt, setKickoffAt] = useState("");
  const [venueRef, setVenueRef] = useState(refId(match.venueRef) ?? "");
  const [homeScore, setHomeScore] = useState("0");
  const [awayScore, setAwayScore] = useState("0");
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loadingVenues, setLoadingVenues] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const resolution = match.resolution ?? null;
  const isInterrupted = match.status === "cancelled" || match.status === "abandoned";
  const canDecide = isAdmin && isInterrupted && (!resolution || resolution.decision === "pending");
  const canResume = isAdmin && match.status === "abandoned" && resolution?.decision === "resume" && Boolean(resolution.scheduledAt);
  const isScheduleDecision = decision === "reschedule" || decision === "resume" || decision === "replay";

  useEffect(() => {
    if (!canDecide) return;
    let active = true;
    setLoadingVenues(true);
    getVenues("active")
      .then(response => { if (active) setVenues(response.data); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load active venues."); })
      .finally(() => { if (active) setLoadingVenues(false); });
    return () => { active = false; };
  }, [canDecide]);

  useEffect(() => {
    setVenueRef(refId(match.venueRef) ?? "");
  }, [match.venueRef]);

  const availableDecisions = useMemo<Decision[]>(() => match.status === "cancelled"
    ? ["reschedule", "official_result", "void"]
    : ["resume", "replay", "official_result", "void"], [match.status]);

  if (!isAdmin && !resolution && !isInterrupted) return null;
  if (!isAdmin && !resolution && isInterrupted) return null;
  if (!isInterrupted && !resolution) return null;

  const submit = async () => {
    const normalizedReason = reason.trim();
    if (normalizedReason.length < 3) {
      setError("Enter the committee decision reason (at least 3 characters).");
      return;
    }
    let payload: ResolveSeasonMatchWrite;
    if (isScheduleDecision) {
      if (!kickoffAt || !venueRef) {
        setError("Choose the restart date, time and an active venue.");
        return;
      }
      const date = new Date(kickoffAt);
      if (!Number.isFinite(date.getTime())) {
        setError("Enter a valid restart date and time.");
        return;
      }
      payload = { decision: decision as "reschedule" | "resume" | "replay", kickoffAt: date.toISOString(), venueRef, reason: normalizedReason };
    } else if (decision === "official_result") {
      const home = Number(homeScore), away = Number(awayScore);
      if (!Number.isSafeInteger(home) || home < 0 || !Number.isSafeInteger(away) || away < 0) {
        setError("Official scores must be non-negative whole numbers.");
        return;
      }
      payload = { decision, homeScore: home, awayScore: away, reason: normalizedReason };
    } else {
      payload = { decision: "void", reason: normalizedReason };
    }
    setSaving(true);
    setError("");
    try {
      const response = await resolveSeasonMatch(seasonId, match._id, payload);
      onMatchUpdated(response.data);
      setReason("");
      toast.success("Committee decision saved");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Unable to save the committee decision.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const resume = async () => {
    setSaving(true);
    setError("");
    try {
      const response = await resumeResolvedSeasonMatch(seasonId, match._id);
      onMatchUpdated(response.data);
      toast.success("Match continuation started");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Unable to resume the match.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const home = readTeam(match.homeSeasonTeamRef, "Home");
  const away = readTeam(match.awaySeasonTeamRef, "Away");
  const due = Boolean(resolution?.scheduledAt && new Date(resolution.scheduledAt).getTime() <= Date.now());
  const meta = DECISION_META[decision];
  const t = TONES[meta.tone];
  const hasReplayHistory = (match.replayHistory ?? []).length > 0;
  const errorBox = error ? (
    <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm font-semibold text-danger">
      {error}
    </p>
  ) : null;

  return (
    <CollapsibleSection
      title="Match Resolution"
      description="Committee decisions for cancelled or abandoned fixtures. Decisions and the original attempt remain in the match history."
      icon={ICONS.shield}
      tone="info"
      className="mt-4"
      meta={
        <span className={pillClass(resolution?.decision === "pending" || !resolution ? "gold" : "success")}>
          {resolution ? decisionLabel(resolution.decision) : "Not recorded"}
        </span>
      }
    >
      <div className="grid gap-5">
        {/* ── Fixture banner: logos + names ─────────────────────────── */}
        <div className={glassBase + TONES.primary.glass}>
          <Glow tone="primary" />
          <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row sm:text-left">
              <TeamBadge name={home.name} logo={home.logo} tone="primary" size="lg" />
              <p className="min-w-0 wrap-break-word font-display text-sm text-fg sm:text-base">{home.name}</p>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <span className={"text-xs font-bold uppercase tracking-[0.2em] " + TONES.primary.text}>VS</span>
              <span className={pillClass(match.status === "cancelled" ? "gold" : "accent")}>
                {decisionLabel(match.status)}
              </span>
            </div>
            <div className="flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row-reverse sm:text-right">
              <TeamBadge name={away.name} logo={away.logo} tone="primary" size="lg" />
              <p className="min-w-0 wrap-break-wordfont-display text-sm text-fg sm:text-base">{away.name}</p>
            </div>
          </div>
        </div>

        {/* ── Recorded decision (gold) ──────────────────────────────── */}
        {resolution ? (
          <div className={glassBase + TONES.gold.glass}>
            <Glow tone="gold" />
            <div className="relative grid gap-4">
              <div className="flex items-start justify-between gap-3">
                <ToneHeader tone="gold" icon={<ToneIcon d={ICONS.note} />} title="Committee Record" description="Saved in the match history" />
                <span className={pillClass("gold")}>{decisionLabel(resolution.decision)}</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Stat tone="gold" label="Decision">{decisionLabel(resolution.decision)}</Stat>
                {resolution.scheduledAt ? (
                  <Stat tone="gold" label="Approved restart">{new Date(resolution.scheduledAt).toLocaleString()}</Stat>
                ) : null}
                {resolution.officialResult ? (
                  <div className="sm:col-span-2">
                    <Stat tone="gold" label="Official score">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <TeamInline name={home.name} logo={home.logo} tone="gold" />
                        <span className={"font-display text-2xl tabular " + TONES.gold.text}>
                          {resolution.officialResult.homeScore} – {resolution.officialResult.awayScore}
                        </span>
                        <TeamInline name={away.name} logo={away.logo} tone="gold" />
                      </div>
                    </Stat>
                  </div>
                ) : null}
                <div className="sm:col-span-2">
                  <Stat tone="gold" label="Committee reason">{resolution.reason}</Stat>
                </div>
              </div>
              {hasReplayHistory ? (
                <div className={"grid gap-1.5 border-t pt-3 " + TONES.gold.divider}>
                  <p className={"text-[11px] font-semibold uppercase tracking-[0.14em] " + TONES.gold.text}>Archived attempts</p>
                  {(match.replayHistory ?? []).map((attempt, index) => (
                    <p
                      key={`${attempt.archivedAt}:${index}`}
                      className={"rounded-lg border px-2.5 py-1.5 text-xs text-muted " + TONES.gold.cardOff}
                    >
                      Attempt {index + 1}: {attempt.homeScore}–{attempt.awayScore} · {attempt.goals.length} goals · {attempt.cards.length} cards · archived {new Date(attempt.archivedAt).toLocaleString()}
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : isInterrupted ? (
          <div className={"rounded-2xl border p-4 text-sm backdrop-blur-xl " + TONES.gold.note}>
            <span className="font-semibold">Committee decision pending.</span>{" "}
            Original reason: {match.resolutionHistory.at(-1)?.reason ?? "Not recorded"}.
          </div>
        ) : null}

        {/* ── Decision picker: selectable tone cards ────────────────── */}
        {canDecide ? (
          <>
            <div className="grid gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">1 · Choose a decision</p>
              <div role="radiogroup" aria-label="Committee decision" className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {availableDecisions.map(option => {
                  const m = DECISION_META[option];
                  const tone = TONES[m.tone];
                  const selected = option === decision;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setDecision(option)}
                      className={
                        "group relative flex flex-col items-start gap-2 rounded-2xl border p-3.5 text-left backdrop-blur-md transition-all hover:-translate-y-0.5 " +
                        (selected ? tone.cardOn + " shadow-glass" : tone.cardOff)
                      }
                    >
                      <span className="flex w-full items-center justify-between">
                        <span className={"flex h-9 w-9 items-center justify-center rounded-xl " + tone.chip}>
                          <ToneIcon d={m.icon} />
                        </span>
                        <span
                          className={
                            "flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold " +
                            (selected ? tone.checkOn : tone.divider)
                          }
                        >
                          {selected ? "✓" : ""}
                        </span>
                      </span>
                      <span className="text-sm font-semibold text-fg">{m.title}</span>
                      <span className="text-xs leading-5 text-muted">{m.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ── Detail panel: whole panel takes the chosen tone ────── */}
            <div className="grid gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">2 · Fill in the details</p>
              <div className={glassBase + t.glass + " " + t.labels + " grid gap-4"}>
                <Glow tone={meta.tone} />
                <div className="relative grid gap-4">
                  <ToneHeader tone={meta.tone} icon={<ToneIcon d={meta.icon} />} title={meta.title} description={meta.hint} />

                  {isScheduleDecision ? (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid gap-1.5 text-sm">
                          New restart date and time
                          <Input
                            type="datetime-local"
                            className={t.input}
                            value={kickoffAt}
                            onChange={event => setKickoffAt(event.target.value)}
                          />
                        </label>
                        <label className="grid gap-1.5 text-sm">
                          Venue
                          <select
                            className={fieldClass(meta.tone, "min-h-11 w-full disabled:opacity-60")}
                            value={venueRef}
                            onChange={event => setVenueRef(event.target.value)}
                            disabled={loadingVenues}
                          >
                            <option value="">Select active venue</option>
                            {venues.map(venue => <option key={venue._id} value={venue._id}>{venue.name}{venue.location ? ` · ${venue.location}` : ""}</option>)}
                          </select>
                        </label>
                      </div>
                      <p className={"rounded-xl border p-3 text-xs " + t.note}>
                        {decision === "resume"
                          ? "The saved score, events, match phase and clock are preserved. The match remains Abandoned until the approved restart time."
                          : decision === "replay"
                            ? "The current attempt is archived and the new replay starts at 0–0 with a fresh clock."
                            : "The cancelled fixture returns to Scheduled with the new kickoff."}
                      </p>
                    </>
                  ) : null}

                  {decision === "official_result" ? (
                    <>
                      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3">
                        <label className="grid justify-items-center gap-2 text-center text-sm">
                          <TeamBadge name={home.name} logo={home.logo} tone="gold" size="lg" />
                          <span className="break-words">{home.name} score</span>
                          <Input
                            type="number"
                            min={0}
                            step={1}
                            className={t.input + " w-24 text-center text-2xl font-bold tabular"}
                            value={homeScore}
                            onChange={event => setHomeScore(event.target.value)}
                          />
                        </label>
                        <span className={"pb-3 font-display text-3xl " + t.text}>–</span>
                        <label className="grid justify-items-center gap-2 text-center text-sm">
                          <TeamBadge name={away.name} logo={away.logo} tone="gold" size="lg" />
                          <span className="break-words">{away.name} score</span>
                          <Input
                            type="number"
                            min={0}
                            step={1}
                            className={t.input + " w-24 text-center text-2xl font-bold tabular"}
                            value={awayScore}
                            onChange={event => setAwayScore(event.target.value)}
                          />
                        </label>
                      </div>
                      <p className={"rounded-xl border p-3 text-xs " + t.note}>
                        This score affects standings and team statistics. No artificial goal or scorer events are created.
                      </p>
                    </>
                  ) : null}

                  {decision === "void" ? (
                    <p className={"rounded-xl border p-3 text-xs " + t.note}>
                      This fixture will not award points, goals, matches played or player statistics.
                    </p>
                  ) : null}

                  <label className="grid gap-1.5 text-sm">
                    Committee decision reason
                    <Textarea
                      className={t.input}
                      value={reason}
                      onChange={event => setReason(event.target.value)}
                      minLength={3}
                      maxLength={1000}
                      placeholder="Record the committee decision and reason"
                    />
                  </label>

                  {errorBox}

                  <div className={"flex flex-wrap items-center justify-between gap-3 border-t pt-4 " + t.divider}>
                    <span className="text-xs text-muted">{reason.trim().length}/1000 · recorded permanently</span>
                    <Button
                      disabled={saving || (isScheduleDecision && (loadingVenues || !kickoffAt || !venueRef)) || reason.trim().length < 3}
                      onClick={() => void submit()}
                    >
                      {saving ? "Saving…" : "Save committee decision"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : null}

        {/* ── Resume (accent) ───────────────────────────────────────── */}
        {canResume ? (
          <div className={glassBase + TONES.accent.glass}>
            <Glow tone="accent" />
            <div className="relative grid gap-3">
              <div className="flex items-start justify-between gap-3">
                <ToneHeader
                  tone="accent"
                  icon={<ToneIcon d={ICONS.clock} />}
                  title="Continuation approved"
                  description={due
                    ? "The approved restart time has arrived. Start the continuation when the referee is ready."
                    : `Available from ${new Date(resolution!.scheduledAt!).toLocaleString()}.`}
                />
                <span className={pillClass(due ? "success" : "accent")}>{due ? "Ready" : "Scheduled"}</span>
              </div>
              {!canDecide ? errorBox : null}
              <div className="flex justify-end">
                <Button disabled={saving || !due} onClick={() => void resume()}>
                  {saving ? "Starting…" : "Resume Match"}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </CollapsibleSection>
  );
}