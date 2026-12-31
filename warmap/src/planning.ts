// Works out what an order will do, using only this side's view. The server still decides what happens.
import type { PlayerOrder } from "../../contracts/messages.ts";
import { hexDistance } from "../../server/src/hexmap.ts";
import { closeDelay, findRoute, neighbors, supplyReach, type EnemyReport, type SideView, type WarUnit } from "../../server/src/war.ts";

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
  /** The first area on the way where a fight is expected: a known enemy, or else the enemy-held target. */
  assault: string | null;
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
    : findRoute(briefing, unit.area, target, (area) => goal === "seize" || ours(view, area), delay)?.steps;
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
    if (known.has(step) || (step === target && !ours(view, step))) { assault = step; break; }
    const hours = neighbors(briefing, from).find((n) => n.area === step)!.hours * (delay?.(from, step) ?? 1);
    if (left) approachHours += hours;
    else readyHour += hours;
    from = step;
  }
  if (assault && !left) readyHour = Math.max(readyHour, unit.restUntil);
  return { steps, assault, from, readyHour, approachHours, arrivesHour: readyHour + approachHours };
}

/** The first hour when every battalion can attack at once. */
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

/** The messages for one plan. Battalions giving artillery up go first, so others can have it. */
export function buildOrders(view: SideView, units: WarUnit[], target: string, draft: Draft, drawn: DrawnPath | null = null): PlayerOrder[] {
  const change = (unit: WarUnit) => (draft.artillery[unit.id] ?? 0) - unit.artillery;
  const together = togetherHour(view, units, target, drawn);
  return [...units].sort((a, b) => change(a) - change(b)).map((unit) => {
    const plan = planRoute(view, unit, target, draft.goal, drawn);
    // Battalions with farther to go set off earlier, so that they all strike in the same hour.
    const startHour = draft.goal !== "seize" || draft.timing === "now" ? view.hour
      : draft.timing === "together" ? Math.max(view.hour, Math.floor(together - (plan?.approachHours ?? 0))) : draft.timing;
    return {
      kind: "order", unitId: unit.id, startHour, artilleryMissions: draft.artillery[unit.id] ?? 0,
      order: {
        goal: draft.goal, area: target, deadlineMinutes: draft.lastsHours * 60,
        maxCasualtyShare: draft.maxCasualtyShare, onFailure: draft.onFailure,
      },
      ...(drawn && plan && plan.steps.length > 0 ? { path: plan.steps } : {}),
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
  nearby: Array<EnemyReport & { onPath: boolean }>;
  supplied: boolean;
};

/** What to know before confirming, for the battalion with the farthest to go. Based only on what this side has seen. */
export function pathChecks(view: SideView, units: WarUnit[], target: string, goal: Goal, drawn: DrawnPath | null = null): PathChecks | null {
  const { briefing } = view;
  const routes = units.flatMap((unit) => {
    const plan = planRoute(view, unit, target, goal, drawn);
    return plan ? [{ start: unit.area, steps: plan.steps }] : [];
  });
  if (routes.length === 0) return null;
  const delay = delayFor(view);
  const hours = routes.map(({ start, steps }) => steps.reduce((total, step, i) => {
    const from = steps[i - 1] ?? start;
    return total + neighbors(briefing, from).find((n) => n.area === step)!.hours * (delay?.(from, step) ?? 1);
  }, 0));
  const taken = new Set(routes.flatMap((r) => r.steps));
  const beside = new Set([...taken].flatMap((area) => neighbors(briefing, area).map((n) => n.area)));
  const farthest = Math.max(...routes.map((r) => r.steps.length));
  // Enemies standing on the path will have been beaten by the time supplies follow.
  const enemies = view.reports.filter((r) => !taken.has(r.area)).map((r) => r.area);
  const own = new Set([target, ...view.units.filter((u) => u.status === "active").map((u) => u.area)]);
  return {
    kilometers: (farthest * (briefing.hexagons?.hexMeters ?? 0)) / 1000,
    hours: Math.max(...hours),
    nearby: view.reports.filter((r) => taken.has(r.area) || beside.has(r.area)).map((r) => ({ ...r, onPath: taken.has(r.area) })),
    supplied: supplyReach(briefing, briefing.supplySources, (area) => ours(view, area) || taken.has(area), enemies, own).has(target),
  };
}
