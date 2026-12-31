import { averageMorale, fitMen, type SideView, type WarUnit } from "../../server/src/war.ts";
import { orderWay, planRoute } from "./planning.ts";

const pad = (value: number) => String(value).padStart(2, "0");
export const hourText = (hourOfDay: number) => `${pad(hourOfDay)}:00`;
const dateAt = (view: SideView, hour: number) => new Date(Date.parse(view.briefing.startsAt) + hour * 3_600_000);

/** Short marches can end partway through an hour. */
export function clock(view: SideView, hour: number): string {
  const date = dateAt(view, hour);
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}
/** The scenario's times are local French times, stored as if they were UTC. */
export const dateTime = (view: SideView, hour: number) =>
  `${dateAt(view, hour).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}, ${clock(view, hour)}`;
export function isDaylight(view: SideView, hour = view.hour): boolean {
  const now = dateAt(view, hour).getUTCHours();
  return now >= view.briefing.daylight.fromHour && now < view.briefing.daylight.toHour;
}

export const areaName = (view: SideView, id: string) => view.briefing.areas.find((a) => a.id === id)?.name ?? id;
/** An area's name inside a sentence: "the causeway", "Carentan" or "hedgerows 1 km west of Carentan". */
export function placeIn(view: SideView, id: string): string {
  const name = areaName(view, id);
  const landmark = view.briefing.areas.find((a) => a.id === id)?.landmark ?? true;
  return landmark ? name.replace(/^The /, "the ") : name.charAt(0).toLowerCase() + name.slice(1);
}

/** "1/502" for numbered battalions, as staff maps wrote them. */
export function shortName(unit: WarUnit): string {
  const numbered = /^(\d+)\w* Battalion, (\d+)/.exec(unit.name);
  if (numbered) return `${numbered[1]}/${numbered[2]}`;
  return unit.name.split(" battalion")[0]!.replace("Armored infantry", "Arm Inf");
}

export const startMen = (unit: WarUnit) => unit.companies.reduce((total, c) => total + c.start, 0);
/** This side's losses so far. Captured soldiers were still fit, so they are counted apart. */
export function losses(view: SideView): { start: number; casualties: number; captured: number } {
  const sum = (units: WarUnit[], count: (unit: WarUnit) => number) => units.reduce((total, u) => total + count(u), 0);
  return {
    start: sum(view.units, startMen),
    casualties: sum(view.units, (u) => startMen(u) - fitMen(u)),
    captured: sum(view.units.filter((u) => u.status === "captured"), fitMen),
  };
}
export function ammunition(unit: WarUnit): number {
  const men = fitMen(unit);
  return men === 0 ? 0 : Math.round(unit.companies.reduce((total, c) => total + c.ammo * c.fit, 0) / men);
}
export const morale = (unit: WarUnit) => Math.round(averageMorale(unit));

export function describe(view: SideView, unit: WarUnit): string {
  const name = (id: string) => placeIn(view, id);
  if (unit.status === "waiting") {
    return unit.arrivesHour > view.hour ? `Due ${dateTime(view, unit.arrivesHour)}` : `Can't get into ${name(unit.area)} yet`;
  }
  if (unit.status === "destroyed") return "Destroyed";
  if (unit.status === "captured") return "Captured";
  const battle = view.battles.find((b) => b.id === unit.battleId);
  if (battle) return `Fighting at ${name(battle.area)}${unit.pending ? `. New orders for ${name(unit.pending.order.area)} wait until it ends` : ""}`;
  if (unit.pending) return `New orders for ${name(unit.pending.order.area)} arrive at ${clock(view, unit.pending.effectiveHour)}`;
  if (unit.moving) return `Marching to ${name(unit.moving.to)}, there at ${clock(view, unit.moving.arrivesHour)}`;
  if (!unit.order) return "Waiting for orders";
  const { order, startHour, strikeHour = 0 } = unit.order;
  if (order.area === unit.area) return `Holding ${name(order.area)}`;
  const blockedAt = orderWay(view, unit)?.blockedAt;
  if (blockedAt) return `Can't reach ${name(order.area)}. The path you drew is blocked at ${name(blockedAt)}`;
  if (order.goal !== "seize") return `Can't reach ${name(order.area)} yet`;
  if (view.hour < startHour) return `Moves on ${name(order.area)} from ${clock(view, startHour)}`;
  if (view.hour < unit.restUntil) return `Resting until ${clock(view, unit.restUntil)}, then ${name(order.area)}`;
  if (averageMorale(unit) < view.briefing.minAttackMorale) return "Too shaken to attack";
  const assault = planRoute(view, unit, order.area, "seize", unit.order.path ?? unit.order.route)?.assault;
  if (assault && view.hour < strikeHour) return `Attacks ${name(assault)} at ${clock(view, strikeHour)}`;
  const retry = assault ? view.nextAttack[assault] ?? 0 : 0;
  if (assault && retry > view.hour) return `Can attack ${name(assault)} again at ${clock(view, retry)}`;
  return `Waiting for its turn to attack toward ${name(order.area)}`;
}
