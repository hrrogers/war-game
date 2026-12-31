// Works out what an order will do, using only this side's view. The server still decides what happens.
import type { PlayerOrder } from "../../contracts/messages.ts";
import { neighbors, orderRoute, type SideView, type WarUnit } from "../../server/src/war.ts";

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
  /** The first area on the way that is, or may be, defended. Null if the way looks clear. */
  assault: string | null;
  /** Where the battalion stands when it attacks, or where the route ends. */
  from: string;
  /** When it is ready to attack, or arrives if nothing is in the way. */
  readyHour: number;
  /** Hours of that march spent on enemy ground that looks empty. */
  exposedHours: number;
};

const ours = (view: SideView, area: string) => view.controllers[area] === view.side;

/** Enemy ground is empty if our troops can see it and report nobody. Unseen ground may be defended. */
export function looksEmpty(view: SideView, area: string): boolean {
  const nearby = [area, ...neighbors(view.briefing, area).map((n) => n.area)];
  return !view.reports.some((r) => r.area === area) && view.units.some((u) => u.status === "active" && nearby.includes(u.area));
}

/** The route the server would use now. Null if the order can't get there. */
export function planRoute(view: SideView, unit: WarUnit, target: string, goal: Goal): RoutePlan | null {
  const { briefing } = view;
  const route = orderRoute(briefing, unit.area, { goal, area: target }, (area) => ours(view, area));
  if (!route) return null;
  let from = unit.area;
  let readyHour = view.hour + briefing.orderDelayHours;
  let exposedHours = 0;
  let assault: string | null = null;
  let entered = false;
  for (const step of route.steps) {
    if (!entered && !ours(view, step)) {
      // The server lets only rested troops onto enemy ground, even when it is empty.
      entered = true;
      readyHour = Math.max(readyHour, unit.restUntil);
    }
    if (!ours(view, step) && !looksEmpty(view, step)) { assault = step; break; }
    const { hours } = neighbors(briefing, from).find((n) => n.area === step)!;
    readyHour += hours;
    if (entered) exposedHours += hours;
    from = step;
  }
  return { steps: route.steps, assault, from, readyHour, exposedHours };
}

/** The first hour when every battalion can attack, or arrive, at once. */
export function togetherHour(view: SideView, units: WarUnit[], target: string): number {
  return Math.max(view.hour + view.briefing.orderDelayHours, ...units.flatMap((unit) => {
    const plan = planRoute(view, unit, target, "seize");
    return plan ? [plan.readyHour, plan.assault ? view.nextAttack[plan.assault] ?? 0 : 0] : [];
  }));
}

/** How many of these battalions fit into the first attack on each area, given the approaches and the ground. */
export function attackRoom(view: SideView, units: WarUnit[], target: string): Array<{ area: string; sent: number; fit: number }> {
  const groups = new Map<string, Map<string, number>>();
  for (const unit of units) {
    const plan = planRoute(view, unit, target, "seize");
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

/** The messages for one plan. Battalions giving artillery up go first, so others can have it. */
export function buildOrders(view: SideView, units: WarUnit[], target: string, draft: Draft): PlayerOrder[] {
  const change = (unit: WarUnit) => (draft.artillery[unit.id] ?? 0) - unit.artillery;
  const attackHour = draft.goal !== "seize" || draft.timing === "now" ? view.hour
    : draft.timing === "together" ? togetherHour(view, units, target) : draft.timing;
  // The server holds troops at the edge of enemy ground until their start hour, even when it is empty.
  // Those with empty ground to cross start earlier, so that everyone attacks in the same hour.
  const startHour = (unit: WarUnit) => Math.max(view.hour, attackHour - (planRoute(view, unit, target, draft.goal)?.exposedHours ?? 0));
  return [...units].sort((a, b) => change(a) - change(b)).map((unit) => ({
    kind: "order", unitId: unit.id, startHour: startHour(unit), artilleryMissions: draft.artillery[unit.id] ?? 0,
    order: {
      goal: draft.goal, area: target, deadlineMinutes: draft.lastsHours * 60,
      maxCasualtyShare: draft.maxCasualtyShare, onFailure: draft.onFailure,
    },
  }));
}
