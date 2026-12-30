# 3. The browser gets one side's view and nothing else

**Date:** December 30, 2026

**Choice:** Every successful reply to the browser is the return value of `viewFor`. The view now also carries a briefing: area names and positions, roads, water and the timetable. The page sends plain HTTP requests, and time moves only when the player advances it.

**Reason:** One function decides what a player may know, so one test can check it. The campaign file lists German units and arrival times, so it must never be part of the page.

**Details that matter:**

- `WarSession` keeps the war private. The web server can't reach it except through the view.
- Player messages are defined in `contracts/` and checked before they reach the rules.
- The war's seed is printed in the server's terminal, never sent. With the seed and the code, a player could work out every battle in advance.
- MapLibre draws the map from the view, without map tiles, fonts or images from other sites. MapLibre (BSD 3-Clause) and React (MIT) are the only libraries in the page, and there are no other assets.

**Rejected:**

- Building the campaign file into the page: simpler, but it would give away the German reinforcements.
- WebSockets: needed for a running clock and several players, but not for one player who advances time by hand.
- An online map as the background: it needs a connection and shows the modern town.

**Revisit when:** a second player or a running clock is added.
