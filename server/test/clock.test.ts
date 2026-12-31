import assert from "node:assert/strict";
import { test } from "node:test";
import { WarClock, warMinutesPerMinute, type Presence } from "../src/clock.ts";
import { loadSettings } from "../src/data.ts";

const { clock: settings } = loadSettings();
const online: Presence = { american: 1, german: 0, playerInBattle: false, versus: false, aiStandIn: false };

test("one real minute is two hours on the map, or ten minutes during a battle", () => {
  assert.equal(new WarClock(settings).advance(60_000, online), 2);
  assert.equal(warMinutesPerMinute(settings, { ...online, playerInBattle: true }), 10);
});

test("short ticks add up without losing time", () => {
  const clock = new WarClock(settings);
  let hours = 0;
  for (let i = 0; i < 600; i += 1) hours += clock.advance(1000, { ...online, playerInBattle: true });
  assert.ok(Math.abs(hours * 60 + clock.minutes - 100) < 1e-6);
});

test("the war pauses when nobody is online, or a versus side is missing", () => {
  assert.equal(warMinutesPerMinute(settings, { ...online, american: 0 }), 0);
  assert.equal(warMinutesPerMinute(settings, { ...online, versus: true }), 0);
  assert.equal(warMinutesPerMinute(settings, { ...online, versus: true, aiStandIn: true }), 120);
  assert.equal(warMinutesPerMinute(settings, { ...online, versus: true, german: 1 }), 120);
});

test("impossible times are refused and leave the clock alone", () => {
  const empty = { american: 0, german: 0, playerInBattle: false, versus: false, aiStandIn: false };
  const clock = new WarClock({ mapHoursPerMinute: 2, battleMinutesPerMinute: 10, pauseWhenEmpty: true }, 30);
  for (const time of [Infinity, NaN, -1]) assert.throws(() => clock.advance(time, empty));
  assert.equal(clock.minutes, 30);
});
