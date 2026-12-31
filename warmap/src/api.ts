import type { PlayerAdvance, PlayerAirStrike, PlayerOrder } from "../../contracts/messages.ts";
import type { SideView } from "../../server/src/war.ts";

async function call(path: string, body?: unknown): Promise<SideView> {
  let response: Response;
  try {
    response = await fetch(path, body === undefined ? {} : {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the war server. Check that it is still running.");
  }
  const reply = await response.json().catch(() => ({})) as SideView & { problem?: string };
  if (!response.ok) throw new Error(reply.problem ?? "The war server had a problem.");
  return reply;
}

export const loadView = () => call("/api/view");
export const sendCommand = (command: PlayerOrder | PlayerAirStrike) => call("/api/command", command);
export const advance = (message: PlayerAdvance) => call("/api/advance", message);
export const newWar = () => call("/api/new-war", {});
