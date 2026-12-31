// One war being played: a person commands one side and an AI commands the other.
import type { PlayerAdvance, PlayerAirStrike, PlayerOrder } from "../../contracts/messages.ts";
import { loadSchema, validate } from "../../contracts/validate.ts";
import { command } from "./commander.ts";
import type { Plan, Side } from "./data.ts";
import { advanceHour, createWar, enemyOf, giveCommand, viewFor, type SideView, type War, type WarData } from "./war.ts";

const schemas = {
  order: loadSchema("PlayerOrder"), airStrike: loadSchema("PlayerAirStrike"), advance: loadSchema("PlayerAdvance"),
};

export class WarSession {
  readonly #data: WarData;
  readonly #side: Side;
  readonly #enemyPlan: Plan;
  // Private, so that everything outside this class has to go through `view`.
  #war: War;

  constructor(data: WarData, side: Side, enemyPlan: Plan, seed: number) {
    this.#data = data;
    this.#side = side;
    this.#enemyPlan = enemyPlan;
    this.#war = createWar(data, seed);
  }

  view(): SideView {
    return viewFor(this.#war, this.#data, this.#side);
  }

  /** Takes a message from the browser. Returns what was wrong with it, or null if it was carried out. */
  command(message: unknown): string | null {
    const isAirStrike = (message as { kind?: unknown } | null)?.kind === "air_strike";
    const [problem] = validate(isAirStrike ? schemas.airStrike : schemas.order, message);
    return problem ?? giveCommand(this.#war, this.#data, this.#side, message as PlayerOrder | PlayerAirStrike);
  }

  /** Runs the war forward, stopping early at the end of the war or, if asked, when this side gets news. */
  advance(message: unknown): string | null {
    const [problem] = validate(schemas.advance, message);
    if (problem) return problem;
    if (this.#war.winner) return "The war is over.";
    const { hours, stopAtReport } = message as PlayerAdvance;
    const news = () => this.#war.log.filter((e) => e.visibleTo.includes(this.#side)).length;
    const before = news();
    for (let i = 0; i < hours && !this.#war.winner; i += 1) {
      command(this.#war, this.#data, enemyOf(this.#side), this.#enemyPlan);
      advanceHour(this.#war, this.#data);
      if (stopAtReport && news() > before) break;
    }
    return null;
  }

  restart(seed: number) {
    this.#war = createWar(this.#data, seed);
  }
}
