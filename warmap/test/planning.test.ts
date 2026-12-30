import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWarData } from "../../server/src/simulate.ts";
import { advanceHour, createWar, giveCommand, viewFor, type War } from "../../server/src/war.ts";
import { clock, dateTime, shortName } from "../src/format.ts";
import { territories } from "../src/geometry.ts";
import { attackRoom, buildOrders, planRoute, togetherHour, type Draft } from "../src/planning.ts";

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
  assert.equal(planRoute(view(war), unit!, "carentan", "seize")!.assault, "causeway");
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
  // The empty causeway counts as enemy ground, so the march across it also waits.
  assert.equal(war.hour, 14);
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
