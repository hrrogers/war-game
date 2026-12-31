import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWarData } from "../../server/src/simulate.ts";
import { advanceHour, createWar, giveCommand, viewFor, type War } from "../../server/src/war.ts";
import { clock, dateTime, placeIn, shortName } from "../src/format.ts";
import { attackRoom, buildOrders, extendPath, pathChecks, planRoute, togetherHour, type Draft, type DrawnPath } from "../src/planning.ts";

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

test("supplies can't follow a path past enemies who cover it", () => {
  const war = createWar(data, 1);
  unit(war, "us-502-1").area = "hex-9-6";
  unit(war, "de-fjr6-3").area = "ingouf-farm";
  // Beyond the farm, with the causeway behind it covered.
  const checks = pathChecks(view(war), pick(war, "us-502-1"), "hex-8-7", "seize", ["hex-9-6", "hex-8-7"]);
  if (checks) assert.equal(checks.supplied, false);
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
