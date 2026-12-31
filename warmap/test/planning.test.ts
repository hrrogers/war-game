import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadWarData } from "../../server/src/simulate.ts";
import { advanceHour, createWar, giveCommand, viewFor, type War } from "../../server/src/war.ts";
import { clock, dateTime, describe, losses, placeIn, shortName } from "../src/format.ts";
import { attackRoom, buildOrders, extendPath, newDraft, orderWay, pathChecks, planRoute, schedule, togetherHour, type Draft, type DrawnPath } from "../src/planning.ts";

const data = loadWarData();
const view = (war: War) => viewFor(war, data, "american");
const draft: Draft = { goal: "seize", timing: "together", maxCasualtyShare: 0.35, onFailure: "withdraw", lastsHours: 24, artillery: {} };
const pick = (war: War, ...ids: string[]) => ids.map((id) => view(war).units.find((u) => u.id === id)!);
const unit = (war: War, id: string) => war.units.find((u) => u.id === id)!;
const start = "saint-come-du-mont";
/** Runs the war until something happens, and fails if it never does. */
const runUntil = (war: War, done: () => boolean) => {
  while (!done()) {
    assert.equal(war.winner, null, "the war ended first");
    advanceHour(war, data);
  }
};
const send = (war: War, ids: string[], area: string, change: Partial<Draft> = {}, drawn: DrawnPath | null = null) => {
  for (const order of buildOrders(view(war), pick(war, ...ids), area, { ...draft, ...change }, drawn)) {
    assert.equal(giveCommand(war, data, "american", order), null);
  }
};
/** Drags the pointer over these hexagons. */
const drag = (war: War, from: string, ...over: string[]) => over.reduce((path, hex) => extendPath(view(war), path, hex), [from]);

test("dragging draws a path one hexagon at a time, and going back shortens it", () => {
  const war = createWar(data, 1);
  assert.deepEqual(drag(war, start, "hex-7-3", "hex-6-3"), [start, "hex-7-3", "hex-6-3"]);
  assert.deepEqual(drag(war, start, "hex-7-3", "hex-6-3", "hex-7-3"), [start, "hex-7-3"]);
});

test("a quick drag fills the hexagons it skipped, but never crosses marsh", () => {
  const war = createWar(data, 1);
  const quick = drag(war, start, "hex-11-2");
  assert.equal(quick.length, 5);
  const path = drag(war, start, "hex-7-3");
  assert.equal(extendPath(view(war), path, "hex-7-4"), path, "marsh");
  assert.equal(extendPath(view(war), path, "hex-5-8"), path, "the far side of the marsh");
});

test("the server accepts a drawn path and the battalion follows it", () => {
  const war = createWar(data, 1);
  const drawn = drag(war, start, "hex-6-2", "hex-5-3", "hex-6-3", "hex-7-3");
  send(war, ["us-502-1"], "hex-7-3", { goal: "hold" }, drawn);
  assert.deepEqual(unit(war, "us-502-1").pending!.path, drawn);
  const { arrivesHour } = planRoute(view(war), pick(war, "us-502-1")[0]!, "hex-7-3", "hold", drawn)!;
  runUntil(war, () => unit(war, "us-502-1").area === "hex-7-3");
  assert.equal(war.hour, Math.ceil(arrivesHour));
});

test("battalions from other places join a drawn path at its start", () => {
  const war = createWar(data, 1);
  const drawn = drag(war, start, "hex-7-3", "hex-8-4", "causeway");
  unit(war, "us-502-2").area = "hex-9-1";
  const [, far] = pick(war, "us-502-1", "us-502-2");
  const { steps } = planRoute(view(war), far!, "causeway", "seize", drawn)!;
  assert.deepEqual(steps.slice(-3), drawn.slice(1));
  send(war, ["us-502-1", "us-502-2"], "causeway", {}, drawn);
});

test("a drawn attack across the causeway reaches the enemy when predicted", () => {
  const war = createWar(data, 1);
  const drawn = drag(war, start, "hex-7-3", "hex-8-4", "causeway", "hex-9-6", "ingouf-farm");
  const expected = togetherHour(view(war), pick(war, "us-502-1"), "ingouf-farm", drawn);
  send(war, ["us-502-1"], "ingouf-farm", {}, drawn);
  runUntil(war, () => war.battles.length > 0);
  assert.equal(war.battles[0]!.area, "ingouf-farm");
  assert.equal(war.hour, expected);
});

test("battalions coming from different distances strike together", () => {
  const war = createWar(data, 1);
  // Two battalions on open ground, one near an outpost and one farther off.
  const post = "hex-4-9";
  for (const area of [post, "hex-3-9", "hex-4-8", "hex-6-8", "hex-7-8"]) war.controllers[area] = "american";
  war.controllers[post] = "german";
  unit(war, "de-fjr6-3").area = post;
  unit(war, "us-502-1").area = "hex-3-9";
  unit(war, "us-501-1").area = "hex-7-8";
  const ids = ["us-502-1", "us-501-1"];
  const expected = togetherHour(view(war), pick(war, ...ids), post);
  send(war, ids, post);
  runUntil(war, () => war.battles.length > 0);
  assert.equal(war.hour, expected);
  assert.equal(war.battles[0]!.attackers.length, 2);
});

test("only as many battalions attack as the approach allows", () => {
  const war = createWar(data, 1);
  const ids = ["us-502-1", "us-502-2", "us-502-3"];
  assert.deepEqual(attackRoom(view(war), pick(war, ...ids), "ingouf-farm"), [{ area: "ingouf-farm", sent: 3, fit: 1 }]);
  send(war, ids, "ingouf-farm");
  runUntil(war, () => war.battles.length > 0);
  assert.equal(war.battles[0]!.attackers.length, 1);
});

test("before confirming, the player learns the time, known enemies and whether supplies can follow", () => {
  const war = createWar(data, 1);
  war.units.find((u) => u.id === "de-fjr6-3")!.area = "hex-9-1";
  war.controllers["hex-9-1"] = "german";
  const units = pick(war, "us-502-1");
  const road = pathChecks(view(war), units, "hex-11-2", "hold", drag(war, start, "hex-11-2"))!;
  assert.equal(road.kilometers, 2);
  assert.deepEqual(road.nearby.map((r) => [r.area, r.onPath]), [["hex-9-1", false]]);
  assert.equal(road.supplied, true);
  const quiet = createWar(data, 1);
  const clear = pathChecks(view(quiet), pick(quiet, "us-502-1"), "hex-11-2", "hold", drag(quiet, start, "hex-11-2"))!;
  assert.deepEqual(clear.nearby, []);
  assert.ok(clear.hours < road.hours);
});

/** A battalion at the marsh's edge with Germans beside it, and another holding the ground behind. */
function edge() {
  const war = createWar(data, 1);
  unit(war, "us-502-1").area = "hex-8-4";
  unit(war, "us-502-2").area = "hex-7-3";
  unit(war, "de-fjr6-3").area = "hex-8-3";
  war.controllers["hex-8-3"] = "german";
  war.controllers["hex-8-4"] = war.controllers["causeway"] = "american";
  return war;
}

test("the supply forecast matches what happens after the march", () => {
  for (const someoneStays of [false, true]) {
    const war = edge();
    if (someoneStays) unit(war, "us-502-3").area = "hex-8-4";
    const drawn = ["hex-8-4", "causeway"];
    const checks = pathChecks(view(war), pick(war, "us-502-1"), "causeway", "hold", drawn);
    assert.ok(checks);
    assert.equal(checks.supplied, someoneStays);
    send(war, ["us-502-1"], "causeway", { goal: "hold" }, drawn);
    runUntil(war, () => unit(war, "us-502-1").area === "causeway");
    assert.equal(view(war).units.find((u) => u.id === "us-502-1")!.inSupply, someoneStays, "as soon as it arrives");
    advanceHour(war, data);
    // The Germans stay put, so the only change is who left.
    assert.equal(unit(war, "de-fjr6-3").area, "hex-8-3");
    assert.equal(unit(war, "us-502-1").inSupply, someoneStays);
  }
});

test("enemies beside the starting hexagon are mentioned, and only slow a march that stays next to them", () => {
  const war = edge();
  const leaving = pathChecks(view(war), pick(war, "us-502-1"), "causeway", "hold", ["hex-8-4", "causeway"]);
  assert.deepEqual(leaving?.nearby.map((r) => [r.area, r.onPath, r.slows]), [["hex-8-3", false, false]]);
  const staying = pathChecks(view(war), pick(war, "us-502-1"), "hex-8-4", "hold");
  assert.deepEqual(staying?.nearby.map((r) => [r.area, r.slows]), [["hex-8-3", false]]);
  const along = pathChecks(view(war), pick(war, "us-502-2"), "hex-8-4", "hold", ["hex-7-3", "hex-8-4"]);
  assert.deepEqual(along?.nearby.map((r) => [r.area, r.slows]), [["hex-8-3", true]]);
});

test("two enemies who slow a step between them are both blamed for it", () => {
  const war = createWar(data, 1);
  for (const u of war.units) if (u.side === "german") u.area = "hex-20-19";
  unit(war, "us-502-1").area = "hex-1-0";
  const hours = () => pathChecks(view(war), pick(war, "us-502-1"), "hex-2-0", "hold", ["hex-1-0", "hex-2-0"])!;
  const clear = hours().hours;
  unit(war, "de-fjr6-3").area = "hex-0-0";
  assert.deepEqual([hours().hours, hours().nearby.map((r) => r.slows)], [clear, [false]], "one end only");
  unit(war, "de-fjr6-2").area = "hex-3-0";
  assert.equal(hours().hours, clear * data.campaign.hexagons!.closeSlowdown);
  assert.deepEqual(hours().nearby.map((r) => [r.area, r.slows]), [["hex-0-0", true], ["hex-3-0", true]]);
});

test("a planned attack never strikes early, even if friends open a quicker way", () => {
  const war = createWar(data, 1);
  unit(war, "us-502-2").area = "hex-8-4";
  war.controllers["hex-8-4"] = "american";
  const [plan] = schedule(view(war), pick(war, "us-502-1"), "ingouf-farm", { ...draft, timing: 12 });
  assert.deepEqual([plan!.startHour, plan!.strikeHour, plan!.thereHour], [11, 12, 12]);
  send(war, ["us-502-1"], "ingouf-farm", { timing: 12 });
  send(war, ["us-502-2"], "hex-9-6", { timing: "now" });
  runUntil(war, () => war.hour === 11);
  assert.equal(war.controllers["causeway"], "american", "the way is open");
  assert.equal(war.battles.length, 0);
  assert.equal(describe(view(war), pick(war, "us-502-1")[0]!), "Attacks Ingouf Farm at 10:00");
  runUntil(war, () => war.battles.length > 0);
  assert.equal(war.hour, 12);
  assert.ok(war.battles[0]!.attackers.includes("us-502-1"));
});

test("the map shows a blocked path as it was drawn, because the battalion won't look for another", () => {
  const war = createWar(data, 1);
  const drawn = [start, "hex-7-3", "hex-6-3"];
  send(war, ["us-502-1"], "hex-6-3", { goal: "hold" }, drawn);
  send(war, ["us-502-2"], "hex-6-3", { goal: "hold" });
  const way = (id: string) => orderWay(view(war), pick(war, id)[0]!);
  assert.deepEqual(way("us-502-1"), { places: drawn, blockedAt: null });
  war.controllers["hex-7-3"] = "german";
  advanceHour(war, data);
  assert.deepEqual(way("us-502-1"), { places: drawn, blockedAt: "hex-7-3" });
  assert.match(describe(view(war), pick(war, "us-502-1")[0]!), /The path you drew is blocked at /);
  // Without a drawn path, a battalion does go around.
  assert.equal(way("us-502-2")!.blockedAt, null);
  assert.ok(!way("us-502-2")!.places.includes("hex-7-3"));
  for (let i = 0; i < 6; i += 1) advanceHour(war, data);
  assert.equal(unit(war, "us-502-1").area, start);
  assert.equal(unit(war, "us-502-2").area, "hex-6-3");
});

test("the attack time shown is when the battle starts, for every way of timing it", () => {
  const drawn = [start, "hex-7-3", "hex-8-4", "causeway", "hex-9-6", "ingouf-farm"];
  for (const timing of ["now", "together", 3, 12, 20] as const) {
    const war = createWar(data, 1);
    const [plan] = schedule(view(war), pick(war, "us-502-1"), "ingouf-farm", { ...draft, timing }, drawn);
    assert.equal(plan!.tooLate, false);
    send(war, ["us-502-1"], "ingouf-farm", { timing }, drawn);
    runUntil(war, () => war.battles.length > 0);
    assert.equal(war.hour, plan!.thereHour, String(timing));
  }
});

test("the attack time shown waits for a failed attack's delay", () => {
  const war = createWar(data, 1);
  war.nextAttack["american ingouf-farm"] = 9;
  const [plan] = schedule(view(war), pick(war, "us-502-1"), "ingouf-farm", { ...draft, timing: "now" });
  send(war, ["us-502-1"], "ingouf-farm", { timing: "now" });
  runUntil(war, () => war.battles.length > 0);
  assert.equal(plan!.thereHour, 9);
  assert.equal(war.hour, 9);
});

test("the player is warned when an order runs out before the battalion gets there", () => {
  const war = createWar(data, 1);
  const late = (lastsHours: number) => schedule(view(war), pick(war, "us-502-1"), "brevands", { ...draft, goal: "hold", lastsHours })[0]!.tooLate;
  assert.equal(late(2), true);
  assert.equal(late(12), false);
  send(war, ["us-502-1"], "brevands", { goal: "hold", lastsHours: 2 });
  for (let i = 0; i < 12; i += 1) advanceHour(war, data);
  assert.notEqual(unit(war, "us-502-1").area, "brevands");
});

test("an attack planned a day ahead strikes on time with its artillery", () => {
  for (const [timing, lastsHours] of [[24, 24], [24, 12], [15, 12]] as const) {
    const war = createWar(data, 1);
    send(war, ["us-502-1"], "ingouf-farm", { timing, lastsHours, artillery: { "us-502-1": 4 } });
    runUntil(war, () => war.battles.length > 0);
    assert.equal(war.hour, timing);
    assert.equal(war.battles[0]!.missions.american, 4);
  }
});

test("several battalions can march into empty enemy ground at once", () => {
  const war = createWar(data, 1);
  // Next to the crossing, close enough to see that nobody holds it.
  for (const id of ["us-501-1", "us-501-2"]) unit(war, id).area = "hex-17-5";
  const ids = ["us-501-1", "us-501-2"];
  const plan = planRoute(view(war), pick(war, "us-501-1")[0]!, "river-crossing", "seize")!;
  assert.equal(plan.assault, null);
  assert.deepEqual(attackRoom(view(war), pick(war, ...ids), "river-crossing"), []);
  send(war, ids, "river-crossing");
  runUntil(war, () => war.controllers["river-crossing"] === "american");
  assert.equal(war.hour, Math.ceil(plan.arrivesHour));
  assert.ok(pick(war, ...ids).every((u) => u.area === "river-crossing"));
});

test("enemy ground is only treated as empty when someone can see it", () => {
  const war = createWar(data, 1);
  const assault = (from: string) => {
    unit(war, "us-501-1").area = from;
    return planRoute(view(war), pick(war, "us-501-1")[0]!, "river-crossing", "seize")!.assault;
  };
  for (const u of war.units) if (u.side === "american") u.area = "saint-come-du-mont";
  assert.equal(assault("saint-come-du-mont"), "river-crossing", "nobody can see it");
  assert.equal(assault("hex-17-5"), null);
  unit(war, "de-fjr6-2").area = "river-crossing";
  assert.equal(assault("hex-17-5"), "river-crossing", "Germans are seen there");
});

test("the status line explains why a battalion is waiting", () => {
  const war = createWar(data, 1);
  const waiting = unit(war, "us-502-1");
  waiting.area = "hex-9-6";
  war.controllers["hex-9-6"] = "american";
  war.hour = 10;
  waiting.order = { order: { goal: "seize", area: "ingouf-farm", deadlineMinutes: 600, maxCasualtyShare: 0.35, onFailure: "withdraw" }, startHour: 0, expiresHour: 40 };
  const text = (id: string) => describe(view(war), pick(war, id)[0]!);
  assert.equal(text("us-502-1"), "Waiting for its turn to attack toward Ingouf Farm");
  war.nextAttack["american ingouf-farm"] = 16;
  assert.equal(text("us-502-1"), "Can attack Ingouf Farm again at 14:00");
  war.nextAttack = {};
  runUntil(war, () => war.battles.length > 0);
  send(war, ["us-502-1"], "saint-come-du-mont", { goal: "hold" });
  assert.equal(text("us-502-1"), "Fighting at Ingouf Farm. New orders for Saint-Côme-du-Mont wait until it ends");
  const tanks = unit(war, "us-cca-tank");
  assert.match(text("us-cca-tank"), /^Due June/);
  tanks.arrivesHour = war.hour - 1;
  assert.equal(text("us-cca-tank"), "Can't get into Saint-Côme-du-Mont yet");
});

test("a drawn path nobody can follow is never swapped for another way", () => {
  const war = createWar(data, 1);
  war.controllers["hex-7-3"] = "german";
  const drawn = [start, "hex-7-3", "hex-8-3"];
  const hold: Draft = { ...draft, goal: "hold" };
  assert.throws(() => buildOrders(view(war), pick(war, "us-502-1"), "hex-8-3", hold, drawn), /can't follow the path/);
  // One battalion is on an island of ground with no friendly way to the path's start.
  unit(war, "us-502-2").area = "hex-6-9";
  war.controllers["hex-6-9"] = "american";
  const both = pick(war, "us-502-1", "us-502-2");
  assert.deepEqual(schedule(view(war), both, "hex-7-3", draft, drawn.slice(0, 2)).map((s) => s.plan !== null), [true, false]);
  assert.throws(() => buildOrders(view(war), both, "hex-7-3", draft, drawn.slice(0, 2)), /2nd Battalion/);
  // Without a drawn path, waiting for the way to open is fine.
  assert.equal(buildOrders(view(war), pick(war, "us-502-2"), start, hold)[0]!.path, undefined);
});

test("the browser map's code never loads the scenario files", () => {
  const seen = new Set<string>();
  const follow = (file: URL) => {
    if (seen.has(file.pathname)) return;
    seen.add(file.pathname);
    // Type imports disappear when the map is built.
    for (const [, path] of readFileSync(file, "utf8").matchAll(/^(?:import|export) (?!type )[^;]*?["'](\.[^"']+)["']/gm)) {
      if (/\.tsx?$/.test(path!)) follow(new URL(path!, file));
      else assert.match(path!, /\.css$/, `${file.pathname} loads ${path}`);
    }
  };
  follow(new URL("../src/main.tsx", import.meta.url));
  assert.ok([...seen].some((f) => f.endsWith("server/src/war.ts")) && [...seen].some((f) => f.endsWith("MapView.tsx")));
  assert.deepEqual([...seen].filter((f) => /server\/src\/(data|simulate|session)\.ts$|\/data\//.test(f)), []);
});

test("artillery can move from one battalion to another in one plan", () => {
  const war = createWar(data, 1);
  send(war, ["us-502-1"], "causeway", { artillery: { "us-502-1": 10 } });
  send(war, ["us-502-2", "us-502-1"], "causeway", { artillery: { "us-502-2": 10 } });
  assert.deepEqual(pick(war, "us-502-1", "us-502-2").map((u) => u.artillery), [0, 10]);
});

test("an attack with a chosen hour stays on friendly ground until then", () => {
  const war = createWar(data, 1);
  send(war, ["us-502-1"], "ingouf-farm", { timing: 12 });
  while (war.hour < 12) {
    assert.equal(data.campaign.areas.find((a) => a.id === unit(war, "us-502-1").area)!.controller, "american");
    advanceHour(war, data);
  }
  runUntil(war, () => war.battles.length > 0);
});

test("times and names read as a player expects", () => {
  const now = view(createWar(data, 1));
  assert.equal(dateTime(now, 3), "June 10, 01:00");
  assert.equal(clock(now, 0), "22:00");
  assert.equal(clock(now, 1.25), "23:15");
  assert.deepEqual(now.units.map(shortName).slice(0, 2), ["1/502", "2/502"]);
  assert.equal(shortName(now.units.find((u) => u.id === "us-cca-tank")!), "Tank");
  assert.equal(placeIn(now, "causeway"), "the causeway");
  assert.equal(placeIn(now, "hex-12-8"), "fields 1 km north of Carentan");
});

test("troops told to hold don't give up sooner than troops with no orders", () => {
  const now = view(createWar(data, 1));
  assert.deepEqual([newDraft(now, now.units, "brevands").goal, newDraft(now, now.units, "brevands").maxCasualtyShare], ["hold", 0.5]);
  assert.deepEqual([newDraft(now, now.units, "carentan").goal, newDraft(now, now.units, "carentan").maxCasualtyShare], ["seize", 0.35]);
  assert.ok(0.5 >= data.rules.ai.maxCasualtyShareDefend);
});

test("captured soldiers count as losses, apart from the killed and wounded", () => {
  const war = createWar(data, 1);
  const unit = war.units.find((u) => u.id === "us-502-1")!;
  Object.assign(unit.companies[0]!, { fit: 60, wounded: 30, killed: 20 });
  assert.deepEqual(losses(view(war)), { start: 5775, casualties: 50, captured: 0 });
  unit.status = "captured";
  assert.deepEqual(losses(view(war)), { start: 5775, casualties: 50, captured: 362 });
});
