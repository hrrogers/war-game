import { fitMen, type SideView, type WarUnit } from "../../server/src/war.ts";
import { ammunition, areaName, describe, morale, startMen } from "./format.ts";

type Props = { view: SideView; selected: string[]; toggle: (id: string) => void };

export function UnitList({ view, selected, toggle }: Props) {
  const active = view.units.filter((u) => u.status === "active");
  const groups = [
    ...view.briefing.areas.map((a) => ({ title: areaName(view, a.id), units: active.filter((u) => u.area === a.id) })),
    { title: "On the way", units: view.units.filter((u) => u.status === "waiting") },
    { title: "Lost", units: view.units.filter((u) => u.status === "destroyed" || u.status === "captured") },
  ].filter((g) => g.units.length > 0);
  return (
    <nav className="units" aria-label="Your battalions">
      {groups.map(({ title, units }) => (
        <section key={title}>
          <h2>{title}</h2>
          {units.map((u) => <UnitRow key={u.id} view={view} unit={u} on={selected.includes(u.id)} toggle={toggle} />)}
        </section>
      ))}
    </nav>
  );
}

function UnitRow({ view, unit, on, toggle }: { view: SideView; unit: WarUnit; on: boolean; toggle: (id: string) => void }) {
  return (
    <button className="unit" aria-pressed={on} disabled={unit.status !== "active"} onClick={() => toggle(unit.id)}>
      <b>{unit.name.replace("Battalion", "Bn").replace("Parachute Infantry", "Parachute").replace("Glider Infantry", "Glider")}</b>
      <span>{describe(view, unit)}</span>
      <small>
        {fitMen(unit)} of {startMen(unit)} {unit.status === "captured" ? "taken prisoner" : "fit"}
        {unit.status === "active" && <>, morale {morale(unit)}, ammo {ammunition(unit)}%</>}
        {unit.artillery > 0 && <>, {unit.artillery} artillery</>}
        {unit.battleId && <>. Losses so far unknown</>}
        {unit.status === "active" && !unit.inSupply && <em> Cut off from supply</em>}
      </small>
    </button>
  );
}
