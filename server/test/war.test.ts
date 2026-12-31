import assert from "node:assert/strict";
import { test } from "node:test";
import type { Order } from "../src/data.ts";
import { loadWarData } from "../src/simulate.ts";
import { advanceHour, coverAt, createWar, fitMen, giveCommand, orderRoute, viewFor, type Command, type War } from "../src/war.ts";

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
    give(war, "us-501-1", order("hold", "brevands", { deadlineMinutes: 90.5 })),
    give(war, "us-501-1", order("hold", "brevands", { maxCasualtyShare: 2 })),
    give(war, "us-501-1", order("hold", "brevands", { maxCasualtyShare: NaN })),
    give(war, "us-501-1", hold, { startHour: 5, strikeHour: 4 }),
    give(war, "us-501-1", hold, { strikeHour: 4.5 }),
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

/** A war at `hour` with one American battalion next to Ingouf Farm, ready to attack it. */
function besideFarm(hour: number, seed = 1): War {
  const war = createWar(data, seed);
  war.hour = hour;
  war.controllers["causeway"] = "american";
  unit(war, "us-502-1").area = "causeway";
  return war;
}
const fromHill = (war: War) => { war.controllers["hill-30"] = "american"; unit(war, "us-506-1").area = "hill-30"; };
/** An order already in force, for either side. */
const inForce = (war: War, id: string, o: Order, expiresHour = 200) => { unit(war, id).order = { order: o, startHour: 0, expiresHour }; };
const finish = (war: War) => { while (war.battles.length > 0) advanceHour(war, data); };
/** The first war where the farm is attacked with 10 artillery missions and the battle fits `wanted`. */
function artilleryBattle(startHour: number, wanted: (war: War) => boolean): War {
  for (let seed = 1; seed < 200; seed += 1) {
    const war = besideFarm(startHour - 1, seed);
    give(war, "us-502-1", order("seize", "ingouf-farm", { maxCasualtyShare: 1 }), { artilleryMissions: 10 });
    run(war, 1);
    if (war.battles.length === 1 && wanted(war)) return war;
  }
  throw new Error("No battle fits.");
}
const refillAt = 8; // The war starts at 22:00, so this is 06:00.

test("a battle ending at the daily refill leaves the new day's artillery whole", () => {
  const war = artilleryBattle(refillAt - 3, (w) => w.battles[0]!.endsHour === refillAt && w.battles[0]!.artilleryMinutes.american.length >= 5);
  finish(war);
  assert.equal(war.hour, refillAt);
  assert.equal(war.support.american.artillery, 10);
});

test("a battle running through the refill costs the new day only what it fires that day", () => {
  const today = (war: War) => war.battles[0]!.artilleryMinutes.american.filter((minute) => minute > 120).length;
  const war = artilleryBattle(refillAt - 2, (w) => w.battles[0]!.endsHour > refillAt
    && today(w) > 0 && today(w) < w.battles[0]!.artilleryMinutes.american.length);
  const fired = today(war);
  run(war, 2);
  assert.equal(war.support.american.artillery, 0, "the pool must not show how the battle is going");
  finish(war);
  assert.equal(war.support.american.artillery, 10 - fired);
});

test("artillery a battle doesn't fire comes back when it ends", () => {
  const war = artilleryBattle(refillAt + 4, (w) => w.battles[0]!.artilleryMinutes.american.length < 10);
  const fired = war.battles[0]!.artilleryMinutes.american.length;
  assert.equal(war.support.american.artillery, 0);
  finish(war);
  assert.equal(war.support.american.artillery, 10 - fired);
});

test("no attack starts in the war's final hour", () => {
  const war = besideFarm(data.campaign.durationHours - 1);
  give(war, "us-502-1", order("seize", "ingouf-farm"));
  run(war, 1);
  assert.equal(war.battlesFought, 0);
  assert.equal(war.winner, "german");
});

test("a late battle stops when the war ends", () => {
  const war = besideFarm(data.campaign.durationHours - 2);
  give(war, "us-502-1", order("seize", "ingouf-farm", { maxCasualtyShare: 1 }));
  run(war, 1);
  assert.equal(war.battles[0]!.result.elapsedMinutes, 60);
  run(war, 1);
  assert.equal(war.battles.length, 0);
  assert.equal(war.winner, "german");
});

test("an attack stops when its order runs out", () => {
  const war = besideFarm(10);
  give(war, "us-502-1", order("seize", "ingouf-farm", { deadlineMinutes: 60, maxCasualtyShare: 1 }));
  run(war, 1);
  assert.equal(war.battles[0]!.result.elapsedMinutes, 60);
});

test("an order given during a battle waits, and leaves the battle alone", () => {
  const war = besideFarm(10);
  give(war, "us-502-1", order("seize", "ingouf-farm"));
  run(war, 1);
  const battle = structuredClone(war.battles[0]!);
  const companies = structuredClone(unit(war, "us-502-1").companies);
  assert.equal(give(war, "us-502-1", order("hold", "saint-come-du-mont"), { artilleryMissions: 3 }), null);
  while (war.hour < battle.endsHour - 1) run(war, 1);
  assert.deepEqual(war.battles, [battle]);
  assert.deepEqual(unit(war, "us-502-1").companies, companies);
  assert.equal(unit(war, "us-502-1").order!.order.goal, "seize");
  run(war, 1);
  assert.equal(unit(war, "us-502-1").order!.order.goal, "hold");
  assert.equal(unit(war, "us-502-1").artillery, 3);
});

test("a march can't take enemy ground once its order runs out", () => {
  const war = createWar(data, 1);
  give(war, "us-502-1", order("seize", "causeway", { deadlineMinutes: 60 }));
  run(war, 5);
  assert.equal(unit(war, "us-502-1").area, "saint-come-du-mont");
  assert.equal(war.controllers["causeway"], "german");
});

test("a unit sent to hold ground stops if the enemy takes it during the march", () => {
  const war = createWar(data, 1);
  war.controllers["causeway"] = "american";
  give(war, "us-502-1", order("hold", "causeway"));
  run(war, 1);
  assert.equal(unit(war, "us-502-1").moving?.to, "causeway");
  war.controllers["causeway"] = "german";
  run(war, 5);
  assert.equal(unit(war, "us-502-1").area, "saint-come-du-mont");
  assert.equal(war.controllers["causeway"], "german");
});

test("ground is open while all its defenders attack elsewhere", () => {
  const war = besideFarm(10);
  fromHill(war);
  inForce(war, "de-fjr6-3", order("seize", "causeway", { maxCasualtyShare: 1 }));
  run(war, 1);
  assert.equal(war.battles[0]?.area, "causeway");
  // Keep the battle running until the march is over.
  war.battles[0]!.endsHour = 20;
  give(war, "us-506-1", order("seize", "ingouf-farm"));
  run(war, 3);
  assert.equal(unit(war, "us-506-1").area, "ingouf-farm");
  assert.equal(war.controllers["ingouf-farm"], "american");
});

test("an air strike that leaves nobody fit destroys the battalion", () => {
  const harsh = { ...data, casualtyScale: 10 };
  const war = createWar(harsh, 1);
  war.hour = 10;
  const target = unit(war, "de-fjr6-2");
  target.companies.forEach((c, i) => { c.fit = i === 0 ? 1 : 0; c.killed = c.start - c.fit; });
  assert.equal(giveCommand(war, harsh, "american", { kind: "air_strike", area: "carentan" }), null);
  assert.equal(target.status, "destroyed");
  assert.ok(!viewFor(war, data, "american").reports.some((r) => r.area === "carentan"));
});

test("of battles ending in the same hour, the first to end is settled first", () => {
  // The farm falls while Carentan is attacked. Its defenders can fall back there only if Carentan's battle is already over.
  const outcome = (farmMinutes: number, carentanMinutes: number) => {
    const war = besideFarm(10);
    fromHill(war);
    for (const area of ["southwest-road", "periers-road", "river-crossing"]) war.controllers[area] = "american";
    inForce(war, "us-502-1", order("seize", "ingouf-farm"));
    inForce(war, "us-506-1", order("seize", "carentan"));
    run(war, 1);
    const [farm, carentan] = ["ingouf-farm", "carentan"].map((area) => war.battles.find((b) => b.area === area)!);
    war.battles = [farm!, carentan!];
    Object.assign(farm!, { endsHour: 13, result: { ...farm!.result, outcome: "attacker_won", elapsedMinutes: farmMinutes } });
    Object.assign(carentan!, { endsHour: 13, result: { ...carentan!.result, outcome: "defender_held", elapsedMinutes: carentanMinutes } });
    run(war, 2);
    return unit(war, "de-fjr6-3").status;
  };
  assert.equal(outcome(115, 65), "active");
  assert.equal(outcome(65, 115), "captured");
});

test("cover drops when flanked or newly taken, and returns as troops dig in", () => {
  const war = createWar(data, 1);
  const hill = data.campaign.areas.find((a) => a.id === "hill-30")!;
  const { flankCoverLoss, newPositionCoverLoss, digInHours, minCover } = data.rules;
  const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  close(coverAt(war, data, hill, 1), hill.defenderCover);
  close(coverAt(war, data, hill, 2), hill.defenderCover - flankCoverLoss);
  war.takenAt["hill-30"] = 0;
  close(coverAt(war, data, hill, 1), Math.max(minCover, hill.defenderCover - newPositionCoverLoss));
  war.hour = digInHours / 2;
  close(coverAt(war, data, hill, 1), hill.defenderCover - newPositionCoverLoss / 2);
  war.hour = digInHours;
  close(coverAt(war, data, hill, 1), hill.defenderCover);
  close(coverAt(war, data, hill, 9), minCover);
});

test("an area's frontage caps the attackers, even when more could reach it", () => {
  const war = besideFarm(10);
  fromHill(war);
  for (const id of ["us-502-1", "us-506-1"]) inForce(war, id, order("seize", "ingouf-farm"));
  run(war, 1);
  assert.equal(war.battles[0]!.attackers.length, 1);
});

test("beaten defenders fall back toward their supplies, shaken and needing rest", () => {
  // The causeway is German too, but losing the farm cuts it off, so Carentan is the only sensible way out.
  const war = createWar(data, 1);
  war.hour = 10;
  fromHill(war);
  const beaten = unit(war, "de-fjr6-3");
  give(war, "us-506-1", order("seize", "ingouf-farm"));
  run(war, 1);
  const battle = war.battles[0]!;
  battle.result.outcome = "attacker_won";
  const morale = new Map(battle.result.units.map((u) => [u.unitId, u.morale]));
  while (war.hour < battle.endsHour - 1) run(war, 1);
  run(war, 1);
  assert.equal(beaten.area, "carentan");
  assert.equal(beaten.restUntil, war.hour + data.rules.restHoursAfterBattle + 2);
  for (const c of beaten.companies) {
    const shaken = Math.max(0, morale.get(c.id)! - data.rules.retreatMoraleLoss);
    assert.ok(c.morale >= shaken && c.morale <= shaken + data.rules.moraleRecoveryPerHour + 1e-9);
  }
});

test("orders take time to arrive, and end when they expire", () => {
  const war = createWar(data, 1);
  give(war, "us-501-1", order("hold", "brevands", { deadlineMinutes: 120 }), { artilleryMissions: 2 });
  assert.equal(unit(war, "us-501-1").order, null);
  run(war, data.rules.orderDelayHours);
  assert.equal(unit(war, "us-501-1").order?.order.goal, "hold");
  run(war, 3 - data.rules.orderDelayHours);
  assert.equal(unit(war, "us-501-1").order, null);
  assert.equal(war.support.american.artillery, 10);
});

test("tired or shaken battalions wait before attacking", () => {
  const tired = besideFarm(10);
  inForce(tired, "us-502-1", order("seize", "ingouf-farm"));
  unit(tired, "us-502-1").restUntil = 14;
  run(tired, 3);
  assert.equal(tired.battlesFought, 0);
  run(tired, 1);
  assert.equal(tired.battlesFought, 1);

  const shaken = besideFarm(10);
  inForce(shaken, "us-502-1", order("seize", "ingouf-farm"));
  for (const c of unit(shaken, "us-502-1").companies) c.morale = data.rules.minAttackMorale - 3;
  run(shaken, 1);
  assert.equal(shaken.battlesFought, 0);
  run(shaken, 3);
  assert.equal(shaken.battlesFought, 1);
});

test("reinforcements wait while the enemy holds their way in", () => {
  const war = createWar(data, 1);
  war.controllers["saint-come-du-mont"] = "german";
  war.hour = 90;
  run(war, 1);
  assert.equal(unit(war, "us-cca-tank").status, "waiting");
  war.controllers["saint-come-du-mont"] = "american";
  run(war, 1);
  assert.equal(unit(war, "us-cca-tank").status, "active");
});

test("a deadline counts from when the unit can start", () => {
  const war = besideFarm(10);
  // Starts in 24 hours and lasts 12, like a scheduled attack from the browser map.
  assert.equal(give(war, "us-502-1", order("seize", "ingouf-farm", { deadlineMinutes: 12 * 60 }), { startHour: 34 }), null);
  assert.equal(unit(war, "us-502-1").pending!.expiresHour, 46);
  run(war, 23);
  assert.equal(war.battlesFought, 0);
  run(war, 1);
  assert.equal(war.battlesFought, 1);

  // Without a later start, it counts from when the order arrives.
  give(war, "us-501-1", order("hold", "brevands", { deadlineMinutes: 60 }));
  assert.equal(unit(war, "us-501-1").pending!.expiresHour, war.hour + data.rules.orderDelayHours + 1);
});

test("an attack goes through friendly ground when it can, and other orders always do", () => {
  // Only the roads, as the browser map has them.
  const roads = { links: data.campaign.links };
  const steps = (goal: Order["goal"], friendly: string[]) =>
    orderRoute(roads, "saint-come-du-mont", { goal, area: "carentan" }, (a) => friendly.includes(a))?.steps ?? null;
  const crossing = ["saint-come-du-mont", "brevands", "river-crossing"];
  assert.deepEqual(steps("seize", crossing), ["brevands", "river-crossing", "carentan"]);
  assert.deepEqual(steps("seize", ["saint-come-du-mont"]), ["causeway", "ingouf-farm", "carentan"], "it fights through if it must");
  assert.equal(steps("hold", crossing), null);
  assert.deepEqual(steps("hold", [...crossing, "carentan"]), ["brevands", "river-crossing", "carentan"]);

  const war = createWar(data, 1);
  war.controllers["river-crossing"] = "american";
  give(war, "us-502-1", order("seize", "carentan"));
  run(war, 1);
  assert.equal(unit(war, "us-502-1").moving?.to, "brevands");
});

test("a side's view shows exactly how much artillery a new order can have", () => {
  const check = (war: War) => {
    const view = viewFor(war, data, "american");
    const spare = view.support.artillery + view.units.find((u) => u.id === "us-502-1")!.artillery;
    const hold = order("hold", "saint-come-du-mont");
    assert.equal(typeof give(structuredClone(war), "us-502-1", hold, { artilleryMissions: spare + 1 }), "string");
    assert.equal(give(structuredClone(war), "us-502-1", hold, { artilleryMissions: spare }), null);
    return spare;
  };
  const waiting = createWar(data, 1);
  give(waiting, "us-502-1", order("seize", "causeway"), { artilleryMissions: 6 });
  assert.equal(viewFor(waiting, data, "american").units.find((u) => u.id === "us-502-1")!.artillery, 6);
  assert.equal(check(waiting), 10);

  // Missions already taken into a battle can't be used again until it ends.
  const fighting = besideFarm(10);
  give(fighting, "us-502-1", order("seize", "ingouf-farm"), { artilleryMissions: 4 });
  run(fighting, 1);
  give(fighting, "us-502-1", order("hold", "causeway"), { artilleryMissions: 3 });
  assert.equal(check(fighting), 6);
});

test("a unit keeps its route once it has set off, even if a safer one opens", () => {
  const war = createWar(data, 1);
  // Nobody holds a crossing yet, so the quickest way is over the causeway.
  give(war, "us-502-1", order("seize", "carentan"));
  run(war, 1);
  assert.equal(unit(war, "us-502-1").moving?.to, "causeway");
  war.controllers["river-crossing"] = "american";
  assert.equal(orderRoute(data.campaign, "causeway", order("seize", "carentan"), (a) => war.controllers[a] === "american" || a === "causeway")!.steps[0], "saint-come-du-mont");
  while (war.battles.length === 0) {
    run(war, 1);
    assert.ok(!(unit(war, "us-502-1").area === "causeway" && unit(war, "us-502-1").moving?.to === "saint-come-du-mont"), "it turned back");
  }
  assert.equal(war.battles[0]!.area, "ingouf-farm");
});

test("a unit that hasn't set off yet takes the best route at that time", () => {
  const war = createWar(data, 1);
  give(war, "us-502-1", order("seize", "carentan"), { startHour: 10 });
  run(war, 5);
  war.controllers["river-crossing"] = "american";
  run(war, 1);
  assert.equal(unit(war, "us-502-1").moving?.to, "brevands");
});
