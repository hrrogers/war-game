import assert from "node:assert/strict";
import { test } from "node:test";
import { hexDistance, hexNeighbors, type Hex } from "../src/hexmap.ts";
import { createRandom } from "../src/random.ts";
import { loadWarData } from "../src/simulate.ts";
import { advanceHour, createWar, findRoute, giveCommand, neighbors, viewFor, type War } from "../src/war.ts";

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

test("losing a named place is news to both sides", () => {
  const war = createWar(data, 1);
  war.controllers["brevands"] = "german";
  assert.equal(viewFor(war, data, "american").controllers["brevands"], "german");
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
