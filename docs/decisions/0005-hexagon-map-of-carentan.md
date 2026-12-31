# 5. Carentan's hexagon map reuses the areas and links

**Date:** December 31, 2026

**Choice:** `data/carentan-hexagons.json` holds the ground as rows of letters, one for each hexagon. The server turns it into the same areas and links the war rules already used, so a drawn path is just a list of linked areas. The server refuses any path with a step that isn't a link.

**Reason:** The rules, AI plans and tests carry over, and there is one definition of where troops can go. The nine named places keep their ids inside the grid.

**Rules that hexagons needed:**

- **Sight** reaches three hexagons instead of one area.
- **Retreats** go up to four hexagons back, because one step is only a field away.
- **Troops next to an enemy** move at a third of their speed, and supplies can't pass through ground an enemy covers. Otherwise units would slip past each other in open fields.
- **Short steps add up** within an hour, so roads are fast even though the war runs hour by hour.
- **Moves within an hour happen in order of time.** They come before anything that happens on the hour itself, such as reinforcements arriving or orders running out. Whoever reaches a hexagon first has it, and troops remember what they see from every hexagon they pass.
- **An attack order has two hours:** when the battalion may leave friendly ground, and when it may strike. The second one holds even if the way there gets quicker.
- **Units keep their way once they set off.** A battalion that found its own route doesn't turn back because a safer one opens, and neither does one that has begun an assault on the way. It looks for another only if its order can't use the old one any more, or if it is pushed off it.
- **Unseen changes stay hidden,** named places included. A side learns it lost ground only when its troops can see it or a unit of theirs was lost there. Otherwise a trail of changing hexagons would give away a hidden march. Troops also choose their way using only what their side knows, so the way they turn gives nothing away. Losing supplies can still hint at an unseen enemy, as it would in the field.

**Rejected:**

- A separate engine for hexagons: two sets of rules to keep in step.
- Removing the nine-area map: the rule tests use it, because a small map makes each rule easy to set up. Players never see it.
- Real survey data now: the ground is a rough guess, to be replaced once drawing paths proves fun.
