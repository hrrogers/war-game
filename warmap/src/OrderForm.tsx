import { useEffect, useState } from "react";
import type { SideView, WarUnit } from "../../server/src/war.ts";
import { areaName, dateTime, inSentence, shortName } from "./format.ts";
import { attackRoom, newDraft, planRoute, togetherHour, type Draft, type Goal, type Timing } from "./planning.ts";

type Props = { view: SideView; units: WarUnit[]; area: string; busy: boolean; send: (draft: Draft) => void; showGoal: (goal: Goal) => void };

export function OrderForm({ view, units, area, busy, send, showGoal }: Props) {
  const ours = view.controllers[area] === view.side;
  const [draft, setDraft] = useState<Draft>(() => newDraft(view, units, area));
  // The map draws the routes for this goal.
  useEffect(() => showGoal(draft.goal), [draft.goal]);
  const change = (part: Partial<Draft>) => setDraft((now) => ({ ...now, ...part }));
  const attacking = draft.goal === "seize";
  const assigned = Object.values(draft.artillery).reduce((a, b) => a + b, 0);
  const spare = view.support.artillery + units.reduce((total, u) => total + u.artillery, 0) - assigned;
  const plans = units.map((unit) => ({ unit, plan: planRoute(view, unit, area, draft.goal) }));
  const stuck = plans.filter((p) => !p.plan);
  const room = attacking ? attackRoom(view, units, area) : [];
  const name = inSentence(areaName(view, area));
  return (
    <form onSubmit={(e) => { e.preventDefault(); send(draft); }}>
      <h2>Orders for {units.length} {units.length === 1 ? "battalion" : "battalions"}</h2>
      <label>Goal
        <select value={draft.goal} onChange={(e) => change({ goal: e.target.value as Goal })}>
          {ours ? <option value="hold">Move to {name} and hold</option> : <option value="seize">Attack {name}</option>}
          {ours ? <option value="seize">Hold {name}, and retake it if lost</option> : <option value="hold">Move in once we hold {name}</option>}
        </select>
      </label>
      {!ours && attacking && (
        <label>Start
          <select value={String(draft.timing)} onChange={(e) => {
            const { value } = e.target;
            change({ timing: (value === "now" || value === "together" ? value : Number(value)) as Timing });
          }}>
            <option value="together">Together, {dateTime(view, togetherHour(view, units, area))}</option>
            <option value="now">As soon as each is ready</option>
            {Array.from({ length: 8 }, (_, i) => view.hour + 3 * (i + 1)).map((hour) => <option key={hour} value={hour}>At {dateTime(view, hour)}</option>)}
          </select>
        </label>
      )}
      <label>If it goes badly
        <select value={draft.onFailure} onChange={(e) => change({ onFailure: e.target.value as Draft["onFailure"] })}>
          <option value="withdraw">Pull back at the loss limit</option>
          <option value="hold">Fight until broken</option>
          <option value="call_reserve">Fight until broken, then send a reserve</option>
        </select>
      </label>
      {draft.onFailure !== "hold" && (
        <label>{draft.onFailure === "call_reserve" ? "Reserve's loss limit" : "Loss limit"}
          <select value={draft.maxCasualtyShare} onChange={(e) => change({ maxCasualtyShare: Number(e.target.value) })}>
            {[0.2, 0.35, 0.5].map((share) => <option key={share} value={share}>{share * 100}% killed or wounded</option>)}
          </select>
        </label>
      )}
      <label>Order lasts
        <select value={draft.lastsHours} onChange={(e) => change({ lastsHours: Number(e.target.value) })}>
          {[12, 24, 48].map((hours) => <option key={hours} value={hours}>{hours} hours</option>)}
        </select>
      </label>
      <fieldset>
        <legend>Artillery missions, {spare} left to assign</legend>
        {plans.map(({ unit, plan }) => {
          const missions = draft.artillery[unit.id] ?? 0;
          const set = (value: number) => change({ artillery: { ...draft.artillery, [unit.id]: value } });
          const label = shortName(unit);
          return (
            <div className="guns" key={unit.id}>
              <b>{label}</b>
              <span>{unit.battleId ? "After its battle" : !plan ? "No open route" : plan.assault ? `Ready ${dateTime(view, plan.readyHour)}` : plan.steps.length === 0 ? "Already there" : `Arrives ${dateTime(view, plan.readyHour)}`}</span>
              <button type="button" disabled={missions === 0} onClick={() => set(missions - 1)} aria-label={`One less mission for ${label}`}>−</button>
              <output>{missions}</output>
              <button type="button" disabled={spare === 0} onClick={() => set(missions + 1)} aria-label={`One more mission for ${label}`}>+</button>
            </div>
          );
        })}
      </fieldset>
      {room.map(({ area: first, sent, fit }) => (
        <p className="advice" key={first}>
          {first !== area && `${areaName(view, first)} is in the way, so they attack it first. `}
          {fit < sent && `Only ${fit} of these ${sent} can attack ${inSentence(areaName(view, first))} at once. Battalions with artillery go first, and the rest wait their turn.`}
        </p>
      ))}
      {units.some((u) => u.battleId) && <p className="advice">Troops in a battle follow new orders only when it ends. If they are driven back, the orders are lost.</p>}
      {stuck.length > 0 && <p className="advice">{stuck.map((p) => shortName(p.unit)).join(", ")} can't get there through areas we hold.</p>}
      <button className="main" disabled={busy || !!view.winner}>Send orders</button>
    </form>
  );
}
