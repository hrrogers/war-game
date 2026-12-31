import { useEffect, useState } from "react";
import type { SideView, WarUnit } from "../../server/src/war.ts";
import { areaName, dateTime, placeIn, shortName } from "./format.ts";
import { attackRoom, newDraft, pathChecks, schedule, togetherHour, type Draft, type Goal, type Timing } from "./planning.ts";

type Props = { view: SideView; units: WarUnit[]; area: string; drawn: string[] | null; clearPath: () => void; busy: boolean; send: (draft: Draft) => void; showGoal: (goal: Goal) => void };

const hoursText = (hours: number) => {
  const rounded = Math.max(0.5, Math.round(hours * 2) / 2);
  return `${rounded} ${rounded === 1 ? "hour" : "hours"}`;
};

export function OrderForm({ view, units, area, drawn, clearPath, busy, send, showGoal }: Props) {
  const ours = view.controllers[area] === view.side;
  const [draft, setDraft] = useState<Draft>(() => newDraft(view, units, area));
  // The map draws the routes for this goal.
  useEffect(() => showGoal(draft.goal), [draft.goal]);
  const change = (part: Partial<Draft>) => setDraft((now) => ({ ...now, ...part }));
  const attacking = draft.goal === "seize";
  const assigned = Object.values(draft.artillery).reduce((a, b) => a + b, 0);
  const spare = view.support.artillery + units.reduce((total, u) => total + u.artillery, 0) - assigned;
  const plans = schedule(view, units, area, draft, drawn);
  const stuck = plans.filter((p) => !p.plan);
  /** A drawn path is never swapped for another way without the player choosing that. */
  const blocked = drawn !== null && stuck.length > 0;
  const room = attacking ? attackRoom(view, units, area, drawn) : [];
  const name = placeIn(view, area);
  const names = (list: typeof plans) => list.map((p) => shortName(p.unit)).join(", ");
  const [late, marching, shaken] = [plans.filter((p) => p.tooLate), plans.filter((p) => p.marching), plans.filter((p) => p.tooShaken)];
  const checks = pathChecks(view, units, area, draft.goal, drawn);
  return (
    <form onSubmit={(e) => { e.preventDefault(); send(draft); }}>
      <h2>Orders for {units.length} {units.length === 1 ? "battalion" : "battalions"}</h2>
      <div className="path">
        <p><b>{drawn ? "Your path" : "Suggested way"}</b>{checks && `: ${checks.kilometers} km, about ${hoursText(checks.hours)} on the march`}</p>
        {checks?.nearby.map((r) => <p className="advice" key={r.area}>{r.onPath ? `Runs into about ${r.approximateMen} Germans at ${placeIn(view, r.area)}.` : `Close to about ${r.approximateMen} Germans at ${placeIn(view, r.area)}${r.slows ? ", which slows the march" : ""}.`}</p>)}
        {checks && <p className={checks.supplied ? "note" : "advice"}>{checks.supplied ? `Supplies can follow${checks.nearby.some((r) => r.onPath) ? " if the attack succeeds" : ""}, as far as we know.` : "Supplies can't follow. Troops there would be cut off."}</p>}
        {drawn ? <button type="button" className="quiet" onClick={clearPath}>Use the suggested way instead</button>
          : <p className="note">To choose the way yourself, drag from the battalion across the map.</p>}
      </div>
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
            <option value="together">All strike at {dateTime(view, togetherHour(view, units, area, drawn))}</option>
            <option value="now">Each goes when it is ready</option>
            {Array.from({ length: 8 }, (_, i) => view.hour + 3 * (i + 1)).map((hour) => <option key={hour} value={hour}>Strike at {dateTime(view, hour)}</option>)}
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
        {plans.map(({ unit, plan, thereHour }) => {
          const missions = draft.artillery[unit.id] ?? 0;
          const set = (value: number) => change({ artillery: { ...draft.artillery, [unit.id]: value } });
          const label = shortName(unit);
          return (
            <div className="guns" key={unit.id}>
              <b>{label}</b>
              <span>{unit.battleId ? "After its battle" : !plan ? "No open route" : plan.assault ? `Attacks ${dateTime(view, thereHour!)}` : plan.steps.length === 0 ? "Already there" : `Arrives ${dateTime(view, thereHour!)}`}</span>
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
          {fit < sent && `Only ${fit} of these ${sent} can attack ${placeIn(view, first)} at once. Battalions with artillery go first, and the rest wait their turn.`}
        </p>
      ))}
      {units.some((u) => u.battleId) && <p className="advice">Troops in a battle follow new orders only when it ends. If they are driven back, the orders are lost.</p>}
      {late.length > 0 && <p className="advice">The order runs out before {names(late)} can get there. Make it last longer or start sooner.</p>}
      {shaken.length > 0 && <p className="advice">{names(shaken)} {shaken.length === 1 ? "is" : "are"} too shaken to attack until morale recovers.</p>}
      {marching.length > 0 && <p className="advice">{names(marching)} {marching.length === 1 ? "is" : "are"} on the march and will have moved by the time this order arrives, so the times are rough.</p>}
      {stuck.length > 0 && <p className="advice">{names(stuck)} {drawn
        ? `can't follow this path${attacking ? "" : ", because it leaves ground we hold"}. Draw another one, choose fewer battalions or use the suggested way.`
        : "can't get there through areas we hold, so they will wait for the way to open."}</p>}
      <p className="note">Times are estimates from what we have seen. Troops we haven't seen can change them.</p>
      <button className="main" disabled={busy || !!view.winner || blocked}>Send orders</button>
    </form>
  );
}
