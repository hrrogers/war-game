import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWarData } from "../../server/src/simulate.ts";
import { advanceHour, createWar, giveCommand, viewFor, type War } from "../../server/src/war.ts";
import { clock, dateTime, describe, losses, shortName } from "../src/format.ts";
import { territories } from "../src/geometry.ts";
import { attackRoom, buildOrders, newDraft, planRoute, togetherHour, type Draft } from "../src/planning.ts";

const data = loadWarData();
const view = (war: War) => viewFor(war, data, "american");
const draft: Draft = { goal: "seize", timing: "together", maxCasualtyShare: 0.35, onFailure: "withdraw", lastsHours: 24, artillery: {} };
const pick = (war: War, ...ids: string[]) => ids.map((id) => view(war).units.find((u) => u.id === id)!);
/** Runs the war until something happens, and fails if it never does. */
const runUntil = (war: War, done: () => boolean) => {
  while (!done()) {
    assert.equal(war.winner, null, "the war ended first");
    advanceHour(war, data);
  }
};
const send = (war: War, ids: string[], area: string, change: Partial<Draft> = {}) => {
  for (const order of buildOrders(view(war), pick(war, ...ids), area, { ...draft, ...change })) {
    assert.equal(giveCommand(war, data, "american", order), null);
  }
};

test("the predicted attack hour is when the server really starts the battle", () => {
  const war = createWar(data, 1);
  war.controllers["causeway"] = war.controllers["river-crossing"] = "american";
  const ids = ["us-502-1", "us-501-1"];
  war.controllers["ingouf-farm"] = "american";
  war.units.find((u) => u.id === "de-fjr6-3")!.area = "hill-30";
  const expected = togetherHour(view(war), pick(war, ...ids), "carentan");
  send(war, ids, "carentan");
  runUntil(war, () => war.battles.length > 0);
  assert.equal(war.hour, expected);
  assert.equal(war.battles[0]!.attackers.length, 2, "both battalions attack at once");
});

test("the predicted arrival hour is when the unit really arrives", () => {
  const war = createWar(data, 1);
  const { readyHour } = planRoute(view(war), pick(war, "us-502-1")[0]!, "brevands", "hold")!;
  send(war, ["us-502-1"], "brevands", { goal: "hold" });
  runUntil(war, () => war.units.find((u) => u.id === "us-502-1")!.area === "brevands");
  assert.equal(war.hour, readyHour);
});

test("the route shows which enemy area is attacked first", () => {
  const war = createWar(data, 1);
  const [unit] = pick(war, "us-502-1");
  // The causeway is next door and looks empty. Nobody can see the farm, so it may be defended.
  assert.equal(planRoute(view(war), unit!, "carentan", "seize")!.assault, "ingouf-farm");
  assert.equal(planRoute(view(war), unit!, "carentan", "hold"), null);
});

test("only as many battalions attack as the approach allows", () => {
  const war = createWar(data, 1);
  war.controllers["causeway"] = "american";
  const ids = ["us-502-1", "us-502-2", "us-502-3"];
  assert.deepEqual(attackRoom(view(war), pick(war, ...ids), "ingouf-farm"), [{ area: "ingouf-farm", sent: 3, fit: 1 }]);
  send(war, ids, "ingouf-farm");
  runUntil(war, () => war.battles.length > 0);
  assert.equal(war.battles[0]!.attackers.length, 1);
});

test("artillery can move from one battalion to another in one plan", () => {
  const war = createWar(data, 1);
  send(war, ["us-502-1"], "causeway", { artillery: { "us-502-1": 10 } });
  send(war, ["us-502-2", "us-502-1"], "causeway", { artillery: { "us-502-2": 10 } });
  assert.deepEqual(pick(war, "us-502-1", "us-502-2").map((u) => u.artillery), [0, 10]);
});

test("a delayed attack waits for its chosen hour", () => {
  const war = createWar(data, 1);
  send(war, ["us-502-1"], "ingouf-farm", { timing: 12 });
  runUntil(war, () => war.battles.length > 0);
  assert.equal(war.hour, 12);
  assert.equal(war.battles[0]!.area, "ingouf-farm");
});

test("times and names read as a player expects", () => {
  const now = view(createWar(data, 1));
  assert.equal(dateTime(now, 3), "June 10, 01:00");
  assert.equal(clock(now, 0), "22:00");
  assert.deepEqual(now.units.map(shortName).slice(0, 2), ["1/502", "2/502"]);
  assert.equal(shortName(now.units.find((u) => u.id === "us-cca-tank")!), "Tank");
});

test("every area gets its own piece of the map", () => {
  const cells = territories(data.campaign.areas, 0.02);
  assert.equal(cells.size, 9);
  for (const [id, cell] of cells) {
    assert.ok(cell.length >= 4, id);
    assert.deepEqual(cell[0], cell.at(-1), id);
  }
});

test("attacks across empty enemy ground still arrive together", () => {
  const war = createWar(data, 1);
  // One battalion waits next to the farm. The other two groups must cross ground the enemy has left empty.
  war.controllers["hill-30"] = "american";
  war.units.find((u) => u.id === "us-506-1")!.area = "hill-30";
  war.units.find((u) => u.id === "de-fjr6-3")!.area = "carentan";
  const ids = ["us-506-1", "us-501-1"];
  const expected = togetherHour(view(war), pick(war, ...ids), "carentan");
  // The order takes an hour to arrive, and crossing the river takes three.
  assert.equal(expected, 4);
  send(war, ids, "carentan");
  runUntil(war, () => war.battles.length > 0);
  assert.equal(war.hour, expected);
  assert.deepEqual([...war.battles[0]!.attackers].sort(), [...ids].sort());
});

test("several battalions can march into empty enemy ground at once", () => {
  const war = createWar(data, 1);
  const ids = ["us-501-1", "us-501-2"];
  const plan = planRoute(view(war), pick(war, "us-501-1")[0]!, "river-crossing", "seize")!;
  assert.deepEqual([plan.assault, plan.readyHour], [null, 4]);
  assert.deepEqual(attackRoom(view(war), pick(war, ...ids), "river-crossing"), []);
  send(war, ids, "river-crossing");
  runUntil(war, () => war.controllers["river-crossing"] === "american");
  assert.equal(war.hour, plan.readyHour);
  assert.ok(pick(war, ...ids).every((u) => u.area === "river-crossing"));
});

test("enemy ground is only treated as empty when someone can see it", () => {
  const war = createWar(data, 1);
  const [unit] = pick(war, "us-501-1");
  assert.equal(planRoute(view(war), unit!, "river-crossing", "seize")!.assault, null);
  war.units.find((u) => u.id === "de-fjr6-2")!.area = "river-crossing";
  assert.equal(planRoute(view(war), unit!, "river-crossing", "seize")!.assault, "river-crossing", "Germans are seen there");
});

test("a tired battalion is not shown as ready to attack before it has rested", () => {
  const war = createWar(data, 1);
  war.controllers["causeway"] = "american";
  Object.assign(war.units.find((u) => u.id === "us-502-1")!, { area: "causeway", restUntil: 6 });
  assert.equal(planRoute(view(war), pick(war, "us-502-1")[0]!, "ingouf-farm", "seize")!.readyHour, 6);
});

test("an attack planned a day ahead starts on time with its artillery", () => {
  for (const [timing, lastsHours] of [[24, 24], [24, 12], [15, 12]] as const) {
    const war = createWar(data, 1);
    war.controllers["causeway"] = "american";
    war.units.find((u) => u.id === "us-502-1")!.area = "causeway";
    send(war, ["us-502-1"], "ingouf-farm", { timing, lastsHours, artillery: { "us-502-1": 4 } });
    runUntil(war, () => war.battles.length > 0);
    assert.equal(war.hour, timing);
    assert.equal(war.battles[0]!.missions.american, 4);
  }
});

test("troops told to hold don't give up sooner than troops with no orders", () => {
  const now = view(createWar(data, 1));
  assert.deepEqual([newDraft(now, now.units, "brevands").goal, newDraft(now, now.units, "brevands").maxCasualtyShare], ["hold", 0.5]);
  assert.deepEqual([newDraft(now, now.units, "carentan").goal, newDraft(now, now.units, "carentan").maxCasualtyShare], ["seize", 0.35]);
  assert.ok(0.5 >= data.rules.ai.maxCasualtyShareDefend);
});

test("the status line explains why a battalion is waiting", () => {
  const war = createWar(data, 1);
  war.controllers["causeway"] = "american";
  const unit = war.units.find((u) => u.id === "us-502-1")!;
  unit.area = "causeway";
  war.hour = 10;
  unit.order = { order: { goal: "seize", area: "ingouf-farm", deadlineMinutes: 600, maxCasualtyShare: 0.35, onFailure: "withdraw" }, startHour: 0, expiresHour: 40 };
  const text = (id: string) => describe(view(war), pick(war, id)[0]!);
  assert.equal(text("us-502-1"), "Waiting for its turn to attack toward Ingouf Farm");
  war.nextAttack["american ingouf-farm"] = 16;
  assert.equal(text("us-502-1"), "Can attack Ingouf Farm again at 14:00");

  war.nextAttack = {};
  runUntil(war, () => war.battles.length > 0);
  send(war, ["us-502-1"], "saint-come-du-mont", { goal: "hold" });
  assert.equal(text("us-502-1"), "Fighting at Ingouf Farm. New orders for Saint-Côme-du-Mont wait until it ends");

  war.controllers["saint-come-du-mont"] = "german";
  const tanks = war.units.find((u) => u.id === "us-cca-tank")!;
  assert.match(text("us-cca-tank"), /^Due June/);
  tanks.arrivesHour = war.hour - 1;
  assert.equal(text("us-cca-tank"), "Can't get into Saint-Côme-du-Mont yet");
});

test("captured soldiers count as losses, apart from the killed and wounded", () => {
  const war = createWar(data, 1);
  const unit = war.units.find((u) => u.id === "us-502-1")!;
  Object.assign(unit.companies[0]!, { fit: 60, wounded: 30, killed: 20 });
  assert.deepEqual(losses(view(war)), { start: 5775, casualties: 50, captured: 0 });
  unit.status = "captured";
  assert.deepEqual(losses(view(war)), { start: 5775, casualties: 50, captured: 362 });
});
