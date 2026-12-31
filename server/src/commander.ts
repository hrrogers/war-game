// A simple AI commander. It follows a plan and sees only what its side knows.
import type { Order, Plan } from "./data.ts";
import {
  averageMorale, findRoute, fitMen, giveCommand, isDaylight, neighbors, sightFrom, strength, viewFor,
  type Command, type SideView, type War, type WarData, type WarUnit,
} from "./war.ts";

export function decide(view: SideView, data: WarData, plan: Plan): Command[] {
  const { campaign, rules } = data;
  const { ai } = rules;
  const commands: Command[] = [];
  const targets = new Set<string>();
  let artillery = view.support.artillery;
  const ours = (area: string) => view.controllers[area] === view.side;
  const order = (goal: Order["goal"], area: string): Order => ({
    goal, area, deadlineMinutes: ai.orderHours * 60, onFailure: "withdraw",
    maxCasualtyShare: goal === "seize" ? ai.maxCasualtyShareAttack : ai.maxCasualtyShareDefend,
  });
  /** The unit's order, unless it needs renewing now to avoid a gap. New orders restart a march, so let marches finish. */
  const currentOrder = (unit: WarUnit) => {
    const now = unit.pending ?? unit.order;
    const renew = now && !unit.moving && now.expiresHour <= view.hour + ai.thinkEveryHours + rules.orderDelayHours;
    return renew ? undefined : now?.order;
  };
  const hold = (unit: WarUnit, area: string) => {
    const now = currentOrder(unit);
    if (now?.goal === "hold" && now.area === area) return;
    const available = artillery + unit.artillery;
    const missions = unit.area === area ? Math.min(ai.artilleryPerDefense, available) : 0;
    artillery = available - missions;
    commands.push({ kind: "order", unitId: unit.id, order: order("hold", area), artilleryMissions: missions });
  };

  // Groups with the same target attack together, even from different directions.
  const attackers = new Map<string, WarUnit[]>();
  for (const group of plan.groups) {
    const units = view.units.filter((u) => group.units.includes(u.id) && u.status === "active" && !u.battleId);
    const target = group.route.find((area) => !ours(area));
    if (target) attackers.set(target, [...(attackers.get(target) ?? []), ...units]);
    else for (const unit of units) if (ours(group.hold)) hold(unit, group.hold);
  }

  for (const [target, units] of attackers) {
    const reported = view.reports.find((r) => r.area === target)?.approximateMen;
    // An area our troops can see without a report is empty. Otherwise, assume it is defended.
    const visible = view.units.some((u) => u.status === "active" && sightFrom(campaign, u.area).includes(target));
    const enemy = reported ?? (visible ? 0 : ai.assumedEnemyMen);
    const area = campaign.areas.find((a) => a.id === target)!;
    const approaches = neighbors(campaign, target).filter((n) => ours(n.area)).reduce((total, n) => total + n.attackLimit, 0);
    // With no friendly ground next to the target, the way there is unknown, so only the target's own limit counts.
    const frontage = approaches > 0 ? Math.min(area.frontage, approaches) : area.frontage;
    const ready = units.filter((u) => averageMorale(u) >= rules.minAttackMorale && fitMen(u) > 0 && u.restUntil <= view.hour + ai.thinkEveryHours)
      .sort((a, b) => strength(b) - strength(a));
    // Battalions that don't fit in the first wave still count, because they can attack next.
    const force = ready.reduce((total, u) => total + strength(u), 0);
    // Only as many defenders as fit the ground can fight, so don't wait to outnumber them all.
    const defenders = Math.min(enemy, frontage * ai.assumedEnemyMen);
    const attack = ready.length > 0 && force >= defenders * ai.attackRatio;
    if (attack) targets.add(target);

    /** Hours until the unit stands next to the target. */
    const hoursToReach = (unit: WarUnit) => {
      const route = findRoute(campaign, unit.area, target, (a) => a === target || ours(a));
      if (!route) return 0;
      const last = route.steps.at(-2) ?? unit.area;
      return route.hours - neighbors(campaign, last).find((n) => n.area === target)!.hours;
    };
    const startHour = view.hour + rules.orderDelayHours + Math.ceil(Math.max(0, ...ready.slice(0, frontage).map(hoursToReach)));
    for (const unit of units) {
      const now = currentOrder(unit);
      if (now?.goal === "seize" && now.area === target) continue;
      if (attack && ready.includes(unit)) {
        const available = artillery + unit.artillery;
        const missions = enemy > 0 && ready.indexOf(unit) < frontage ? Math.min(ai.artilleryPerAttack, available) : 0;
        artillery = available - missions;
        commands.push({ kind: "order", unitId: unit.id, order: order("seize", target), startHour, artilleryMissions: missions });
      } else if (!now) {
        const staging = neighbors(campaign, target).map((n) => n.area).filter(ours)
          .map((area) => ({ area, hours: findRoute(campaign, unit.area, area, ours)?.hours ?? Infinity }))
          .sort((a, b) => a.hours - b.hours)[0];
        hold(unit, staging && staging.hours < Infinity ? staging.area : unit.area);
      }
    }
  }

  if (view.support.airStrikes > 0 && isDaylight(data, view.hour)) {
    const target = [...targets].find((t) => view.reports.some((r) => r.area === t) && !view.battles.some((b) => b.area === t));
    if (target) commands.push({ kind: "air_strike", area: target });
  }
  return commands;
}

/** Lets an AI commander act, if it is due to think this hour. */
export function command(war: War, data: WarData, side: SideView["side"], plan: Plan) {
  if (war.hour % data.rules.ai.thinkEveryHours !== 0) return;
  for (const order of decide(viewFor(war, data, side), data, plan)) {
    const problem = giveCommand(war, data, side, order);
    if (problem) throw new Error(`The ${side} AI gave a bad command: ${problem} ${JSON.stringify(order)}`);
  }
}
