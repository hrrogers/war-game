# Carentan balance report

> **These numbers are for the nine-area map.** Carentan is moving to a hexagon map with drawn paths and will be rebalanced there. Don't carry these win rates or settings over without testing them again.
>
> **Harley has answered the questions this report raised.** The seven proposed changes will not be applied and stay here as a reference. See [Decisions](#decisions).

**Date:** December 31, 2026 · **Based on:** `war-server` at `47b4f8e` · **Status:** investigation only; no rules, data or code were changed

## Summary

- **Your numbers reproduce.** Forcing the causeway almost never wins. Attacking from both directions or taking Hill 30 first almost always wins.
- **The main cause is the size of the first assault on Carentan.** One battalion almost never takes the town, and two attacking together usually do. The causeway and river plans send one at a time until American armor arrives late in the war.
- **After that, the war is over.** In the plans that win now, the German counterattack never retakes the town.
- **Seven data changes put every plan between 33% and 68%** against both German plans, over 1,000 new wars each. No code changes are needed.
- **I don't recommend merging them yet.** They make most wars depend on one German counterattack in the last ten hours. If the war ran 12 hours longer, seven of the eight matchups would fall to 12% or less.
- **The 25–75% target is useful but not enough.** See [Is the target right?](#is-the-target-right)

## 1. Your numbers, reproduced

These are American win rates from `npm run war`, with 1,000 wars per matchup on seeds 1–1000. The margin of error is about ±3 points.

| American plan | You reported | German counterattack plan (default) | German defend plan |
| --- | --- | --- | --- |
| Hill 30 first | about 100% | 99.8% | 94.6% |
| Both directions | about 95% | 95.3% | 100.0% |
| River | about 40%, or 0% against defend | 40.4% | 0.0% |
| Causeway | about 0.4% | 0.4% | 0.0% |

## 2. What causes each problem

I changed one setting at a time in temporary copies of the data, with 150–200 wars per matchup (up to ±8 points). In this section, **counter** and **defend** are the two German plans.

### The shared cause: one battalion can't take the town, but two can

These are American attacks on Carentan before hour 70, over 1,000 wars per plan against counter:

| Attack | Attacks | Succeeded |
| --- | --- | --- |
| 1 battalion against 1 | 10,962 | 4% |
| 1 battalion against 2 | 5,289 | 0% |
| 2 battalions from 2 directions against 1 | 363 | 87% |
| 2 battalions from 2 directions against 2 | 884 | 80% |

Each road into town from the causeway or the river has `attackLimit: 1`. A second direction doubles the attackers and also lowers the defenders' cover from 0.84 to 0.76. The results jump from about 0% to about 100%, with little in between.

### Causeway, about 0%: mostly the numbers

- **It has to win twice, and the first win strengthens the town.** The battalion beaten at Ingouf Farm falls back into Carentan, so the next attacks face two battalions.
- **Time then runs out.** The German reserve arrives at hour 60–80.

| One change | Counter | Defend |
| --- | --- | --- |
| None | 1% | 0% |
| German reserve arrives 24 hours later | 96% | 85% |
| Ingouf battalion starts at Hill 30 or the river instead | 99% | not changed |
| Weaker cover in Carentan (0.76) | 9% | 1% |
| Weaker cover at Ingouf Farm (0.6) | 1% | 0% |

### River, 40% or 0%: the German plan, plus two AI problems

**The gap between 40% and 0% comes from where one German battalion stands.** Under counter, the 3rd Battalion of the 6th Parachute Regiment stays at Ingouf Farm even while the town is under attack. Under defend, it is in Carentan.

| One change | Counter | Defend |
| --- | --- | --- |
| None | 47% | 0% |
| Counter also puts that battalion in town | 0% | 0% |
| Defend also leaves it at Ingouf Farm | 47% | 47% |

The 40% itself is unstable because of two problems in the code:

1. **Idle battalions take all the artillery.** Each battalion told to hold ground reserves two missions a day, even with no enemy nearby (`commander.ts:27`). In the river and causeway plans, five idle battalions use up all ten. In 100 sampled wars each, 0% of their attacks (rounded) had artillery, against about half or more in the other two plans.
2. **Battalions without ammunition are sent to attack.** The rules pick attackers by assigned artillery, then by strength, and never check ammunition (`war.ts:438`). A four-hour fight empties a battalion, and it has recovered only about a quarter by the next attack. Against counter, about a third of river attacks were made this way. None succeeded, and they caused 4 German losses on average, against 48 for the others. In nearly all of those cases, a fully supplied battalion was waiting beside them.

Fixing both, along with a related gap where later waves get no artillery, takes the river plan to 100% against counter. It stays at 0% against defend. **Fixing the AI is right, but it doesn't balance the game.**

These problems also explain some backwards results. For example, once artillery is assigned properly, raising it from 10 to 12 missions a day cut river wins from 99% to 12%. The tired battalion kept getting the guns, so it kept being chosen. Checking ammunition removes that effect.

### Both directions, about 95–100%: the rules and the numbers

- **Attacking together matters most.** Limiting each side to one battalion in the town fight cuts wins to 24% and 3%.
- **The flank bonus matters less.** Removing it gives 87% and 63%. Removing it and limiting the fight to two battalions gives 60% and 6%.
- **The counterattack is harmless.** The town usually falls on June 11, before the reserve arrives. The Germans then attack about three times per war and never retake it.

### Hill 30 first, about 95–100%: the same rules and numbers

- **It has every advantage of attacking from both directions**, and Hill 30 is undefended. Taking it opens a third way into town.
- **Against defend, it relies on the flank bonus and air strikes.** Removing the flank bonus cuts wins from 93% to 2%, and removing air strikes cuts them to 4%. Against counter, neither change matters much (99% and 97%).
- **The Germans also waste their reserve on the hill, but that isn't the main cause today.** Under counter, the reserve must take Hill 30 before the town. It attacked the hill in every war, but attacked the town in only about 10%. Sending it straight to the town still leaves the plan at 97%. It only matters once counterattacks can succeed: with the other proposed changes in place, the hill route gives 96% and the direct route 42%.
- **The hill's road into town isn't the cause.** Halving how many battalions can attack along it changed nothing measurable.

## 3. Proposed changes (reference only, not to be applied)

These are seven settings in three data files. No code changes.

| File | Setting | Now | Proposed | Why |
| --- | --- | --- | --- | --- |
| `carentan.json` | Carentan `frontage` | 3 | 2 | Shrinks the advantage of large attacks, and lets a counterattack succeed |
| `carentan.json` | Carentan `defenderCover` | 0.84 | 0.78 | Gives a single battalion a chance |
| `carentan.json` | `earliestHour` for the four German reserve battalions | 60, 64, 68, 68 | 81, 85, 89, 89 | Gives slower plans time to take the town |
| `war-rules.json` | `newPositionCoverLoss` | 0.4 | 0.8 | Makes a newly captured town hard to hold |
| `war-rules.json` | `digInHours` | 72 | 96 | Reduces the reward for capturing it early |
| `war-rules.json` | `ai.maxCasualtyShareAttack` | 0.35 | 0.5 | Makes both sides press attacks longer |
| `plans.json` | Route of the reserve in `counterattack` | `["hill-30", "carentan"]` | `["carentan"]` | Stops the reserve wasting itself on the hill |

**Every change is needed.** Undoing any one of them puts at least one matchup well outside 25–75% (150 wars per matchup). This is the smallest set I found, but I can't prove that no smaller one exists.

### Results

These come from `npm run war` with 1,000 wars per matchup on seeds 2000001–2001000, which I never used for tuning. The margin of error is about ±3 points.

| American plan | German plan | Wins before | Wins after | American losses | German losses | Ever took Carentan |
| --- | --- | --- | --- | --- | --- | --- |
| Causeway | Counter | 0.0% | **32.7%** | 958 → 1,022 | 915 → 1,161 | 0% → 85% |
| Causeway | Defend | 0.0% | **42.1%** | 1,008 → 912 | 880 → 1,188 | 0% → 96% |
| River | Counter | 43.5% | **47.8%** | 962 → 713 | 951 → 827 | 50% → 100% |
| River | Defend | 0.0% | **38.3%** | 1,117 → 1,053 | 917 → 1,232 | 0% → 92% |
| Both | Counter | 96.2% | **33.1%** | 874 → 1,052 | 1,648 → 1,176 | 96% → 100% |
| Both | Defend | 100.0% | **37.3%** | 781 → 1,021 | 1,588 → 1,168 | 100% → 100% |
| Hill 30 first | Counter | 99.5% | **35.2%** | 1,391 → 1,058 | 1,680 → 1,204 | 100% → 99% |
| Hill 30 first | Defend | 94.0% | **68.4%** | 880 → 820 | 1,684 → 1,194 | 94% → 100% |

Losses are killed and wounded per war. An earlier version, with a slightly different German route, also passed on a separate set of 1,000 unused seeds (32.5–67.7%).

## 4. What got worse

- **One late battle decides most wars.** The Germans now attack the town about once per war instead of up to three times, typically around hour 95–98 of 104. They win 55–67% of those attacks, or 32% in Hill 30 first against defend.
- **The balance depends on the end time.** Win rates with 200 wars per matchup (1,000 for the 104-hour row):

| War length | Causeway, river, both, hill against counter | Same plans against defend |
| --- | --- | --- |
| 92 hours | 78, 91, 88, 88% | 88, 81, 89, 92% |
| **104 hours (now)** | **33, 48, 33, 35%** | **42, 38, 37, 68%** |
| 107 hours | 29, 32, 23, 27% | 13, 27, 25, 56% |
| 116 hours | 3, 12, 3, 4% | 2, 4, 6, 35% |

- **The counterattack on Hill 30 disappears.** It happened in every war of Hill 30 first against counter, and now never does. The spec makes the hill the first battlefield partly because the counterattack can pass through it. The versions I tried that brought this fight back put the plan at about 10% or 99%.
- **Attacking from both directions is no longer better.** It now does about as well as the causeway, so the extra battalions earn little.
- **One existing test fails.** "Attacking from both directions beats forcing the causeway" (`simulate.test.ts:84`) expects a lead of more than 10 wins in 30, and now gets 18 against 17. The other 33 pass, and 1,000 AI wars finish with every rule intact.
- **The Germans are now slightly favored.** The Americans win about 42% on average.
- **Fixing the AI afterwards breaks one matchup.** River against counter rises to 81–87%. Leaving Carentan's cover at 0.84 corrects that. With the AI fixes and the other six changes, all eight matchups land between 37% and 73% (1,000 wars each on the same unused seeds).

## Is the target right?

**It works as a safety check, but not as the only goal.** This proposal meets it while leaving the war dependent on one battle. I suggested three more checks, and Harley agreed to add them:

1. **Plans should differ.** The spec says plans must matter. While fixed plans are in use, each plan should be clearly better against one German plan than the other, rather than all sitting near 35%. After Stage 1 step 4 replaces them, the same check applies to the kind of attack the American commander chose: each kind should do clearly better against some German defenses than others. See [Target for the hexagon map](#target-for-the-hexagon-map).
2. **Results should survive small changes.** I first suggested testing the war 6 hours longer or shorter. Harley's answer sets a harder test: results must also hold up when the war runs 12 hours longer. In that longer war, no matchup may leave 15–85%. Harley approved this as a starting limit, to be tightened after the hexagon map is rebalanced.
3. **The counterattack should be a contest.** For example, the Germans should usually attack more than once, and win some but not most of those attacks.

The full target is under [Decisions](#decisions). This proposal fails the 12-hour test: seven of its eight matchups fall to 12% or less.

These win rates also only describe AI against AI. They don't show how a person would do.

## Measured and guessed

**Measured**

- All win rates, losses, attack counts and one-setting tests above.
- That moving one German battalion explains the river plan's gap between German plans.
- That idle battalions take the artillery, and that battalions low on ammunition attack while supplied ones wait.
- That the proposal depends on when the war ends.

**Guesses**

- That the best long-term fix is an earlier, repeated counterattack that each side can win. I didn't find or test one.
- That a German commander who moves the Ingouf battalion to a threatened town would make the two German plans more consistent. This needs new AI code.
- That players will find one deciding counterattack unsatisfying.
- That the proposed arrival times are believable. They put the main counterattack late on June 13 or just after midnight. The spec says it began on June 13 and was driven off that afternoon.

**Not tested:** human players, other American or German plans, and battles played in Unreal.

## How to repeat this

- **Before:** `npm run war -- --plan all --german-plan defend --runs 1000 --seed 2000001`, then again with `--german-plan counterattack`.
- **After:** make the seven changes in a temporary copy of the project and run the same commands.
- **One-setting tests:** these ran in temporary copies using a faster version of the server. It gave identical results to the real one in 2,400 wars. The test scripts and trial AI fixes aren't committed.

## Decisions

Harley's answers to the six questions this report raised:

| Question | Answer |
| --- | --- |
| 1. Fix the AI before changing the numbers? | **Yes.** Fix the two AI problems first. The Stage 1 chat will do it. |
| 2. Use the seven changes? | **No.** Don't apply them. They stay in this report as a reference. |
| 3. Add the three extra checks to the target? | **Yes.** |
| 4. Should attacking from two directions be the better plan? | **Yes.** A coordinated attack from two directions should be the better choice and win roughly 55–65% of wars, but never be a sure win. |
| 5. Must the Germans be able to counterattack Hill 30? | **Yes**, but it shouldn't happen every time. |
| 6. Should the war still end at 06:00 on June 14? | **Yes, for now.** Results must also hold up if the war runs 12 hours longer, because the Europe campaign won't stop there. The starting limit for that test is 15–85%. |

### Target for the hexagon map

**Until Stage 1 step 4: a temporary benchmark.** The win rates for each fixed plan apply only until step 4 in [the expansion plan](expansion.md) replaces fixed plans with commanders who find their own paths.

- Each plan wins 25–75% against each German plan at the normal war length.
- With the war running 12 hours longer, each plan wins 15–85% against each German plan. This is a starting limit that can be tightened after the rebalance.
- A coordinated attack from two directions is the better choice, at roughly 55–65%.

**After step 4: the same ranges, by kind of attack.** Nobody writes routes in advance. Group each war by what the American commander did: attacked across the causeway, across the river, from two directions, or took Hill 30 first.

- Each kind of attack wins 25–75% at the normal war length.
- With the war running 12 hours longer, each kind wins 15–85%, with the same starting limit.
- A coordinated attack from two directions is still the better choice, at roughly 55–65%.

**The step 4 gate still applies as well.** Commanders must beat today's fixed plans in at least 65% of 200 wars, and no single path may win every time.

**Before and after step 4:**

- The three checks in [Is the target right?](#is-the-target-right) pass.
- The Germans counterattack Hill 30 in some wars, but not all.

### What this means for the rebalance

- **The seven changes miss this target.** Attacking from both directions wins only 33–37%, results collapse when the war runs 12 hours longer, and the Hill 30 counterattack never happens.
- **The current numbers miss it too.** Attacking from both directions wins 96–100%. Under the counterattack plan, the Germans attack Hill 30 in every war where the Americans take it first.
- **The test "attacking from both directions beats forcing the causeway" still describes the intended result.** It may need new numbers on the hexagon map.
