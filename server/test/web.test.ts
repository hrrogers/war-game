import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { decide } from "../src/commander.ts";
import { defaultPlans, loadPlans, loadWarData, simulateWar } from "../src/simulate.ts";
import { WarSession } from "../src/session.ts";
import { viewFor, type SideView } from "../src/war.ts";
import { createWebServer } from "../src/web.ts";

const data = loadWarData();
const plans = loadPlans();
const seed = 5;
const session = new WarSession(data, "american", plans.german[defaultPlans.german]!, seed);
const server = createWebServer(session, "no-such-folder");
let base = "";
before(async () => {
  await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); });

const post = async (path: string, body: unknown, type = "application/json") => {
  const response = await fetch(base + path, {
    method: "POST", headers: { "content-type": type }, body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: response.status, text: await response.text() };
};
const hold = { goal: "hold", area: "brevands", deadlineMinutes: 600, maxCasualtyShare: 0.5, onFailure: "withdraw" };

test("a whole war played over the network sends only the American view", async () => {
  const german = data.campaign.units.filter((u) => u.side === "german");
  const allowed = Object.keys(viewFor(simulateWar(data, plans, defaultPlans, seed), data, "american")).sort();
  const check = (text: string) => {
    for (const u of german) assert.ok(!text.includes(u.id) && !text.includes(u.name), `sent ${u.name}`);
    const view = JSON.parse(text) as SideView;
    assert.deepEqual(Object.keys(view).sort(), allowed);
    assert.ok(view.units.every((u) => u.side === "american"));
    return view;
  };
  let view = check(await (await fetch(`${base}/api/view`)).text());
  while (!view.winner) {
    if (view.hour % data.rules.ai.thinkEveryHours === 0) {
      for (const order of decide(view, data, plans.american[defaultPlans.american]!)) {
        const reply = await post("/api/command", order);
        assert.equal(reply.status, 200, reply.text);
        check(reply.text);
      }
    }
    view = check((await post("/api/advance", { hours: 1, stopAtReport: false })).text);
  }
  // The same orders give the same war, whether they come from the browser or from an AI.
  assert.deepEqual(view, viewFor(simulateWar(data, plans, defaultPlans, seed), data, "american"));
  assert.equal((await post("/api/advance", { hours: 1, stopAtReport: false })).status, 400);
});

test("a new war starts at hour 0", async () => {
  const reply = await post("/api/new-war", {});
  assert.equal((JSON.parse(reply.text) as SideView).hour, 0);
});

test("bad messages are refused, say why and change nothing", async () => {
  await post("/api/new-war", {});
  const before = session.view();
  const order = { kind: "order", unitId: "us-501-1", order: hold };
  const refusals: Array<[string, unknown, string?]> = [
    ["/api/command", null], ["/api/command", {}], ["/api/command", "{not json"],
    ["/api/command", order, "text/plain"],
    ["/api/command", { ...order, unitId: "de-fjr6-2" }],
    ["/api/command", { ...order, side: "german" }],
    ["/api/command", { ...order, order: { ...hold, goal: "vanish" } }],
    ["/api/command", { ...order, artilleryMissions: 99 }],
    ["/api/command", { kind: "air_strike", area: "carentan" }], // It is night.
    ["/api/command", "x".repeat(20_000)],
    ["/api/advance", { hours: 0, stopAtReport: false }], ["/api/advance", { hours: 1000, stopAtReport: false }],
  ];
  for (const [path, body, type] of refusals) {
    const reply = await post(path, body, type);
    assert.equal(reply.status, 400, JSON.stringify(body));
    assert.deepEqual(Object.keys(JSON.parse(reply.text) as object), ["problem"]);
  }
  assert.deepEqual(session.view(), before);
});

test("unknown addresses give nothing away", async () => {
  for (const path of ["/api/war", "/data/carentan.json", "/../data/carentan.json", "/%2e%2e/package.json", "/constructor"]) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
});

test("advancing can stop at the first report", () => {
  const fresh = new WarSession(data, "american", plans.german[defaultPlans.german]!, seed);
  const seize = { ...hold, goal: "seize", area: "causeway" };
  assert.equal(fresh.command({ kind: "order", unitId: "us-502-1", order: seize }), null);
  assert.equal(fresh.advance({ hours: 24, stopAtReport: true }), null);
  assert.equal(fresh.view().hour, 2);
  assert.equal(fresh.view().log.length, 1);
});

test("drawn paths are checked at the server's door", async () => {
  await post("/api/new-war", {});
  const order = (path: unknown) => ({
    kind: "order", unitId: "us-502-1", path, order: { ...hold, area: Array.isArray(path) ? path.at(-1) ?? "hex-7-3" : "hex-7-3" },
  });
  const before = session.view();
  const bad = [[], ["hex-7-3", "hex-7-4"], ["hex-7-3", "causeway"], ["hex-7-3", "hex-6-3", "hex-7-3"], ["hex-7-3", 5], ["hex-7-3", ""], "hex-7-3", ["hex-7-3", "nowhere"]];
  for (const path of bad) assert.equal((await post("/api/command", order(path))).status, 400, JSON.stringify(path));
  assert.deepEqual(session.view(), before);
  const reply = await post("/api/command", order(["hex-6-2", "hex-6-3", "hex-7-3"]));
  assert.equal(reply.status, 200, reply.text);
  assert.deepEqual((JSON.parse(reply.text) as SideView).units.find((u) => u.id === "us-502-1")!.pending!.path, ["saint-come-du-mont", "hex-6-2", "hex-6-3", "hex-7-3"]);
});
