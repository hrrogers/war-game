# war-game

A WW2 game played at three levels: supreme commander, field general and first-person squad leader. The first version is one battle, Carentan in June 1944.

The full plan is in [docs/spec.md](docs/spec.md). Coding agents start with [AGENTS.md](AGENTS.md).

## What works now

- A map-level battle between two battalions, with supply, morale, suppression, artillery and casualties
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
npm run check                            # type checks and tests
```

Combat numbers are in `data/combat.json`. Unit strengths are in `data/hill-30.json`. All of them are starting guesses for testing, not historical figures.
