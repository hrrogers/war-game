# war-game

A WW2 game played at three levels: supreme commander, field general and first-person squad leader. The first version is one battle, Carentan in June 1944.

The full plan is in [docs/spec.md](docs/spec.md). Coding agents start with [AGENTS.md](AGENTS.md).

## What works now

- A map-level battle between two battalions, with supply, morale, suppression, artillery and casualties
- The whole Carentan campaign on the war server, June 9 to 14: orders, movement, supply, artillery, air strikes, reinforcements, and an AI commander for each side
- The four messages that will connect the war map and the Unreal battle
- Automated tests

There are no graphics yet.

## Run it

You need Node.js 22.18 or later.

```sh
npm install                              # needed only for the type checks
npm run fight                            # play one battle
npm run fight -- --seed 42               # play a different one
npm run fight -- --artillery 6           # give the attacker more support
npm run fight -- --runs 1000             # see the odds over many battles
npm run war                              # watch two AI commanders fight for Carentan
npm run war -- --plan river --seed 7     # try another American plan: causeway, river, both or hill_first
npm run war -- --plan all --runs 100     # compare the plans over many wars
npm run check                            # type checks and tests
```

Combat numbers are in `data/combat.json`. The Hill 30 fight is in `data/hill-30.json`. The campaign's map and units are in `data/carentan.json`, its rules in `data/war-rules.json`, and the AI plans in `data/plans.json`. All of them are starting guesses for testing, not historical figures.
