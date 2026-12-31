import assert from "node:assert/strict";
import { test } from "node:test";
import { hexDistance, hexNeighbors, type Hex } from "../src/hexmap.ts";
import { createRandom } from "../src/random.ts";
import { loadWarData } from "../src/simulate.ts";
import { advanceHour, createWar, findRoute, giveCommand, neighbors, sightFrom, viewFor, type War } from "../src/war.ts";

const data = loadWarData();
const { campaign } = data;
const areaAt = new Map(campaign.areas.map((a) => [a.id, a]));
const unit = (war: War, id: string) => war.units.find((u) => u.id === id)!;
const send = (war: War, unitId: string, area: string, path?: string[], goal: "seize" | "hold" = "seize") => giveCommand(war, data, "american", {
  kind: "order", unitId, ...(path ? { path } : {}), order: { goal, area, deadlineMinutes: 2880, maxCasualtyShare: 0.35, onFailure: "withdraw" },
});
const run = (war: War, hours: number) => { for (let i = 0; i < hours; i += 1) advanceHour(war, data); };
/** From Saint-Côme-du-Mont west and back, which is not the quickest way to anywhere. */
const detour = ["hex-6-2", "hex-5-3", "hex-6-3", "hex-7-3"];

test("neighboring hexagons are one step apart, both ways", () => {
  for (const hex of [[4, 4], [4, 5]] as Hex[]) {
    assert.equal(new Set(hexNeighbors(hex).map(String)).size, 6);
    for (const next of hexNeighbors(hex)) {
      assert.equal(hexDistance(hex, next), 1);
      assert.ok(hexNeighbors(next).some((back) => String(back) === String(hex)));
    }
  }
  assert.equal(hexDistance([0, 0], [3, 2]), 4);
});

test("every named place can be reached on foot, and marsh never can", () => {
  const start = "saint-come-du-mont";
  for (const area of campaign.areas) {
    const crossable = campaign.hexagons!.terrain[area.terrain!]!.hours !== null;
    if (!crossable) assert.deepEqual(neighbors(campaign, area.id), [], area.id);
    if (area.landmark && area.id !== start) assert.ok(findRoute(campaign, start, area.id, () => true), area.id);
  }
});

test("illegal paths are refused and change nothing", () => {
  const war = createWar(data, 1);
  const before = structuredClone(war);
  const refused: Array<[string, string[], RegExp]> = [
    ["hex-7-3", [], /empty/],
    ["hex-7-3", ["hex-9-2"], /end at/],
    ["hex-7-3", ["hex-7-3", "hex-6-3", "hex-7-3"], /twice/],
    ["hex-7-3", ["hex-6-2", "saint-come-du-mont", "hex-7-3"], /twice/],
    ["hex-9-2", ["hex-9-2"], /next to the unit/],
    ["hex-7-4", ["hex-7-3", "hex-7-4"], /nobody can pass/], // Marsh.
    ["causeway", ["hex-7-3", "causeway"], /nobody can pass/], // A jump.
    ["nowhere", ["nowhere"], /Unknown area/],
  ];
  for (const [area, path, problem] of refused) assert.match(send(war, "us-502-1", area, path) ?? "accepted", problem);
  assert.deepEqual(war, before);
});

test("a path is accepted only if every step is to passable neighboring ground", () => {
  const random = createRandom(7);
  const ids = campaign.areas.map((a) => a.id);
  const start = "saint-come-du-mont";
  const counts = { legal: 0, illegal: 0 };
  for (let i = 0; i < 3000; i += 1) {
    const path: string[] = [];
    let here = start;
    for (let step = 0; step < 1 + Math.floor(random() * 8); step += 1) {
      const near = hexNeighbors(areaAt.get(here)!.hex!).map(([c, r]) => campaign.areas.find((a) => a.hex![0] === c && a.hex![1] === r)?.id).filter((id) => id !== undefined);
      here = random() < 0.03 ? ids[Math.floor(random() * ids.length)]! : near[Math.floor(random() * near.length)]!;
      path.push(here);
    }
    // Checked from the map itself, not from the links the server uses.
    const legal = new Set([start, ...path]).size === path.length + 1 && path.every((id, step) => {
      const [from, to] = [areaAt.get(path[step - 1] ?? start)!, areaAt.get(id)!];
      return hexDistance(from.hex!, to.hex!) === 1 && campaign.hexagons!.terrain[to.terrain!]!.hours !== null;
    });
    assert.equal(send(createWar(data, 1), "us-502-1", path.at(-1)!, path) === null, legal, path.join(" "));
    counts[legal ? "legal" : "illegal"] += 1;
  }
  assert.ok(counts.legal > 100 && counts.illegal > 100, JSON.stringify(counts));
});

test("a unit follows its drawn path instead of the quickest way", () => {
  const war = createWar(data, 1);
  const passed: string[] = [];
  assert.equal(send(war, "us-502-1", "hex-7-3", detour, "hold"), null);
  // Look every hour, so some hexagons can be passed between looks.
  for (let i = 0; i < 8; i += 1) {
    run(war, 1);
    if (passed.at(-1) !== unit(war, "us-502-1").area) passed.push(unit(war, "us-502-1").area);
  }
  assert.equal(passed.at(-1), "hex-7-3");
  assert.ok(passed.some((area) => detour.slice(0, 3).includes(area)), passed.join(" "));
  assert.ok(passed.slice(1).every((area) => detour.includes(area)), passed.join(" "));
});

test("a unit pushed off its path joins it again at the nearest point", () => {
  const war = createWar(data, 1);
  send(war, "us-502-1", "hex-7-3", detour, "hold");
  unit(war, "us-502-1").area = "hex-4-3";
  run(war, 3);
  assert.ok(detour.includes(unit(war, "us-502-1").area), unit(war, "us-502-1").area);
  run(war, 4);
  assert.equal(unit(war, "us-502-1").area, "hex-7-3");
});

test("a hold order stops where the path leaves friendly ground", () => {
  const war = createWar(data, 1);
  assert.equal(send(war, "us-502-1", "hex-9-6", ["hex-7-3", "hex-8-4", "causeway", "hex-9-6"], "hold"), null);
  run(war, 12);
  assert.equal(war.controllers[unit(war, "us-502-1").area], "american");
  assert.equal(unit(war, "us-502-1").area, "hex-7-3");
});

test("short steps add up, so roads let a unit cross several hexagons in an hour", () => {
  const war = createWar(data, 1);
  send(war, "us-502-1", "hex-15-2");
  run(war, data.rules.orderDelayHours + 1);
  assert.equal(unit(war, "us-502-1").area, "hex-11-2");
  assert.equal(4 * 0.25, 1);
});

test("moving around next to the enemy is slower", () => {
  const arrival = (enemyNear: boolean) => {
    const war = createWar(data, 1);
    if (enemyNear) {
      const enemy = unit(war, "de-fjr6-3");
      enemy.area = "hex-9-1";
      war.controllers["hex-9-1"] = "german";
    }
    send(war, "us-502-1", "hex-11-2", ["hex-8-2", "hex-9-2", "hex-10-2", "hex-11-2"], "hold");
    while (unit(war, "us-502-1").area !== "hex-11-2" && war.hour < 20) advanceHour(war, data);
    return war.hour;
  };
  assert.ok(arrival(true) > arrival(false));
});

test("enemies slipping through unseen ground don't show on the map until someone sees them", () => {
  const war = createWar(data, 1);
  const hidden = "hex-0-0";
  war.controllers[hidden] = "german";
  assert.equal(viewFor(war, data, "american").controllers[hidden], "american");
  run(war, 1);
  assert.equal(viewFor(war, data, "american").controllers[hidden], "american");
  unit(war, "us-502-1").area = "hex-2-1";
  assert.equal(viewFor(war, data, "american").controllers[hidden], "german");
  run(war, 1);
  unit(war, "us-502-1").area = "saint-come-du-mont";
  assert.equal(viewFor(war, data, "american").controllers[hidden], "german", "it is remembered");
});

/** Marches a German battalion onto Brévands from next door. The Americans there have left. */
function brevandsFalls(watcher?: string) {
  const war = createWar(data, 1);
  for (const u of war.units) if (u.side === "american" && u.area === "brevands") u.area = "saint-come-du-mont";
  if (watcher) unit(war, "us-501-1").area = watcher;
  unit(war, "de-fjr6-3").area = "hex-19-3";
  war.controllers["hex-19-3"] = "german";
  unit(war, "de-fjr6-3").order = {
    order: { goal: "seize", area: "brevands", deadlineMinutes: 6000, maxCasualtyShare: 1, onFailure: "hold" }, startHour: 0, expiresHour: 100,
  };
  run(war, 3);
  assert.equal(war.controllers["brevands"], "german");
  return war;
}
const news = (war: War, side: "american" | "german") => viewFor(war, data, side).log.map((e) => e.text).filter((text) => text.includes("Brévands"));

test("a named place lost out of sight stays unknown until someone sees it", () => {
  const war = brevandsFalls();
  assert.equal(viewFor(war, data, "american").controllers["brevands"], "american");
  assert.deepEqual(news(war, "american"), []);
  assert.deepEqual(news(war, "german"), ["German troops take Brévands."]);
  unit(war, "us-501-1").area = "hex-16-3";
  run(war, 1);
  assert.equal(viewFor(war, data, "american").controllers["brevands"], "german");
  assert.deepEqual(news(war, "american"), ["Brévands is in German hands."]);
});

test("a named place lost in plain sight is reported once, right away", () => {
  const war = brevandsFalls("hex-15-3");
  assert.equal(viewFor(war, data, "american").controllers["brevands"], "german");
  assert.deepEqual(news(war, "american"), ["German troops take Brévands."]);
});

test("a side knows it lost the ground its own battalion was destroyed on", () => {
  const war = createWar(data, 1);
  for (const u of war.units) if (u.side === "american" && u.id !== "us-501-1") u.area = "saint-come-du-mont";
  const last = unit(war, "us-501-1");
  last.companies.forEach((c, i) => { c.fit = i === 0 ? 3 : 0; c.killed = c.start - c.fit; });
  unit(war, "de-fjr6-3").area = "hex-19-3";
  // Nowhere to fall back to, so nobody is left to see it.
  for (const next of neighbors(campaign, "brevands")) war.controllers[next.area] = "german";
  unit(war, "de-fjr6-3").order = {
    order: { goal: "seize", area: "brevands", deadlineMinutes: 6000, maxCasualtyShare: 1, onFailure: "hold" }, startHour: 0, expiresHour: 100,
  };
  while (last.status === "active" && war.hour < 20) run(war, 1);
  assert.notEqual(last.status, "active");
  assert.equal(viewFor(war, data, "american").controllers["brevands"], "german");
  assert.ok(news(war, "american").includes("German troops take Brévands."));
});

test("troops with no way back through friendly ground are cut off", () => {
  const war = createWar(data, 1);
  const alone = unit(war, "us-502-1");
  alone.area = "hex-6-9";
  war.controllers["hex-6-9"] = "american";
  run(war, 1);
  assert.equal(alone.inSupply, false);
  assert.equal(unit(war, "us-502-2").inSupply, true);
});

test("a marching unit's new path starts from one place, never repeats a hexagon and gets there", () => {
  const cases = [
    { path: ["hex-7-3", "saint-come-du-mont", "hex-6-2"], accepted: true }, // Fine from hex-8-2, where the unit is heading.
    { path: ["hex-8-2", "hex-9-2"], accepted: true }, // Fine from Saint-Côme-du-Mont, which it is leaving.
    { path: ["hex-8-2", "saint-come-du-mont", "hex-6-2"], accepted: false }, // Not from either.
  ];
  for (const { path, accepted } of cases) {
    const war = createWar(data, 1);
    send(war, "us-502-1", "hex-8-2", undefined, "hold");
    run(war, 1);
    assert.equal(unit(war, "us-502-1").moving?.to, "hex-8-2");
    assert.equal(send(war, "us-502-1", path.at(-1)!, path, "hold") === null, accepted, path.join(" "));
    if (!accepted) continue;
    const stored = unit(war, "us-502-1").pending!.path!;
    assert.equal(new Set(stored).size, stored.length, stored.join(" "));
    run(war, 6);
    assert.equal(unit(war, "us-502-1").area, path.at(-1));
  }
});

test("orders behave the same whether or not unseen ground has changed hands", () => {
  for (const drawnPath of [undefined, ["hex-6-2", "hex-5-2", "hex-4-2"]]) {
    const [plain, changed] = [createWar(data, 1), createWar(data, 1)];
    for (const area of ["hex-0-0", "hex-1-0", "hex-0-1"]) changed.controllers[area] = "german";
    unit(changed, "de-fjr6-3").area = "hex-0-0";
    unit(plain, "de-fjr6-3").area = "hex-20-19";
    const target = drawnPath?.at(-1) ?? "hex-0-0";
    for (let hour = 0; hour < 12; hour += 1) {
      const [a, b] = [plain, changed].map((war) => viewFor(war, data, "american"));
      // Close enough to see the difference, so what follows may differ.
      if (b!.reports.length > 0 || b!.controllers["hex-1-0"] === "german") { assert.ok(hour > 1); break; }
      assert.deepEqual(b, a, `hour ${hour}`);
      if (hour === 0) assert.equal(send(plain, "us-502-1", target, drawnPath, "hold"), send(changed, "us-502-1", target, drawnPath, "hold"));
      run(plain, 1);
      run(changed, 1);
    }
    assert.notEqual(unit(changed, "us-502-1").area, "saint-come-du-mont");
  }
});

test("a march held up by a battle doesn't win back the time it spent waiting", () => {
  const war = createWar(data, 1);
  unit(war, "us-502-2").area = "hex-8-2";
  unit(war, "de-fjr6-3").area = "hex-8-1";
  war.controllers["hex-8-1"] = "german";
  unit(war, "de-fjr6-3").order = {
    order: { goal: "seize", area: "hex-8-2", deadlineMinutes: 6000, maxCasualtyShare: 1, onFailure: "hold" }, startHour: 0, expiresHour: 100,
  };
  send(war, "us-502-1", "hex-15-2", undefined, "hold");
  const column = () => areaAt.get(unit(war, "us-502-1").area)!.hex!;
  let waited = 0;
  while (war.hour < 30 && unit(war, "us-502-1").area !== "hex-15-2") {
    const before = column();
    run(war, 1);
    if (war.battles.length > 0) waited += 1;
    assert.ok(hexDistance(before, column()) <= 4, `${hexDistance(before, column())} hexagons in hour ${war.hour}`);
  }
  assert.ok(waited > 1, "the battle has to block the road");
});

test("the same drawn orders give the same war, even when saved and reloaded every hour", () => {
  const play = (reload: boolean) => {
    let war = createWar(data, 5);
    send(war, "us-502-1", "ingouf-farm", ["hex-7-3", "hex-8-4", "causeway", "hex-9-6", "ingouf-farm"]);
    send(war, "us-501-1", "hex-16-2", ["hex-17-3", "hex-17-2", "hex-16-2"], "hold");
    for (let i = 0; i < 30; i += 1) {
      advanceHour(war, data);
      if (reload) war = JSON.parse(JSON.stringify(war)) as War;
    }
    return JSON.parse(JSON.stringify(war)) as War;
  };
  assert.deepEqual(play(true), play(false));
  assert.ok(play(false).battlesFought > 0);
});

test("a march to friendly ground finds a new way if the enemy takes the old one", () => {
  const war = createWar(data, 1);
  send(war, "us-502-1", "hex-15-2", undefined, "hold");
  run(war, 2);
  const { route } = unit(war, "us-502-1").order!;
  assert.ok(route!.includes("hex-13-2"), "the road is quickest");
  war.controllers["hex-13-2"] = "german";
  run(war, 6);
  assert.equal(unit(war, "us-502-1").area, "hex-15-2");
  assert.equal(war.controllers["hex-13-2"], "german");
});

const inForce = (war: War, id: string, area: string, goal: "seize" | "hold" = "seize") => {
  unit(war, id).order = { order: { goal, area, deadlineMinutes: 6000, maxCasualtyShare: 1, onFailure: "hold" }, startHour: 0, expiresHour: 100 };
};
/** Takes every unit out of the war except these. */
const only = (war: War, ...ids: string[]) => { for (const u of war.units) if (!ids.includes(u.id)) u.status = "destroyed"; };

test("the battalion that arrives first in the hour gets the ground, whatever the seed", () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    const war = createWar(data, seed);
    only(war, "us-502-1", "de-fjr6-3");
    unit(war, "us-502-1").area = "hex-8-2";
    unit(war, "de-fjr6-3").area = "hex-6-1";
    war.controllers["hex-6-1"] = "german";
    for (const id of ["us-502-1", "de-fjr6-3"]) inForce(war, id, "saint-come-du-mont");
    run(war, 1);
    assert.deepEqual(["us-502-1", "de-fjr6-3"].map((id) => unit(war, id).moving?.arrivesHour), [1.25, 1.5]);
    run(war, 1);
    assert.equal(unit(war, "us-502-1").area, "saint-come-du-mont", `seed ${seed}`);
    assert.equal(war.battles[0]?.attacker, "german", `seed ${seed}`);
  }
});

test("several quick steps can still beat one slow step to the same ground", () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    const war = createWar(data, seed);
    only(war, "us-502-1", "de-fjr6-3");
    unit(war, "de-fjr6-3").area = "hex-10-1";
    war.controllers["hex-10-1"] = "german";
    inForce(war, "us-502-1", "hex-10-2");
    inForce(war, "de-fjr6-3", "hex-10-2");
    // The Americans get there on the road at 1.75, with their third step this hour.
    unit(war, "us-502-1").moving = { to: "hex-8-2", arrivesHour: 1.25 };
    unit(war, "de-fjr6-3").moving = { to: "hex-10-2", arrivesHour: 1.9 };
    war.hour = 1;
    run(war, 1);
    assert.equal(unit(war, "us-502-1").area, "hex-10-2", `seed ${seed}`);
    assert.equal(unit(war, "de-fjr6-3").area, "hex-10-1", `seed ${seed}`);
  }
});

test("a battalion keeps the way it chose when its first step is an assault", () => {
  const war = createWar(data, 1);
  only(war, "us-502-1", "de-fjr6-3");
  const [attacker, defender] = [unit(war, "us-502-1"), unit(war, "de-fjr6-3")];
  attacker.area = "hex-9-6";
  war.controllers["hex-9-6"] = "american";
  defender.area = "ingouf-farm";
  defender.companies.forEach((c, i) => { c.fit = i === 0 ? 5 : 0; c.killed = c.start - c.fit; });
  inForce(war, "us-502-1", "carentan");
  run(war, 1);
  assert.equal(war.battles[0]?.area, "ingouf-farm");
  const chosen = attacker.order!.route;
  assert.ok(chosen);
  assert.deepEqual(chosen.slice(0, 2), ["hex-9-6", "ingouf-farm"]);
  // A way through friendly ground opens while they fight.
  for (const area of ["hex-10-7", "hex-11-8", "hex-11-9"]) war.controllers[area] = "american";
  while (war.battles.length > 0) run(war, 1);
  assert.equal(attacker.area, "ingouf-farm");
  while (attacker.moving === null && war.hour < 40) run(war, 1);
  assert.equal(attacker.moving?.to, chosen[2]);
});

test("a battalion still waiting for room to attack hasn't settled on a way", () => {
  const war = createWar(data, 1);
  for (const id of ["us-502-1", "us-502-2"]) {
    unit(war, id).area = "hex-9-6";
    inForce(war, id, "ingouf-farm");
  }
  war.controllers["hex-9-6"] = "american";
  run(war, 1);
  const [battle] = war.battles;
  assert.equal(battle?.attackers.length, 1);
  for (const id of ["us-502-1", "us-502-2"]) assert.equal(unit(war, id).order!.route !== undefined, battle!.attackers.includes(id), id);
});

test("troops who pass within sight of lost ground remember it, even if they are gone within the hour", () => {
  const war = createWar(data, 1);
  for (const u of war.units) if (u.side === "american") u.area = "saint-come-du-mont";
  unit(war, "us-502-1").area = "hex-15-1";
  war.controllers["brevands"] = war.controllers["hex-0-0"] = "german";
  const before = viewFor(war, data, "american").controllers;
  assert.equal(before["brevands"], "american");
  send(war, "us-502-1", "hex-15-2", ["hex-16-2", "hex-15-2"], "hold");
  while (unit(war, "us-502-1").area !== "hex-15-2") {
    assert.notEqual(unit(war, "us-502-1").area, "hex-16-2", "it has to pass in the middle of an hour");
    run(war, 1);
  }
  const after = viewFor(war, data, "american").controllers;
  assert.equal(after["brevands"], "german");
  assert.deepEqual(news(war, "american"), ["Brévands is in German hands."]);
  assert.equal(after["hex-0-0"], "american", "out of sight all along");
});

test("a retreating battalion remembers the lost ground it passes within sight of", () => {
  const war = createWar(data, 1);
  only(war, "us-501-1", "de-fjr6-3");
  const beaten = unit(war, "us-501-1");
  beaten.area = "hex-11-2";
  beaten.companies.forEach((c, i) => { c.fit = i === 0 ? 40 : 0; c.killed = c.start - c.fit; });
  unit(war, "de-fjr6-3").area = "hex-12-2";
  war.controllers["hex-12-2"] = "german";
  inForce(war, "de-fjr6-3", "hex-11-2");
  run(war, 1);
  assert.equal(war.battles.length, 1);
  const steps: string[] = [];
  let here = beaten.area;
  Object.defineProperty(beaten, "area", { enumerable: true, get: () => here, set: (area: string) => { here = area; steps.push(area); } });
  while (war.hour + 1 < war.battles[0]!.endsHour) run(war, 1);
  // Lost since the last look, and out of sight of where they end up.
  const lost = "hex-9-5";
  war.known!.american[lost] = "american";
  war.controllers[lost] = "german";
  run(war, 1);
  assert.equal(beaten.status, "active");
  const inSight = (area: string) => sightFrom(campaign, area).includes(lost);
  assert.deepEqual([steps.slice(0, -1).some(inSight), inSight(here)], [true, false], steps.join(" "));
  assert.equal(viewFor(war, data, "american").controllers[lost], "german");
});

test("a march that finishes before the hour is up beats reinforcements due on the hour", () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    const war = createWar(data, seed);
    only(war, "us-502-1");
    const [first, late] = [unit(war, "us-502-1"), unit(war, "de-ss37-1")];
    Object.assign(late, { status: "waiting", area: "periers-road", arrivesHour: 69 });
    first.area = "hex-2-17";
    war.controllers["hex-2-17"] = "american";
    war.hour = 67;
    inForce(war, "us-502-1", "periers-road");
    run(war, 1);
    assert.equal(first.moving?.arrivesHour, 68.25);
    run(war, 1);
    assert.deepEqual([first.area, war.controllers["periers-road"], late.status, war.battles.length], ["periers-road", "american", "waiting", 0], `seed ${seed}`);
  }
});

test("a march that finishes before its order runs out takes the ground, and one that doesn't can't", () => {
  for (const deadlineMinutes of [60, 120]) {
    const war = createWar(data, 1);
    only(war, "us-502-1");
    unit(war, "us-502-1").area = "hex-8-4";
    war.controllers["hex-8-4"] = "american";
    assert.equal(giveCommand(war, data, "american", { kind: "order", unitId: "us-502-1", order: { goal: "seize", area: "causeway", deadlineMinutes, maxCasualtyShare: 0.35, onFailure: "withdraw" } }), null);
    run(war, 1);
    assert.equal(unit(war, "us-502-1").moving?.arrivesHour, 1.25);
    run(war, 1);
    assert.equal(war.controllers["causeway"], "american", `${deadlineMinutes} minutes`);
  }
  // Due exactly when the order ends is too late.
  const war = createWar(data, 1);
  only(war, "us-502-1");
  unit(war, "us-502-1").area = "hex-8-4";
  war.controllers["hex-8-4"] = "american";
  inForce(war, "us-502-1", "causeway");
  unit(war, "us-502-1").order!.expiresHour = 2;
  unit(war, "us-502-1").moving = { to: "causeway", arrivesHour: 2 };
  war.hour = 1;
  run(war, 1);
  assert.equal(war.controllers["causeway"], "german");
});

test("new orders reach a battalion where its march has brought it by then", () => {
  const war = createWar(data, 1);
  only(war, "us-502-1");
  send(war, "us-502-1", "hex-15-2", undefined, "hold");
  run(war, 1);
  send(war, "us-502-1", "hex-6-2", undefined, "hold");
  run(war, 1);
  // It kept marching down the road until the hour, then turned around.
  assert.equal(unit(war, "us-502-1").area, "hex-10-2");
  assert.equal(unit(war, "us-502-1").moving?.to, "hex-9-2");
  run(war, 3);
  assert.equal(unit(war, "us-502-1").area, "hex-6-2");
});

test("a battalion held up by a battle walks in on the hour the battle ends", () => {
  const war = createWar(data, 1);
  only(war, "us-502-1", "us-502-2", "de-fjr6-3");
  unit(war, "us-502-2").area = "hex-8-2";
  const enemy = unit(war, "de-fjr6-3");
  enemy.area = "hex-8-1";
  enemy.companies.forEach((c, i) => { c.fit = i === 0 ? 20 : 0; c.killed = c.start - c.fit; });
  war.controllers["hex-8-1"] = "german";
  inForce(war, "de-fjr6-3", "hex-8-2");
  run(war, 1);
  assert.equal(war.battles.length, 1);
  const { endsHour } = war.battles[0]!;
  inForce(war, "us-502-1", "hex-8-2", "hold");
  unit(war, "us-502-1").moving = { to: "hex-8-2", arrivesHour: endsHour - 0.5 };
  run(war, endsHour - war.hour);
  assert.equal(war.controllers["hex-8-2"], "american");
  assert.equal(unit(war, "us-502-1").area, "hex-8-2");
});
