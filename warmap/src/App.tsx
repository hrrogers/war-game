import { useEffect, useMemo, useState } from "react";
import type { SideView } from "../../server/src/war.ts";
import { advance, loadView, newWar, sendCommand } from "./api.ts";
import { AreaPanel } from "./AreaPanel.tsx";
import { areaName, dateTime, placeIn, isDaylight, losses } from "./format.ts";
import { MapView } from "./MapView.tsx";
import { OrderForm } from "./OrderForm.tsx";
import { buildOrders, type Draft, type DrawnPath, type Goal } from "./planning.ts";
import { UnitList } from "./UnitList.tsx";

/** Skipping ahead stops here even if nothing is reported. */
const longestSkipHours = 12;

export function App() {
  const [view, setView] = useState<SideView | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [area, setArea] = useState<string | null>(null);
  const [goal, setGoal] = useState<Goal>("seize");
  /** The way the player drew to `area`. Without one, battalions take the suggested way. */
  const [drawn, setDrawn] = useState<DrawnPath | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);
  const [confirming, setConfirming] = useState(false);

  /** Runs server calls one at a time and always shows the newest view. */
  async function act(steps: Array<() => Promise<SideView>>, done?: (view: SideView) => string | null) {
    if (busy) return;
    setBusy(true);
    try {
      let latest: SideView | null = null;
      for (const step of steps) setView(latest = await step());
      const text = latest && done?.(latest);
      setNotice(text ? { text, bad: false } : null);
    } catch (error) {
      setNotice({ text: (error as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void act([loadView]); }, []);

  const units = useMemo(() => view?.units.filter((u) => chosen.includes(u.id) && u.status === "active") ?? [], [view, chosen]);
  // Battalions that were lost since they were chosen drop out here.
  const selected = useMemo(() => units.map((u) => u.id), [units]);
  if (!view) return <main className="loading">{notice?.text ?? "Opening the map…"}</main>;

  const chooseArea = (id: string | null) => {
    setDrawn(null);
    setArea(id);
  };
  const toggle = (id: string) => setChosen(selected.includes(id) ? selected.filter((u) => u !== id) : [...selected, id]);
  const draw = (path: DrawnPath) => {
    setDrawn(path.length > 1 ? path : null);
    setArea(path.length > 1 ? path.at(-1)! : null);
  };
  const pass = (hours: number, stopAtReport: boolean) => {
    const before = view.log.length;
    void act([() => advance({ hours, stopAtReport })], (next) => {
      const news = next.log.length - before;
      return `${dateTime(next, next.hour)}. ${news === 0 ? "Nothing to report." : `${news} new ${news === 1 ? "report" : "reports"}.`}`;
    });
  };
  const giveOrders = (target: string, draft: Draft) => act(
    buildOrders(view, units, target, draft, drawn).map((order) => () => sendCommand(order)),
    (next) => {
      setChosen([]);
      setDrawn(null);
      const fighting = units.filter((u) => u.battleId).length;
      const sent = `Orders sent to ${units.length} ${units.length === 1 ? "battalion" : "battalions"}.`;
      const arrive = `They arrive at ${dateTime(next, next.hour + next.briefing.orderDelayHours)}`;
      if (fighting === units.length) return `${sent} They take effect when the battle ends.`;
      return `${sent} ${arrive}${fighting > 0 ? ", or when the battle ends for troops in one" : ""}.`;
    });
  const strike = (target: string) => act([() => sendCommand({ kind: "air_strike", area: target })],
    () => `Aircraft have struck ${placeIn(view, target)}.`);
  const restart = () => {
    setConfirming(false);
    setChosen([]);
    chooseArea(null);
    void act([newWar]);
  };

  const { briefing, support } = view;
  const objective = placeIn(view, briefing.objective);
  const hoursLeft = briefing.durationHours - view.hour;
  return (
    <div className="screen">
      <header>
        <div className="when">
          <strong>{dateTime(view, view.hour)}</strong>
          <span>{isDaylight(view) ? "Daylight" : "Night"}, {hoursLeft} {hoursLeft === 1 ? "hour" : "hours"} left</span>
        </div>
        <dl>
          <div><dt>Artillery missions</dt><dd data-testid="artillery">{support.artillery}</dd></div>
          <div><dt>Air strikes</dt><dd data-testid="air">{support.airStrikes}</dd></div>
          <div><dt>{areaName(view, briefing.objective)}</dt><dd>{view.controllers[briefing.objective] === view.side ? "Ours" : "German"}</dd></div>
        </dl>
        <div className="time" role="group" aria-label="Advance time">
          <button disabled={busy || !!view.winner} onClick={() => pass(1, false)}>+1 hour</button>
          <button disabled={busy || !!view.winner} onClick={() => pass(3, false)}>+3 hours</button>
          <button className="main" disabled={busy || !!view.winner} onClick={() => pass(longestSkipHours, true)}>Until next report</button>
        </div>
        {confirming
          ? <div className="time"><span>Abandon this war?</span><button onClick={restart}>Start again</button><button onClick={() => setConfirming(false)}>Keep playing</button></div>
          : <button className="quiet" disabled={busy} onClick={() => setConfirming(true)}>New war</button>}
      </header>

      <UnitList view={view} selected={selected} toggle={toggle} />

      <section className="map" aria-label="War map">
        <MapView view={view} selected={selected} area={area} drawn={drawn} goal={goal} select={setChosen} chooseArea={chooseArea} draw={draw} />
        <p className={notice?.bad ? "notice bad" : "notice"} role="status" hidden={!notice}>{notice?.text}</p>
        {view.winner && <Ending view={view} restart={restart} busy={busy} />}
      </section>

      <aside className="panel">
        {area && <AreaPanel view={view} area={area} busy={busy} strike={strike} close={() => chooseArea(null)} />}
        {units.length > 0 && area && (
          <OrderForm key={`${view.controllers[area]} ${view.hour} ${[...selected].sort().join()}`}
            view={view} units={units} area={area} drawn={drawn} clearPath={() => setDrawn(null)} busy={busy} showGoal={setGoal} send={(draft) => void giveOrders(area, draft)} />
        )}
        {units.length > 0 && !area && <p className="hint">Now drag from {units.length === 1 ? "this battalion" : `these ${units.length} battalions`} across the map to draw a path, or click where to go.</p>}
        {units.length === 0 && area && !view.winner && <p className="hint">To send troops here, click battalions in the list or on the map.</p>}
        {units.length === 0 && !area && (
          <section>
            <h2>Your mission</h2>
            <p>Take {objective}, then hold it until {dateTime(view, briefing.durationHours)}. Expect a German counterattack.</p>
            <ol>
              <li>Click the battalions you want to use.</li>
              <li>Drag from them across the map to draw their path, or click a place to take the quickest way.</li>
              <li>Set the start time and artillery, then send the orders.</li>
              <li>Advance time and read the reports.</li>
            </ol>
            <p className="note">Nobody can cross the marsh except on a causeway or bridge, where one battalion attacks at a time. Roads are fastest. Troops next to the enemy move slowly, and attacks from two directions weaken the defense.</p>
          </section>
        )}
        <section className="reports">
          <h2>Reports</h2>
          {view.log.length === 0 && <p className="note">None yet.</p>}
          <ol>{view.log.map((entry, i) => (
            <li key={i}><time>{dateTime(view, entry.hour)}</time>{entry.text}</li>
          )).reverse()}</ol>
        </section>
      </aside>
    </div>
  );
}

function Ending({ view, restart, busy }: { view: SideView; restart: () => void; busy: boolean }) {
  const { start, casualties, captured } = losses(view);
  const count = (men: number) => men.toLocaleString("en-US");
  const name = areaName(view, view.briefing.objective);
  return (
    <div className="ending" role="dialog" aria-label="The war is over">
      <h2>{view.winner === view.side ? `You hold ${name}` : `The Germans hold ${name}`}</h2>
      <p>{view.winner === view.side ? "The two beachheads are joined." : "The beachheads are still apart."} Of your {count(start)} soldiers, {count(casualties)} were killed or wounded{captured > 0 && ` and ${count(captured)} were captured`}.</p>
      <button className="main" disabled={busy} onClick={restart}>Play again</button>
    </div>
  );
}
