// Serves the browser map. Every successful API reply is exactly one side's view, and nothing else.
import { randomInt } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join, sep } from "node:path";
import type { WarSession } from "./session.ts";

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
};
const maxBodyBytes = 10_000;

/** Reads the built map once, so a request can only ever name one of these files. */
function loadFiles(folder: string): Map<string, { body: Buffer; type: string }> {
  if (!existsSync(folder)) return new Map();
  return new Map(readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => {
    const path = join(f.parentPath, f.name);
    const url = path.slice(folder.length).split(sep).join("/").replace(/^\/*/, "/");
    return [url, { body: readFileSync(path), type: contentTypes[extname(path)] ?? "application/octet-stream" }];
  }));
}

class BadRequest extends Error {}

async function readJson(request: IncomingMessage): Promise<unknown> {
  // Other websites can't send this type without permission, so they can't give orders through the player's browser.
  if (!request.headers["content-type"]?.startsWith("application/json")) throw new BadRequest("Send JSON.");
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > maxBodyBytes) throw new BadRequest("The message is too long.");
    parts.push(part);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    throw new BadRequest("The message isn't valid JSON.");
  }
}

export function createWebServer(session: WarSession, mapFolder: string): Server {
  const files = loadFiles(mapFolder);
  const actions: Record<string, (message: unknown) => string | null> = {
    "/api/command": (message) => session.command(message),
    "/api/advance": (message) => session.advance(message),
    "/api/new-war": () => {
      const seed = randomInt(2 ** 31);
      // Shown only here, so that a problem can be replayed. The browser never gets it.
      console.log(`New war, seed ${seed}.`);
      session.restart(seed);
      return null;
    },
  };

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const json = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify(body));
    };
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    if (request.method === "GET" && pathname === "/api/view") return json(200, session.view());
    const action = Object.hasOwn(actions, pathname) ? actions[pathname] : undefined;
    if (request.method === "POST" && action) {
      const problem = action(await readJson(request));
      if (problem === null) return json(200, session.view());
      console.warn(`Refused ${pathname}: ${problem}`);
      return json(400, { problem });
    }
    const file = request.method === "GET" ? files.get(pathname === "/" ? "/index.html" : pathname) : undefined;
    if (!file) return json(404, { problem: "Not found." });
    response.writeHead(200, { "content-type": file.type });
    response.end(file.body);
  }

  return createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      const expected = error instanceof BadRequest;
      if (expected) console.warn(`Refused ${request.url}: ${error.message}`);
      else console.error(`Failed ${request.method} ${request.url}:`, error);
      if (response.headersSent) return response.destroy();
      response.writeHead(expected ? 400 : 500, { "content-type": "application/json" });
      response.end(JSON.stringify({ problem: expected ? error.message : "The war server had a problem. Its log has the details." }));
    });
  });
}
