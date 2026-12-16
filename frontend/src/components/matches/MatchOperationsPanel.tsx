import { useState, type KeyboardEvent } from "react";
import { ICONS, TONES, ToneIcon, type Tone } from "@/components/ui/Tones";
import { MatchAuditHistory } from "@/components/matches/MatchAuditHistory";
import { CompletedMatchReopenSection } from "@/components/matches/CompletedMatchReopenSection";
import { MatchTieBreakingRulesSection } from "@/components/matches/MatchTieBreakingRulesSection";
import { MatchEngineCorrectionSection } from "@/components/matches/MatchEngineCorrectionSection";
import { MatchResolutionHistory } from "@/components/matches/MatchResolutionHistory";
import { MatchStatusManager } from "@/components/matches/MatchStatusManager";
import { MatchResolutionSection } from "@/components/matches/MatchResolutionSection";
import type { Season } from "@/types/season.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";

type OperationsTab =
  | "status&clock"
  | "live_corrections"
  | "completed_reopen"
  | "tie_breaking_rules"
  | "match_resolution"
  | "resolution_history"
  | "audit_history";

const TAB_ICONS: Record<OperationsTab, string> = {
  "status&clock": ICONS.clock,
  match_resolution: ICONS.flag,
  live_corrections: ICONS.wrench,
  completed_reopen: ICONS.shield,
  tie_breaking_rules: ICONS.shield,
  resolution_history: ICONS.list,
  audit_history: ICONS.note,
};

interface TabItem {
  value: OperationsTab;
  label: string;
  hint: string; // one-line helper, shown on large screens
  tone: Tone;
}

interface MatchOperationsPanelProps {
  seasonId: string;
  season: Season | undefined;
  match: SeasonMatch;
  isAdmin: boolean;
  canReopenShootout: boolean;
  onReopenShootout: () => void;
  savingShootout: boolean;
  shootoutOnFieldScoreIsLevel: boolean;
  onMatchUpdated: (match: SeasonMatch) => void;
  onReopenCompletedMatch: () => void;
  savingCompletedReopen: boolean;
}

export function MatchOperationsPanel({
  seasonId,
  season,
  match,
  isAdmin,
  canReopenShootout,
  onReopenShootout,
  savingShootout,
  shootoutOnFieldScoreIsLevel,
  onMatchUpdated,
  onReopenCompletedMatch,
  savingCompletedReopen,
}: MatchOperationsPanelProps) {
  const [activeTab, setActiveTab] = useState<OperationsTab>("status&clock");

  const isInterrupted = match.status === "cancelled" || match.status === "abandoned";
  const showResolution = isAdmin || isInterrupted || Boolean(match.resolution);
  const showResolutionHistory = (match.resolutionHistory?.length ?? 0) > 0;

  // Same conditions under which MatchEngineCorrectionSection renders (it returns null otherwise)
  const canCorrectInterruptedAttempt =
    match.status === "abandoned" &&
    (match.resolution?.decision === "pending" || match.resolution?.decision === "resume");
  const showLiveCorrections =
    isAdmin &&
    (match.status === "live" || canCorrectInterruptedAttempt) &&
    Boolean(match.actualStartedAt);
  const showCompletedReopen =
    isAdmin &&
    match.status === "completed" &&
    !match.resolution &&
    !match.tossDecision;

  const tabs: TabItem[] = [
    { value: "status&clock", label: "Status & Clock", hint: "Start, pause, phases", tone: "success" },
  ];
  if (showResolution)
    tabs.push({ value: "match_resolution", label: "Match Resolution", hint: "Committee decision", tone: "info" });
  if (showLiveCorrections)
    tabs.push({ value: "live_corrections", label: "Live Match Corrections", hint: "Fix goals and cards", tone: "accent" });
  if (showCompletedReopen)
    tabs.push({ value: "completed_reopen", label: "Reopen Completed Match", hint: "Return to Live Match tools", tone: "gold" });
  if (season)
    tabs.push({ value: "tie_breaking_rules", label: "Tie-Breaking Rules", hint: "Extra time, penalties", tone: "gold" });
  if (showResolutionHistory)
    tabs.push({ value: "resolution_history", label: "Resolution History", hint: "Past decisions", tone: "gold" });
  tabs.push({ value: "audit_history", label: "Events Audit History", hint: "Every recorded change", tone: "primary" });

  // If the selected tab disappears (e.g. the match state changed), fall back to Status
  const current: OperationsTab = tabs.some((t) => t.value === activeTab)
    ? activeTab
    : "status&clock";

  // Arrow keys / Home / End move between tabs
  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((t) => t.value === current);
    let next = index;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    setActiveTab(tabs[next].value);
    requestAnimationFrame(() =>
      document.getElementById(`ops-tab-${tabs[next].value}`)?.focus(),
    );
  };

  return (
    <>
      {isAdmin && match.status === "completed" && match.tossDecision ? (
        <aside className="mt-3 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3 text-sm text-fg" role="status">
          <p className="font-semibold">Toss-decided result is protected</p>
          <p className="mt-1 text-muted">This match was decided by Toss. Use the Withdraw Toss Decision action in Status &amp; Clock to correct an incorrect decision. Withdrawal is blocked when later knockout fixtures or Final awards already depend on the result.</p>
        </aside>
      ) : null}

      {/* Navigation tiles: 2 columns on phones, auto-fit columns on larger screens */}
      <div
        role="tablist"
        aria-label="Match Operations"
        onKeyDown={onTabKeyDown}
        className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] sm:gap-3 [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1"
      >
        {tabs.map((tab) => {
          const t = TONES[tab.tone];
          const active = tab.value === current;
          return (
            <button
              key={tab.value}
              id={`ops-tab-${tab.value}`}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => setActiveTab(tab.value)}
              className={`group relative flex min-h-14 items-center gap-2.5 overflow-hidden rounded-2xl border p-2.5 text-left backdrop-blur-xl outline-none transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:gap-3 sm:p-3 ${
                active
                  ? `${t.cardOn} shadow-glass`
                  : "border-line bg-glass hover:-translate-y-px hover:bg-glass-strong/70 active:translate-y-0 active:scale-[0.98]"
              }`}
            >
              {active ? (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 ${t.glow}`}
                />
              ) : null}

              <span
                className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                  active ? `border ${t.checkOn}` : `${t.chip} group-hover:brightness-125`
                }`}
              >
                <ToneIcon d={TAB_ICONS[tab.value]} />
              </span>

              <span className="relative min-w-0">
                <span
                  className={`block text-[13px] font-semibold leading-tight sm:text-sm ${
                    active ? "text-fg" : "text-fg/80 group-hover:text-fg"
                  }`}
                >
                  {tab.label}
                </span>
                <span className="mt-0.5 hidden text-[11px] leading-tight text-muted lg:block">
                  {tab.hint}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        aria-label={tabs.find((t) => t.value === current)?.label}
        aria-labelledby={`ops-tab-${current}`}
      >
        {current === "status&clock" ? (
          <MatchStatusManager
            seasonId={seasonId}
            match={match}
            isAdmin={isAdmin}
            canReopenShootout={canReopenShootout}
            onReopenShootout={onReopenShootout}
            savingShootout={savingShootout}
            shootoutOnFieldScoreIsLevel={shootoutOnFieldScoreIsLevel}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {current === "live_corrections" ? (
          <MatchEngineCorrectionSection
            key={`${match._id}:corrections:${match.updatedAt}`}
            seasonId={seasonId}
            match={match}
            isAdmin={isAdmin}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {current === "completed_reopen" ? (
          <CompletedMatchReopenSection
            className="mt-4"
            saving={savingCompletedReopen}
            onReopen={onReopenCompletedMatch}
          />
        ) : null}

        {current === "tie_breaking_rules" && season ? (
          <MatchTieBreakingRulesSection
            key={`${match._id}:${match.updatedAt}`}
            seasonId={seasonId}
            season={season}
            match={match}
            isAdmin={isAdmin}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {current === "match_resolution" ? (
          <MatchResolutionSection
            key={`${match._id}:resolution:${match.updatedAt}`}
            seasonId={seasonId}
            match={match}
            isAdmin={isAdmin}
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {current === "resolution_history" ? <MatchResolutionHistory match={match} /> : null}

        {current === "audit_history" ? <MatchAuditHistory match={match} /> : null}
      </div>
    </>
  );
}