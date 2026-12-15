import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { ICONS, TONES, ToneHeader, ToneIcon, fieldClass } from "@/components/ui/Tones";
import type { MatchTimedPeriod, SeasonMatch, SeasonMatchCorrectionWrite } from "@/types/seasonMatch.types";

type Team = { id: string; name: string };
type Player = { id: string; name: string; seasonTeamId: string };
type EditableGoal = { scoringSeasonTeamRef: string; scorerPlayerRef: string | null; goalType: "normal" | "own_goal"; period: MatchTimedPeriod | null; minute: number | null; addedMinutes: number };
type EditableCard = { _id?: string; seasonTeamRef: string; playerRef: string; cardType: "yellow_card" | "red_card" | "second_yellow"; period: MatchTimedPeriod | null; minute: number | null; addedMinutes: number };
type EditableShootoutKick = NonNullable<SeasonMatchCorrectionWrite["penaltyShootout"]>["kicks"][number];

function refId(value: string | { _id: string } | null | undefined): string {
  return typeof value === "string" ? value : value?._id ?? "";
}

export function CompletedMatchCorrectionDrawer({
  open, onClose, match, home, away, players, saving, onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  match: SeasonMatch;
  home: Team;
  away: Team;
  players: Player[];
  saving: boolean;
  onSubmit: (data: SeasonMatchCorrectionWrite) => void;
}) {
  const [reason, setReason] = useState("");
  const [goals, setGoals] = useState<EditableGoal[]>(() => match.goals.map((goal) => ({
    scoringSeasonTeamRef: refId(goal.scoringSeasonTeamRef),
    scorerPlayerRef: goal.scorerPlayerRef ? refId(goal.scorerPlayerRef) : null,
    goalType: goal.goalType,
    period: goal.period ?? null,
    minute: goal.minute ?? null,
    addedMinutes: goal.addedMinutes ?? 0,
  })));
  const [teamId, setTeamId] = useState(home.id);
  const [goalType, setGoalType] = useState<"normal" | "own_goal">("normal");
  const [playerId, setPlayerId] = useState("");
  const [newGoalPeriod, setNewGoalPeriod] = useState<MatchTimedPeriod | "">("");
  const [newGoalMinute, setNewGoalMinute] = useState("");
  const [newGoalAddedMinutes, setNewGoalAddedMinutes] = useState("0");
  const [cards, setCards] = useState<EditableCard[]>(() => (match.cards ?? []).map((card) => ({
    _id: card._id,
    seasonTeamRef: refId(card.seasonTeamRef),
    playerRef: refId(card.playerRef),
    cardType: card.cardType,
    period: card.period ?? null,
    minute: card.minute ?? null,
    addedMinutes: card.addedMinutes ?? 0,
  })));
  const [newCardTeamId, setNewCardTeamId] = useState(home.id);
  const [newCardPlayerId, setNewCardPlayerId] = useState("");
  const [newCardType, setNewCardType] = useState<EditableCard["cardType"]>("yellow_card");
  const [newCardPeriod, setNewCardPeriod] = useState<MatchTimedPeriod | "">("");
  const [newCardMinute, setNewCardMinute] = useState("");
  const [newCardAddedMinutes, setNewCardAddedMinutes] = useState("0");
  const [shootout, setShootout] = useState<SeasonMatchCorrectionWrite["penaltyShootout"]>(() => match.penaltyShootout ? { ...match.penaltyShootout, kicks: match.penaltyShootout.kicks.map((kick) => ({ ...kick })) } : null);
  const [newKickTeamId, setNewKickTeamId] = useState(home.id);
  const [newKickPlayerId, setNewKickPlayerId] = useState("");
  const [newKickResult, setNewKickResult] = useState<"scored" | "missed" | "saved">("scored");
  const eligibleNewKickPlayers = useMemo(
    () => players.filter((player) => player.seasonTeamId === newKickTeamId),
    [players, newKickTeamId],
  );
  const addShootoutKick = () => {
    if (!shootout || !eligibleNewKickPlayers.some((player) => player.id === newKickPlayerId)) return;
    const sequence = Math.max(0, ...shootout.kicks.map((kick, index) => kick.sequence ?? index + 1)) + 1;
    setShootout({
      ...shootout,
      kicks: [...shootout.kicks, {
        sequence,
        seasonTeamRef: newKickTeamId,
        playerRef: newKickPlayerId,
        result: newKickResult,
      }],
    });
    setNewKickPlayerId("");
    setNewKickResult("scored");
  };
  const updateShootoutKick = (index: number, patch: Partial<EditableShootoutKick>) => {
    if (!shootout) return;
    setShootout({
      ...shootout,
      kicks: shootout.kicks.map((kick, itemIndex) => itemIndex === index ? { ...kick, ...patch } : kick),
    });
  };
  const removeShootoutKick = (index: number) => {
    if (!shootout) return;
    setShootout({ ...shootout, kicks: shootout.kicks.filter((_, itemIndex) => itemIndex !== index) });
  };

  const playerTeamId = goalType === "normal" ? teamId : teamId === home.id ? away.id : home.id;
  const eligibleCardPlayers = useMemo(() => players.filter((player) => player.seasonTeamId === newCardTeamId), [players, newCardTeamId]);
  const addCard = () => {
    if (!newCardPlayerId || !newCardPeriod || !Number.isSafeInteger(Number(newCardMinute)) || Number(newCardMinute) <= 0 || !Number.isSafeInteger(Number(newCardAddedMinutes)) || Number(newCardAddedMinutes) < 0) return;
    setCards((current) => [...current, { seasonTeamRef: newCardTeamId, playerRef: newCardPlayerId, cardType: newCardType, period: newCardPeriod, minute: Number(newCardMinute), addedMinutes: Number(newCardAddedMinutes) }]);
    setNewCardPlayerId(""); setNewCardPeriod(""); setNewCardMinute(""); setNewCardAddedMinutes("0");
  };
  const eligiblePlayers = useMemo(() => players.filter((player) => player.seasonTeamId === playerTeamId), [players, playerTeamId]);

  const addGoal = () => {
    if (!teamId || !newGoalPeriod || !Number.isSafeInteger(Number(newGoalMinute)) || Number(newGoalMinute) <= 0
      || !Number.isSafeInteger(Number(newGoalAddedMinutes)) || Number(newGoalAddedMinutes) < 0
      || (goalType === "normal" && !playerId)) return;
    const periodLength = newGoalPeriod.startsWith("extra_time_") ? match.tieBreakingRules.extraTime.durationMinutes / 2 : match.matchDurationMinutes / 2;
    const periodBase = newGoalPeriod === "first_half" ? 0
      : newGoalPeriod === "second_half" ? match.matchDurationMinutes / 2
        : newGoalPeriod === "extra_time_first_half" ? match.matchDurationMinutes
          : match.matchDurationMinutes + match.tieBreakingRules.extraTime.durationMinutes / 2;
    const boundary = periodBase + periodLength;
    if (Number(newGoalMinute) <= periodBase || Number(newGoalMinute) > boundary
      || (Number(newGoalAddedMinutes) > 0 && Number(newGoalMinute) !== boundary)) return;
    setGoals((current) => [...current, {
      scoringSeasonTeamRef: teamId,
      scorerPlayerRef: playerId || null,
      goalType,
      period: newGoalPeriod,
      minute: Number(newGoalMinute),
      addedMinutes: Number(newGoalAddedMinutes),
    }]);
    setPlayerId("");
    setNewGoalPeriod("");
    setNewGoalMinute("");
    setNewGoalAddedMinutes("0");
  };

  const submit = () => {
    const trimmed = reason.trim();
    if (trimmed.length < 3) return;
    onSubmit({
      reason: trimmed,
      goals,
      cards,
      penaltyShootout: shootout,
    });
  };

  const tWarn = TONES.gold;
  const tGoals = TONES.success;
  const tRow = TONES.primary;
  const tNew = TONES.info;
  const tShoot = TONES.accent;
  const tReason = TONES.gold;

  return (
    <Drawer open={open} title="Correct completed match" description="This is an audited correction. The original result will be retained in the correction history." onClose={onClose}>
      <div className="grid gap-5">
        <div className={`flex items-start gap-3 rounded-2xl border p-3 text-sm text-muted backdrop-blur-xl ${tWarn.section}`}>
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tWarn.chip}`}><ToneIcon d={ICONS.alert} /></span>
          <div className="min-w-0">
            Current recorded score: <strong className="text-fg">{match.goals.filter((goal) => refId(goal.scoringSeasonTeamRef) === home.id).length} - {match.goals.filter((goal) => refId(goal.scoringSeasonTeamRef) === away.id).length}</strong>
            {match.penaltyShootout ? <p className="mt-1">Penalty shootout: {match.penaltyShootout.homeTeamScore} - {match.penaltyShootout.awayTeamScore} (will be retained)</p> : null}
          </div>
        </div>

        <section className={`grid gap-3 rounded-2xl border p-3 backdrop-blur-xl ${tGoals.section} ${tGoals.labels}`}>
          <div className="flex items-center justify-between">
            <ToneHeader tone="success" icon={<ToneIcon d={ICONS.flag} />} title="Correct goal events" />
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tGoals.pill}`}>{goals.length} goal(s)</span>
          </div>
          {goals.length ? <ul className="space-y-2">
            {goals.map((goal, index) => {
              const team = goal.scoringSeasonTeamRef === home.id ? home : away;
              const scorer = players.find((player) => player.id === goal.scorerPlayerRef)?.name ?? (goal.goalType === "own_goal" ? "Unspecified own goal" : "Unknown scorer");
              return <li key={index} className={`grid gap-2 rounded-xl border p-3 text-sm ${tRow.cardOff} ${tRow.labels}`}>
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0"><strong className="text-fg">{team.name}</strong><span className="block truncate text-muted">{scorer}{goal.goalType === "own_goal" ? " · Own goal" : ""}</span></span>
                  <button type="button" className="shrink-0 text-xs font-semibold text-danger" onClick={() => setGoals((current) => current.filter((_, i) => i !== index))}>Remove</button>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="grid gap-1 text-xs">Period
                    <select className={fieldClass("primary")} value={goal.period ?? ""} onChange={(event) => setGoals((current) => current.map((item, i) => i === index ? { ...item, period: (event.target.value || null) as MatchTimedPeriod|null, minute: null, addedMinutes: 0 } : item))}>
                      <option value="">Not recorded (legacy)</option><option value="first_half">First Half</option><option value="second_half">Second Half</option>
                      {match.stage !== "group" && match.tieBreakingRules.extraTime.isAllowed ? <><option value="extra_time_first_half">Extra Time First Half</option><option value="extra_time_second_half">Extra Time Second Half</option></> : null}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs">Cumulative minute
                    <input className={fieldClass("primary")} type="number" min={1} step={1} value={goal.minute ?? ""} onChange={(event) => setGoals((current) => current.map((item, i) => i === index ? { ...item, minute: event.target.value === "" ? null : Number(event.target.value) } : item))} />
                  </label>
                  <label className="grid gap-1 text-xs">Added minutes
                    <input className={fieldClass("primary")} type="number" min={0} step={1} value={goal.addedMinutes} onChange={(event) => setGoals((current) => current.map((item, i) => i === index ? { ...item, addedMinutes: Number(event.target.value) } : item))} />
                  </label>
                </div>
              </li>;
            })}
          </ul> : <p className="text-sm text-muted">No goal events. A 0-0 result is valid when competition rules allow it.</p>}

          <div className={`grid gap-2 rounded-xl border p-3 ${tNew.section} ${tNew.labels}`}>
            <ToneHeader tone="info" icon={<ToneIcon d={ICONS.edit} />} title="Add a corrected goal" />
            <label className="grid gap-1 text-xs">Team credited
              <select className={fieldClass("info")} value={teamId} onChange={(event) => { setTeamId(event.target.value); setPlayerId(""); }}>
                <option value={home.id}>{home.name}</option><option value={away.id}>{away.name}</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs">Goal type
              <select className={fieldClass("info")} value={goalType} onChange={(event) => { setGoalType(event.target.value as "normal" | "own_goal"); setPlayerId(""); }}>
                <option value="normal">Normal goal</option><option value="own_goal">Own goal</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs">{goalType === "own_goal" ? "Responsible player (optional)" : "Goal scorer"}
              <select className={fieldClass("info")} value={playerId} onChange={(event) => setPlayerId(event.target.value)}>
                <option value=""> {goalType === "own_goal" ? "Player not recorded" : "Select player"} </option>
                {eligiblePlayers.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
              </select>
            </label>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="grid gap-1 text-xs">Period
                <select className={fieldClass("info")} value={newGoalPeriod} onChange={(event) => setNewGoalPeriod(event.target.value as MatchTimedPeriod | "")}>
                  <option value="">Select period</option><option value="first_half">First Half</option><option value="second_half">Second Half</option>
                  {match.stage !== "group" && match.tieBreakingRules.extraTime.isAllowed ? <><option value="extra_time_first_half">Extra Time First Half</option><option value="extra_time_second_half">Extra Time Second Half</option></> : null}
                </select>
              </label>
              <label className="grid gap-1 text-xs">Cumulative minute
                <input className={fieldClass("info")} type="number" min={1} step={1} value={newGoalMinute} onChange={(event) => setNewGoalMinute(event.target.value)} />
              </label>
              <label className="grid gap-1 text-xs">Added minutes
                <input className={fieldClass("info")} type="number" min={0} step={1} value={newGoalAddedMinutes} onChange={(event) => setNewGoalAddedMinutes(event.target.value)} />
              </label>
            </div>
            <Button type="button" variant="surface" onClick={addGoal} disabled={!newGoalPeriod || !newGoalMinute || (goalType === "normal" && !playerId)}>Add corrected goal</Button>
          </div>
        </section>


        <section className={`grid gap-3 rounded-2xl border p-3 backdrop-blur-xl ${tGoals.section} ${tGoals.labels}`}>
          <div className="flex items-center justify-between"><ToneHeader tone="gold" icon={<ToneIcon d={ICONS.alert} />} title="Correct card events" /><span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tGoals.pill}`}>{cards.length} card(s)</span></div>
          {cards.map((card, index) => <div key={card._id ?? `new-${index}`} className={`grid gap-2 rounded-xl border p-3 ${tRow.cardOff} ${tRow.labels}`}>
            <div className="flex items-center justify-between gap-2"><strong className="text-sm text-fg">{card.cardType.replace("_", " ")}</strong><button type="button" className="text-xs font-semibold text-danger" onClick={() => setCards((current) => current.filter((_, i) => i !== index))}>Remove</button></div>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-xs">Team<select className={fieldClass("primary")} value={card.seasonTeamRef} onChange={(event) => setCards((current) => current.map((item, i) => i === index ? { ...item, seasonTeamRef: event.target.value, playerRef: "" } : item))}><option value={home.id}>{home.name}</option><option value={away.id}>{away.name}</option></select></label>
              <label className="grid gap-1 text-xs">Player<select className={fieldClass("primary")} value={card.playerRef} onChange={(event) => setCards((current) => current.map((item, i) => i === index ? { ...item, playerRef: event.target.value } : item))}><option value="">Select player</option>{players.filter((player) => player.seasonTeamId === card.seasonTeamRef || player.id === card.playerRef).map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>
              <label className="grid gap-1 text-xs">Card type<select className={fieldClass("primary")} value={card.cardType} onChange={(event) => setCards((current) => current.map((item, i) => i === index ? { ...item, cardType: event.target.value as EditableCard["cardType"] } : item))}><option value="yellow_card">Yellow</option><option value="red_card">Red</option><option value="second_yellow">Second yellow</option></select></label>
              <label className="grid gap-1 text-xs">Period<select className={fieldClass("primary")} value={card.period ?? ""} onChange={(event) => setCards((current) => current.map((item, i) => i === index ? { ...item, period: (event.target.value || null) as MatchTimedPeriod | null } : item))}><option value="">Not recorded</option><option value="first_half">First Half</option><option value="second_half">Second Half</option>{match.stage !== "group" && match.tieBreakingRules.extraTime.isAllowed ? <><option value="extra_time_first_half">Extra Time First Half</option><option value="extra_time_second_half">Extra Time Second Half</option></> : null}</select></label>
              <label className="grid gap-1 text-xs">Minute<input className={fieldClass("primary")} type="number" min={1} value={card.minute ?? ""} onChange={(event) => setCards((current) => current.map((item, i) => i === index ? { ...item, minute: event.target.value === "" ? null : Number(event.target.value) } : item))}/></label>
              <label className="grid gap-1 text-xs">Added minutes<input className={fieldClass("primary")} type="number" min={0} value={card.addedMinutes} onChange={(event) => setCards((current) => current.map((item, i) => i === index ? { ...item, addedMinutes: Number(event.target.value) } : item))}/></label>
            </div>
          </div>)}
          <div className={`grid gap-2 rounded-xl border p-3 ${tNew.section} ${tNew.labels}`}>
            <ToneHeader tone="info" icon={<ToneIcon d={ICONS.edit} />} title="Add corrected card"/>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-xs">Team<select className={fieldClass("info")} value={newCardTeamId} onChange={(event) => {setNewCardTeamId(event.target.value);setNewCardPlayerId("");}}><option value={home.id}>{home.name}</option><option value={away.id}>{away.name}</option></select></label>
              <label className="grid gap-1 text-xs">Player<select className={fieldClass("info")} value={newCardPlayerId} onChange={(event) => setNewCardPlayerId(event.target.value)}><option value="">Select player</option>{eligibleCardPlayers.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>
              <label className="grid gap-1 text-xs">Card type<select className={fieldClass("info")} value={newCardType} onChange={(event) => setNewCardType(event.target.value as EditableCard["cardType"])}><option value="yellow_card">Yellow</option><option value="red_card">Red</option><option value="second_yellow">Second yellow</option></select></label>
              <label className="grid gap-1 text-xs">Period<select className={fieldClass("info")} value={newCardPeriod} onChange={(event) => setNewCardPeriod(event.target.value as MatchTimedPeriod | "")}><option value="">Select period</option><option value="first_half">First Half</option><option value="second_half">Second Half</option>{match.stage !== "group" && match.tieBreakingRules.extraTime.isAllowed ? <><option value="extra_time_first_half">Extra Time First Half</option><option value="extra_time_second_half">Extra Time Second Half</option></> : null}</select></label>
              <label className="grid gap-1 text-xs">Minute<input className={fieldClass("info")} type="number" min={1} value={newCardMinute} onChange={(event) => setNewCardMinute(event.target.value)}/></label>
              <label className="grid gap-1 text-xs">Added minutes<input className={fieldClass("info")} type="number" min={0} value={newCardAddedMinutes} onChange={(event) => setNewCardAddedMinutes(event.target.value)}/></label>
            </div>
            <Button type="button" variant="surface" onClick={addCard} disabled={!newCardPlayerId || !newCardPeriod || !newCardMinute}>Add corrected card</Button>
          </div>
        </section>

        {match.stage !== "group" ? (
          <section className={`grid gap-2 rounded-2xl border p-3 backdrop-blur-xl ${tShoot.section} ${tShoot.labels}`}>
            <div className="flex items-center justify-between gap-2">
              <ToneHeader tone="accent" icon={<ToneIcon d={ICONS.target} />} title="Penalty shootout" />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" className="accent-accent" checked={shootout !== null} onChange={(event) => setShootout(event.target.checked ? { status: "completed", homeTeamScore: 0, awayTeamScore: 0, kicks: [] } : null)} />
                Include shootout
              </label>
            </div>
            {shootout ? (
              <>
                <p className="text-xs text-muted">Shootout totals are calculated from the individual recorded kicks. This completed-match correction preserves those kick records; normal pending kick edits are available only during the Live Penalty Shootout.</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-line bg-surface/50 p-3">
                    <p className="text-xs text-muted">{home.name} penalty score</p>
                    <p className="mt-1 font-display text-2xl font-bold tabular-nums text-fg">
                      {shootout.kicks.filter((kick) => kick.seasonTeamRef === home.id && kick.result === "scored").length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface/50 p-3">
                    <p className="text-xs text-muted">{away.name} penalty score</p>
                    <p className="mt-1 font-display text-2xl font-bold tabular-nums text-fg">
                      {shootout.kicks.filter((kick) => kick.seasonTeamRef === away.id && kick.result === "scored").length}
                    </p>
                  </div>
                </div>
                {shootout.kicks.length ? (
                  <ol className="grid gap-2">
                    {[...shootout.kicks].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0)).map((kick, index) => {
                      const teamId = kick.seasonTeamRef;
                      const eligibleKickPlayers = players.filter((player) => player.seasonTeamId === teamId || player.id === kick.playerRef);
                      return (
                        <li key={kick._id ?? `kick-${kick.sequence ?? index}`} className="grid gap-2 rounded-lg border border-line bg-surface/40 p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-muted">Kick {kick.sequence ?? index + 1}</span>
                            <button type="button" className="font-semibold text-danger" onClick={() => removeShootoutKick(index)}>Remove</button>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-3">
                            <label className="grid gap-1">Kicking team
                              <select className={fieldClass("accent")} value={kick.seasonTeamRef} onChange={(event) => updateShootoutKick(index, { seasonTeamRef: event.target.value, playerRef: "" })}>
                                <option value={home.id}>{home.name}</option>
                                <option value={away.id}>{away.name}</option>
                              </select>
                            </label>
                            <label className="grid gap-1">Player
                              <select className={fieldClass("accent")} value={kick.playerRef} onChange={(event) => updateShootoutKick(index, { playerRef: event.target.value })}>
                                <option value="">Select player</option>
                                {eligibleKickPlayers.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
                              </select>
                            </label>
                            <label className="grid gap-1">Result
                              <select className={fieldClass("accent")} value={kick.result} onChange={(event) => updateShootoutKick(index, { result: event.target.value as "scored" | "missed" | "saved" })}>
                                <option value="scored">Scored</option>
                                <option value="missed">Missed</option>
                                <option value="saved">Saved</option>
                              </select>
                            </label>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="rounded-lg border border-dashed border-line p-3 text-center text-xs text-muted">No individual kicks are recorded. Add kicks below; completed shootout totals are derived from these results.</p>
                )}
                <div className="grid gap-2 rounded-xl border border-line/70 bg-surface/40 p-3">
                  <p className="text-xs font-semibold text-fg">Add a corrected kick</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <label className="grid gap-1 text-xs">Kicking team
                      <select className={fieldClass("accent")} value={newKickTeamId} onChange={(event) => { setNewKickTeamId(event.target.value); setNewKickPlayerId(""); }}>
                        <option value={home.id}>{home.name}</option>
                        <option value={away.id}>{away.name}</option>
                      </select>
                    </label>
                    <label className="grid gap-1 text-xs">Player
                      <select className={fieldClass("accent")} value={newKickPlayerId} onChange={(event) => setNewKickPlayerId(event.target.value)}>
                        <option value="">Select player</option>
                        {eligibleNewKickPlayers.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
                      </select>
                    </label>
                    <label className="grid gap-1 text-xs">Result
                      <select className={fieldClass("accent")} value={newKickResult} onChange={(event) => setNewKickResult(event.target.value as "scored" | "missed" | "saved")}>
                        <option value="scored">Scored</option>
                        <option value="missed">Missed</option>
                        <option value="saved">Saved</option>
                      </select>
                    </label>
                  </div>
                  <Button type="button" variant="surface" onClick={addShootoutKick} disabled={!newKickPlayerId || !eligibleNewKickPlayers.some((player) => player.id === newKickPlayerId)}>
                    Add corrected kick
                  </Button>
                </div>
              </>
            ) : <p className="text-xs text-muted">No penalty shootout will be recorded. If the corrected knockout score is tied and the season requires a shootout, validation will reject the correction.</p>}
          </section>
        ) : null}

        <section className={`rounded-2xl border p-3 backdrop-blur-xl ${tReason.section} ${tReason.labels}`}>
          <label className="grid gap-1 text-sm">Mandatory correction reason
            <textarea className={fieldClass("gold", "min-h-24 rounded-xl font-normal")} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={200} placeholder="Explain why this completed match result needs correction." />
            <span className="text-xs font-normal text-muted">{reason.trim().length}/200 characters · Minimum 3</span>
          </label>
        </section>

        <div className="flex gap-2 border-t border-line pt-4">
          <Button type="button" variant="surface" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button type="button" className="flex-1" disabled={saving || reason.trim().length < 3} onClick={submit}>{saving ? "Saving correction…" : "Confirm correction"}</Button>
        </div>
      </div>
    </Drawer>
  );
}