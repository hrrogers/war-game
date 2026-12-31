import type { ClockSettings } from "./data.ts";

export type Presence = {
  /** How many players each side has online. */
  american: number;
  german: number;
  playerInBattle: boolean;
  /** Set for friend against friend games, where the war waits for both sides. */
  versus: boolean;
  aiStandIn: boolean;
};

/** How many minutes of war pass in one real minute. Zero means paused. */
export function warMinutesPerMinute(settings: ClockSettings, presence: Presence): number {
  const { american, german, playerInBattle, versus, aiStandIn } = presence;
  if (settings.pauseWhenEmpty && american + german === 0) return 0;
  if (versus && !aiStandIn && (american === 0 || german === 0)) return 0;
  return playerInBattle ? settings.battleMinutesPerMinute : settings.mapHoursPerMinute * 60;
}

/** Turns real time into whole hours of war, and keeps the remainder for next time. */
export class WarClock {
  readonly settings: ClockSettings;
  minutes: number;

  constructor(settings: ClockSettings, minutes = 0) {
    this.settings = settings;
    this.minutes = minutes;
  }

  /** Returns how many hours the war should now advance. */
  advance(realMilliseconds: number, presence: Presence): number {
    if (!Number.isFinite(realMilliseconds) || realMilliseconds < 0) throw new Error("Real time must be a number of milliseconds, 0 or more.");
    this.minutes += (realMilliseconds / 60_000) * warMinutesPerMinute(this.settings, presence);
    const hours = Math.floor(this.minutes / 60);
    this.minutes -= hours * 60;
    return hours;
  }
}
