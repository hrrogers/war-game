# War map

You are the American general. The German commander is an AI. Run `npm run map` from the top folder and open http://localhost:3000.

## How it works

- `server/src/web.ts` serves the page and three actions: give a command, advance time and start a new war. Every successful reply is exactly what `viewFor` returns for the American side.
- The page gets everything from that view, including the map itself. It never imports files from `data/`.
- `src/planning.ts` predicts routes and start times with the server's own route finder. Its tests check the predictions against real wars.
- The server listens on this computer only, because there is no login yet.

For live reloading while editing, run `npm run map` in one terminal and `npm run map:dev` in another.

## Not built yet

- The supreme commander role, playing the German side, and more than one player
- Time that runs by itself. Time moves only when you advance it.
- Saving a war
- Changing the size of labels for small screens. Use a window at least 1,200 pixels wide.
- Real terrain. Positions and water are rough sketches.
