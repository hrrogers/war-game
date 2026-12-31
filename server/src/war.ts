// The war server's rules: units, orders, movement, supply, support and battles, one hour at a time.
// The state is plain data, so a war can be saved as JSON and carried on later.
import { runBattle, type BattleReport } from "./battle.ts";
import type { AreaSetup, BattalionSetup, Campaign, CombatRules, Order, Point, Side, WarRules } from "./data.ts";
import { hexDistance } from "./hexmap.ts";
import { createRandom } from "./random.ts";

export type WarData = { campaign: Campaign; rules: WarRules; combat: CombatRules; casualtyScale: number };

export type WarCompany = {
  id: string; name: string; start: number; fit: number; wounded: number; killed: number;
  firepower: number; morale: number; ammo: number;
};
export type UnitOrder = {
  order: Order;
  /** Until this hour the unit stays on friendly ground and attacks nobody. */
  startHour: number;
  /** Attacks also wait for this hour. A unit with ground to cross first starts before it, and never strikes early. */
  strikeHour?: number;
  expiresHour: number;
  /** When a player drew the way: where it starts, then the areas to pass through. Otherwise the unit finds its own. */
  path?: string[];
  /** The way the unit found for itself, kept from when it sets off so that it doesn't turn back halfway. Starts where it set off. */
  route?: string[];
};
export type WarUnit = {
  id: string;
  name: string;
  side: Side;
  status: "waiting" | "active" | "destroyed" | "captured";
  area: string;
  arrivesHour: number;
  companies: WarCompany[];
  ammoReserve: number;
  maxAmmoReserve: number;
  /**
   * Missions assigned to this unit and not yet fired, including any for a pending order.
   * A new order can use these plus the side's pool.
   */
  artillery: number;
  order: UnitOrder | null;
  pending: (UnitOrder & { effectiveHour: number }) | null;
  /** The hour can be a fraction, because hexagons take less than an hour to cross. */
  moving: { to: string; arrivesHour: number } | null;
  battleId: string | null;
  restUntil: number;
  inSupply: boolean;
};
export type WarBattle = {
  id: string; area: string; attacker: Side; attackers: string[]; defenders: string[]; startedHour: number; endsHour: number;
  /** Artillery missions each side brought to the battle. */
  missions: Record<Side, number>;
  /** Missions fired up to this minute came out of an earlier day's support. */
  dayStartMinute: number;
} & BattleReport;
export type WarLogEntry = { hour: number; visibleTo: Side[]; text: string };
export type War = {
  version: 1;
  seed: number;
  hour: number;
  controllers: Record<string, Side>;
  /** Hexagon maps only: who each side last knew to hold each area. Views use this instead of `controllers`. */
  known?: Record<Side, Record<string, Side>>;
  /** The hour each captured area changed hands. New owners need time to dig in. */
  takenAt: Record<string, number>;
  units: WarUnit[];
  battles: WarBattle[];
  battlesFought: number;
  /** When each side can next attack an area where its last attack failed, by "side area". */
  nextAttack: Record<string, number>;
  support: Record<Side, { artillery: number; airStrikes: number }>;
  log: WarLogEntry[];
  winner: Side | null;
};

export type Command =
  | { kind: "order"; unitId: string; order: Order; startHour?: number; strikeHour?: number; artilleryMissions?: number; path?: string[] }
  | { kind: "air_strike"; area: string };

export const sides: Side[] = ["american", "german"];
export const enemyOf = (side: Side): Side => (side === "american" ? "german" : "american");
const adjective = (side: Side) => (side === "american" ? "American" : "German");
const both = sides;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export const fitMen = (unit: { companies: WarCompany[] }) => sum(unit.companies.map((c) => c.fit));
export const averageMorale = (unit: { companies: WarCompany[] }) => {
  const men = fitMen(unit);
  return men === 0 ? 0 : sum(unit.companies.map((c) => c.morale * c.fit)) / men;
};
export const strength = (unit: { companies: WarCompany[] }) => sum(unit.companies.map((c) => c.fit * c.firepower));

function areaOf(data: WarData, id: string): AreaSetup {
  const area = data.campaign.areas.find((a) => a.id === id);
  if (!area) throw new Error(`Unknown area: ${id}`);
  return area;
}
/** An area's name inside a sentence. */
const placeName = (data: WarData, id: string) => {
  const { name, landmark } = areaOf(data, id);
  return landmark === false ? name.charAt(0).toLowerCase() + name.slice(1) : name;
};
function unitOf(war: War, id: string): WarUnit {
  const unit = war.units.find((u) => u.id === id);
  if (!unit) throw new Error(`Unknown unit: ${id}`);
  return unit;
}
/** The part of a campaign needed to find routes. The browser map has this without the rest. */
export type RoadNetwork = Pick<Campaign, "links">;

type Neighbor = { area: string; hours: number; attackLimit: number };
const networks = new WeakMap<Campaign["links"], Map<string, Neighbor[]>>();

/** The areas a unit can march to from here. */
export function neighbors({ links }: RoadNetwork, area: string): Neighbor[] {
  let network = networks.get(links);
  if (!network) {
    network = new Map();
    for (const { between: [a, b], hours, attackLimit } of links) {
      for (const [from, to] of [[a, b], [b, a]] as const) {
        const list = network.get(from) ?? [];
        list.push({ area: to, hours, attackLimit });
        network.set(from, list);
      }
    }
    networks.set(links, network);
  }
  return network.get(area) ?? [];
}

/**
 * The quickest route, not including the starting area. Null if there isn't one.
 * `delay` multiplies the time of a step, for example to avoid moving close to the enemy.
 */
export function findRoute(
  campaign: RoadNetwork, from: string, to: string, canEnter: (area: string) => boolean, delay?: (from: string, to: string) => number,
): { steps: string[]; hours: number } | null {
  const best = new Map<string, { previous: string | null; hours: number }>([[from, { previous: null, hours: 0 }]]);
  const open = new Set([from]);
  while (open.size > 0) {
    let here = "";
    let hoursHere = Infinity;
    for (const area of open) {
      const { hours } = best.get(area)!;
      if (hours < hoursHere) [here, hoursHere] = [area, hours];
    }
    open.delete(here);
    if (here === to) {
      const steps: string[] = [];
      for (let area = to; area !== from; area = best.get(area)!.previous!) steps.push(area);
      return { steps: steps.reverse(), hours: hoursHere };
    }
    for (const next of neighbors(campaign, here)) {
      const hours = hoursHere + next.hours * (delay?.(here, next.area) ?? 1);
      if (!canEnter(next.area) || hours >= (best.get(next.area)?.hours ?? Infinity)) continue;
      best.set(next.area, { previous: here, hours });
      open.add(next.area);
    }
  }
  return null;
}

/**
 * Checks a path a player drew. One of `starts`, the places the unit may be in, has to fit every rule by itself.
 * Returns that place, or what is wrong.
 */
export function checkPath(campaign: RoadNetwork, starts: string[], path: string[], target: string): { start: string } | { problem: string } {
  if (path.length === 0) return { problem: "The path is empty." };
  if (path.at(-1) !== target) return { problem: "The path must end at the order's area." };
  if (new Set(path).size !== path.length) return { problem: "The path can't pass the same place twice." };
  const linked = (from: string, to: string) => neighbors(campaign, from).some((n) => n.area === to);
  const beside = starts.filter((start) => linked(start, path[0]!));
  if (beside.length === 0) return { problem: "The path must start next to the unit." };
  const start = beside.find((area) => !path.includes(area));
  if (!start) return { problem: "The path can't pass the same place twice." };
  if (path.some((area, i) => i > 0 && !linked(path[i - 1]!, area))) return { problem: "The path crosses ground nobody can pass." };
  return { start };
}

/**
 * The areas supplies can reach from their sources through friendly ground.
 * On a hexagon map, enemy troops also cover the ground next to them, unless a friendly unit (`own`) stands on it.
 */
export function supplyReach(
  campaign: Ground, sources: string[], friendly: (area: string) => boolean, enemies: Iterable<string>, own: Set<string>,
): Set<string> {
  const covered = new Set(campaign.hexagons ? [...enemies].flatMap((area) => neighbors(campaign, area).map((n) => n.area)) : []);
  const reached = new Set(sources.filter(friendly));
  for (const area of reached) {
    // Supplies reach the edge of covered ground, but can't pass through it.
    if (covered.has(area) && !own.has(area)) continue;
    for (const next of neighbors(campaign, area)) if (friendly(next.area)) reached.add(next.area);
  }
  return reached;
}

type Ground = Pick<Campaign, "links" | "hexagons"> & { areas: Array<Omit<AreaSetup, "controller">> };
const sights = new WeakMap<Campaign["links"], Map<string, string[]>>();

/** The areas troops can see from here, including their own. */
export function sightFrom(campaign: Ground, area: string): string[] {
  let sight = sights.get(campaign.links);
  if (!sight) sights.set(campaign.links, sight = new Map());
  let seen = sight.get(area);
  if (!seen) {
    const { hexagons } = campaign;
    const here = campaign.areas.find((a) => a.id === area)?.hex;
    seen = hexagons && here
      ? campaign.areas.filter((a) => a.hex && hexDistance(a.hex, here) <= hexagons.sightSteps).map((a) => a.id)
      : [area, ...neighbors(campaign, area).map((n) => n.area)];
    sight.set(area, seen);
  }
  return seen;
}

/** On a hexagon map, troops slow down enemies who move around right next to them. */
export function closeDelay(campaign: Ground, enemyAreas: Iterable<string>): ((from: string, to: string) => number) | undefined {
  const { hexagons } = campaign;
  if (!hexagons) return undefined;
  const close = new Set([...enemyAreas].flatMap((area) => neighbors(campaign, area).map((n) => n.area)));
  return (from, to) => (close.has(from) && close.has(to) ? hexagons.closeSlowdown : 1);
}

/**
 * The route a unit takes to follow an order. The browser map uses this too, so its preview matches the server.
 * Only an attack may enter enemy ground, and it goes through friendly ground as far as the target if it can.
 * `delay` makes it steer around known enemies on a hexagon map.
 */
export function orderRoute(
  campaign: RoadNetwork, from: string, order: Pick<Order, "goal" | "area">, isFriendly: (area: string) => boolean,
  delay?: (from: string, to: string) => number,
) {
  if (order.goal !== "seize") return findRoute(campaign, from, order.area, isFriendly, delay);
  return findRoute(campaign, from, order.area, (a) => a === order.area || isFriendly(a), delay)
    ?? findRoute(campaign, from, order.area, () => true, delay);
}

export function hourOfDay(campaign: Campaign, hour: number): number {
  return (new Date(campaign.startsAt).getUTCHours() + hour) % 24;
}
export function isDaylight(data: WarData, hour: number): boolean {
  const now = hourOfDay(data.campaign, hour);
  return now >= data.rules.daylight.fromHour && now < data.rules.daylight.toHour;
}

/** Each hour has its own random numbers, so a reloaded war continues exactly as it would have. */
const hourRandom = (seed: number, hour: number) =>
  createRandom((Math.imul(seed + 1, 2654435761) ^ Math.imul(hour + 1, 1597334677)) >>> 0);

const startingControllers = (campaign: Campaign) => Object.fromEntries(campaign.areas.map((a) => [a.id, a.controller]));

export function createWar(data: WarData, seed: number): War {
  const { campaign, rules } = data;
  const random = hourRandom(seed, -1);
  const pool = (side: Side) => {
    const { artilleryPerDay, airStrikesPerDay } = campaign.sides[side].support;
    return { artillery: artilleryPerDay, airStrikes: airStrikesPerDay };
  };
  return {
    version: 1, seed, hour: 0,
    controllers: startingControllers(campaign),
    ...(campaign.hexagons ? { known: { american: startingControllers(campaign), german: startingControllers(campaign) } } : {}),
    takenAt: {},
    units: campaign.units.map((u) => {
      const area = u.area ?? u.reinforcement?.entry;
      if (!area) throw new Error(`${u.id} needs an area or a reinforcement entry.`);
      return {
        id: u.id, name: u.name, side: u.side, area,
        status: u.area ? "active" as const : "waiting" as const,
        arrivesHour: u.area ? 0 : (u.reinforcement?.earliestHour ?? 0) + Math.floor(random() * (rules.reinforcementMaxDelayHours + 1)),
        companies: u.companies.map((c) => ({
          id: c.id, name: c.name, start: c.men, fit: c.men, wounded: 0, killed: 0,
          firepower: c.firepower, morale: c.morale, ammo: c.ammo,
        })),
        ammoReserve: u.ammoReserve, maxAmmoReserve: u.ammoReserve, artillery: 0,
        order: null, pending: null, moving: null, battleId: null, restUntil: 0, inSupply: true,
      };
    }),
    battles: [], battlesFought: 0, nextAttack: {},
    support: { american: pool("american"), german: pool("german") },
    log: [], winner: null,
  };
}

function log(war: War, visibleTo: Side[], text: string) {
  war.log.push({ hour: war.hour, visibleTo: [...visibleTo], text });
}
const activeIn = (war: War, area: string, side: Side) =>
  war.units.filter((u) => u.status === "active" && u.area === area && u.side === side);
/** Troops fighting elsewhere have left their area open, so they can't defend it. */
const isDefended = (war: War, area: string, side: Side) => activeIn(war, area, side).some((u) => !u.battleId);
const battleAt = (war: War, area: string) => war.battles.some((b) => b.area === area);
const enemyAreas = (war: War, side: Side) => new Set(war.units.filter((u) => u.status === "active" && u.side !== side).map((u) => u.area));
const seenBy = (war: War, data: WarData, side: Side) =>
  new Set(war.units.filter((u) => u.status === "active" && u.side === side).flatMap((u) => sightFrom(data.campaign, u.area)));
/**
 * Who a side believes holds each area. On a hexagon map, a side learns that it lost ground only when its troops
 * can see it or a unit of theirs was there. Otherwise a trail of changing hexagons would give an enemy march away.
 */
function believes(war: War, side: Side, seen: Set<string>): (area: string) => Side {
  const old = war.known?.[side];
  if (!old) return (area) => war.controllers[area]!;
  return (area) => {
    const now = war.controllers[area]!;
    return now === side || seen.has(area) ? now : old[area]!;
  };
}
function knownControllers(war: War, data: WarData, side: Side, seen: Set<string>): Record<string, Side> {
  const holder = believes(war, side, seen);
  return Object.fromEntries(data.campaign.areas.map(({ id }) => [id, holder(id)]));
}
/** Remembers who holds the areas a side sees at this moment, and reports named places it has lost. */
function updateKnowledge(war: War, data: WarData, side: Side, seen: Set<string>) {
  if (!war.known) return;
  const now = knownControllers(war, data, side, seen);
  for (const area of data.campaign.areas) {
    if (!newsworthy(area) || war.known[side][area.id] !== side || now[area.id] === side) continue;
    log(war, [side], `${area.name} is in ${adjective(enemyOf(side))} hands.`);
  }
  war.known[side] = now;
}
/** Moves a unit. Several short steps fit into one hour, so it remembers what it sees from each of them. */
function enter(war: War, data: WarData, unit: WarUnit, area: string) {
  unit.area = area;
  updateKnowledge(war, data, unit.side, new Set(sightFrom(data.campaign, area)));
}
/** Only named places make the news on a hexagon map, or every step would be a report. */
const newsworthy = (area: AreaSetup) => area.landmark ?? true;

function returnArtillery(war: War, unit: WarUnit) {
  war.support[unit.side].artillery += unit.artillery;
  unit.artillery = 0;
}

/**
 * The hour an order runs out. It counts from when the unit can start, or strike if it has a strike hour,
 * so a delayed attack gets its full time.
 * The browser map uses this too.
 */
export const orderExpires = (effectiveHour: number, firstHour: number, deadlineMinutes: number) =>
  Math.max(effectiveHour, firstHour) + Math.ceil(deadlineMinutes / 60);

/** Gives a command for one side. Returns what was wrong with it, or null if it was accepted. */
export function giveCommand(war: War, data: WarData, side: Side, command: Command): string | null {
  if (war.winner) return "The war is over.";
  const { campaign, rules } = data;
  const support = war.support[side];
  const knownArea = (id: string) => campaign.areas.some((a) => a.id === id);

  if (command.kind === "air_strike") {
    if (!knownArea(command.area)) return "Unknown area.";
    if (believes(war, side, seenBy(war, data, side))(command.area) === side) return "Your side holds that area.";
    if (!isDaylight(data, war.hour)) return "Aircraft can only strike in daylight.";
    if (support.airStrikes < 1) return "No air strikes left today.";
    support.airStrikes -= 1;
    bomb(war, data, side, command.area);
    return null;
  }

  const unit = war.units.find((u) => u.id === command.unitId && u.side === side);
  // The same answer for enemy and imaginary units, so it gives nothing away.
  if (!unit) return "Your side has no such unit.";
  if (unit.status !== "active") return "That unit isn't available.";
  const { order } = command;
  const missions = command.artilleryMissions ?? 0;
  const startHour = command.startHour ?? war.hour;
  const { strikeHour } = command;
  if (!knownArea(order.area)) return "Unknown area.";
  if (!Number.isSafeInteger(order.deadlineMinutes) || order.deadlineMinutes < 1) return "The deadline must be a whole number of minutes, 1 or more.";
  if (!(order.maxCasualtyShare >= 0 && order.maxCasualtyShare <= 1)) return "The casualty limit must be between 0 and 1.";
  if (!Number.isSafeInteger(startHour) || startHour < 0) return "The start hour must be a whole number.";
  if (strikeHour !== undefined && (!Number.isSafeInteger(strikeHour) || strikeHour < startHour)) return "The strike hour must be a whole number, and not before the start hour.";
  const effectiveHour = war.hour + rules.orderDelayHours;
  if (!Number.isSafeInteger(missions) || missions < 0) return "Artillery missions must be a whole number, 0 or more.";
  if (missions > support.artillery + unit.artillery) return "Not enough artillery missions left today.";
  // A marching unit may already have left, so its path can also start from the area it is about to reach.
  const starts = unit.moving ? [unit.area, unit.moving.to] : [unit.area];
  const { path } = command;
  const checked = path && checkPath(campaign, starts, path, order.area);
  if (checked && "problem" in checked) return checked.problem;

  // A new order replaces the old one, along with any support that wasn't used.
  returnArtillery(war, unit);
  support.artillery -= missions;
  unit.artillery = missions;
  unit.pending = {
    order: { ...order }, startHour, ...(strikeHour === undefined ? {} : { strikeHour }),
    expiresHour: orderExpires(effectiveHour, strikeHour ?? startHour, order.deadlineMinutes), effectiveHour,
    ...(path && checked ? { path: [checked.start, ...path] } : {}),
  };
  return null;
}

function bomb(war: War, data: WarData, side: Side, area: string) {
  const { airStrike } = data.rules;
  const enemy = enemyOf(side);
  const scale = data.casualtyScale;
  for (const unit of activeIn(war, area, enemy)) {
    // Units already in a battle are lent to it, so nothing else may change them.
    if (unit.battleId) continue;
    for (const company of unit.companies) {
      const lost = Math.min(company.fit, Math.round(company.fit * airStrike.casualtyShare * scale));
      const killed = Math.round(lost * data.combat.killedShare);
      company.fit -= lost;
      company.killed += killed;
      company.wounded += lost - killed;
      company.morale = Math.max(0, company.morale - airStrike.moraleLoss);
    }
    if (fitMen(unit) === 0) destroy(war, unit);
  }
  // Attacks on the roads slow troops who haven't reached the front yet.
  for (const unit of war.units) {
    if (unit.status === "waiting" && unit.side === enemy && unit.area === area) unit.arrivesHour += airStrike.reinforcementDelayHours;
  }
  log(war, both, `${adjective(side)} aircraft strike ${areaOf(data, area).name}.`);
}

/** Moves a beaten unit to a neighboring friendly area, or captures it if there is none. */
function retreat(war: War, data: WarData, unit: WarUnit) {
  const from = unit.area;
  const safe = (area: string) => war.controllers[area] === unit.side && !isDefended(war, area, enemyOf(unit.side)) && !battleAt(war, area);
  const holder = believes(war, unit.side, seenBy(war, data, unit.side));
  const toSupply = (area: string) => Math.min(...data.campaign.sides[unit.side].supplySources.map((source) =>
    findRoute(data.campaign, area, source, (a) => holder(a) === unit.side)?.hours ?? 1000));
  const [exit] = neighbors(data.campaign, from).filter((n) => safe(n.area))
    .sort((a, b) => toSupply(a.area) + a.hours - toSupply(b.area) - b.hours);
  returnArtillery(war, unit);
  unit.order = unit.pending = unit.moving = null;
  if (!exit) {
    unit.status = "captured";
    log(war, [unit.side], `${unit.name} is surrounded at ${areaOf(data, from).name} and surrenders.`);
    log(war, [enemyOf(unit.side)], `An enemy battalion surrenders at ${areaOf(data, from).name}.`);
    return;
  }
  enter(war, data, unit, exit.area);
  let hours = exit.hours;
  // On a hexagon map one step is only a field away, so keep going toward supplies.
  for (let step = 1; step < (data.campaign.hexagons?.retreatSteps ?? 1); step += 1) {
    const [next] = neighbors(data.campaign, unit.area).filter((n) => safe(n.area) && toSupply(n.area) < toSupply(unit.area))
      .sort((a, b) => toSupply(a.area) + a.hours - toSupply(b.area) - b.hours);
    if (!next) break;
    enter(war, data, unit, next.area);
    hours += next.hours;
  }
  unit.restUntil = war.hour + data.rules.restHoursAfterBattle + Math.ceil(hours);
  for (const company of unit.companies) company.morale = Math.max(0, company.morale - data.rules.retreatMoraleLoss);
  log(war, [unit.side], `${unit.name} falls back to ${placeName(data, unit.area)}.`);
}

function takeControl(war: War, data: WarData, area: string, side: Side, lostUnits = false) {
  if (war.controllers[area] === side) return;
  war.controllers[area] = side;
  war.takenAt[area] = war.hour;
  const loser = enemyOf(side);
  const noticed = !war.known || lostUnits || seenBy(war, data, loser).has(area);
  if (war.known && noticed) war.known[loser][area] = side;
  if (newsworthy(areaOf(data, area))) log(war, noticed ? both : [side], `${adjective(side)} troops take ${areaOf(data, area).name}.`);
}

function merge(data: WarData, units: WarUnit[], order: Order): BattalionSetup {
  const lead = units[0]!;
  return {
    side: lead.side,
    name: units.map((u) => u.name).join(" and "),
    ammoReserve: sum(units.map((u) => u.ammoReserve)),
    artilleryMissions: sum(units.map((u) => u.artillery)),
    order: { ...order, deadlineMinutes: Math.min(order.deadlineMinutes, data.rules.battleDeadlineMinutes) },
    companies: units.flatMap((u) => u.companies.filter((c) => c.fit > 0).map((c) => ({
      id: c.id, name: c.name, men: c.fit, firepower: c.firepower, morale: c.morale, ammo: c.ammo,
    }))),
  };
}

/** The defenders' cover, less when they are attacked from several directions or have only just taken the ground. */
export function coverAt(war: War, { rules }: WarData, area: AreaSetup, directions: number): number {
  const taken = war.takenAt[area.id];
  const undug = taken === undefined ? 0 : Math.max(0, 1 - (war.hour - taken) / rules.digInHours);
  return Math.max(rules.minCover,
    area.defenderCover - rules.flankCoverLoss * (directions - 1) - rules.newPositionCoverLoss * undug);
}

function startBattle(war: War, data: WarData, area: AreaSetup, attackers: WarUnit[], defenders: WarUnit[], seed: number) {
  const { campaign, rules } = data;
  const directions = new Set(attackers.map((u) => u.area)).size;
  const [attackLead, defenseLead] = [attackers[0]!, defenders[0]!];
  // The attack stops when its order runs out or the war ends.
  const lastHour = Math.min(attackLead.order!.expiresHour, campaign.durationHours);
  const attackOrder = { ...attackLead.order!.order, deadlineMinutes: (lastHour - war.hour) * 60 };
  const defaultHold: Order = {
    goal: "hold", area: area.id, deadlineMinutes: rules.battleDeadlineMinutes,
    maxCasualtyShare: rules.ai.maxCasualtyShareDefend, onFailure: "withdraw",
  };
  war.battlesFought += 1;
  const id = `battle-${war.battlesFought}`;
  const report = runBattle({
    version: 1, name: `Battle of ${area.name}`, note: "", map: area.id,
    startsAt: new Date(Date.parse(campaign.startsAt) + war.hour * 3_600_000).toISOString(),
    defenderCover: coverAt(war, data, area, directions),
    attacker: merge(data, attackers, attackOrder),
    defender: merge(data, defenders, defenseLead.order?.order ?? defaultHold),
  }, data.combat, { seed, battleId: id, casualtyScale: data.casualtyScale });
  const missions = { american: 0, german: 0 };
  for (const unit of [...attackers, ...defenders]) {
    missions[unit.side] += unit.artillery;
    unit.battleId = id;
    unit.moving = null;
    unit.artillery = 0;
  }
  war.battles.push({
    id, area: area.id, attacker: attackLead.side,
    attackers: attackers.map((u) => u.id), defenders: defenders.map((u) => u.id),
    missions, dayStartMinute: 0, startedHour: war.hour, endsHour: war.hour + Math.max(1, Math.ceil(report.result.elapsedMinutes / 60)), ...report,
  });
  const from = directions > 1 ? ` from ${directions} directions` : "";
  log(war, [attackLead.side], `${attackers.map((u) => u.name).join(" and ")} ${attackers.length > 1 ? "attack" : "attacks"} ${area.name}${from}.`);
  log(war, [defenseLead.side], `Enemy troops attack ${defenders.map((u) => u.name).join(" and ")} at ${area.name}${from}.`);
}

function finishBattle(war: War, data: WarData, battle: WarBattle) {
  const { result } = battle;
  const area = areaOf(data, battle.area);
  war.battles = war.battles.filter((b) => b !== battle);
  const attackers = battle.attackers.map((id) => unitOf(war, id));
  const defenders = battle.defenders.map((id) => unitOf(war, id));
  const states = new Map(result.units.map((u) => [u.unitId, u]));
  const reserves: Array<[WarUnit[], number]> = [[attackers, battle.attackerReserve], [defenders, battle.defenderReserve]];
  for (const [units, left] of reserves) {
    const before = sum(units.map((u) => u.ammoReserve));
    for (const unit of units) {
      unit.ammoReserve = before === 0 ? 0 : (unit.ammoReserve / before) * left;
      unit.battleId = null;
      unit.restUntil = war.hour + data.rules.restHoursAfterBattle;
      for (const company of unit.companies) {
        const after = states.get(company.id);
        if (!after) continue;
        company.fit = after.fit;
        company.wounded += after.wounded;
        company.killed += after.killed;
        company.ammo = after.ammo;
        company.morale = after.morale;
      }
    }
  }
  // Support goes back to the side that owns it, except for missions fired since the last refill.
  for (const side of sides) {
    const used = battle.artilleryMinutes[side].filter((minute) => minute > battle.dayStartMinute).length;
    war.support[side].artillery += battle.missions[side] - used;
  }
  for (const unit of [...attackers, ...defenders]) if (fitMen(unit) === 0) destroy(war, unit);

  const won = result.outcome === "attacker_won" && attackers.some((u) => u.status === "active");
  log(war, both, won
    ? `The attack on ${area.name} succeeds after ${result.elapsedMinutes} minutes.`
    : `The attack on ${area.name} fails after ${result.elapsedMinutes} minutes.`);
  if (won) {
    takeControl(war, data, area.id, battle.attacker, true);
    for (const unit of attackers) if (unit.status === "active") unit.area = area.id;
    for (const unit of activeIn(war, area.id, enemyOf(battle.attacker))) if (!unit.battleId) retreat(war, data, unit);
    return;
  }
  war.nextAttack[`${battle.attacker} ${area.id}`] = war.hour + data.rules.hoursBetweenAttacks;
  for (const unit of attackers) {
    if (unit.status !== "active") continue;
    // The ground they attacked from may have been lost during the battle.
    if (war.controllers[unit.area] !== unit.side) retreat(war, data, unit);
    const failed = unit.order;
    unit.order = null;
    if (failed?.order.onFailure === "call_reserve") callReserve(war, data, unit, failed);
  }
}

function destroy(war: War, unit: WarUnit) {
  unit.status = "destroyed";
  unit.order = unit.pending = unit.moving = null;
  returnArtillery(war, unit);
  log(war, [unit.side], `${unit.name} is destroyed.`);
  log(war, [enemyOf(unit.side)], "An enemy battalion is destroyed.");
}

/** Passes a failed attack to a fresh battalion close by, if there is one. */
function callReserve(war: War, data: WarData, failed: WarUnit, order: UnitOrder) {
  // Hexagons are small, so on that map a battalion next door is close enough.
  const near = data.campaign.hexagons ? [failed.area, ...neighbors(data.campaign, failed.area).map((n) => n.area)] : [failed.area];
  const reserve = near.flatMap((area) => activeIn(war, area, failed.side)).find((u) =>
    u !== failed && !u.battleId && !u.moving && !u.pending && (u.order?.order.goal !== "seize" || u.order.order.area === u.area) && u.restUntil <= war.hour);
  if (!reserve || order.expiresHour <= war.hour) return;
  const { route: _, ...given } = order;
  reserve.order = { ...given, order: { ...order.order, onFailure: "withdraw" } };
  log(war, [failed.side], `${reserve.name} takes over the attack from ${failed.name}.`);
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

function suppliedAreas(war: War, data: WarData, side: Side): Set<string> {
  const own = new Set(war.units.filter((u) => u.status === "active" && u.side === side).map((u) => u.area));
  return supplyReach(data.campaign, data.campaign.sides[side].supplySources, (area) => war.controllers[area] === side, enemyAreas(war, side), own);
}

function updateSupply(data: WarData, unit: WarUnit, supplied: Set<string>) {
  const { supply, moraleRecoveryPerHour, moraleRecoveryCutOffPerHour, restedMorale } = data.rules;
  if (unit.battleId) return;
  const inSupply = supplied.has(unit.area);
  if (inSupply) unit.ammoReserve = Math.min(unit.maxAmmoReserve, unit.ammoReserve + supply.reservePerHour);
  for (const company of unit.companies) {
    if (company.fit === 0) continue;
    const ammo = Math.min(supply.companyAmmoPerHour, 100 - company.ammo, unit.ammoReserve);
    company.ammo += ammo;
    unit.ammoReserve -= ammo;
    const recovery = inSupply ? moraleRecoveryPerHour : moraleRecoveryCutOffPerHour;
    if (company.morale < restedMorale) company.morale = Math.min(restedMorale, company.morale + recovery);
  }
}

/** The areas on the way to the order's target, in order. Empty if it can't get there now. */
function findWay(war: War, data: WarData, unit: WarUnit, { order, path, route }: UnitOrder): string[] {
  const { campaign } = data;
  // Routes use only what the unit's side knows. Otherwise the way it turns would give away unseen enemies.
  const seen = campaign.hexagons ? seenBy(war, data, unit.side) : new Set<string>();
  const holder = believes(war, unit.side, seen);
  const friendly = (area: string) => holder(area) === unit.side;
  if (path) {
    const at = path.indexOf(unit.area);
    if (at >= 0) return path.slice(at + 1);
    // A unit that isn't on its path, for example after a retreat, joins it at the nearest point.
    const joins = path.flatMap((area) => findRoute(campaign, unit.area, area, (a) => a === area || friendly(a)) ?? []);
    if (joins.length === 0) return [];
    return joins.reduce((a, b) => (b.hours < a.hours ? b : a)).steps;
  }
  // Keep going the same way, unless the enemy has taken ground that this order can't enter.
  const kept = route?.includes(unit.area) ? route.slice(route.indexOf(unit.area) + 1) : [];
  if (kept.length > 0 && (order.goal === "seize" || kept.every(friendly))) return kept;
  // Units steer around the enemies their side has seen, not the ones it hasn't.
  const known = [...enemyAreas(war, unit.side)].filter((area) => seen.has(area));
  return orderRoute(campaign, unit.area, order, friendly, closeDelay(campaign, known))?.steps ?? [];
}

/** Moves the unit one step along its route from this moment on, or returns the area it is ready to assault. */
function followOrder(war: War, data: WarData, unit: WarUnit, now: number): string | null {
  if (!unit.order || unit.battleId || unit.moving || unit.area === unit.order.order.area) return null;
  const way = findWay(war, data, unit, unit.order);
  const [next] = way;
  if (!next || battleAt(war, next)) return null;
  const friendly = war.controllers[next] === unit.side;
  // A drawn path can lead out of friendly ground, but only an attack may follow it there.
  if (!friendly && unit.order.order.goal !== "seize") return null;
  const defended = isDefended(war, next, enemyOf(unit.side));
  if (defended || !friendly) {
    if (now < unit.order.startHour || now < unit.restUntil || averageMorale(unit) < data.rules.minAttackMorale) return null;
  }
  if (defended) return war.hour < (unit.order.strikeHour ?? 0) ? null : next;
  const { hours } = neighbors(data.campaign, unit.area).find((n) => n.area === next)!;
  const delay = closeDelay(data.campaign, enemyAreas(war, unit.side))?.(unit.area, next) ?? 1;
  unit.moving = { to: next, arrivesHour: now + hours * delay };
  if (!unit.order.path) unit.order.route = [unit.area, ...way];
  return null;
}

function assault(war: War, data: WarData, side: Side, areaId: string, ready: WarUnit[], random: () => number) {
  if (battleAt(war, areaId) || war.hour < (war.nextAttack[`${side} ${areaId}`] ?? 0)) return;
  const area = areaOf(data, areaId);
  // Units already drawn into another battle this hour can't also join this one.
  const room = new Map(neighbors(data.campaign, areaId).map((n) => [n.area, n.attackLimit]));
  const attackers = ready.filter((u) => !u.battleId && u.status === "active")
    .sort((a, b) => b.artillery - a.artillery || strength(b) - strength(a))
    .filter((u) => {
      const left = room.get(u.area) ?? 0;
      room.set(u.area, left - 1);
      return left > 0;
    }).slice(0, area.frontage);
  const defenders = activeIn(war, areaId, enemyOf(side)).filter((u) => !u.battleId)
    .sort((a, b) => strength(b) - strength(a)).slice(0, area.frontage);
  if (attackers.length === 0 || defenders.length === 0) return;
  // An assault can be the first step, so this is where these units settle on their way. Those still waiting for room haven't.
  for (const unit of attackers) if (unit.order && !unit.order.path) unit.order.route = [unit.area, ...findWay(war, data, unit, unit.order)];
  startBattle(war, data, area, attackers, defenders, Math.floor(random() * 2 ** 32));
}

/**
 * Takes every step that is due, up to `until`, from one moment to the next. Short steps can end partway through the hour,
 * and the next one starts from that moment. Whoever gets somewhere first has it, and `order` settles ties.
 */
function march(war: War, data: WarData, order: WarUnit[], until: (arrivesHour: number) => boolean) {
  const isDue = (unit: WarUnit) => unit.moving !== null && !unit.battleId && until(unit.moving.arrivesHour);
  for (let due = order.filter(isDue); due.length > 0; due = order.filter(isDue)) {
    const now = Math.min(...due.map((unit) => unit.moving!.arrivesHour));
    const arriving = due.filter((unit) => unit.moving!.arrivesHour === now);
    for (const unit of arriving) arrive(war, data, unit, now);
    // Anyone who can't take another step from here decides again on the hour.
    for (const unit of arriving) followOrder(war, data, unit, now);
  }
}

/** Finishes a step that is due, if the unit can still get in. */
function arrive(war: War, data: WarData, unit: WarUnit, now: number) {
  const { to } = unit.moving!;
  if (battleAt(war, to)) {
    // It waits outside until the next full hour, when battles end. The waiting doesn't count as marching.
    unit.moving!.arrivesHour = Math.floor(now) + 1;
    return;
  }
  unit.moving = null;
  // If the enemy got there first, stop at the edge. The order decides whether to attack.
  if (isDefended(war, to, enemyOf(unit.side))) return;
  // Only an attack may enter enemy ground, and the ground or the order may have changed during the march.
  if (war.controllers[to] !== unit.side && unit.order?.order.goal !== "seize") return;
  takeControl(war, data, to, unit.side);
  enter(war, data, unit, to);
}

/** Runs the next hour of the war. */
export function advanceHour(war: War, data: WarData) {
  if (war.winner) return;
  const { campaign, rules } = data;
  war.hour += 1;
  const random = hourRandom(war.seed, war.hour);

  // Marches that end before the hour is up come first. What happens on the hour, such as battles ending, reinforcements
  // and changes of orders, can't undo them. Marches due exactly on the hour come after those changes.
  march(war, data, shuffled(war.units.filter((u) => u.status === "active"), hourRandom(war.seed, -1 - war.hour)), (hour) => hour < war.hour);

  // Finish battles before the refill, so that yesterday's fire isn't taken from today's support.
  // The one that ended first goes first, because it decides where beaten troops can fall back to.
  const endMinute = (b: WarBattle) => b.startedHour * 60 + b.result.elapsedMinutes;
  for (const battle of war.battles.filter((b) => b.endsHour <= war.hour).sort((a, b) => endMinute(a) - endMinute(b))) finishBattle(war, data, battle);
  if (hourOfDay(campaign, war.hour) === rules.refillHour) {
    for (const battle of war.battles) battle.dayStartMinute = (war.hour - battle.startedHour) * 60;
    for (const side of sides) {
      const { artilleryPerDay, airStrikesPerDay } = campaign.sides[side].support;
      // Missions already assigned count toward the new day, so support can't be stockpiled.
      // A battle's count in full until it ends. Counting only the unfired ones would give away how it is going.
      const assigned = sum(war.units.filter((u) => u.side === side).map((u) => u.artillery)) + sum(war.battles.map((b) => b.missions[side]));
      war.support[side] = { artillery: Math.max(0, artilleryPerDay - assigned), airStrikes: airStrikesPerDay };
    }
  }
  for (const unit of war.units) {
    if (unit.status !== "waiting" || unit.arrivesHour > war.hour || war.controllers[unit.area] !== unit.side || battleAt(war, unit.area)) continue;
    unit.status = "active";
    log(war, [unit.side], `${unit.name} arrives at ${areaOf(data, unit.area).name}.`);
  }

  const order = shuffled(war.units.filter((u) => u.status === "active"), random);
  const supplied = { american: suppliedAreas(war, data, "american"), german: suppliedAreas(war, data, "german") };
  for (const unit of order) {
    if (unit.pending && !unit.battleId && unit.pending.effectiveHour <= war.hour) {
      const { effectiveHour: _, ...next } = unit.pending;
      unit.order = next;
      unit.pending = null;
      unit.moving = null;
    }
    if (unit.order && !unit.battleId && unit.order.expiresHour <= war.hour) {
      unit.order = null;
      if (!unit.pending) returnArtillery(war, unit);
    }
    updateSupply(data, unit, supplied[unit.side]);
  }
  march(war, data, order, (hour) => hour <= war.hour);
  const assaults = new Map<string, { side: Side; area: string; units: WarUnit[] }>();
  for (const unit of order) {
    const area = followOrder(war, data, unit, war.hour);
    if (!area) continue;
    const key = `${unit.side} ${area}`;
    const group = assaults.get(key) ?? { side: unit.side, area, units: [] };
    group.units.push(unit);
    assaults.set(key, group);
  }
  // No attack starts in the final hour.
  if (war.hour < campaign.durationHours) {
    for (const { side, area, units } of assaults.values()) assault(war, data, side, area, units, random);
  }
  for (const side of sides) {
    updateKnowledge(war, data, side, seenBy(war, data, side));
    // Refills used the ground as it was at the start of the hour. The status shown is for where troops are now.
    const supplied = suppliedAreas(war, data, side);
    for (const unit of war.units) if (unit.side === side && unit.status === "active") unit.inSupply = supplied.has(unit.area);
  }
  if (war.hour >= campaign.durationHours) {
    war.winner = war.controllers[campaign.objective]!;
    log(war, both, `The war ends with ${areaOf(data, campaign.objective).name} in ${adjective(war.winner)} hands.`);
  }
}

export type EnemyReport = { area: string; approximateMen: number };
/** What everyone knows before the war starts: the ground and the timetable. No enemy units or arrival times. */
export type Briefing = {
  name: string;
  startsAt: string;
  durationHours: number;
  objective: string;
  areas: Array<Omit<AreaSetup, "controller">>;
  links: Campaign["links"];
  hexagons?: Campaign["hexagons"];
  sketch: { rivers: Point[][]; marshes: Point[][] };
  /** Where this side's supplies come from. */
  supplySources: string[];
  daylight: WarRules["daylight"];
  refillHour: number;
  orderDelayHours: number;
  minAttackMorale: number;
};
export type SideView = {
  side: Side;
  briefing: Briefing;
  hour: number;
  controllers: Record<string, Side>;
  units: WarUnit[];
  /** Enemy troops this side's own units can see. Strengths are rounded. */
  reports: EnemyReport[];
  battles: Array<{ id: string; area: string; attacker: Side; ownUnits: string[] }>;
  /** When this side can attack again, for each area where its last attack failed. */
  nextAttack: Record<string, number>;
  support: { artillery: number; airStrikes: number };
  log: Array<{ hour: number; text: string }>;
  winner: Side | null;
};

function freeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) Object.values(Object.freeze(value)).forEach(freeze);
  return value;
}

/** Briefings never change during a war, so each is copied once, frozen and then shared by every view. */
const briefings = new WeakMap<Campaign, Partial<Record<Side, { rules: WarRules; briefing: Briefing }>>>();
function briefingFor(data: WarData, side: Side): Briefing {
  const saved = briefings.get(data.campaign) ?? {};
  briefings.set(data.campaign, saved);
  if (saved[side]?.rules !== data.rules) saved[side] = { rules: data.rules, briefing: freeze(structuredClone(createBriefing(data, side))) };
  return saved[side]!.briefing;
}

function createBriefing({ campaign, rules }: WarData, side: Side): Briefing {
  return {
    name: campaign.name, startsAt: campaign.startsAt, durationHours: campaign.durationHours, objective: campaign.objective,
    areas: campaign.areas.map(({ controller: _, ...area }) => area),
    links: campaign.links, ...(campaign.hexagons ? { hexagons: campaign.hexagons } : {}), sketch: { rivers: campaign.sketch.rivers, marshes: campaign.sketch.marshes },
    supplySources: campaign.sides[side].supplySources,
    daylight: rules.daylight, refillHour: rules.refillHour, orderDelayHours: rules.orderDelayHours, minAttackMorale: rules.minAttackMorale,
  };
}

/** Everything one side is allowed to know. Players and AI commanders get this, never the war itself. */
export function viewFor(war: War, data: WarData, side: Side): SideView {
  const own = war.units.filter((u) => u.side === side);
  const seen = seenBy(war, data, side);
  const enemies = enemyAreas(war, side);
  const { reportRounding: step } = data.rules;
  const reports: EnemyReport[] = data.campaign.areas.filter(({ id }) => enemies.has(id) && seen.has(id)).map(({ id }) => {
    const men = sum(activeIn(war, id, enemyOf(side)).map(fitMen));
    return { area: id, approximateMen: Math.max(step, Math.round(men / step) * step) };
  });
  const briefing = briefingFor(data, side);
  return { briefing, ...structuredClone({
    side, hour: war.hour, controllers: knownControllers(war, data, side, seen), units: own, reports,
    battles: war.battles.map((b) => ({
      id: b.id, area: b.area, attacker: b.attacker, ownUnits: b.attacker === side ? b.attackers : b.defenders,
    })),
    nextAttack: Object.fromEntries(data.campaign.areas
      .flatMap(({ id }) => { const hour = war.nextAttack[`${side} ${id}`]; return hour === undefined ? [] : [[id, hour]]; })),
    support: war.support[side],
    log: war.log.filter((e) => e.visibleTo.includes(side)).map(({ hour, text }) => ({ hour, text })),
    winner: war.winner,
  }) };
}
