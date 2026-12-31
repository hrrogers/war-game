import { parseArgs } from "node:util";
import { defaultPlans, loadPlans, loadWarData, simulateWar } from "./simulate.ts";
import { fitMen, hourOfDay, type War } from "./war.ts";

const { values } = parseArgs({
  options: {
    seed: { type: "string", default: "1" },
    runs: { type: "string", default: "1" },
    plan: { type: "string", default: defaultPlans.american },
    "german-plan": { type: "string", default: defaultPlans.german },
  },
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
function wholeNumber(name: string, text: string, min: number): number {
  const value = Number(text);
  if (text.trim() === "" || !Number.isSafeInteger(value) || value < min) fail(`--${name} must be a whole number, ${min} or more.`);
  return value;
}

const seed = wholeNumber("seed", values.seed, 0);
const runs = wholeNumber("runs", values.runs, 1);
const data = loadWarData();
const plans = loadPlans();
if (values.plan !== "all" && !Object.hasOwn(plans.american, values.plan)) fail(`--plan must be all or one of: ${Object.keys(plans.american).join(", ")}.`);
if (!Object.hasOwn(plans.german, values["german-plan"])) fail(`--german-plan must be one of: ${Object.keys(plans.german).join(", ")}.`);

const losses = (war: War, side: string) => war.units.filter((u) => u.side === side)
  .reduce((total, u) => total + u.companies.reduce((n, c) => n + c.killed + c.wounded, 0), 0);
const time = (hour: number) => {
  const date = new Date(Date.parse(data.campaign.startsAt) + hour * 3_600_000);
  return `June ${date.getUTCDate()}, ${String(hourOfDay(data.campaign, hour)).padStart(2, "0")}:00`;
};

if (runs === 1 && values.plan !== "all") {
  const war = simulateWar(data, plans, { american: values.plan, german: values["german-plan"] }, seed);
  console.log(`${data.campaign.name}, seed ${seed}\nAmerican plan: ${plans.american[values.plan]!.name}\n`);
  // This is the full story, including what each side couldn't see. Players get viewFor instead.
  for (const entry of war.log) console.log(`${time(entry.hour).padEnd(15)}${entry.text}`);
  console.log();
  console.table(war.units.map((u) => ({ unit: u.name, status: u.status, area: u.area, fit: fitMen(u), start: u.companies.reduce((n, c) => n + c.start, 0) })));
} else {
  const rows = (values.plan === "all" ? Object.keys(plans.american) : [values.plan]).map((plan) => {
    let wins = 0, american = 0, german = 0, battles = 0;
    const taken: number[] = [];
    for (let i = 0; i < runs; i += 1) {
      const war = simulateWar(data, plans, { american: plan, german: values["german-plan"] }, seed + i);
      if (war.winner === "american") wins += 1;
      american += losses(war, "american");
      german += losses(war, "german");
      battles += war.battlesFought;
      const first = war.log.find((e) => e.text === "American troops take Carentan.");
      if (first) taken.push(first.hour);
    }
    const middle = taken.sort((a, b) => a - b)[Math.floor(taken.length / 2)];
    return {
      plan, "American wins": `${((wins / runs) * 100).toFixed(1)}%`, "ever took Carentan": `${((taken.length / runs) * 100).toFixed(1)}%`,
      "typical capture": middle === undefined ? "never" : time(middle), "American losses": Math.round(american / runs),
      "German losses": Math.round(german / runs), battles: (battles / runs).toFixed(1),
    };
  });
  console.log(`${data.campaign.name}, ${runs} wars for each plan`);
  console.table(rows);
}
