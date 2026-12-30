import { parseArgs } from "node:util";
import { fightBattle } from "./battle.ts";
import { loadRules, loadScenario, loadSettings, type BattalionSetup } from "./data.ts";

const { values } = parseArgs({
  options: {
    seed: { type: "string", default: "1" },
    runs: { type: "string", default: "1" },
    artillery: { type: "string" },
  },
});

function wholeNumber(name: string, text: string, min: number): number {
  const value = Number(text);
  if (text.trim() === "" || !Number.isSafeInteger(value) || value < min) {
    console.error(`--${name} must be a whole number, ${min} or more.`);
    process.exit(1);
  }
  return value;
}

const seed = wholeNumber("seed", values.seed, 0);
const runs = wholeNumber("runs", values.runs, 1);
const scenario = loadScenario();
if (values.artillery !== undefined) scenario.attacker.artilleryMissions = wholeNumber("artillery", values.artillery, 0);
const rules = loadRules();
const casualtyScale = loadSettings().combat.casualtyScale;

const losses = (setup: BattalionSetup, units: ReturnType<typeof fightBattle>["units"]) => {
  const ids = new Set(setup.companies.map((c) => c.id));
  return units.filter((u) => ids.has(u.unitId)).reduce((sum, u) => sum + u.killed + u.wounded, 0);
};

if (runs === 1) {
  const result = fightBattle(scenario, rules, { seed, casualtyScale });
  console.log(`${scenario.name}, seed ${seed}\n`);
  for (const event of result.events) console.log(`${String(event.minute).padStart(4)} min  ${event.text}`);
  console.log(`\nResult: ${result.outcome.replace("_", " ")} after ${result.elapsedMinutes} minutes\n`);
  const names = new Map([...scenario.attacker.companies, ...scenario.defender.companies].map((c) => [c.id, c.name]));
  console.table(result.units.map((u) => ({
    company: names.get(u.unitId), fit: u.fit, wounded: u.wounded, killed: u.killed, ammo: u.ammo, morale: u.morale,
  })));
} else {
  const count = { attacker_won: 0, defender_held: 0, stalemate: 0 };
  let attackerLosses = 0, defenderLosses = 0, minutes = 0;
  for (let i = 0; i < runs; i += 1) {
    const result = fightBattle(scenario, rules, { seed: seed + i, casualtyScale });
    count[result.outcome] += 1;
    minutes += result.elapsedMinutes;
    attackerLosses += losses(scenario.attacker, result.units);
    defenderLosses += losses(scenario.defender, result.units);
  }
  const percent = (n: number) => `${((n / runs) * 100).toFixed(1)}%`;
  console.log(`${scenario.name}, ${runs} fights, ${scenario.attacker.artilleryMissions} artillery missions`);
  console.log(`Attacker wins: ${percent(count.attacker_won)}  Defender holds: ${percent(count.defender_held)}  Stalemate: ${percent(count.stalemate)}`);
  console.log(`Average losses: attacker ${(attackerLosses / runs).toFixed(0)}, defender ${(defenderLosses / runs).toFixed(0)}`);
  console.log(`Average length: ${(minutes / runs).toFixed(0)} minutes`);
}
