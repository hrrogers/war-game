import { readFileSync } from "node:fs";
import type { BattleStart } from "../../contracts/messages.ts";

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

export type Settings = { combat: { casualtyScale: number } };

function load<T>(file: string): T {
  return JSON.parse(readFileSync(new URL(`../../data/${file}`, import.meta.url), "utf8")) as T;
}

export const loadScenario = (): Scenario => load("hill-30.json");
export const loadRules = (): CombatRules => load("combat.json");
export const loadSettings = (): Settings => load("settings.json");
