# Rules for coding agents

Read `docs/spec.md` and `docs/expansion.md` before starting. Where they differ on scope, routes, commanders or build order, the expansion plan wins. Work on one milestone task at a time, and don't start work that depends on a milestone whose gate hasn't passed.

## Who is doing what

Check open pull requests and branches before you start, so two agents don't build the same thing. Use your own branch.

- **What is done and what is next** is in the table at the top of `docs/expansion.md`. Update it in the pull request that finishes a step.
- **Stage 1, steps 1 and 2** (Carentan as a hexagon map, and path drawing) are merged. Only fix bugs there.
- **Stage 1, steps 3 and 4** (hour-by-hour fights, then commanders who find their own paths) are built from Harley's own computer, one step at a time. Start step 3 once Harley says step 2 passed its five-minute test. Open a draft pull request when you start, so other agents can see the step is taken.
- **The nine-area Carentan map** is only for the war rule tests. Players never see it.
- **Stages 2 to 4** wait until Harley has played Stage 1.
- **Anything else** that changes `server/`, `warmap/`, `contracts/` or `data/`: tell Harley what you plan to touch before you start.

## Where things go

| Folder | Contents |
| --- | --- |
| `server/` | War server and map-level combat (TypeScript) |
| `warmap/` | Browser war map (TypeScript, React and MapLibre) |
| `battle/` | Unreal project (not started; see `battle/README.md`) |
| `contracts/` | Messages shared by all three |
| `data/` | Units, scenarios, combat numbers and settings |
| `docs/` | Spec, expansion plan and decision records |

## Commands

- `npm run check` runs type checks and tests. It must pass before you commit.
- `npm run map` builds the browser map and serves it. Open it and play when you change anything the player sees.
- `npm run generate` rebuilds `contracts/messages.ts` after a schema change. Never edit that file by hand.
- `npm run fight -- --runs 1000` shows how a combat change affects the odds.
- `npm run war -- --plan all --runs 100` shows how a war rule or AI change affects each plan.
- `WARS=1000 node --test server/test/simulate.test.ts` runs the 1,000-war gate. It takes a few minutes.

## Working rules

- One task, one branch, one agent. A different agent reviews it before it merges. Never push to `main`.
- Only one agent at a time may use the Unreal editor or change its binary files. Lock those files with Git LFS first.
- Put tuning numbers in `data/`, never in code.
- The war server owns the war. A battle host owns only the units lent to that battle.
- Never send a player information their side doesn't have. The browser gets `viewFor` and nothing else: don't import `data/` files into `warmap/`. Players and AI commanders get `viewFor`, never the `War` itself.
- The same seed and orders must always give the same map-level result. Use `createRandom`, never `Math.random` or the system clock, in game rules.
- Soldiers are never created or lost from the count: fit + wounded + killed always equals the starting strength.
- Add a test for every rule and every bug fix.
- Record major decisions in `docs/decisions/`: the choice, the reason and the rejected options.
- Log the source and license of every asset. Never copy another game's assets, maps, sounds, names or interface.
- Never commit passwords, keys or tokens.
- Keep Unreal's agent connection on the local computer only. It has no login protection.

## A task is done when

Tests pass, new settings are documented, failures are explained in logs, and you have run the feature. Compiling is not enough. In your summary, say what you tested and what you couldn't.
