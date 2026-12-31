# 2. A war server that runs in one-hour steps

**Date:** December 30, 2026

**Choice:** The war is plain data that advances one hour at a time over a map of connected areas. Real time only decides how many hours to run.

**Reason:** It is repeatable, quick enough to run thousands of AI wars, and can be saved as JSON at any hour. The AI gives orders through the same function as players and sees the same limited view.

**Details that matter:**

- A map battle is worked out when it starts, and its result is kept hidden until it ends. Nothing else can change its units until then. Milestone 4 will replace that result with the one from Unreal when someone is playing the battle.
- A battalion in a battle can be given a new order, but it takes effect only when the battle ends. Stage 1 of the expansion plan will let orders reach a battle while it runs.
- A battalion attacking elsewhere leaves its area open. If the enemy takes that area and the attack fails, the battalion falls back to another friendly area or surrenders.
- An order's deadline counts from when the unit can start: the hour the order arrives, or its start hour if that is later.
- An attack goes through friendly ground as far as its target if it can, even when that is slower. `orderRoute` decides this for both the server and the browser map.
- An attack stops when its order runs out or the war ends, even in the middle of a battle.
- Artillery counts against the day it is fired. Missions reserved for a battle that runs past the daily refill are returned when it ends, so the pool doesn't show how the battle is going.
- Each approach limits how many battalions can attack along it, so attacking from two directions is an advantage.
- Captured units keep their casualty counts and get the status `captured`.

**Rejected:**

- A free-moving map with coordinates: harder to balance and test, and the battle map supplies the detail.
- Steps shorter than an hour: slower, with little effect at battalion level.

**Not built yet:** saving to SQLite, the network connection for the browser map, scout reports with age and confidence, spying, codebreaking and trust between commanders.
