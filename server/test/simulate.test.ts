import assert from "node:assert/strict";
import { test } from "node:test";
import { command } from "../src/commander.ts";
import { defaultPlans, loadPlans, loadWarData, simulateWar } from "../src/simulate.ts";
import { advanceHour, createWar, enemyOf, sides, viewFor, type War } from "../src/war.ts";

const data = loadWarData();
const plans = loadPlans();
// Set WARS=1000 for the full gate for milestone 2 and for the hexagon map.
const wars = Number(process.env["WARS"] ?? 48);
const choices = Object.keys(plans.american).flatMap((american) => Object.keys(plans.german).map((german) => ({ american, german })));

const terrainOf = new Map(data.campaign.areas.map((a) => [a.id, data.campaign.hexagons?.terrain[a.terrain!]]));

function step(war: War) {
  for (const side of sides) command(war, data, side, plans[side][defaultPlans[side]]!);
  advanceHour(war, data);
}

function checkRules(war: War, label: string) {
  for (const u of war.units) {
    assert.ok(u.ammoReserve >= 0 && u.artillery >= 0, label);
    for (const c of u.companies) {
      assert.equal(c.fit + c.wounded + c.killed, c.start, `${label}: ${c.id}`);
      assert.ok(c.fit >= 0 && c.ammo >= 0 && c.ammo <= 100 && c.morale >= 0 && c.morale <= 100, `${label}: ${c.id}`);
    }
    if (u.status === "active" && !u.battleId) assert.equal(war.controllers[u.area], u.side, `${label}: ${u.id} is on enemy ground`);
  }
  for (const side of sides) {
    const { artillery, airStrikes } = war.support[side];
    const daily = data.campaign.sides[side].support;
    assert.ok(artillery >= 0 && artillery <= daily.artilleryPerDay && airStrikes >= 0 && airStrikes <= daily.airStrikesPerDay, label);
  }
}

test(`${wars} AI wars finish with every rule intact`, () => {
  for (let seed = 1; seed <= wars; seed += 1) {
    const choice = choices[seed % choices.length]!;
    const war = createWar(data, seed);
    while (!war.winner) {
      for (const side of sides) command(war, data, side, plans[side][choice[side]]!);
      advanceHour(war, data);
      checkRules(war, `seed ${seed}, hour ${war.hour}`);
      for (const u of war.units) assert.notEqual(terrainOf.get(u.area)?.hours, null, `seed ${seed}: ${u.id} is standing in the marsh`);
    }
    assert.equal(war.hour, data.campaign.durationHours);
    assert.equal(war.battles.length, 0);
  }
});

test("the same seed and plans give exactly the same war", () => {
  assert.deepEqual(simulateWar(data, plans, defaultPlans, 5), simulateWar(data, plans, defaultPlans, 5));
  assert.notDeepEqual(simulateWar(data, plans, defaultPlans, 5).units, simulateWar(data, plans, defaultPlans, 6).units);
});

test("a war saved and reloaded every hour ends the same way", () => {
  let war = createWar(data, 9);
  while (!war.winner) {
    step(war);
    war = JSON.parse(JSON.stringify(war)) as War;
  }
  assert.deepEqual(war, JSON.parse(JSON.stringify(simulateWar(data, plans, defaultPlans, 9))));
});

test("neither side is ever sent hidden enemy information", () => {
  const war = createWar(data, 3);
  while (!war.winner) {
    step(war);
    for (const side of sides) {
      const sent = JSON.stringify(viewFor(war, data, side));
      for (const u of war.units.filter((e) => e.side === enemyOf(side))) {
        assert.ok(!sent.includes(u.id) && !sent.includes(u.name), `${side} learned about ${u.name} at hour ${war.hour}`);
      }
    }
  }
});

test("changing a view can't change the war", () => {
  const war = createWar(data, 3);
  const before = structuredClone(war);
  const view = viewFor(war, data, "american");
  view.units[0]!.companies[0]!.fit = 9999;
  view.controllers["carentan"] = "american";
  assert.deepEqual(war, before);
});

test("attacking from both directions beats forcing the causeway", () => {
  const wins = (american: string) => Array.from({ length: 30 }, (_, i) => i + 1)
    .filter((seed) => simulateWar(data, plans, { american, german: "counterattack" }, seed).winner === "american").length;
  const [both, causeway] = [wins("both"), wins("causeway")];
  assert.ok(both > causeway + 10, `${both} wins against ${causeway}`);
});
