import { command } from "./commander.ts";
import { loadCampaign, loadPlans, loadRules, loadSettings, loadWarRules, type MapKind, type Plans, type Side } from "./data.ts";
import { advanceHour, createWar, sides, type War, type WarData } from "./war.ts";

export const loadWarData = (map?: MapKind): WarData => ({
  campaign: loadCampaign(map), rules: loadWarRules(), combat: loadRules(), casualtyScale: loadSettings().combat.casualtyScale,
});

export type PlanChoice = Record<Side, string>;

/** Plays a whole war between two AI commanders. */
export function simulateWar(data: WarData, plans: Plans, choice: PlanChoice, seed: number): War {
  const chosen = (side: Side) => {
    const plan = plans[side][choice[side]];
    if (!plan) throw new Error(`Unknown ${side} plan: ${choice[side]}. Choose from ${Object.keys(plans[side]).join(", ")}.`);
    return plan;
  };
  const byside = { american: chosen("american"), german: chosen("german") };
  const war = createWar(data, seed);
  while (!war.winner) {
    for (const side of sides) command(war, data, side, byside[side]);
    advanceHour(war, data);
  }
  return war;
}

export const defaultPlans: PlanChoice = { american: "both", german: "counterattack" };
export { loadPlans };
