import { sightFrom, type SideView } from "../../server/src/war.ts";
import { clock, hourText, placeIn, isDaylight } from "./format.ts";

type Props = { view: SideView; area: string; busy: boolean; strike: (area: string) => void; close: () => void };

export function AreaPanel({ view, area, busy, strike, close }: Props) {
  const { briefing } = view;
  const ground = briefing.areas.find((a) => a.id === area)!;
  const ours = view.controllers[area] === view.side;
  const report = view.reports.find((r) => r.area === area);
  const kind = briefing.hexagons?.terrain[ground.terrain ?? ""];
  const watched = view.units.some((u) => u.status === "active" && (sightFrom(briefing, u.area).includes(area)));
  const battle = view.battles.find((b) => b.area === area);
  const retry = view.nextAttack[area] ?? 0;
  const blocked = !isDaylight(view) ? `Aircraft fly from ${hourText(briefing.daylight.fromHour)} to ${hourText(briefing.daylight.toHour)}.`
    : view.support.airStrikes < 1 ? `No strikes left until ${hourText(briefing.refillHour)}.` : null;
  return (
    <section>
      <h2>{ground.name} <button className="quiet" onClick={close} aria-label={`Close ${ground.name}`}>Close</button></h2>
      <p>
        {ours ? "We hold this area." : report ? `About ${report.approximateMen} Germans seen here.`
          : watched ? "German ground, but no troops seen." : "German ground. None of our troops are close enough to see it."}
        {battle && ` ${battle.attacker === view.side ? "Our attack" : "A German attack"} is under way.`}
        {!ours && retry > view.hour && ` Our last attack failed. We can try again from ${clock(view, retry)}.`}
      </p>
      {kind?.hours === null ? <p className="note">Nobody can cross this ground on foot.</p> : <p className="note">{kind && `${kind.name}, ${kind.hours} h to cross on foot. `}Its cover stops {Math.round(ground.defenderCover * 100)}% of fire once defenders dig in. Room for {ground.frontage} attacking {ground.frontage === 1 ? "battalion" : "battalions"} at once.</p>}
      {!ours && !view.winner && kind?.hours !== null && (
        <div className="strike">
          <button disabled={busy || blocked !== null} onClick={() => strike(area)}>Send an air strike now</button>
          <p className="note">{blocked ?? (battle ? `Troops already fighting at ${placeIn(view, area)} won't be hit.` : `${view.support.airStrikes} left today. A strike hits troops here and delays reinforcements due to arrive here.`)}</p>
        </div>
      )}
    </section>
  );
}
