import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import type { Root } from "react-dom/client";
import { createServer, type ViteDevServer } from "vite";
import { loadWarData } from "../../server/src/simulate.ts";
import { advanceHour, createWar, giveCommand, viewFor } from "../../server/src/war.ts";
import { dateTime } from "../src/format.ts";
import { buildOrders, type Draft } from "../src/planning.ts";

// The real form, clicked in a pretend page. Vite turns the TSX into something Node can run.
let vite: ViteDevServer;
let page: Window;
before(async () => {
  page = new Window();
  Object.assign(globalThis, { window: page, document: page.document, IS_REACT_ACT_ENVIRONMENT: true });
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)), appType: "custom", logLevel: "error",
    server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
  });
});
after(async () => {
  await vite.close();
  await page.happyDOM.close();
});

test("each battalion's row shows the hour its attack really begins", async () => {
  const { OrderForm } = await vite.ssrLoadModule("/src/OrderForm.tsx") as typeof import("../src/OrderForm.tsx");
  const { createRoot } = await import("react-dom/client");
  const data = loadWarData();
  const area = "ingouf-farm";
  const drawn = ["saint-come-du-mont", "hex-7-3", "hex-8-4", "causeway", "hex-9-6", area];
  for (const hour of [12, 21]) {
    const war = createWar(data, 1);
    const view = viewFor(war, data, "american");
    const units = view.units.filter((u) => u.id === "us-502-1");
    const box = page.document.createElement("div");
    page.document.body.append(box);
    const sent: Draft[] = [];
    let root: Root;
    await act(async () => {
      root = createRoot(box as unknown as HTMLElement);
      root.render(createElement(OrderForm, { view, units, area, drawn, clearPath() {}, busy: false, send: (draft: Draft) => { sent.push(draft); }, showGoal() {} }));
    });
    const row = () => box.querySelector(".guns span")!.textContent;
    const start = [...box.querySelectorAll("label")].find((label) => label.textContent.startsWith("Start"))!.querySelector("select")!;
    const early = row();
    await act(async () => {
      start.value = String(hour);
      start.dispatchEvent(new page.Event("change", { bubbles: true }));
    });
    assert.notEqual(row(), early, "choosing a time changes the row");
    assert.equal(row(), `Attacks ${dateTime(view, hour)}`);
    await act(async () => { box.querySelector("form")!.dispatchEvent(new page.Event("submit", { bubbles: true, cancelable: true })); });
    assert.equal(sent.length, 1);

    const [order] = buildOrders(view, units, area, sent[0]!, drawn);
    assert.equal(order!.strikeHour, hour);
    assert.equal(giveCommand(war, data, "american", order!), null);
    while (war.battles.length === 0 && !war.winner) advanceHour(war, data);
    assert.equal(war.hour, hour);
    assert.equal(war.battles[0]!.area, area);
    await act(async () => root.unmount());
  }
});
