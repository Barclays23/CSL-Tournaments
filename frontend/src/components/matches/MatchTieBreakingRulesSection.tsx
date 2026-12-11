import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { ICONS, TONES, ToneHeader, ToneIcon } from "@/components/ui/Tones";
import { updateSeasonTieBreakingRules } from "@/services/seasonMatchService";
import type { Season } from "@/types/season.types";
import type { MatchTieBreakingRules, SeasonMatch } from "@/types/seasonMatch.types";


function sameExtraTime(a: MatchTieBreakingRules["extraTime"], b: MatchTieBreakingRules["extraTime"]) {
  return a.isAllowed === b.isAllowed && a.durationMinutes === b.durationMinutes;
}
function sameShootout(a: MatchTieBreakingRules["penaltyShootout"], b: MatchTieBreakingRules["penaltyShootout"]) {
  return a.isAllowed === b.isAllowed;
}

export function MatchTieBreakingRulesSection({
  seasonId,
  season,
  match,
  isAdmin,
  onMatchUpdated,
}: {
  seasonId: string;
  season: Season;
  match: SeasonMatch;
  isAdmin: boolean;
  onMatchUpdated: (match: SeasonMatch) => void;
}) {
  const defaults = season.matchRules;
  const [draft, setDraft] = useState<MatchTieBreakingRules>(match.tieBreakingRules);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const groupStage = match.stage === "group";
  const extraTimeStarted = ["extra_time_first_half", "extra_time_half_time", "extra_time_second_half", "extra_time_completed", "penalty_shootout", "penalty_shootout_completed", "full_time"].includes(match.phase ?? "")
    || match.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf > 0
    || match.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf > 0
    || (match.auditHistory ?? []).some((entry) => ["phase_transition", "phase_correction"].includes(entry.action)
      && ["extra_time_first_half", "extra_time_half_time", "extra_time_second_half", "extra_time_completed"].includes(String(entry.newValue.phase ?? "")));
  const shootoutStarted = ["penalty_shootout", "penalty_shootout_completed", "full_time"].includes(match.phase ?? "")
    || Boolean(match.penaltyShootout)
    || (match.auditHistory ?? []).some((entry) => ["phase_transition", "phase_correction"].includes(entry.action)
      && ["penalty_shootout", "penalty_shootout_completed"].includes(String(entry.newValue.phase ?? "")));
  const completed = match.status === "completed" || match.phase === "full_time";
  const entireSectionLocked = !isAdmin || completed || shootoutStarted || groupStage;
  const extraTimeLocked = entireSectionLocked || extraTimeStarted;
  const shootoutLocked = entireSectionLocked;
  const extraInherited = Boolean(defaults && sameExtraTime(match.tieBreakingRules.extraTime, {
    isAllowed: defaults.extraTime.isAllowedByDefault,
    durationMinutes: defaults.extraTime.defaultDurationMinutes,
  }));
  const shootoutInherited = Boolean(defaults && sameShootout(match.tieBreakingRules.penaltyShootout, {
    isAllowed: defaults.penaltyShootout.isAllowedByDefault,
  }));
  const hasChanges = !sameExtraTime(draft.extraTime, match.tieBreakingRules.extraTime)
    || !sameShootout(draft.penaltyShootout, match.tieBreakingRules.penaltyShootout);
  const validDuration = Number.isSafeInteger(draft.extraTime.durationMinutes)
    && draft.extraTime.durationMinutes > 0 && draft.extraTime.durationMinutes % 2 === 0;
  const reasonRequired = Boolean(match.actualStartedAt);

  const save = async () => {
    if (!hasChanges || !validDuration || (reasonRequired && reason.trim().length < 3)) return;
    if (groupStage || entireSectionLocked) return;
    setSaving(true);
    try {
      const response = await updateSeasonTieBreakingRules(seasonId, match._id, {
        extraTime: extraTimeLocked ? match.tieBreakingRules.extraTime : draft.extraTime,
        penaltyShootout: shootoutLocked ? match.tieBreakingRules.penaltyShootout : draft.penaltyShootout,
      }, reason.trim() || undefined);
      onMatchUpdated(response.data);
      setDraft(response.data.tieBreakingRules);
      setReason("");
      toast.success("Tie-Breaking Rules updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update Tie-Breaking Rules");
    } finally {
      setSaving(false);
    }
  };

  // Section tones: card = info, Extra Time = accent, Penalty Shootout = gold, reason = primary
  const tCard = TONES.info;
  const tExtra = TONES.accent;
  const tPens = TONES.gold;
  const tReason = TONES.primary;

  const extraOn = draft.extraTime.isAllowed && !groupStage;
  const pensOn = draft.penaltyShootout.isAllowed && !groupStage;

  const metaPill =
    "inline-flex items-center gap-2 rounded-full border py-0.5 pl-3 pr-0.5 text-xs font-semibold backdrop-blur-md transition-colors";
  const metaOff = "border-line bg-glass text-muted";

  const stateBadge = (on: boolean) =>
    `inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
      on
        ? "bg-success text-success-fg"
        : "border border-danger/40 bg-danger/15 text-danger"
    }`;

  const CHECK = "M5 12.5l4.5 4.5L19 7.5";
  const CROSS = "M6 6l12 12M18 6L6 18";

  return (
    <CollapsibleSection
      title="Tie-Breaking Rules"
      description="Effective Extra Time and Penalty Shootout rules for this fixture."
      icon={ICONS.shield}
      tone="info"
      className="mt-4"
      meta={
        <>
        {/* Extra Time */}
        <span className={`${metaPill} ${extraOn ? TONES.accent.pill : metaOff}`}>
          <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">
            Extra Time
          </span>
          <span className={stateBadge(extraOn)}>
            <svg
              viewBox="0 0 24 24"
              className="h-3 w-3"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={extraOn ? CHECK : CROSS} />
            </svg>
            {extraOn ? "On" : "Off"}
          </span>
        </span>

        {/* Penalties */}
        <span className={`${metaPill} ${pensOn ? TONES.gold.pill : metaOff}`}>
          <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">
            Penalties
          </span>
          <span className={stateBadge(pensOn)}>
            <svg
              viewBox="0 0 24 24"
              className="h-3 w-3"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={pensOn ? CHECK : CROSS} />
            </svg>
            {pensOn ? "On" : "Off"}
          </span>
        </span>

        {/* Read only */}
        {completed ? (
          <span className={`${metaPill} pr-3 ${TONES.info.pill}`}>
            <ToneIcon d={ICONS.shield} />
            <span className="text-[10px] font-bold uppercase tracking-wider">
              Read only
            </span>
          </span>
        ) : null}
      </>
      }
    >
      {groupStage ? (
        <p className={`mt-4 rounded-xl border p-3 text-sm text-muted ${tCard.note}`} role="status">
          <span className="text-muted">Group Stage matches always finish at Regular Full Time. Extra Time and Penalty Shootout are disabled and saved as false, regardless of Season defaults.</span>
        </p>
      ) : null}

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <section className={`rounded-xl border p-3 backdrop-blur-md ${tExtra.section} ${tExtra.labels}`}>
          <div className="flex items-center justify-between gap-2">
            <ToneHeader tone="accent" icon={<ToneIcon d={ICONS.clock} />} title="Extra Time" />
            <span className={`rounded-full border px-2 py-1 text-[11px] font-semibold ${extraInherited ? "border-line bg-surface text-muted" : tExtra.pill}`}>{extraInherited ? "Inherited" : "Overridden"}</span>
          </div>
          <p className="mt-2 text-xs text-muted">Season default: {defaults?.extraTime.isAllowedByDefault ? `Allowed · ${defaults.extraTime.defaultDurationMinutes} minutes` : `Disabled · ${defaults?.extraTime.defaultDurationMinutes ?? "—"} minute default`}</p>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-accent" checked={groupStage ? false : draft.extraTime.isAllowed} disabled={extraTimeLocked || saving}
              onChange={(event) => setDraft((current) => ({ ...current, extraTime: { ...current.extraTime, isAllowed: event.target.checked } }))} />
            Allow Extra Time for this Match
          </label>
          <label className="mt-3 block text-sm">
            Effective Extra Time duration (minutes)
            <Input className={`mt-1 ${tExtra.input}`} type="number" min={2} step={2} value={draft.extraTime.durationMinutes} disabled={extraTimeLocked || saving}
              onChange={(event) => setDraft((current) => ({ ...current, extraTime: { ...current.extraTime, durationMinutes: Number(event.target.value) } }))} />
            {!validDuration ? <span className="mt-1 block text-xs font-normal text-danger">Enter a positive even whole number of minutes.</span> : null}
          </label>
          {extraTimeStarted ? <p className="mt-2 text-xs text-muted">Extra Time settings are locked because Extra Time has started.</p> : null}
        </section>

        <section className={`rounded-xl border p-3 backdrop-blur-md ${tPens.section} ${tPens.labels}`}>
          <div className="flex items-center justify-between gap-2">
            <ToneHeader tone="gold" icon={<ToneIcon d={ICONS.target} />} title="Penalty Shootout" />
            <span className={`rounded-full border px-2 py-1 text-[11px] font-semibold ${shootoutInherited ? "border-line bg-surface text-muted" : tPens.pill}`}>{shootoutInherited ? "Inherited" : "Overridden"}</span>
          </div>
          <p className="mt-2 text-xs text-muted">Season default: {defaults?.penaltyShootout.isAllowedByDefault ? "Allowed" : "Disabled"}</p>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-accent" checked={groupStage ? false : draft.penaltyShootout.isAllowed} disabled={shootoutLocked || saving}
              onChange={(event) => setDraft((current) => ({ ...current, penaltyShootout: { isAllowed: event.target.checked } }))} />
            Allow Penalty Shootout for this Match
          </label>
          {shootoutStarted ? <p className="mt-2 text-xs text-muted">Tie-Breaking Rules are locked because the Penalty Shootout has started.</p> : null}
        </section>
      </div>

      {!isAdmin ? <p className="mt-3 text-xs text-muted">Only administrators can edit Tie-Breaking Rules.</p> : null}
      {reasonRequired && !entireSectionLocked ? (
        <div className={`mt-3 rounded-xl border p-3 ${tReason.section} ${tReason.labels}`}>
          <label className="block text-sm">
            Change reason <span className="text-danger">*</span>
            <Textarea className={`mt-1 ${tReason.input}`} rows={2} maxLength={1000} value={reason} disabled={saving} onChange={(event) => setReason(event.target.value)} placeholder="Explain why the tie-breaking rules are being changed." />
            <span className="mt-1 block text-xs font-normal text-muted">Required after actual kickoff (minimum 3 characters).</span>
          </label>
        </div>
      ) : null}
      {!entireSectionLocked && (extraTimeLocked || shootoutLocked) ? <p className="mt-2 text-xs text-muted">Settings already locked by a phase transition cannot be changed by editing the other option.</p> : null}
      {isAdmin && !entireSectionLocked ? (
        <div className="mt-4 flex justify-end">
          <Button size="sm" disabled={saving || !hasChanges || !validDuration || (reasonRequired && reason.trim().length < 3)} onClick={() => void save()}>{saving ? "Saving…" : "Save Tie-Breaking Rules"}</Button>
        </div>
      ) : null}

    </CollapsibleSection>
  );
}