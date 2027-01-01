# war-game

A WW2 game played at three levels: supreme commander, field general and first-person squad leader. It starts with one battle, Carentan in June 1944, and grows into a campaign across all of Europe.

Start with the [expansion plan](docs/expansion.md), which says what is done and what comes next. The [spec](docs/spec.md) covers everything the plan doesn't change, and the plan wins where they differ. Coding agents start with [AGENTS.md](AGENTS.md).

## What works now

- A map-level battle between two battalions, with supply, morale, suppression, artillery and casualties
- The whole Carentan campaign on the war server, June 9 to 14: orders, movement, supply, artillery, air strikes, reinforcements, and an AI commander for each side
- The four messages that will connect the war map and the Unreal battle
- Automated tests
- The browser war map: you command the Americans against the German AI, and draw each battalion's path across a map of hexagons

There is no first-person battle yet.

## Draw a path

Choose battalions, then drag from them across the map. The path follows the pointer over ground troops can cross, and drags back to shorten. Drag from its end to carry on. Clicking a place takes the suggested way instead, which stays on ground you hold where it can. Before you send the orders, the panel shows the time, known enemies close to the path and whether supplies can follow.

## Edit the ground

In `data/carentan-hexagons.json`, each letter in `rows` is one hexagon, and `terrain` says what each letter means: hours to cross (`null` means nobody can), cover, how many battalions fit into a battle, and how many can attack across its edge. `control` says who starts there. `sightSteps`, `retreatSteps`, `closeSlowdown` and `roadHours` set how far troops see, how far they fall back, how much an enemy next to them slows them, and the time for one hexagon of road.

## Run it

You need Node.js 22.18 or later.

```sh
npm install                              # needed once
npm run map                              # play the war map at http://localhost:3000
npm run fight                            # play one battle
npm run fight -- --seed 42               # play a different one
npm run fight -- --artillery 6           # give the attacker more support
npm run fight -- --runs 1000             # see the odds over many battles
npm run war                              # watch two AI commanders fight for Carentan
npm run war -- --plan river --seed 7     # try another American plan: causeway, river, both or hill_first
npm run war -- --plan all --runs 100     # compare the plans over many wars
npm run check                            # type checks and tests
```

`npm run map` also takes `-- --port 4000`, `-- --seed 42` for a repeatable war, and `-- --german-plan defend`. The war is kept in memory: reloading the page keeps it, and stopping the server ends it.

Combat numbers are in `data/combat.json`. The Hill 30 fight is in `data/hill-30.json`. The campaign's units, named places and support are in `data/carentan.json`, and its ground is in `data/carentan-hexagons.json`. The war rules are in `data/war-rules.json`, and the AI plans in `data/plans.json`. All of them are starting guesses for testing, not historical figures.
