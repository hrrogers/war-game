# 2. A war server that runs in one-hour steps

**Date:** December 30, 2026

**Choice:** The war is plain data that advances one hour at a time over a map of connected areas. Real time only decides how many hours to run.

**Reason:** It is repeatable, quick enough to run thousands of AI wars, and can be saved as JSON at any hour. The AI gives orders through the same function as players and sees the same limited view.

**Details that matter:**

- A map battle is worked out when it starts, and its result is kept hidden until it ends. Nothing else can change its units until then. Milestone 4 will replace that result with the one from Unreal when someone is playing the battle.
- Each approach limits how many battalions can attack along it, so attacking from two directions is an advantage.
- Captured units keep their casualty counts and get the status `captured`.

**Rejected:**

- A free-moving map with coordinates: harder to balance and test, and the battle map supplies the detail.
- Steps shorter than an hour: slower, with little effect at battalion level.

**Not built yet:** saving to SQLite, the network connection for the browser map, scout reports with age and confidence, spying, codebreaking and trust between commanders.
