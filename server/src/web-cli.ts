import { randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { WarSession } from "./session.ts";
import { defaultPlans, loadPlans, loadWarData } from "./simulate.ts";
import { createWebServer } from "./web.ts";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "3000" },
    seed: { type: "string" },
    "german-plan": { type: "string", default: defaultPlans.german },
  },
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) fail("--port must be a whole number from 0 to 65535.");
const seed = values.seed === undefined ? randomInt(2 ** 31) : Number(values.seed);
if (values.seed?.trim() === "" || !Number.isSafeInteger(seed) || seed < 0) fail("--seed must be a whole number, 0 or more.");
const plans = loadPlans().german;
const plan = Object.hasOwn(plans, values["german-plan"]) ? plans[values["german-plan"]] : undefined;
if (!plan) fail(`--german-plan must be one of: ${Object.keys(plans).join(", ")}.`);
const mapFolder = fileURLToPath(new URL("../../warmap/dist", import.meta.url));
if (!existsSync(mapFolder)) fail('The map isn\'t built yet. Run "npm run map", which builds it first.');

const server = createWebServer(new WarSession(loadWarData(), "american", plan, seed), mapFolder);
server.on("error", (error: NodeJS.ErrnoException) =>
  fail(error.code === "EADDRINUSE" ? `Port ${port} is in use. Try --port ${port + 1}.` : String(error)));
// Only this computer can connect. There is no login yet.
server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  console.log(`New war, seed ${seed}.`);
  console.log(`Open http://localhost:${typeof address === "object" && address ? address.port : port}`);
});
