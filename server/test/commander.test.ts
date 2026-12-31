import assert from "node:assert/strict";
import { test } from "node:test";
import { command, decide } from "../src/commander.ts";
import { loadPlans, loadWarData } from "../src/simulate.ts";
import { advanceHour, createWar, viewFor } from "../src/war.ts";

const data = loadWarData();
const plans = loadPlans();

test("the AI renews orders before they run out, so defenders keep their artillery", () => {
  const war = createWar(data, 1);
  const defender = war.units.find((u) => u.id === "de-fjr6-2")!;
  while (war.hour < data.rules.ai.orderHours * 2 + 1) {
    command(war, data, "german", plans.german["counterattack"]!);
    advanceHour(war, data);
    assert.ok(defender.order, `no order at hour ${war.hour}`);
    assert.equal(defender.artillery, data.rules.ai.artilleryPerDefense, `artillery at hour ${war.hour}`);
  }
});

test("the AI counts the defenders even with no friendly ground beside the target", () => {
  const war = createWar(data, 1);
  war.hour = 75;
  const tanks = war.units.find((u) => u.id === "us-cca-tank")!;
  tanks.status = "active";
  const orderFor = () => decide(viewFor(war, data, "american"), data, plans.american["causeway"]!)
    .find((c) => c.kind === "order" && c.unitId === tanks.id);
  for (const c of tanks.companies) { c.killed = c.start - 5; c.fit = 5; }
  const weak = orderFor();
  assert.ok(weak?.kind === "order" && weak.order.goal === "hold", "15 men must not attack a town alone");
});
