// Map-level combat: one battalion attacks another. Used for battles nobody is playing.
import type { BattleResult } from "../../contracts/messages.ts";
import type { BattalionSetup, CombatRules, Scenario, Side } from "./data.ts";
import { createRandom } from "./random.ts";

type Company = {
  id: string;
  name: string;
  start: number;
  fit: number;
  wounded: number;
  killed: number;
  firepower: number;
  morale: number;
  ammo: number;
  /** 0 is calm, 1 is fully pinned. */
  suppression: number;
  broken: boolean;
  distance: number;
};

type Force = {
  setup: BattalionSetup;
  companies: Company[];
  reserve: number;
  artilleryLeft: number;
  lastArtilleryTick: number;
};

type Hit = { target: Company; casualties: number; suppression: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const inFight = (force: Force) => force.companies.filter((c) => !c.broken && c.fit > 0);

function createForce(setup: BattalionSetup, distance: number, rules: CombatRules, random: () => number): Force {
  return {
    setup,
    companies: setup.companies.map((c) => ({
      id: c.id, name: c.name, start: c.men, fit: c.men, wounded: 0, killed: 0,
      // Leadership and luck differ from day to day, so each company fights a little better or worse.
      firepower: c.firepower * (1 + (random() * 2 - 1) * rules.companyVariation),
      morale: c.morale, ammo: c.ammo, suppression: 0, broken: false, distance,
    })),
    reserve: setup.ammoReserve,
    artilleryLeft: setup.artilleryMissions,
    lastArtilleryTick: -Infinity,
  };
}

function casualtyShare(force: Force): number {
  const start = force.companies.reduce((sum, c) => sum + c.start, 0);
  const fit = force.companies.reduce((sum, c) => sum + c.fit, 0);
  return start === 0 ? 1 : (start - fit) / start;
}

export type BattleOptions = { seed: number; battleId?: string; casualtyScale?: number };

/** The shared result, plus details only the war server needs. */
export type BattleReport = {
  result: BattleResult;
  /** Supplies each side has left. */
  attackerReserve: number; defenderReserve: number;
  /** The minute each artillery mission was fired. */
  artilleryMinutes: Record<Side, number[]>;
};

export function fightBattle(scenario: Scenario, rules: CombatRules, options: BattleOptions): BattleResult {
  return runBattle(scenario, rules, options).result;
}

export function runBattle(scenario: Scenario, rules: CombatRules, options: BattleOptions): BattleReport {
  const random = createRandom(options.seed);
  const battleId = options.battleId ?? `${scenario.map}-${options.seed}`;
  const scale = options.casualtyScale ?? 1;
  const attacker = createForce(scenario.attacker, rules.startDistanceMeters, rules, random);
  const defender = createForce(scenario.defender, 0, rules, random);
  const events: BattleResult["events"] = [];
  const artilleryMinutes: Record<Side, number[]> = { american: [], german: [] };
  const maxTicks = Math.ceil(scenario.attacker.order.deadlineMinutes / rules.tickMinutes);

  let outcome: BattleResult["outcome"] = "stalemate";
  let minute = 0;
  const log = (text: string) => events.push({ minute, text });
  /** Rounds up or down at random so that small losses average out correctly. */
  const roundRandomly = (value: number) => Math.floor(value) + (random() < value % 1 ? 1 : 0);

  function fire(from: Force, to: Force, attacking: boolean): Hit[] {
    const targets = inFight(to);
    if (targets.length === 0) return [];
    const hits: Hit[] = [];
    for (const company of inFight(from)) {
      if (company.ammo <= 0) continue;
      const target = targets[Math.floor(random() * targets.length)];
      if (!target) continue;
      const distance = attacking ? company.distance : target.distance;
      if (distance > rules.maxFireRangeMeters) continue;

      const range = Math.max(rules.minRangeEffect, 1 - distance / rules.maxFireRangeMeters);
      const close = distance <= rules.closeCombatMeters ? rules.closeCombatMultiplier : 1;
      const exposure = attacking ? 1 - scenario.defenderCover : rules.attackerExposure;
      const calm = 1 - company.suppression * rules.suppressionFirePenalty;
      const ammo = company.ammo < rules.lowAmmo ? rules.lowAmmoFireRate : 1;
      const luck = 1 + (random() * 2 - 1) * rules.fireVariation;
      const expected = company.fit * company.firepower * rules.casualtiesPerManPerTick
        * range * close * exposure * calm * ammo * luck;

      company.ammo = Math.max(0, company.ammo - rules.ammoPerFiringTick * ammo);
      hits.push({
        target,
        casualties: expected * scale,
        suppression: (expected / Math.max(1, target.fit)) * rules.suppressionPerHitShare,
      });
    }
    return hits;
  }

  function artillery(from: Force, to: Force, tick: number): Hit[] {
    const gun = rules.artillery;
    const targets = inFight(to);
    const nearest = Math.min(...inFight(attacker).map((c) => c.distance));
    const ready = from.artilleryLeft > 0 && tick >= gun.earliestTick
      && tick - from.lastArtilleryTick >= gun.ticksBetweenMissions && nearest > gun.safeDistanceMeters;
    if (!ready || targets.length === 0) return [];
    const target = targets.reduce((a, b) => (b.fit * b.firepower > a.fit * a.firepower ? b : a));
    from.artilleryLeft -= 1;
    from.lastArtilleryTick = tick;
    artilleryMinutes[from.setup.side].push(minute);
    log(`Artillery hits ${target.name}. Missions left: ${from.artilleryLeft}.`);
    return [{ target, casualties: target.fit * gun.casualtyShare * scale, suppression: gun.suppression }];
  }

  function applyHits(hits: Hit[]) {
    const totals = new Map<Company, { casualties: number; suppression: number }>();
    for (const hit of hits) {
      const total = totals.get(hit.target) ?? { casualties: 0, suppression: 0 };
      total.casualties += hit.casualties;
      total.suppression += hit.suppression;
      totals.set(hit.target, total);
    }
    for (const [company, total] of totals) {
      const lost = Math.min(company.fit, roundRandomly(total.casualties));
      const killed = Math.min(lost, roundRandomly(lost * rules.killedShare));
      company.fit -= lost;
      company.killed += killed;
      company.wounded += lost - killed;
      company.suppression = clamp(company.suppression + total.suppression, 0, 1);
      company.morale -= (lost / company.start) * rules.moraleLossPerCasualtyShare;
    }
  }

  function recover(force: Force) {
    for (const company of force.companies) {
      company.morale = clamp(
        company.morale + rules.moraleRecovery - company.suppression * rules.moraleLossPerSuppression, 0, 100);
      if (!company.broken && (company.fit === 0 || company.morale < rules.breakMorale)) {
        company.broken = true;
        log(`${company.name} breaks with ${company.fit} of ${company.start} still fit.`);
      }
      company.suppression *= rules.suppressionRecovery;
      if (!company.broken) {
        const supplied = Math.min(rules.ammoResupplyPerTick, force.reserve, 100 - company.ammo);
        company.ammo += supplied;
        force.reserve -= supplied;
      }
    }
  }

  log(`${scenario.attacker.name} attacks ${scenario.defender.name}.`);
  let reachedPosition = false;

  for (let tick = 1; tick <= maxTicks; tick += 1) {
    minute = tick * rules.tickMinutes;
    // Both sides choose their fire before losses apply, so neither gains from going first.
    applyHits([
      ...artillery(attacker, defender, tick),
      ...artillery(defender, attacker, tick),
      ...fire(attacker, defender, true),
      ...fire(defender, attacker, false),
    ]);
    for (const company of inFight(attacker)) {
      company.distance = Math.max(0, company.distance - rules.advanceMetersPerTick * (1 - company.suppression));
      if (!reachedPosition && company.distance <= rules.closeCombatMeters) {
        reachedPosition = true;
        log(`${company.name} reaches the defenders' position.`);
      }
    }
    recover(attacker);
    recover(defender);

    const attackerDone = inFight(attacker).length === 0
      || (attacker.setup.order.onFailure === "withdraw" && casualtyShare(attacker) >= attacker.setup.order.maxCasualtyShare);
    const defenderDone = inFight(defender).length === 0
      || (defender.setup.order.onFailure === "withdraw" && casualtyShare(defender) >= defender.setup.order.maxCasualtyShare);
    if (attackerDone) {
      // If both sides give way together, the defender still holds the ground.
      outcome = "defender_held";
      log("The attack fails and the attackers pull back.");
      break;
    }
    if (defenderDone) {
      outcome = "attacker_won";
      log("The defenders give up the position.");
      break;
    }
  }
  if (outcome === "stalemate") log("The deadline passes with both sides still fighting.");

  const round = (value: number) => Math.round(value * 10) / 10;
  const result: BattleResult = {
    schemaVersion: 1,
    messageId: `${battleId}-result`,
    type: "BattleResult",
    battleId,
    outcome,
    elapsedMinutes: minute,
    units: [...attacker.companies, ...defender.companies].map((c) => ({
      unitId: c.id, fit: c.fit, wounded: c.wounded, killed: c.killed, ammo: round(c.ammo), morale: round(c.morale),
    })),
    groundHeldBy: outcome === "attacker_won" ? attacker.setup.side : defender.setup.side,
    supportUsed: [attacker, defender].map((f) => ({
      side: f.setup.side, kind: "artillery" as const, missions: f.setup.artilleryMissions - f.artilleryLeft,
    })),
    events,
  };
  return { result, attackerReserve: attacker.reserve, defenderReserve: defender.reserve, artilleryMinutes };
}
