# Expansion plan: drawn paths, all of Europe and independent commanders

Dec 30, 2026 · Harley Rogers

This plan extends [spec.md](spec.md). Where the two differ on scope, routes, commanders or build order, this plan wins. Everything else in the spec still applies.

Phase two gives players a map to draw on. They choose any path the ground allows, from a single battlefield to a campaign across Europe, and commanders find their own way within limits the player sets. A Europe campaign opens with the Allied leaders bargaining over where to strike.

## A map you draw on

The map is a grid of hexagons, and the ground decides which paths are possible. Nobody writes routes in advance.

For example, a straight path may take 5 steps through one narrow crossing the enemy will expect. A path around may take 11 steps but arrive from the side.

**How drawing works**

1. Pick a unit and drag a path across the map.
2. The path snaps to ground the unit can cross. Marsh, cliffs and rivers without a crossing block it.
3. Before you confirm, the map shows travel time, known enemies nearby and whether supplies can follow.
4. You can add a stop, a start time or a second path to attack from two sides.

Two maps use the same rules at different scales:

| Map | One hexagon | Used for |
| --- | --- | --- |
| **Europe** | About 50 km | Moving armies, choosing fronts, protecting supply lines |
| **Battlefield** | About 500 m | Moving battalions around one town, bridge or hill |

The hexagon sizes are starting points for testing.

## Opening: the leaders’ conference

The Europe campaign opens with Roosevelt, Churchill and Stalin bargaining over where and when to strike Germany. The deal they reach sets up the war you then fight.

**Setting for now: Tehran, November 28 to December 1, 1943.** The three leaders met there and [confirmed the invasion of France for May 1944](https://history.state.gov/milestones/1937-1945/tehran-conf). Two other conferences were considered:

- **Yalta** was in [February 1945](https://history.state.gov/milestones/1937-1945/war-time-conferences), eight months after the Normandy landing, so there was no invasion left to choose.
- **Casablanca** was in [January 1943](https://history.state.gov/milestones/1937-1945/war-time-conferences). Stalin wasn’t there, and the next target was [Sicily](https://www.army.mil/cmh/books/wwii/WCP/ChapterXII.htm). It suits the later January 1943 start.

### Who is at the table

| Leader | Pushed for at the time | In the game |
| --- | --- | --- |
| **Roosevelt** | [The invasion of France](https://en.wikipedia.org/wiki/Tehran_Conference), and Soviet help against Japan | Playable |
| **Churchill** | [More in the Mediterranean](https://www.army.mil/cmh/books/wwii/WCP/ChapterXII.htm): Italy, Rhodes and Yugoslav guerrillas | Playable |
| **Stalin** | [A second front in northern France](https://history.state.gov/milestones/1937-1945/tehran-conf) | Playable, commanding the Eastern Front |

Friends can each take a leader. AI leaders fill the empty seats.

### What you bargain over

| On the table | How it changes the campaign |
| --- | --- |
| **Where to land** | Sets your starting ports, supply lines and the ground ahead |
| **When to land** | Later means more landing craft, but stronger defenses |
| **Landing craft** | Enough for one strong landing, or [split between two](https://history.state.gov/historicaldocuments/frus1943CairoTehran/d424) |
| **A Soviet offensive** | Holds German divisions in the east while you land |
| **Who commands** | Decides which country’s generals you control directly |
| **Supplies and priorities** | Decides whose armies get fuel and ammunition first |

**How a deal works**

1. Each leader has goals, limits and a level of trust in the others. You see their stated goals, but not their limits.
2. You build an offer from the items above. The others accept, refuse or make a counteroffer.
3. After three rounds, any leader can go ahead without agreement, but trust drops.
4. Promises carry into the war. Breaking one lowers trust, and an ally with low trust can hold back supplies or refuse a joint attack.

The bargaining uses choices and offers, not free typing, so it can be tested and works the same for AI leaders.

### Where you can strike

| Landing | The trade | When it is built |
| --- | --- | --- |
| **Normandy** | Weaker defenses, but a longer road to Germany | First version |
| **Pas-de-Calais** | The shortest route, against the strongest defenses | First version |
| **Southern France** | Large ports, but far from Berlin | First version, alone or as a second landing |
| **Northern Italy or the Balkans** | Churchill’s direction: hard mountains and long supply lines | With Italy, in Stage 3 |
| **Norway** | Threatens Germany from the north, but mountains and few roads slow everything | With northern Europe, in Stage 4 |

Carentan, La Fière and Cherbourg matter only if you land in Normandy. Other landings use generic battlefields until they get named ones.

## One map, four fronts

The campaign uses one map of all Europe, and the Eastern Front is active from the first day. Players choose a front to command, and AI commanders run the others.

| Front | Situation at the end of 1943 | What makes it different |
| --- | --- | --- |
| **West** | No Allied army in France yet | One landing decides where the front begins |
| **East** | The Soviets [retook Kiev in November](https://ibiblio.org/hyperwar/USA/USA-EF-Defeat/USA-EF-Defeat-9.html). A German army is cut off in Crimea, and Leningrad is [still under siege](https://en.wikipedia.org/wiki/Stalin%27s_ten_blows) | Huge distances, a long front with gaps, and encirclements |
| **Italy and the Balkans** | The Allies hold southern Italy. [Partisans fight in Yugoslavia](https://history.state.gov/historicaldocuments/frus1943CairoTehran/d424) | Mountains, partisans, and countries that may change sides |
| **North** | Germany holds Norway, and Finland fights beside it | Few roads, forests and Arctic winters |

**Fronts affect each other.** Germany has one pool of reserves, so an attack in Belorussia can empty the defenses in France. That gives the bargain at Tehran real weight.

### Commanding the Soviet side

Whoever takes Stalin’s chair commands the Eastern Front.

- **You fight at once.** The western Allies spend the first months preparing their landing.
- **You choose where to strike.** In 1944 the Soviets attacked [from Leningrad to Romania, one region after another](https://en.wikipedia.org/wiki/Stalin%27s_ten_blows).
- **You want the landing early,** because it draws German divisions away. The others want your offensive timed to their landing.
- **You are partner and rival.** Whoever reaches Berlin and the capitals of eastern Europe first gains the most.

The front also supplies a real case of disloyalty. In October 1943 the German commander in Crimea [refused an order to hold it](https://ibiblio.org/hyperwar/USA/USA-EF-Defeat/USA-EF-Defeat-9.html), then backed down under pressure.

**Seasons matter most here.** Spring and autumn mud slows movement off roads, and hard frost lets troops cross some rivers and marshes. The map changes its allowed paths with the weather.

The Eastern Front was also the site of mass murder of Jews and other civilians. The spec’s rule applies in full: the game never rewards or hides those crimes.

## Crossing Europe

Players can take Europe piece by piece or drive straight for Berlin, and both must be able to win. Allied leaders argued over this choice in 1944. Montgomery wanted one concentrated thrust, while Eisenhower [kept a broad front, partly because of supply](https://en.wikipedia.org/wiki/Broad_front_versus_narrow_front_controversy_in_World_War_II).

|  | Methodical | Straight |
| --- | --- | --- |
| **Gains** | Safe supply lines, more ports, enemies cut off | The war could end sooner, before the enemy recovers |
| **Costs** | Time, and a defender who digs in | Long, exposed supply lines that can be cut |
| **Loyalty risk** | Commanders grow impatient | Commanders run short and feel abandoned |

**First version:** the whole map, with the western and eastern fronts active from December 1943. The front in Italy holds still, and the Balkans and the north stay quiet until their stages. The map needs roughly 2,500 hexagons, an early estimate.

**Speed:** the 17 months to May 1945 would take about 105 hours at the current war clock. At one day per minute, they take about 9 hours, plus time spent in battles. That is several evenings, so saved games are required.

### Where the battles fit

Battles happen wherever armies meet, not in a fixed order. Famous places get their own detailed map. Everywhere else uses a generic battlefield that matches the ground, so every fight can be played on a map.

**Named battlefields** in the west and Italy, in build order:

| Battlefield | Why it matters on the Europe map |
| --- | --- |
| **Carentan** | Joins the two American beachheads |
| **La Fière causeway** | [A 500-yard crossing](https://ibiblio.org/hyperwar/USA/USA-A-Utah/USA-A-Utah-7.html) that opens the way west |
| **Cherbourg** | A major port. The Germans [wrecked it before it fell](https://ibiblio.org/hyperwar/USA/USA-A-Utah/USA-A-Utah-11.html), so speed matters |
| **Arnhem**, September 1944 | The bold shortcut [over the Rhine](https://www.army.mil/cmh-pg/brochures/rhineland/rhineland.htm) before winter |
| **Aachen**, October 1944 | A city [Hitler ordered held at all costs](https://www.army.mil/cmh-pg/brochures/rhineland/rhineland.htm) |
| **Hürtgen Forest**, from November 1944 | [Costly woods guarding the Roer dams](https://www.army.mil/cmh-pg/brochures/rhineland/rhineland.htm), which can flood the valley |
| **Bastogne**, December 1944 | [Surrounded defenders](https://ibiblio.org/hyperwar/USA/USA-Guide/Guide-ETO.html) facing a German counteroffensive |
| **Remagen**, March 1945 | [The first bridgehead over the Rhine](https://www.army.mil/cmh-pg/brochures/rhineland/rhineland.htm) |
| **Primosole Bridge**, with Sicily | [The way across the Simeto River](https://en.wikipedia.org/wiki/Operation_Fustian) toward Catania |

**Named battlefields in the east.** Five are enough, and the rest of the front uses generic ground. [Dates and results](https://en.wikipedia.org/wiki/Stalin%27s_ten_blows) are from 1944–45.

| Battlefield | Why it matters on the Europe map |
| --- | --- |
| **Minsk**, summer 1944 | The heart of Operation Bagration, which nearly destroyed Germany’s central army group |
| **Leningrad**, January 1944 | Breaking the siege opens the way to the Baltic |
| **Sevastopol**, May 1944 | The fortress port that decides Crimea |
| **Budapest**, winter 1944–45 | A long city siege that guards the road to Vienna |
| **Berlin**, spring 1945 | The final objective, reached from either side |

The Balkans and the north start with generic battlefields only.

**Generic battlefields** cover everything else:

| Ground | How it plays |
| --- | --- |
| **Open fields** | Fast movement and long views, but little cover. Tanks and aircraft are strongest |
| **Forest** | Short views and slow movement. Artillery and aircraft help less |
| **Hedgerows** | Many small fights, and strong defenders |
| **River crossing** | A few narrow ways over, so deception and timing matter |
| **Hills** | Whoever holds the high ground sees farther |
| **Village or town** | Strong cover and slow, costly attacks |
| **Marsh** | A few dry paths, until frost opens more |
| **Mountains** | Passes decide everything, and supply is slow |

The server builds each one from its ground type, with roads, woods and buildings placed differently every time. The same place always gets the same map, so players can learn it and fight over it again.

A player who bypasses a named place never has to fight there, but leaves an enemy behind the front.

## Commander autonomy

Players give a goal and a level of freedom, and the commander finds a way to reach it. Today one AI per side follows a fixed route, and battalions make no choices.

### Free to choose, within the rules

Commanders draw paths on the same map as players, under the same rules. This looks like full autonomy but stays buildable, because every decision follows four steps:

1. **Find paths.** The server searches the map for the fastest, safest and best-supplied ways to the goal.
2. **Add choices.** Each path can use one group or two, go now or at night, and keep a reserve or not.
3. **Score them.** Time, expected losses, supply and the commander’s personality decide the ranking.
4. **Test the best few.** Quick simulations pick the winner, using only what that commander knows.

We make the ground, the troops and the scoring. We don’t make the routes or the plans.

| Freedom | The commander may | The commander must ask before |
| --- | --- | --- |
| **Follow orders** | Fight as ordered and report | Any change |
| **Use judgment** (default) | Change route or timing, commit its own reserve, pull back past its casualty limit | Changing the goal or using someone else’s support |
| **Full command** | Draw its own paths, split its troops, and change the plan when things change | Giving up the objective |

When the situation changes, a commander decides in this order:

1. If the orders cover it, follow them.
2. If not, but the level of freedom allows it, act and then report why.
3. Otherwise, ask the level above. Follow the answer, or the fallback in the order if the answer is late.

**Rules that keep it fair and fun**

- Commanders act only on what they have seen or been told. A cut-off commander doesn’t receive new orders.
- Every independent decision is reported with its reason, such as “Pulled back: 38% casualties, no ammunition.”
- Requests have a deadline. If nobody answers, the commander uses the fallback in the order.
- The player can change a commander’s freedom at any time, with the normal order delay.

**Personality** comes from three numbers per commander: boldness, initiative and loyalty. Bold commanders accept worse odds. Those with initiative act sooner. Loyalty decides whether they keep obeying you.

### Who sets the objective

The commander at each level sets the objective for the level below, down to the squad. No map has one fixed objective of its own.

| Who decides | What they set |
| --- | --- |
| Allied leaders | Where to strike and what must be won |
| Supreme commander | Each general's objective |
| Field general | What each battalion takes or holds, and in what order |
| Battalion or company commander | What each squad must do: take a building, hold a crossing, cover a flank |
| Squad leader | How to do it |

A player or an AI can fill any of these places. If nobody plays the level above, its AI sets the objective. At Carentan the scenario does this for now: it tells the general to take and hold the town, and the general chooses everything below that.

### Loyalty and refusing orders

Friends who hold a command can refuse an order outright at any difficulty. AI commanders start loyal, and difficulty sets what happens when that loyalty wears down.

| Difficulty | When loyalty is high | When loyalty is low |
| --- | --- | --- |
| **Recruit** (easy) | Always obeys | Always obeys |
| **Regular** | Obeys, and warns you about bad orders | Refuses risky orders |
| **Veteran** | Obeys, and warns you about bad orders | Goes its own way: attacks, holds or pulls back without permission, whatever freedom you gave it |
| **Realistic** | Same as Veteran | Same as Veteran |

- **Two things lower loyalty:** low morale among the commander’s troops, and repeatedly denied support requests. One denial is never enough.
- **Loyalty can be won back** by approving requests, sending supplies or resting the troops.
- **You see it coming.** The commander complains, then warns, before refusing or acting alone.
- **Denials count only if you had the support to give.** Turning down an air strike you don’t have costs much less.

**Enemy commanders follow the same rules.** Cutting their supplies and wearing down their troops can make them refuse orders or act alone, which breaks up the enemy’s plan. You learn about it only through what your side can see.

The exact limits are tuning numbers in `data/`, to be set by testing.

## Size of the work

This is now a very large game, so build it in four stages and play each one before starting the next. Stage 1 is manageable. Stage 2 is several times larger, and Stages 3 and 4 can wait without weakening it.

**What the Eastern Front adds:**

- About four times as many hexagons as a map of only France and Germany
- Soviet, Romanian, Hungarian and Finnish forces, plus far more German ones
- Weather that changes the map
- A second front to balance, where a change on one side affects the other

**What keeps it possible:** the Europe map moves about 120 large formations, not every battalion. Battalions appear only when you open a battlefield.

**The current war server can be extended.** It ran complete test wars on hexagon maps without a rule change, but slowly. One change to how it looks up neighboring areas made it about 11 times faster in a trial copy.

| Test map | One war today | With the faster lookup |
| --- | --- | --- |
| Carentan now, 9 areas | 0.01 seconds | Not tested |
| 282 hexagons, about one battlefield | 2.9 seconds | 0.3 seconds |
| 1,162 hexagons | 54 seconds | 1.2 seconds |

A Europe-sized trial, with 2,452 hexagons and 120 formations, took 15 seconds for 90 days. A whole campaign would take about 1.5 minutes. That is fast enough to play, but too slow for commanders to test plans across the whole map, so each one tests only its own sector.

Three other limits need fixing:

- **Fights are decided the moment they start,** so no commander can react during one.
- **Sides are nations.** Only “american” and “german” exist, so British troops can’t appear.
- **One plan can dominate.** In Carentan, taking Hill 30 first won 93–100% of 600 test wars. If one path is always best, drawing isn’t a real choice.

### Stage 1: draw your way into Carentan

This builds on the browser map of the nine Carentan areas ([PR 3](https://github.com/hrrogers/war-game/pull/3)) and the war server ([PR 2](https://github.com/hrrogers/war-game/pull/2)).

| From the current map | What happens to it |
| --- | --- |
| Page, connection to the server and own-side view | Keep |
| Controls for artillery, air strikes and time | Keep |
| Unit details and battle reports | Keep |
| Nine clickable areas | Replace with hexagons |
| Orders that name only a destination | Extend to carry the path you drew |

1. **Turn Carentan into a hexagon map** with terrain and path rules on the server. *Done when 1,000 AI wars finish cleanly and no illegal path is accepted.*
2. **Add path drawing to the browser map.** *Done when a new player draws a working attack within five minutes.*
3. **Run fights hour by hour** so new orders can reach them. *Done when a commander can pull back mid-fight.*
4. **Let commanders find their own paths,** with the freedom levels and loyalty. *Done when they beat today’s fixed plans in at least 65% of 200 wars, and no single path wins every time.*

### Stage 2: from the conference to Berlin

5. **Add Allied and Axis sides** with several nations, saved games, and loading for more than one map.
6. **Build the map of Europe with both fronts running,** a fixed Normandy landing, supply lines, ports, weather and the faster clock. AI commanders play every side. *Done when 200 AI campaigns finish cleanly, and neither front collapses in the first six months in at least 80% of them.*
7. **Make each front playable,** western and Soviet. *Done when both a methodical and a straight strategy win 25–75% of campaigns on each front.*
8. **Add the Tehran conference** with all three leaders playable, and the Normandy, Pas-de-Calais and southern France landings. *Done when 1,000 AI conferences all end in a deal or a clear split, and each landing wins 25–75% of its campaigns.*
9. **Add generic battlefields,** starting with open fields and forest, which suit both fronts. *Done when 1,000 generated maps all have a legal path to the objective, and the same place always gives the same map.*
10. **Connect the maps,** so armies meeting anywhere open a battlefield and its result returns to Europe.
11. **Add the named battlefields** one at a time, starting with La Fière and Minsk.

### Stage 3: Italy and the Balkans

12. **Open Italy and the Balkans,** with mountain ground, Yugoslav partisans and a Balkan landing option.
13. **Let countries change sides** when the front reaches them, as [Romania and Bulgaria did in 1944](https://en.wikipedia.org/wiki/Stalin%27s_ten_blows).

### Stage 4: the north and an earlier start

14. **Open Norway and Finland,** with a Norway landing option.
15. **Add the January 1943 start** with Sicily, and Casablanca as its opening.

First-person fights need their own Unreal levels, so they start with a few places. Later, one forest or field level could serve many generic battles.

This replaces the spec’s single-battle scope and brings the AI general forward.

## Decisions made

- Players draw their own paths. No routes are made in advance.
- Europe can be taken methodically or by driving straight for Berlin.
- Commanders start on “Use judgment” and can refuse orders, depending on loyalty and difficulty. Enemy commanders follow the same rules.
- Battles are places on the Europe map, both named and generic. Not every area gets its own map.
- The campaign opens at Tehran for now, and covers the Eastern Front, the Balkans and northern Europe as well as the west.
- Stage 1 may be built now. Later stages wait until Stage 1 has been played.
- Players can be Stalin and command the Eastern Front.
- The commander at each level sets the objective for the level below, down to the squad.
- When a place is captured, the side that lost it learns this only when its troops can see it or it loses contact with a unit there.
- Players command the Allies first. Germany becomes playable later.
- Allied players win together when Germany surrenders, for now. Each leader is then ranked on their own goals. Letting players keep going after the surrender is an idea for later.
- A full campaign takes about 9 hours, saved across several evenings. A shorter version comes later.

## Sources

- [HistoryNet: Capturing the La Fière causeway](https://www.historynet.com/world-war-ii-capturing-the-la-fiere-causeway/)
- [U.S. Army history: Securing the Douve Line](https://ibiblio.org/hyperwar/USA/USA-A-Utah/USA-A-Utah-7.html)
- [U.S. Army history: The Fortress is Breached](https://ibiblio.org/hyperwar/USA/USA-A-Utah/USA-A-Utah-10.html)
- [U.S. Army history: The Fall of Cherbourg](https://ibiblio.org/hyperwar/USA/USA-A-Utah/USA-A-Utah-11.html)
- [Wikipedia: Operation Fustian](https://en.wikipedia.org/wiki/Operation_Fustian)
- [Wikipedia: Broad front versus narrow front](https://en.wikipedia.org/wiki/Broad_front_versus_narrow_front_controversy_in_World_War_II)

- [U.S. Army history: Rhineland campaign](https://www.army.mil/cmh-pg/brochures/rhineland/rhineland.htm)
- [U.S. Army guide: The European Theater of Operations](https://ibiblio.org/hyperwar/USA/USA-Guide/Guide-ETO.html)
- [U.S. State Department: The Tehran Conference](https://history.state.gov/milestones/1937-1945/tehran-conf)
- [U.S. State Department: Wartime conferences](https://history.state.gov/milestones/1937-1945/war-time-conferences)
- [U.S. State Department: Tehran military conclusions](https://history.state.gov/historicaldocuments/frus1943CairoTehran/d424)
- [U.S. Army history: Washington Command Post, chapter 12](https://www.army.mil/cmh/books/wwii/WCP/ChapterXII.htm)
- [Wikipedia: Tehran Conference](https://en.wikipedia.org/wiki/Tehran_Conference)
- [U.S. Army history: Stalingrad to Berlin, chapter 9](https://ibiblio.org/hyperwar/USA/USA-EF-Defeat/USA-EF-Defeat-9.html)
- [Wikipedia: The ten Soviet offensives of 1944](https://en.wikipedia.org/wiki/Stalin%27s_ten_blows)
