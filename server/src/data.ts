import { readFileSync } from "node:fs";
import type { BattleStart } from "../../contracts/messages.ts";
import { withHexagons, type Hex, type HexMap } from "./hexmap.ts";

export type Side = BattleStart["attacker"];
export type Order = BattleStart["orders"][number]["order"];

export type CompanySetup = { id: string; name: string; men: number; firepower: number; morale: number; ammo: number };
export type BattalionSetup = {
  side: Side;
  name: string;
  /** Resupply points shared by the battalion. One point restores one point of a company's ammunition. */
  ammoReserve: number;
  artilleryMissions: number;
  order: Order;
  companies: CompanySetup[];
};
export type Scenario = {
  version: number;
  name: string;
  note: string;
  map: string;
  startsAt: string;
  /** Share of incoming fire the defender's position stops, from 0 to 1. */
  defenderCover: number;
  attacker: BattalionSetup;
  defender: BattalionSetup;
};

export type CombatRules = {
  version: number;
  tickMinutes: number;
  startDistanceMeters: number;
  maxFireRangeMeters: number;
  advanceMetersPerTick: number;
  closeCombatMeters: number;
  closeCombatMultiplier: number;
  minRangeEffect: number;
  casualtiesPerManPerTick: number;
  fireVariation: number;
  companyVariation: number;
  killedShare: number;
  attackerExposure: number;
  suppressionPerHitShare: number;
  suppressionRecovery: number;
  suppressionFirePenalty: number;
  ammoPerFiringTick: number;
  ammoResupplyPerTick: number;
  lowAmmo: number;
  lowAmmoFireRate: number;
  moraleLossPerCasualtyShare: number;
  moraleLossPerSuppression: number;
  moraleRecovery: number;
  breakMorale: number;
  artillery: {
    earliestTick: number;
    ticksBetweenMissions: number;
    suppression: number;
    casualtyShare: number;
    safeDistanceMeters: number;
  };
};

export type Settings = { clock: ClockSettings; session: { aiStandIn: boolean }; combat: { casualtyScale: number } };

function load<T>(file: string): T {
  return JSON.parse(readFileSync(new URL(`../../data/${file}`, import.meta.url), "utf8")) as T;
}

export const loadScenario = (): Scenario => load("hill-30.json");
export const loadRules = (): CombatRules => load("combat.json");
export const loadSettings = (): Settings => load("settings.json");

export type ReinforcementSetup = { entry: string; earliestHour: number };
export type WarUnitSetup = {
  id: string;
  name: string;
  side: Side;
  /** Starting area. Units without one arrive later, as described by `reinforcement`. */
  area?: string;
  reinforcement?: ReinforcementSetup;
  ammoReserve: number;
  companies: CompanySetup[];
};
/** Longitude, then latitude. */
export type Point = [number, number];
export type AreaSetup = {
  id: string;
  name: string;
  controller: Side;
  /** Longitude and latitude, used only to draw the map. */
  position: Point;
  /** Share of incoming fire that defenders here avoid, from 0 to 1. */
  defenderCover: number;
  /** The most battalions each side can fit into one battle here. */
  frontage: number;
  /** Set on hexagon maps: where it is, its kind of ground, and whether it is a named place. */
  hex?: Hex;
  terrain?: string;
  landmark?: boolean;
};
export type Campaign = {
  version: number;
  name: string;
  note: string;
  startsAt: string;
  durationHours: number;
  /** Whoever holds this area when time runs out wins. */
  objective: string;
  areas: AreaSetup[];
  /** Water drawn on the map. It has no effect on the rules. */
  sketch: { rivers: Point[][]; marshes: Point[][] };
  /** `attackLimit` is the most battalions that can attack along this approach at once. */
  links: Array<{ between: [string, string]; hours: number; attackLimit: number; road?: boolean }>;
  /** Set on hexagon maps, which also have rules for sight, retreats and moving close to the enemy. */
  hexagons?: Pick<HexMap, "origin" | "hexMeters" | "sightSteps" | "retreatSteps" | "closeSlowdown" | "terrain">;
  sides: Record<Side, { supplySources: string[]; support: { artilleryPerDay: number; airStrikesPerDay: number } }>;
  units: WarUnitSetup[];
};

export type WarRules = {
  version: number;
  orderDelayHours: number;
  restHoursAfterBattle: number;
  /** After a failed attack, fresh battalions need this long to move up and try again. */
  hoursBetweenAttacks: number;
  battleDeadlineMinutes: number;
  refillHour: number;
  daylight: { fromHour: number; toHour: number };
  supply: { reservePerHour: number; companyAmmoPerHour: number };
  moraleRecoveryPerHour: number;
  moraleRecoveryCutOffPerHour: number;
  restedMorale: number;
  minAttackMorale: number;
  /** Cover lost by defenders for each extra direction they are attacked from. */
  flankCoverLoss: number;
  /** Cover missing from a position that has just been captured. It returns over `digInHours`. */
  newPositionCoverLoss: number;
  digInHours: number;
  minCover: number;
  retreatMoraleLoss: number;
  airStrike: { casualtyShare: number; moraleLoss: number; reinforcementDelayHours: number };
  reinforcementMaxDelayHours: number;
  reportRounding: number;
  ai: {
    thinkEveryHours: number;
    /** How long the AI's orders last. It renews them before they run out. */
    orderHours: number;
    attackRatio: number;
    assumedEnemyMen: number;
    maxCasualtyShareAttack: number;
    maxCasualtyShareDefend: number;
    artilleryPerAttack: number;
    artilleryPerDefense: number;
  };
};

export type Plan = { name: string; groups: Array<{ units: string[]; route: string[]; hold: string }> };
export type Plans = Record<Side, Record<string, Plan>>;
export type ClockSettings = { mapHoursPerMinute: number; battleMinutesPerMinute: number; pauseWhenEmpty: boolean };

/** "hexagons" is the map players draw on. "areas" is the first, simpler map with nine areas. */
export type MapKind = "hexagons" | "areas";
export const loadCampaign = (map: MapKind = "hexagons"): Campaign => {
  const campaign = load<Campaign>("carentan.json");
  return map === "areas" ? campaign : withHexagons(campaign, load<HexMap>("carentan-hexagons.json"));
};
export const loadWarRules = (): WarRules => load("war-rules.json");
export const loadPlans = (): Plans => load("plans.json");
