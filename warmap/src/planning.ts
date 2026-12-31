// Works out what an order will do, using only this side's view. The server still decides what happens.
import type { PlayerOrder } from "../../contracts/messages.ts";
import { hexDistance } from "../../server/src/hexmap.ts";
import { averageMorale, closeDelay, findRoute, neighbors, orderExpires, orderRoute, sightFrom, supplyReach, type EnemyReport, type SideView, type WarUnit } from "../../server/src/war.ts";

export type Goal = PlayerOrder["order"]["goal"];
export type Timing = "now" | "together" | number;
export type Draft = {
  goal: Goal;
  timing: Timing;
  maxCasualtyShare: number;
  onFailure: PlayerOrder["order"]["onFailure"];
  lastsHours: number;
  artillery: Record<string, number>;
};

export type RoutePlan = {
  steps: string[];
  /**
   * The first area on the way where a fight is expected: a known enemy, or else the target if it may be defended.
   * Null if the way looks clear.
   */
  assault: string | null;
  /** Whether it has to leave friendly ground, which only an attack may do. */
  leaves: boolean;
  /** Where the battalion stands when it attacks, or where the route ends. */
  from: string;
  /** When it could first leave friendly ground, or arrive if it never does. Attacks wait here for their start hour. */
  readyHour: number;
  /** Hours from there to `from`. */
  approachHours: number;
  /** When it attacks, or arrives, if it doesn't wait. */
  arrivesHour: number;
};

/** A drawn path lists hexagons in order, starting with the one it was drawn from. */
export type DrawnPath = string[];

const ours = (view: SideView, area: string) => view.controllers[area] === view.side;
const delayFor = (view: SideView) => closeDelay(view.briefing, view.reports.map((r) => r.area));

/** Enemy ground is empty if our troops can see it and report nobody. Unseen ground may be defended. */
export function looksEmpty(view: SideView, area: string): boolean {
  return !view.reports.some((r) => r.area === area)
    && view.units.some((u) => u.status === "active" && sightFrom(view.briefing, u.area).includes(area));
}

/** The drawn path as this battalion would walk it. A battalion that starts elsewhere joins at the path's beginning. */
function stepsAlong(view: SideView, unit: WarUnit, drawn: DrawnPath): string[] | null {
  const at = drawn.indexOf(unit.area);
  if (at >= 0) return drawn.slice(at + 1);
  const lead = findRoute(view.briefing, unit.area, drawn[0]!, (area) => ours(view, area), delayFor(view));
  if (!lead) return null;
  const meets = lead.steps.findIndex((step) => drawn.includes(step));
  const joined = lead.steps[meets]!;
  return [...lead.steps.slice(0, meets + 1), ...drawn.slice(drawn.indexOf(joined) + 1)];
}

/** How a battalion gets to the target, along the drawn path if there is one. Null if the order can't get there. */
export function planRoute(view: SideView, unit: WarUnit, target: string, goal: Goal, drawn: DrawnPath | null = null): RoutePlan | null {
  const { briefing } = view;
  const delay = delayFor(view);
  const steps = drawn ? stepsAlong(view, unit, drawn)
    : orderRoute(briefing, unit.area, { goal, area: target }, (area) => ours(view, area), delay)?.steps;
  if (!steps || (goal !== "seize" && steps.some((step) => !ours(view, step)))) return null;
  const known = new Set(view.reports.map((r) => r.area));
  let from = unit.area;
  let assault: string | null = null;
  let readyHour = view.hour + briefing.orderDelayHours;
  let approachHours = 0;
  let left = false;
  for (const step of steps) {
    if (!left && !ours(view, step)) {
      left = true;
      readyHour = Math.max(readyHour, unit.restUntil);
    }
    if (known.has(step) || (step === target && !ours(view, step) && !looksEmpty(view, step))) { assault = step; break; }
    const hours = neighbors(briefing, from).find((n) => n.area === step)!.hours * (delay?.(from, step) ?? 1);
    if (left) approachHours += hours;
    else readyHour += hours;
    from = step;
  }
  if (assault && !left) readyHour = Math.max(readyHour, unit.restUntil);
  return { steps, assault, leaves: left || assault !== null, from, readyHour, approachHours, arrivesHour: readyHour + approachHours };
}

/** The way a battalion will take for the order it has. */
export type OrderWay = {
  /** Every place on the way, starting where the battalion is. */
  places: string[];
  /** Where a drawn path is blocked. The battalion stops before it and never looks for another way. */
  blockedAt: string | null;
};

/** Follows the server's rules: a drawn path stays as drawn, and only a battalion that finds its own way may change it. */
export function orderWay(view: SideView, unit: WarUnit): OrderWay | null {
  const given = unit.pending ?? unit.order;
  if (!given || given.order.area === unit.area) return null;
  const { path, route, order: { area, goal } } = given;
  if (!path) {
    const kept = route?.includes(unit.area) ? planRoute(view, unit, area, goal === "seize" ? "seize" : "hold", route) : null;
    const plan = kept ?? planRoute(view, unit, area, goal === "seize" ? "seize" : "hold");
    return plan && { places: [unit.area, ...plan.steps], blockedAt: null };
  }
  const steps = stepsAlong(view, unit, path);
  // With no friendly way to the path, nothing on it can be reached.
  if (!steps) return { places: path, blockedAt: path[0]! };
  return { places: [unit.area, ...steps], blockedAt: goal === "seize" ? null : steps.find((step) => !ours(view, step)) ?? null };
}

/** The first hour when every battalion can attack, or arrive, at once. */
export function togetherHour(view: SideView, units: WarUnit[], target: string, drawn: DrawnPath | null = null): number {
  return Math.ceil(Math.max(view.hour + view.briefing.orderDelayHours, ...units.flatMap((unit) => {
    const plan = planRoute(view, unit, target, "seize", drawn);
    return plan ? [plan.arrivesHour, plan.assault ? view.nextAttack[plan.assault] ?? 0 : 0] : [];
  })));
}

/** How many of these battalions fit into the first attack on each area, given the approaches and the ground. */
export function attackRoom(
  view: SideView, units: WarUnit[], target: string, drawn: DrawnPath | null = null,
): Array<{ area: string; sent: number; fit: number }> {
  const groups = new Map<string, Map<string, number>>();
  for (const unit of units) {
    const plan = planRoute(view, unit, target, "seize", drawn);
    if (!plan?.assault) continue;
    const from = groups.get(plan.assault) ?? new Map<string, number>();
    from.set(plan.from, (from.get(plan.from) ?? 0) + 1);
    groups.set(plan.assault, from);
  }
  return [...groups].map(([area, from]) => {
    const limits = new Map(neighbors(view.briefing, area).map((n) => [n.area, n.attackLimit]));
    const fit = [...from].reduce((total, [start, count]) => total + Math.min(count, limits.get(start) ?? 0), 0);
    const { frontage } = view.briefing.areas.find((a) => a.id === area)!;
    return { area, sent: [...from.values()].reduce((a, b) => a + b, 0), fit: Math.min(fit, frontage) };
  });
}

/** Defenders hold on longer than attackers unless told otherwise, as they do when they have no orders. */
export function newDraft(view: SideView, units: WarUnit[], area: string): Draft {
  const holding = ours(view, area);
  return {
    goal: holding ? "hold" : "seize", timing: "together", maxCasualtyShare: holding ? 0.5 : 0.35, onFailure: "withdraw", lastsHours: 24,
    artillery: Object.fromEntries(units.map((u) => [u.id, u.artillery])),
  };
}

/** What one battalion will do with the order being made. */
export type Schedule = {
  unit: WarUnit;
  /** Null if it can't get there now. */
  plan: RoutePlan | null;
  /** When it may leave friendly ground, as sent to the server. */
  startHour: number;
  /** When it may attack, as sent to the server. Undefined if it attacks as soon as it can. */
  strikeHour: number | undefined;
  /** When its attack begins, or when it arrives. Null without a plan. */
  thereHour: number | null;
  /** Its order runs out before then. */
  tooLate: boolean;
  /** It is on the march, so by the time the order arrives it will be somewhere else. */
  marching: boolean;
  tooShaken: boolean;
};

/** The times for the exact orders `buildOrders` sends, as far as this side knows. */
export function schedule(view: SideView, units: WarUnit[], target: string, draft: Draft, drawn: DrawnPath | null = null): Schedule[] {
  const chosen = draft.timing === "together" ? togetherHour(view, units, target, drawn) : draft.timing;
  const strikeHour = draft.goal !== "seize" || chosen === "now" ? undefined : Math.max(view.hour, chosen);
  return units.map((unit) => {
    const plan = planRoute(view, unit, target, draft.goal, drawn);
    // The server holds troops at the edge of enemy ground until their start hour, even when it is empty.
    // Those with farther to go across it start earlier, so that everyone strikes in the same hour.
    // The strike hour goes along too, because the way there can get quicker after the order is sent.
    const startHour = strikeHour === undefined ? view.hour
      : Math.max(view.hour, Math.floor(strikeHour - (plan?.approachHours ?? 0)));
    const expires = orderExpires(view.hour + view.briefing.orderDelayHours, strikeHour ?? startHour, draft.lastsHours * 60);
    let thereHour = plan && plan.arrivesHour;
    if (plan?.leaves) thereHour = Math.max(plan.readyHour, startHour) + plan.approachHours;
    // Battles start on the hour, and not before a failed attack may be tried again.
    if (plan?.assault) thereHour = Math.max(Math.ceil(thereHour!), strikeHour ?? 0, view.nextAttack[plan.assault] ?? 0);
    return {
      unit, plan, startHour, strikeHour, thereHour, tooLate: thereHour !== null && thereHour >= expires,
      marching: unit.moving !== null, tooShaken: plan?.leaves === true && averageMorale(unit) < view.briefing.minAttackMorale,
    };
  });
}

/**
 * The messages for one plan. Battalions giving artillery up go first, so others can have it.
 * Without a drawn path, a battalion that can't get there yet waits for the way to open. A drawn path is never swapped for another way.
 */
export function buildOrders(view: SideView, units: WarUnit[], target: string, draft: Draft, drawn: DrawnPath | null = null): PlayerOrder[] {
  const change = (unit: WarUnit) => (draft.artillery[unit.id] ?? 0) - unit.artillery;
  return schedule(view, units, target, draft, drawn).sort((a, b) => change(a.unit) - change(b.unit)).map(({ unit, plan, startHour, strikeHour }) => {
    if (drawn && !plan) throw new Error(`${unit.name} can't follow the path you drew.`);
    return {
      kind: "order", unitId: unit.id, startHour, ...(strikeHour === undefined ? {} : { strikeHour }), artilleryMissions: draft.artillery[unit.id] ?? 0,
      order: {
        goal: draft.goal, area: target, deadlineMinutes: draft.lastsHours * 60,
        maxCasualtyShare: draft.maxCasualtyShare, onFailure: draft.onFailure,
      },
      ...(drawn && plan!.steps.length > 0 ? { path: plan!.steps } : {}),
    };
  });
}

/** How far around an obstacle the path may go to catch up with the pointer. */
const longestDetour = 2;

/**
 * The path after the pointer moves to a hexagon. Going back over the path shortens it.
 * Returns the same path if nobody can get to that hexagon from its end.
 */
export function extendPath(view: SideView, path: DrawnPath, to: string): DrawnPath {
  const at = path.indexOf(to);
  if (at >= 0) return at === path.length - 1 ? path : path.slice(0, at + 1);
  const { areas } = view.briefing;
  const hexOf = (id: string) => areas.find((a) => a.id === id)!.hex!;
  const last = path.at(-1)!;
  // A quick drag can skip hexagons, so fill the gap.
  const route = findRoute(view.briefing, last, to, (area) => !path.includes(area));
  return route && route.steps.length <= hexDistance(hexOf(last), hexOf(to)) + longestDetour ? [...path, ...route.steps] : path;
}

export type PathChecks = {
  kilometers: number;
  hours: number;
  /** Known enemies on the path or next to it, counting where it starts. `slows` is true if they help make a step take longer. */
  nearby: Array<EnemyReport & { onPath: boolean; slows: boolean }>;
  /** Whether supplies can follow, if the troops get there and beat any enemies on the path. */
  supplied: boolean;
};

/** What to know before confirming, for the battalion with the farthest to go. Based only on what this side has seen. */
export function pathChecks(view: SideView, units: WarUnit[], target: string, goal: Goal, drawn: DrawnPath | null = null): PathChecks | null {
  const { briefing } = view;
  const routes = units.flatMap((unit) => {
    const plan = planRoute(view, unit, target, goal, drawn);
    return plan ? [{ id: unit.id, places: [unit.area, ...plan.steps] }] : [];
  });
  if (routes.length === 0) return null;
  const delay = delayFor(view);
  const steps = (places: string[]) => places.slice(1).map((to, i) => ({ from: places[i]!, to }));
  const hours = routes.map(({ places }) => steps(places).reduce((total, { from, to }) =>
    total + neighbors(briefing, from).find((n) => n.area === to)!.hours * (delay?.(from, to) ?? 1), 0));
  const taken = new Set(routes.flatMap((r) => r.places.slice(1)));
  const passed = new Set(routes.flatMap((r) => r.places));
  // Two enemies can slow a step between them, each covering one end, so this asks the same rule the march uses.
  const slowed = new Set(routes.flatMap((r) => steps(r.places)).filter(({ from, to }) => (delay?.(from, to) ?? 1) > 1).flatMap(({ from, to }) => [from, to]));
  const nearby = view.reports.flatMap((report) => {
    const beside = new Set(neighbors(briefing, report.area).map((n) => n.area));
    const onPath = taken.has(report.area);
    if (!onPath && ![...passed].some((area) => beside.has(area))) return [];
    return [{ ...report, onPath, slows: [...slowed].some((area) => beside.has(area)) }];
  });
  // Enemies standing on the path will have been beaten by the time supplies follow.
  const enemies = view.reports.filter((r) => !taken.has(r.area)).map((r) => r.area);
  // Only troops who stay where they are keep the ground behind them open.
  const going = new Set(routes.map((r) => r.id));
  const staying = view.units.filter((u) => {
    const order = (u.pending ?? u.order)?.order;
    return u.status === "active" && !going.has(u.id) && !u.moving && (!order || order.area === u.area);
  });
  const own = new Set([target, ...staying.map((u) => u.area)]);
  return {
    kilometers: (Math.max(...routes.map((r) => r.places.length - 1)) * (briefing.hexagons?.hexMeters ?? 0)) / 1000,
    hours: Math.max(...hours),
    nearby,
    supplied: supplyReach(briefing, briefing.supplySources, (area) => ours(view, area) || taken.has(area), enemies, own).has(target),
  };
}
