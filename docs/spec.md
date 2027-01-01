# WW2 command game: proof of concept spec

Dec 30, 2026 · Harley Rogers

> **The scope has grown.** [expansion.md](expansion.md) adds drawn paths, a map of all Europe and independent commanders. Where the two differ on scope, routes, commanders or build order, follow the expansion plan.

The proof of concept is one battle, Carentan in June 1944, playable from the war map down to first person, where each level visibly changes the others.

## What it must prove

The proof of concept succeeds if all four statements are true in a playtest.

1. **Plans matter.** Two different plans for Carentan create two clearly different firefights.
2. **Fights matter.** Winning or losing a squad fight changes the war map within seconds.
3. **Shooting feels good.** Players want another round even in a gray-box level.
4. **It works with friends.** Four people can share command, or split into opposing sides.

| In the proof of concept | Later |
| --- | --- |
| Carentan, June 1944, both sides playable | Rest of Europe from January 1943, then the Pacific |
| Supreme commander, field general and squad leader roles | Politics, trade, production and home population |
| Infantry, plus tanks, artillery and aircraft as called support | Player-driven vehicles, ships and beach landings |
| Reports, one codebreaking decision, one spy action | Full spy networks and playable spy missions |
| Friends vs. AI and friends vs. friends, up to 4 players | Changing sides (flag exists, off) |

**Quality bar for this version:** controls, shooting and the link between levels must feel good. Simple shapes and free art are fine. Coming as close as possible to Call of Duty’s look is the goal for the finished game.

The German side is played as a military command. The game never rewards or hides the regime’s crimes.

## Technology choice

**Build the battle in Unreal Engine 5 and the war map in the browser.** Commanders join with a link, while squad leaders install the game. A browser shooter would be easier to share, but it can’t get as close to Call of Duty in graphics, animation and feel.

| Part | Choice | Why |
| --- | --- | --- |
| Battle | Unreal Engine 5, C++ first | Highest visual ceiling and built-in multiplayer |
| Starting point | [Lyra](https://dev.epicgames.com/documentation/unreal-engine/lyra-sample-game-in-unreal-engine?lang=en-US), Epic’s sample shooter | Supplies weapons, abilities and team modes to adapt |
| War server | TypeScript on Node.js | Plain text, quick to test, runs on a Mac or in the cloud |
| War map | TypeScript, React and MapLibre | Runs in any modern browser |
| Saved wars | SQLite | One file, no database to run |

**Coding agents can work in Unreal.** Epic’s [Unreal MCP plugin](https://dev.epicgames.com/documentation/unreal-engine/unreal-mcp-in-unreal-editor?lang=en-US) lets Claude Code and Codex edit levels and Blueprints and run tests. It is experimental, and its page doesn’t confirm Mac support, so milestone 0 tests it.

**The development Mac can handle the proof of concept, with limits.** It is a 13-inch MacBook Air with an M5 chip, 10-core GPU, 24 GB of memory and 512 GB of storage. [Epic’s Mac requirements](https://dev.epicgames.com/documentation/unreal-engine/macos-development-requirements-for-unreal-engine?lang=en-US) set a 16 GB minimum and recommend 32 GB.

- It has no fan, and [tests show it can slow down in long gaming sessions](https://www.notebookcheck.net/Apple-MacBook-Air-13-M5-gasps-for-air-as-MacBook-Pro-14-M5-shows-40-higher-gaming-performance-in-Cyberpunk-2077.1264788.0.html). Measure performance after 20 minutes of play, not at the start.
- Start with Nanite, Lumen and ray tracing off, and use upscaling. Turn on heavier graphics only on computers that can run them.
- Run one Unreal editor at a time, and close it for performance tests.
- Keep about 200 GB free, or put the project on a fast external drive.

**Friends use both Mac and Windows.** Unreal [can’t build a Windows game on a Mac](https://forums.unrealengine.com/t/build-for-windows-when-working-on-mac/1921186), so a friend’s Windows PC or a rented one must make those builds. Everyone must run the same version to play together.

**Pin one engine version and one Xcode version in milestone 0.** Upgrade only between milestones.

## Architecture

```mermaid
flowchart TB
  M["War map (browser)<br/>Supreme commander, field general"]
  B["Battle game (Unreal)<br/>Squad leaders, first person"]
  S["War server<br/>Units, supply, orders, clock, secrets, AI commanders"]
  D["Saved war<br/>A log of every event"]
  M -- orders --> S
  S -- own side only --> M
  B -- progress, result --> S
  S -- start, new orders --> B
  S --> D
```

Three rules keep the system sound:

- **One owner for every fact.** The war server owns the war. The battle host temporarily owns only the units fighting in its battle.
- **Secrets stay on the server.** Each map receives only what its side knows. Hiding enemy units in the interface isn’t enough.
- **The war runs without graphics.** The same server can play thousands of AI battles for testing.

For the proof of concept, one player’s computer hosts each battle. A separate battle server comes later because Unreal [requires a source build of the engine](https://dev.epicgames.com/documentation/unreal-engine/setting-up-dedicated-servers-in-unreal-engine?lang=en-US) for it. Until then, a host could technically peek at hidden units, which is acceptable among friends.

## Chain of command

Each level hands down a goal, troops and support, and the level below decides how to use them.

| Role | Decides | Hands down |
| --- | --- | --- |
| Supreme or country commander | Fronts, main objectives, priorities, intelligence | Divisions grouped by front, plus air, supply and reserves |
| Field general | Campaigns, objectives, routes, timing | Battalions per objective, plus tanks, artillery and air strikes |
| AI battalion and company officers | How each squad helps reach the objective | Squad orders |
| Squad leader | Movement, fire and use of assigned support | Commands to about 12 soldiers |

**Rules**

- A person or AI can hold any command role. One setup gives a single player supreme command, and another gives each friend a country or army.
- Every order carries a goal, area, assigned units, support, deadline and an instruction for what to do if it fails.
- Support is spent when used. Two assigned air strikes means two air strikes.
- Squad leaders can request help or permission to withdraw. The general approves, refuses or passes the request up.
- A squad leader can switch to any friendly squad in an active battle. AI takes over the squad left behind and follows its last orders.
- A general can change orders during a battle. New orders take time to reach the squads.

* A country commander can refuse a supreme commander’s order. Refusing costs trust, and the supreme commander can bargain, reassign support or go ahead without them.

## The handoff between map and battle

This is the most important system in the game. Build and test it with plain boxes before adding art.

1. **Prepare.** The war server picks the units, support, weather, time, positions and known enemy locations.
2. **Start.** It lends those units to the battle host. No other system can move or fight with them.
3. **Fight.** The host sends a checkpoint every 10 seconds with casualties, ammunition, morale and ground held.
4. **Update.** Reinforcements, new orders and lost supply reach the battle while it runs.
5. **Finish.** The host sends one final result, and the server returns the units to the war.

| Message | Direction | Must contain |
| --- | --- | --- |
| BattleStart | Server to battle | Battle ID, random seed, map, units, support, orders, conditions |
| WarEvent | Server to battle | Event number, new orders, reinforcements or supply changes |
| BattleCheckpoint | Battle to server | Checkpoint number, unit state, ground held, support used |
| BattleResult | Battle to server | Outcome, survivors, casualties, ammunition left, notable events |

**Failure rules**

- Every message has a version and a unique ID. Receiving the same message twice changes nothing.
- If the battle host disappears for 30 seconds, the server resumes from the last checkpoint and lets AI finish the fight.
- Casualties are permanent. Reloading or reconnecting never restores them.

**Time**

- With nobody in a battle, one real minute covers about two hours of war.
- With anyone in a battle, one real minute covers about ten minutes of war. A 20-minute firefight therefore covers a little over three hours.
- Soldiers still move and shoot at normal speed. The firefight represents the decisive part of a longer engagement.
- The war pauses when nobody is online. In friend vs. friend games, it also pauses when either side is absent, unless the AI stand-in flag is on.

## Carentan scenario

The war starts on the night of June 9, 1944. The Americans must take Carentan to join their two beachheads, then hold it against a German counterattack.

**What happened**

- A narrow causeway with four bridges crossed the marsh northwest of town. Attackers were [exposed to fire from the front and both sides](https://ibiblio.org/hyperwar/USA/USA-A-Utah/USA-A-Utah-5.html).
- A second force crossed the lower Douve River to approach from the northeast.
- The town fell on June 12, but most defenders escaped south.
- German forces struck back on June 13 and came within about 500 yards of town. American tanks helped drive them off that afternoon.

Codebreaking mattered here: a decoded message [warned General Bradley on June 12](https://warfarehistorynetwork.com/article/paratrooper-brawl-at-carentan/) that the counterattack was coming. The game’s codebreaking decision is based on that warning.

**Starting forces**

| Side | At the start | May arrive later |
| --- | --- | --- |
| American | 502nd, 506th and 501st Parachute Infantry; 327th Glider Infantry | Combat Command A, 2nd Armored Division |
| German | Two battalions of the [6th Parachute Regiment](https://en.wikipedia.org/wiki/Battle_of_Carentan) | Parts of the 17th SS Panzergrenadier Division |

**Choices for the general**

- Force the causeway, cross the river to the northeast, or do both.
- Attack the town directly, or take Hill 30 first to cut the escape route.
- Spend air strikes on the defenders, or on the roads carrying German reinforcements.
- Commit the reserve to finish the attack, or save it for the counterattack.

Arrival times depend on roads, supply, air attack and orders. Nothing after June 9 is scripted.

**First-person battlefields**

1. **Hill 30 and its hedgerows**, about 600 × 600 m. Build this first, since both the attack and the counterattack can pass through it. The detailed plan is in [hill-30-battlefield.md](hill-30-battlefield.md).
2. **The causeway**, about 900 × 300 m. Build this second.
3. **The town** is fought from the map in the proof of concept.

Use real elevation data for the land and wartime maps or aerial photos for the fields. Then adjust cover and sightlines by hand so it plays well.

## Combat feel

Aim for Call of Duty’s responsiveness with more dangerous, squad-based combat. All numbers here are starting points for testing.

**Feel targets**

- 60 frames per second on the MacBook Air after 20 minutes of play, using low settings and upscaling, with no frame over 33 ms in normal play.
- Aiming down sights takes 200–300 ms, depending on the weapon.
- Every shot has recoil, sound, impact and a clear target reaction.
- Sprint, crouch, prone, lean, vault and mantle blend smoothly.
- Your own movement and firing respond at once online. The host confirms every hit.

**Damage**

Damage = weapon damage × hit location × range loss, reduced by cover or a helmet where it applies.

| Weapon | Base damage | Upper chest hits to stop a 100-health soldier |
| --- | --- | --- |
| Kar98k rifle | 75 | 1 |
| M1 Garand | 60 | 2 |
| MG 42 | 55 | 2 |
| Thompson | 35 | 2 |
| MP 40 | 30 | 3 |

Location multipliers are 4.0 for the head, 1.5 for the upper chest, 1.2 for the abdomen and 0.7 for arms and legs. The table assumes close range and no cover.

| Difficulty | Player health | Hit markers | Bleeding |
| --- | --- | --- | --- |
| Recruit | 200 | On | Slow |
| Regular | 150 | On | Normal |
| Veteran | 100 | Off | Normal |
| Realistic | 100 | Off | Fast |

AI soldiers always have 100 health. In friend vs. friend games, all players use the same setting.

**Suppression, wounds and death**

- Near misses narrow vision, add sway and make AI soldiers seek cover.
- Leg wounds slow movement, and arm wounds worsen aim.
- Downed soldiers can be saved by a medic for a limited time.
- When you die, you take over another soldier in the squad. If the squad is gone, you choose another nearby squad.
- Soldiers have names, experience and a service record. Their deaths are permanent.

## AI

Every AI follows the same information rules as a player. It acts on what its side has seen, heard or been told.

| AI | Thinks about | Method |
| --- | --- | --- |
| General | Objectives, reserves, supply, likely enemy plans | Scores several plans, tests them in quick simulations, picks one |
| Officers | Routes, timing, supporting fire, when to stop | Planner that turns a goal into squad tasks |
| Squad | Suppress, flank, assault, withdraw | Behavior tree with shared squad knowledge |
| Soldier | Cover, aim, movement, fear, wounds | Unreal’s StateTree, senses and environment queries |

Do not use a language model to make live combat decisions. It is too slow and hard to test. It could later write reports or letters from facts the game supplies.

**Difficulty changes skill, not physics**

| Setting | Easy | Hard |
| --- | --- | --- |
| Plans the general compares | 2 | 12 |
| Reaction to new information | Slow | Fast |
| Use of reserves and deception | Rare | Frequent |
| Learns your habits | No | Yes |
| Soldier reaction and accuracy | Lower | Higher, within human limits |

**Three levels of detail**

- **Full:** up to 24 individual AI soldiers near players. Raise this toward 48 only if performance allows.
- **Reduced:** farther squads move and fight as groups.
- **Map only:** battles without players use the war server’s combat rules.

The levels must agree. The same fight, run many times at each level, should produce average casualties within 15% of each other.

## Intelligence and spies

The map shows reports, not the truth. Every enemy marker has a source, an age and a confidence level.

**In the proof of concept**

- **Scouts, aircraft and squads** create reports that can be late, incomplete or wrong.
- **Codebreaking** may reveal the German counterattack before it arrives. Acting too perfectly raises German suspicion, which can lead them to change codes.
- **One spy action** lets a commander try to read another commander’s current plan. This works on enemies and allies, including friends.
- **Getting caught** alerts the target and lowers trust. Trust affects how quickly allies approve requests and share supplies.
- **One deception action** places a false force or plan in enemy reports.

The server records both the truth and what each side believed. After the war, a replay shows them side by side.

Changing sides is built into the data model but turned off by default.

## Settings and flags

All tuning lives in versioned settings files, never in code. Each war saves the settings it started with, so later changes can’t break it.

| Setting | Default | Purpose |
| --- | --- | --- |
| `clock.mapHoursPerMinute` | 2 | War speed with nobody fighting |
| `clock.battleMinutesPerMinute` | 10 | War speed during a battle |
| `clock.pauseWhenEmpty` | true | Pause when nobody is online |
| `session.aiStandIn` | false | Let AI replace an absent side |
| `campaign.preset` | `carentan` | Also `weekend` and `long_war` later |
| `ai.difficulty` | `regular` | General and squad skill |
| `combat.playerHealth` | By difficulty | Override for testing |
| `combat.casualtyScale` | 1.0 | Overall lethality on the map |
| `battle.maxFullAI` | 24 | Performance limit |
| `intel.spyStrength` | 1.0 | Chance and value of spy actions |
| `intel.spyOnFriends` | true | Allow spying within an alliance |
| `politics.allowDefection` | false | Allow changing sides |

Test commands should skip time, start any battle, reveal the full map, force a counterattack and swap sides. Remove them from versions shared for versus play.

## Engineering standards

Coding agents follow these rules on every task.

**Repository**

```text
/server      war server and combat rules
/warmap      browser map
/battle      Unreal project
/contracts   message definitions shared by all three
/data        units, weapons, scenarios, settings
/docs        this spec and decision records
AGENTS.md    working rules for every agent
```

**Working rules**

- `AGENTS.md` is the single source of agent rules. `CLAUDE.md` points to it.
- One task, one branch, one agent. A different agent reviews the work before it merges.
- Only one agent at a time may use the Unreal editor or change its binary files. Store those files with Git LFS and lock them while editing.
- Write game logic in C++. Use Blueprints for assets, tuning and simple connections.
- Define messages once in `/contracts`, then generate the TypeScript and C++ types.
- Record major decisions in a short file: the choice, reason and rejected options.
- Keep Unreal’s agent connection on the local computer only. It has [no login protection](https://dev.epicgames.com/documentation/unreal-engine/unreal-mcp-in-unreal-editor?lang=en-US).
- Log the source and license of every asset. Check that its license permits the way AI tools will use it.
- Never copy Call of Duty’s assets, maps, sounds, names or interface.

**Tests**

- **Rules:** unit tests for damage, supply, morale, orders and spying.
- **Repeatability:** the same war server seed and orders produce the same map-level war.
- **Secrecy:** automated checks confirm that neither side receives hidden enemy data.
- **Handoff:** duplicate messages, lost connections and host crashes never create or restore soldiers.
- **Balance:** nightly AI wars report win rates, casualties and battle length.
- **Performance:** a fixed 24-soldier battle runs for 20 minutes on the MacBook Air before each milestone closes.

**A task is done when** its tests pass, performance stays within budget, logs explain failures, settings are documented, and the feature has been run in the game. Compiling is not enough.

## Milestones

Do not start work that depends on a milestone until its gate passes. Milestones 1 and 2 can run in parallel.

| # | Build | Gate |
| --- | --- | --- |
| 0 | Repository, automated builds, message definitions, Unreal connected to the coding agents | An agent changes a level, runs a test and packages a Mac build; a Windows PC makes a matching build, and the two connect |
| 1 | One gray-box hedgerow field, three weapons, two squads, two players | 60 fps on the MacBook Air after 20 minutes, and 3 of 4 testers want another round |
| 2 | War server with Carentan units, orders, supply, combat and clock | 1,000 AI wars finish without errors; the same seed gives the same result |
| 3 | Browser map with supreme commander and field general roles | A new player can plan the attack in 10 minutes without help |
| 4 | Full map-to-battle handoff | Two plans create different fights; a host crash loses at most 10 seconds |
| 5 | Squad commands, squad switching, called support, medics, causeway | A player leads two squads in one battle and understands why it was won or lost |
| 6 | AI general, counterattack, reports, codebreaking, spying | Hard AI beats easy AI in at least 65% of 200 wars; secrecy tests pass |
| 7 | Co-op and versus for four players, including rejoining | Four friends finish Carentan in both modes |
| 8 | First visual pass on Hill 30 using free or low-cost art, animation and sound | Performance still passes, and testers prefer it to the gray-box version |

**First tasks for the coding loop**

- [ ] Record the Mac’s free storage, and choose the Windows PC for builds
- [ ] Choose and pin the Unreal and Xcode versions
- [ ] Create the repository layout, `AGENTS.md` and automated checks
- [ ] Connect one agent to Unreal and complete the milestone 0 gate
- [ ] Define the four handoff messages and their tests
- [ ] Build one rifle, one target and one hedgerow; tune until firing feels good
- [ ] Simulate one battalion attacking another on the war server

## Risks

| Risk | Early sign | Response |
| --- | --- | --- |
| Graphics fall short of Call of Duty | Good code, but weak animation and art | Polish one small battlefield; use licensed assets; budget for an animator if needed |
| The Mac can’t run it smoothly | Milestone 1 misses 60 fps | Turn off Nanite, lower AI count, or test on a Windows PC |
| Agents damage Unreal files | Broken levels or merge conflicts | One editor user at a time; frequent small commits |
| The levels feel disconnected | Players can’t name how their plan changed the fight | Fix the handoff before adding features |
| Scope grows too fast | New ideas enter before gates pass | Add them to the later list |

Matching a full Call of Duty game isn’t realistic for a small project. One polished battlefield with excellent shooting is the right target.

## Budget

Plan for $0 through milestone 4, then cap spending at $300. These are planning limits, not price quotes, and exclude AI subscriptions.

| Stage | Limit | Spend it on |
| --- | --- | --- |
| Milestones 0–4 | $0 | Free samples and simple shapes |
| Milestones 5–7 | $100 | Soldier animations and weapon sounds |
| Milestone 8 | $200 | Uniforms, weapons and Normandy scenery |
| Optional | Separate | External drive, or a rented Windows PC |

Buy nothing until the shooting is fun and the map-to-battle link works. Animation comes first because it affects how the game feels.

## Open questions

- Which friend’s Windows PC can make the Windows builds, and what graphics card does it have?
- How much free storage does the MacBook Air have now?

## Sources

- [Epic: Unreal MCP](https://dev.epicgames.com/documentation/unreal-engine/unreal-mcp-in-unreal-editor?lang=en-US)
- [Epic: Mac requirements](https://dev.epicgames.com/documentation/unreal-engine/macos-development-requirements-for-unreal-engine?lang=en-US)
- [Epic: Lyra sample game](https://dev.epicgames.com/documentation/unreal-engine/lyra-sample-game-in-unreal-engine?lang=en-US)
- [Epic: Dedicated servers](https://dev.epicgames.com/documentation/unreal-engine/setting-up-dedicated-servers-in-unreal-engine?lang=en-US)
- [U.S. Army history: Utah Beach to Cherbourg, Carentan chapter](https://ibiblio.org/hyperwar/USA/USA-A-Utah/USA-A-Utah-5.html)
- [Wikipedia: Battle of Carentan](https://en.wikipedia.org/wiki/Battle_of_Carentan)

* [Warfare History Network: Paratrooper Brawl at Carentan](https://warfarehistorynetwork.com/article/paratrooper-brawl-at-carentan/)
