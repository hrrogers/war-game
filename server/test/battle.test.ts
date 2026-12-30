import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSchema, validate } from "../../contracts/validate.ts";
import { fightBattle } from "../src/battle.ts";
import { loadRules, loadScenario } from "../src/data.ts";

const rules = loadRules();
const seeds = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

function winRate(artilleryMissions: number, fights = 400): number {
  const scenario = loadScenario();
  scenario.attacker.artilleryMissions = artilleryMissions;
  return seeds(fights).filter((seed) => fightBattle(scenario, rules, { seed }).outcome === "attacker_won").length / fights;
}

test("the same seed gives exactly the same battle", () => {
  assert.deepEqual(fightBattle(loadScenario(), rules, { seed: 7 }), fightBattle(loadScenario(), rules, { seed: 7 }));
});

test("different seeds give different battles", () => {
  assert.notDeepEqual(fightBattle(loadScenario(), rules, { seed: 7 }).units, fightBattle(loadScenario(), rules, { seed: 8 }).units);
});

test("no soldier is ever created or lost from the count", () => {
  const scenario = loadScenario();
  const start = new Map([...scenario.attacker.companies, ...scenario.defender.companies].map((c) => [c.id, c.men]));
  for (const seed of seeds(300)) {
    const { units } = fightBattle(scenario, rules, { seed });
    assert.equal(units.length, start.size);
    for (const u of units) assert.equal(u.fit + u.wounded + u.killed, start.get(u.unitId), `${u.unitId}, seed ${seed}`);
  }
});

test("every result matches the shared message definition", () => {
  const schema = loadSchema("BattleResult");
  for (const seed of seeds(100)) assert.deepEqual(validate(schema, fightBattle(loadScenario(), rules, { seed })), []);
});

test("the winner holds the ground", () => {
  for (const seed of seeds(100)) {
    const result = fightBattle(loadScenario(), rules, { seed });
    assert.equal(result.groundHeldBy, result.outcome === "attacker_won" ? "american" : "german");
  }
});

test("more artillery clearly improves the attacker's chances", () => {
  const none = winRate(0), three = winRate(3), six = winRate(6);
  assert.ok(three > none + 0.15, `${none} then ${three}`);
  assert.ok(six > three + 0.05, `${three} then ${six}`);
});

test("either side can win the standard fight", () => {
  const rate = winRate(3);
  assert.ok(rate > 0.5 && rate < 0.9, `attacker win rate was ${rate}`);
});

test("artillery can't fire more missions than it was given", () => {
  const scenario = loadScenario();
  scenario.attacker.artilleryMissions = 2;
  for (const seed of seeds(100)) {
    const used = fightBattle(scenario, rules, { seed }).supportUsed.find((s) => s.side === "american");
    assert.ok(used && used.missions <= 2);
  }
});

test("setting casualties to zero causes no losses", () => {
  const { units } = fightBattle(loadScenario(), rules, { seed: 3, casualtyScale: 0 });
  assert.ok(units.every((u) => u.wounded === 0 && u.killed === 0));
});

test("fighting a battle doesn't change the scenario", () => {
  const scenario = loadScenario();
  fightBattle(scenario, rules, { seed: 5 });
  assert.deepEqual(scenario, loadScenario());
});
