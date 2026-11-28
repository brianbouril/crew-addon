# Spec: Move like a villager (v0.9)

Owner: Brian · Status: **ready** · Branch: `feat/move-like-a-villager`

<!-- Drafted 2026-11-28 from docs/PLAN.md "v0.9 Loose ends: Move like a villager" (Brian, Nov 14),
the open "Close doors that were already open" fix (Brian, Nov 15), CLAUDE.md decision 14, and
the current pathfinder in crew_bp/scripts/path.js. Open questions 1 and 2 were settled 2026-11-28
as Worker defaults under Brian's standing direction to keep building. Status is ready. -->

## Player story
"My workers walk the way villagers do: their feet match the ground they cover, they turn smoothly,
they head straight for work when the way is clear, and they use the paths I build. After they walk
through a wooden door or fence gate, they shut it behind them, even if it was already open."

## Decisions (from Brian, dated)
- 2026-11-12 (CLAUDE.md decision 14): workers never hover or pass through blocks. They stand only
  where there's a floor and 2 blocks of air, drop straight down rather than gliding over air, and
  walk by A* when the next spot is more than a step away. This feature keeps that rule throughout.
- 2026-11-14 (`docs/PLAN.md`, v0.9, from comparing with Mojang's vanilla villager files in
  bedrock-samples: `villager_v2.json`, `villager.animation.json`): the Script API can't hand a mob
  a destination, so travel stays scripted (A* + glide). These four changes make it look and feel
  vanilla:
  1. **Feet that match the ground covered.** The villager's walk cycle advances with distance moved
     (`anim_time_update: query.modified_distance_moved`, legs `cos(anim_time * 38.17) * 40`), so
     feet never slide. Ours runs on a timer (`query.life_time * 720`), so feet slide when it slows,
     climbs or eases to a stop. Drive ours by distance. Check in game whether
     `modified_distance_moved` tracks teleport-glides; if it doesn't, derive it from position or a
     pace property set by the script. Preferred path is resource pack only.
  2. **Turn gradually.** Today it snaps 90 degrees at each corner (`facingLocation` per step).
     Blend the body's yaw over about 4 ticks (teleport `rotation`), with the head looking ahead
     first.
  3. **Straight lines.** Workers only move at right angles, block to block along the A* path, so a
     trip to work looks robotic. Head straight for the work when the way is clear: smooth the A*
     path (drop corners where a straight line has a floor and 2 blocks of headroom the whole way,
     checked along the line) and allow diagonal steps.
  4. **Prefer paths, like `minecraft:preferred_path`.** Villagers pay per block (dirt path 0, stone
     and planks 1, anything else 3), avoid jumps (cost 20) and big drops, and keep off beds and job
     blocks (50). Give `path.js` block costs the same way, so workers use the roads players build
     and stay off crops, beds and workstations.
- 2026-11-14 (CLAUDE.md decision 27; built the same day): workers walk through wooden doors and
  fence gates (open, step through, close behind; iron only if already open) and never break doors,
  gates or trapdoors.
- 2026-11-15 (`docs/PLAN.md`, Next fixes): today it only closes the wooden doors and gates it
  opened itself (`openDoor` remembers them, `closeDoors` shuts them), so a door left open stays
  open after it walks through. It should close any wooden door or fence gate it walks through once
  it's past, open or not (keeps mobs out). Iron doors stay as they are (redstone). Mock test: a
  house door left open is shut behind the worker.
- 2026-11-15 (existing `footCost` in `blocks.js`, still wanted): a standing cell that is a crop
  costs 24, so a route around a field wins when one exists. The Farmer guide already tells players
  this. "Stay off crops" in the Nov 14 path-cost decision keeps that penalty; it is not replaced by
  the default cost of 3.
- 2026-11-28 (Brian): start this feature now, alongside Hauler deliveries and worker character.
- 2026-11-28 (Worker default, easy to change at playtest; Brian's standing direction to keep
  building and only ask about high-impact choices). Open question 1, option A: a drop of 2 or 3
  blocks costs 20, the same as a jump. Workers walk around a cliff when there's another way, but
  can still drop if that's the only route.
- 2026-11-28 (Worker default, easy to change at playtest; same standing direction). Open question
  2, option A: barrels are treated like chests (default cost 3), not job blocks costing 50. A row
  of storage barrels is not walked around just because barrels are the fisherman's station.
- 2026-11-28 (Worker, implementation of the turn decision): body yaw is blended with teleport
  `rotation` (about 22.5 degrees a tick). `facingLocation` is not sent on that same teleport.
  `@minecraft/server` 2.2.0 describes it as the location the entity should face, which turns the
  whole mob and would snap the body. The head still uses `animation.crew_worker.look`. The script
  sets client-synced `crew:look` (degrees, clamped) toward the next corner, and the look animation
  adds that to `query.target_y_rotation`, so the head turns first and the body follows.

Standing rules that still apply: stable Script API only (`@minecraft/server` 2.2.0,
`@minecraft/server-ui` 2.0.0); never change pack UUIDs or the `crew:` namespace; no beta modules;
a blink (teleport shortcut with a chat note) is still the last resort when no walkable route
exists; walking pace stays about a villager's, including the slower last step; step up 1 and drop
up to 3, as today.

## How it works (the Bedrock reading of those decisions)

**Walk animation.** Change `animation.crew_worker.walk` in `crew_rp/animations/worker.animation.json`
so the cycle advances with distance, using the vanilla villager form (`anim_time_update` from
`query.modified_distance_moved`, legs around `cos(anim_time * 38.17) * 40`, arms in time with the
legs). Scripted steps are teleports, which may not advance `modified_distance_moved`. The script
also adds the distance it actually moved to client-synced `crew:walk`, and the animation time is
`math.max` of the two, so the feet advance either way. Do not leave the walk on `query.life_time`.

**Turns.** While gliding, blend the body's yaw toward the direction of this step over about 4
ticks, using teleport `rotation`. The head uses the look animation, led by `crew:look` toward the
next corner or a point a few blocks ahead.

**Diagonals and smoothing, under decision 14.**
- A* may take a level diagonal (same Y) into a neighbor when the destination has a solid floor and
  2 blocks of headroom, and both adjacent cardinal cells are also passable at body and head height,
  so the step never cuts through a solid corner. Stepping up or dropping stays cardinal, as today.
- A diagonal step costs about 1.414 times that cell's `footCost` (plus any jump or drop add-on),
  so a diagonal is not cheaper than it should be.
- After A* finds a path, drop intermediate waypoints when a straight line between two points has a
  floor and 2 blocks of headroom the whole way. Check along the line at a fine interval (the same
  idea as `canSee`, about every 0.2 blocks). Reject the shortcut if any sample is over air, inside
  a solid block, or lacks headroom. Also reject it when a sample costs more than the cells it
  would skip, so straightening a road does not cut across grass, a bed, or a workstation. Doors
  and fence gates on the line are passable, as they are for A* today.
- The walker may glide along a verified-clear straight segment longer than one block, at the same
  villager pace. If a block appears on that line mid-glide, it stops and replans. It never hovers
  and never passes through solids.

**Block costs** (look at the floor under the standing cell, except the crop penalty, which still
applies when the standing cell itself is a crop):

| Floor or cell | Cost |
| --- | --- |
| Dirt path (`minecraft:grass_path` or `minecraft:dirt_path`) | 0 |
| Stone, cobblestone, stone bricks (and mossy, cracked, chiseled), sandstone, every wood plank type, and the stairs and slabs of those | 1 |
| A crop or farmland in the standing cell (`CROP_SPACE`, as today) | 24 |
| Beds, vanilla job site blocks (composter, lectern, blast furnace, smoker, smithing table, grindstone, stonecutter, loom, cartography table, fletching table, brewing stand, cauldron, bell), and this pack's workstations (`crew:sieve`, and a forge if one exists when this is built) | 50 |
| Everything else, including chests, trapped chests, and barrels | 3 |

A 1-block step up adds 20 (the jump cost). A 1-block step down stays a cheap step (today's extra
0.5). A drop of 2 or 3 adds 20 (Worker default, 2026-11-28). The pathfinder may still take a jump
or a drop of up to 3 when no cheaper route exists; the costs only make it prefer a path around them.

**Doors.** As it steps into a wooden door or fence gate, it opens the door if it is closed, same as
today. Once it has walked past, it shuts that wooden door or fence gate, whether it opened it or
the door was already open. It never shuts a door or gate in the column it is still standing in or
stepping into. A double door: also shut the neighboring leaf of the same type at the same height,
so the doorway is not left half open (keeps mobs out). Iron doors and iron trapdoors are never
opened or closed by the worker; it only walks through an iron door that is already open, and
leaves it as it found it. Trapdoors stay as they are: never broken, and not treated as doorways the
worker shuts behind itself. Play the usual open and close sounds.

## Out of scope
- Handing the mob a vanilla destination or using a navigation component (the Script API still
  cannot). Travel stays A* plus glide.
- Changing walk pace, step-up of 1, the maximum drop of 3, or the blink shortcut when no route
  exists.
- Closing iron doors, or changing already-open trapdoors.
- Worker character (ranks, personalities, chatter, a journal) and Hauler deliveries: separate
  specs. This branch should not take on those features.
- The LLM bridge, new jobs, new pack UUIDs, or a beta Script API module.

## Done criteria
Every one of these must pass before the branch merges. The reviewer checks each. The drop add-on
and the barrel cost are the 2026-11-28 Worker defaults above.
1. **Mock tests** (`tools/sim/movement_test.mjs` and an addition to `tools/sim/door_test.mjs`, both
   in `run.mjs`, exit non-zero on a wrong result):
   - **Straight line:** in an open flat field, a walk to a goal that is several blocks away on both
     X and Z is not a right-angle, block-to-block L. The path is shortened and may use diagonals.
     On every tick the worker has a floor and 2 blocks of air, and is never inside a solid block
     (`[Crew-Inside]` does not appear).
   - **No clipping, no hovering:** a solid corner sits between start and goal; a diagonal that
     would cut that corner is not taken. A 2-block hole in the floor is not crossed by a smoothed
     line or a glide; the worker walks around it or drops only at a real edge, never over air.
   - **Prefer paths:** a dirt path that is a little longer than a grass shortcut is the route
     taken. A field of wheat with a path around it is walked around, not through (the crop cost of
     24 still wins). A bed or a job block in the way is walked around when another route exists.
   - **Turns:** at a forced 90-degree corner (a walled corridor), body yaw does not jump a full
     right angle in one tick; it blends over about 4 ticks.
   - **Doors already open:** a house with a wooden door left open is entered on foot, no shortcut,
     and that door is shut once the worker is past. A fence gate left open is shut the same way.
     An iron door left open is walked through and left open. The existing closed-door case in
     `door_test.mjs` still holds: it opens a closed wooden door, walks through, and shuts it, with
     no blink.
2. **Scenario test on staging:** a worker walks from outside a house, through a wooden door that
   was left open, along a dirt path that bends, then straight across an open yard to a chest:
   door shut behind, path used instead of cutting the grass, no hover or clip, within 2000 ticks;
   prints `[Crew-Test] PASS villager-movement`. Layer 2 is not built yet, so this check waits for
   staging.
3. **Playtest check for Brian:** watch a worker walk a path you built, turn a corner, and go
   through a door you left open. Do the feet match the ground (no sliding when it slows or climbs)?
   Does the body turn smoothly, with the head leading? Does it head straight for work when the way
   is clear, use your roads, and shut the door behind it? The two Worker defaults (drop of 2 or 3
   costs 20; barrels cost 3) are easy to change after this playtest.
4. **No new script errors** in the server log over a 30 minute run on staging.

## Touches
- **Files:** `crew_bp/scripts/path.js` (diagonal neighbors, path smoothing, block-cost steps);
  `crew_bp/scripts/blocks.js` (`footCost` for floor blocks, beds, workstations; crop cost stays 24;
  wooden doors and gates to shut together); `crew_bp/scripts/runner.js` (`walkTo`, yaw blending,
  longer clear glides, door close of already-open wooden doors and gates). Resource pack:
  `crew_rp/animations/worker.animation.json`. Entity properties `crew:walk` and `crew:look` on
  `crew_bp/entities/worker.json` (client-synced floats, not saved job data). Tests:
  `tools/sim/movement_test.mjs` (new) and `tools/sim/door_test.mjs`. Player-facing: `CHANGELOG.md`,
  `docs/QA.md`, `guide_pages.js` (then `node tools/make_guide.mjs`). The guide line about opening
  wooden doors and gates and shutting them behind already exists; extend it so a door that was
  already open is shut too, and mention that workers use paths you build and walk in straighter lines.
- **Saved data:** none. Walk state stays runtime on the job, as today. `crew:walk` and `crew:look`
  are live animation values, not saved dynamic properties, and need no migration. Pack UUIDs and
  the `crew:` namespace do not change.
- **Player-facing text:** a CHANGELOG line players will notice (smoother walking, paths, doors
  shut behind them); QA.md checks for the four movement points and the already-open door; the
  guide updates above. Mark the PLAN.md "Close doors that were already open" item done when this
  ships.

`runner.js` is also on the Hauler-deliveries and worker-character work. Factory rule 9: two
builders never share a file the same week. Sequence this branch so it does not overlap those in
`runner.js`.

## Open questions
None. Both questions from the draft were settled on 2026-11-28 as Worker defaults (see Decisions).
They are easy to change at playtest.
