import assert from "node:assert/strict";
import { test } from "node:test";
import type { Order } from "../src/data.ts";
import { loadWarData } from "../src/simulate.ts";
import { advanceHour, createWar, fitMen, giveCommand, viewFor, type Command, type War } from "../src/war.ts";

// The first map has only nine areas, so each rule is easy to set up. hexmap.test.ts covers the hexagon map.
const data = loadWarData("areas");
const order = (goal: Order["goal"], area: string, more: Partial<Order> = {}): Order =>
  ({ goal, area, deadlineMinutes: 2880, maxCasualtyShare: 0.35, onFailure: "withdraw", ...more });
const give = (war: War, unitId: string, o: Order, more: Partial<Extract<Command, { kind: "order" }>> = {}) =>
  giveCommand(war, data, "american", { kind: "order", unitId, order: o, ...more });
const unit = (war: War, id: string) => war.units.find((u) => u.id === id)!;
const run = (war: War, hours: number) => { for (let i = 0; i < hours; i += 1) advanceHour(war, data); };

test("a unit marches along its route and takes empty ground", () => {
  const war = createWar(data, 1);
  assert.equal(give(war, "us-502-1", order("seize", "causeway")), null);
  run(war, 2);
  assert.equal(unit(war, "us-502-1").area, "saint-come-du-mont");
  run(war, 1);
  assert.equal(unit(war, "us-502-1").area, "causeway");
  assert.equal(war.controllers["causeway"], "american");
});

test("only a seize order enters enemy ground", () => {
  const war = createWar(data, 1);
  give(war, "us-502-1", order("hold", "causeway"));
  run(war, 12);
  assert.equal(unit(war, "us-502-1").area, "saint-come-du-mont");
});

test("an assault waits for its start hour", () => {
  const war = createWar(data, 1);
  give(war, "us-502-1", order("seize", "ingouf-farm"), { startHour: 10 });
  run(war, 9);
  assert.equal(war.battlesFought, 0);
  run(war, 4);
  assert.equal(war.battlesFought, 1);
});

test("the narrow causeway lets only one battalion attack at once", () => {
  const war = createWar(data, 1);
  for (const id of ["us-502-1", "us-502-2", "us-502-3"]) give(war, id, order("seize", "ingouf-farm"), { startHour: 10 });
  while (war.battles.length === 0) advanceHour(war, data);
  assert.equal(war.battles[0]!.attackers.length, 1);
});

test("a second attack waits after a failed one", () => {
  const war = createWar(data, 1);
  war.nextAttack["american ingouf-farm"] = 20;
  give(war, "us-502-1", order("seize", "ingouf-farm"));
  run(war, 19);
  assert.equal(war.battlesFought, 0);
  run(war, 1);
  assert.equal(war.battlesFought, 1);
});

test("bad commands are refused and change nothing", () => {
  const war = createWar(data, 1);
  const before = structuredClone(war);
  const hold = order("hold", "brevands");
  assert.equal(give(war, "de-fjr6-2", hold), give(war, "no-such-unit", hold), "enemy units must look the same as imaginary ones");
  for (const problem of [
    give(war, "us-cca-tank", hold),
    give(war, "us-501-1", order("hold", "paris")),
    give(war, "us-501-1", order("hold", "brevands", { deadlineMinutes: 0 })),
    give(war, "us-501-1", order("hold", "brevands", { maxCasualtyShare: 2 })),
    give(war, "us-501-1", hold, { artilleryMissions: 11 }),
    give(war, "us-501-1", hold, { artilleryMissions: -1 }),
    giveCommand(war, data, "american", { kind: "air_strike", area: "carentan" }), // It is night.
    giveCommand(war, data, "german", { kind: "air_strike", area: "brevands" }),
  ]) assert.equal(typeof problem, "string");
  assert.deepEqual(war, before);
});

test("assigned artillery leaves the pool, and unused artillery comes back", () => {
  const war = createWar(data, 1);
  give(war, "us-501-1", order("hold", "brevands"), { artilleryMissions: 6 });
  assert.equal(war.support.american.artillery, 4);
  give(war, "us-501-1", order("hold", "brevands"), { artilleryMissions: 1 });
  assert.equal(war.support.american.artillery, 9);
});

test("air strikes are spent, hurt defenders and delay reinforcements", () => {
  const war = createWar(data, 1);
  run(war, 10);
  const men = fitMen(unit(war, "de-fjr6-2"));
  const arrives = unit(war, "de-ss37-1").arrivesHour;
  assert.equal(giveCommand(war, data, "american", { kind: "air_strike", area: "carentan" }), null);
  assert.equal(giveCommand(war, data, "american", { kind: "air_strike", area: "periers-road" }), null);
  assert.equal(war.support.american.airStrikes, 1);
  assert.ok(fitMen(unit(war, "de-fjr6-2")) < men);
  assert.equal(unit(war, "de-ss37-1").arrivesHour, arrives + data.rules.airStrike.reinforcementDelayHours);
});

test("cut-off units get no new supplies", () => {
  const war = createWar(data, 1);
  war.controllers["southwest-road"] = "american";
  const cutOff = unit(war, "de-fjr6-2");
  cutOff.ammoReserve = 0;
  for (const c of cutOff.companies) c.ammo = 40;
  run(war, 5);
  assert.equal(cutOff.inSupply, false);
  assert.ok(cutOff.companies.every((c) => c.ammo === 40));
});

test("a beaten unit with nowhere to go is captured, with its count intact", () => {
  const war = createWar(data, 1);
  for (const area of Object.keys(war.controllers)) if (area !== "ingouf-farm") war.controllers[area] = "american";
  const trapped = unit(war, "de-fjr6-3");
  for (const c of trapped.companies) { c.morale = 26; c.ammo = 0; }
  trapped.ammoReserve = 0;
  give(war, "us-502-1", order("seize", "ingouf-farm"), { artilleryMissions: 6 });
  run(war, 12);
  assert.equal(trapped.status, "captured");
  for (const c of trapped.companies) assert.equal(c.fit + c.wounded + c.killed, c.start);
});

test("a battle's outcome stays hidden until it ends", () => {
  const war = createWar(data, 1);
  give(war, "us-502-1", order("seize", "ingouf-farm"));
  while (war.battles.length === 0) advanceHour(war, data);
  assert.deepEqual(Object.keys(viewFor(war, data, "american").battles[0]!).sort(), ["area", "attacker", "id", "ownUnits"]);
});

test("call_reserve sends a fresh battalion to continue a failed attack", () => {
  const war = createWar(data, 1);
  for (const id of ["us-502-1", "us-502-2"]) give(war, id, order("seize", "causeway"));
  run(war, 4);
  for (const c of unit(war, "us-502-1").companies) c.morale = 51;
  give(war, "us-502-1", order("seize", "ingouf-farm", { onFailure: "call_reserve", maxCasualtyShare: 0.02 }));
  while (war.battlesFought < 2 && war.hour < 60) advanceHour(war, data);
  assert.deepEqual(war.battles[0]?.attackers, ["us-502-2"]);
});

test("a side is told when it can attack again, but not when the enemy can", () => {
  const war = createWar(data, 1);
  war.nextAttack = { "american ingouf-farm": 20, "german carentan": 30 };
  assert.deepEqual(viewFor(war, data, "american").nextAttack, { "ingouf-farm": 20 });
  assert.deepEqual(viewFor(war, data, "german").nextAttack, { carentan: 30 });
});
