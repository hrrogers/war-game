import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { BattleCheckpoint, BattleResult, BattleStart, PlayerAdvance, PlayerAirStrike, PlayerOrder, WarEvent } from "../../contracts/messages.ts";
import { loadSchema, validate } from "../../contracts/validate.ts";
import { generate, outputFile } from "../../scripts/generate-contracts.ts";

const order: BattleStart["orders"][number]["order"] = {
  goal: "seize", area: "hill-30", deadlineMinutes: 240, maxCasualtyShare: 0.35, onFailure: "withdraw",
};
const start: BattleStart = {
  schemaVersion: 1, messageId: "m1", type: "BattleStart", battleId: "b1", seed: 1, map: "hill-30",
  startsAt: "1944-06-12T05:00:00Z", attacker: "american",
  units: [{ unitId: "us-1", name: "D Company", side: "american", men: 125, ammo: 100, morale: 85 }],
  support: [{ side: "american", kind: "artillery", missions: 3 }],
  orders: [{ side: "american", order }], weather: "clear",
};
const event: WarEvent = {
  schemaVersion: 1, messageId: "m2", type: "WarEvent", battleId: "b1", sequence: 1, kind: "new_order", side: "american", order,
};
const checkpoint: BattleCheckpoint = {
  schemaVersion: 1, messageId: "m3", type: "BattleCheckpoint", battleId: "b1", sequence: 1, elapsedMinutes: 10,
  units: [{ unitId: "us-1", fit: 120, wounded: 4, killed: 1, ammo: 90, morale: 80 }],
  groundHeldBy: "german", supportUsed: [],
};

test("valid messages pass", () => {
  assert.deepEqual(validate(loadSchema("BattleStart"), start), []);
  assert.deepEqual(validate(loadSchema("WarEvent"), event), []);
  assert.deepEqual(validate(loadSchema("BattleCheckpoint"), checkpoint), []);
});

test("valid results and player messages pass, and broken ones don't", () => {
  const { sequence: _sequence, type: _type, ...shared } = checkpoint;
  const result: BattleResult = { ...shared, type: "BattleResult", outcome: "defender_held", events: [{ minute: 5, text: "Contact." }] };
  const playerOrder: PlayerOrder = { kind: "order", unitId: "us-1", order: { ...order, goal: "seize" }, startHour: 3, strikeHour: 4, artilleryMissions: 2 };
  const airStrike: PlayerAirStrike = { kind: "air_strike", area: "hill-30" };
  const advance: PlayerAdvance = { hours: 3, stopAtReport: false };
  assert.deepEqual(validate(loadSchema("BattleResult"), result), []);
  assert.deepEqual(validate(loadSchema("PlayerOrder"), playerOrder), []);
  assert.deepEqual(validate(loadSchema("PlayerAirStrike"), airStrike), []);
  assert.deepEqual(validate(loadSchema("PlayerAdvance"), advance), []);

  assert.deepEqual(validate(loadSchema("BattleResult"), { ...result, outcome: "draw" }).length, 1);
  assert.deepEqual(validate(loadSchema("PlayerOrder"), { ...playerOrder, side: "german" }), ["message.side is not allowed"]);
  assert.deepEqual(validate(loadSchema("PlayerAirStrike"), { kind: "air_strike" }), ["message.area is missing"]);
  assert.deepEqual(validate(loadSchema("PlayerAdvance"), { ...advance, hours: 25 }), ["message.hours must be at most 24"]);
});

test("broken messages explain what is wrong", () => {
  const schema = loadSchema("BattleCheckpoint");
  const { battleId: _removed, ...missing } = checkpoint;
  assert.deepEqual(validate(schema, missing), ["message.battleId is missing"]);
  assert.deepEqual(validate(schema, { ...checkpoint, enemyPlan: "secret" }), ["message.enemyPlan is not allowed"]);
  assert.deepEqual(validate(schema, { ...checkpoint, schemaVersion: 2 }), ["message.schemaVersion must be 1"]);
  assert.deepEqual(validate(schema, { ...checkpoint, elapsedMinutes: -1 }), ["message.elapsedMinutes must be at least 0"]);
});

test("generated TypeScript matches the message definitions", () => {
  assert.equal(readFileSync(outputFile, "utf8"), generate(), 'Run "npm run generate"');
});
