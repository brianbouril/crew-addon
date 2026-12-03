# Spec: Loose ends (v0.9)

Owner: Brian · Status: **building** · Branch: `feat/loose-ends`

<!-- The product task asked for this build with sensible defaults and the open questions listed
for Brian. Status stays building while the pull request is open (knowledge/skills/spec-status.md).
Nothing under Decisions is a guess. The defaults this build uses are under Defaults, and each one
is also an open question. -->

## Player story
"When my worker had to leave a block, I give it a better tool and send it back for those blocks. I can also send a Miner across a staked patch to tell me about structures and ore it can see, without digging. While any of them work, I can glance at the action bar and see how far along the job is."

## Decisions (from Brian, dated)
- 2026-11-12 (CLAUDE.md decision 5): a block no tool can harvest is left, logged, and dug around. The log is what `collect_skipped` goes back for.
- 2026-11-12 (decision 14) and the direct-stand path already on `main`: a worker walks to a known work stand. It does not smooth that path across the hole, and it does not hover or pass through blocks.
- 2026-11-13 (decisions 23 and 25) and the day plan in `character.js`: night pauses a work job and morning picks it up. An order given at night keeps the worker up until that order is done (decision 28).
- 2026-11-15 (decision 32): each role takes only its own jobs. Come, stop, resume, status, drop off, and home stay open to every role.
- 2026-11-29 (teamwork, `team.js`): two workers of the same role may share a job. The cap is 2.
- Ranks already on `main` (`character.js`): `noteWork` raises the score for the worker's current role. A higher rank breaks blocks a little faster. A Master Miner looks farther along open air (`oreSightReach`) and still cannot see through stone.

## Defaults used for this build
These are not dated answers from Brian. They are the defaults this branch ships so the three planned jobs can run. Each one is repeated under Open questions.

- `collect_skipped` is the worker that left the blocks. The role is stored on `crew:skipped` as `role`. A different role is refused. A log written before this field existed has no role, and that worker may still collect it.
- The catalog param `job` defaults to `last` (the only log the worker keeps). Any other value must match that log's job id.
- Blocks the kit can harvest now are the trip. Blocks that are already air are dropped from the log. Blocks that still need a better tool stay on the log, and the order is refused when none of them are ready. A block with no place to stand is left on the log and named once.
- What it breaks is kept (`keep` all) and taken to `crew:lastDeposit` when that chest still exists. No chest is required to start. Torches, food, and the tool kit stay in the inventory.
- `scout` is Miner only. `report` is `structures`, `ores`, or `both`, and the default is `both`.
- The box is at most 64 by 64 and 16 blocks tall. The stake starts at 16 by 16 and 8 tall, corner on the tapped block, height upward. The Miner walks lanes 4 blocks apart and only reports a block inside the box that has a face in air and a clear view from where it stands. Look distance is `oreSightReach` (16, or 24 for a Master Miner). It does not dig, open containers, or take loot.
- A linked Miner's ground tap asks "Plan a mine" or "Scout this area" before it saves a plan.
- Two workers of the same role may join either job (cap 2). They claim different leftover blocks, or different scout lanes. A find is reported once for the team: the first worker who sees it.
- The action bar shows the same short status the roster uses, about once a second, to the owner and to the player who gave the order when that player is online. Chat progress is unchanged.
- Both jobs count as work for the day: midday break, evening head-home, and night sleep pause them, and morning resumes them. `noteWork` counts blocks broken on a collect, and each new scout find.

## Out of scope
- Moving like a villager. That work is already on `main` (`specs/move-like-a-villager.md`). This spec does not retune feet, yaw, or path costs.
- Digging during a scout, or breaking a container to see what is inside.
- A Nether scout, ancient-debris quotas, or naming a scout the way a mine sign is named.
- More than two workers on one job.
- Replacing the chat lines for "10% done" with the action bar.
- A new skin, item, or block.

## Done criteria
1. **Mock tests** (`tools/sim/loose_test.mjs`, in `run.mjs`, exit non-zero on a wrong result):
   - **Collect:** a Digger's quarry leaves obsidian its iron pick cannot harvest, on `crew:skipped`, with `role` Digger. Collect before a diamond pick is refused and names the pick. The same worker switched to Miner is refused and the message names the Digger. With the Digger role and a diamond pick, it walks back, the obsidian is gone, the drop is in the deposit chest, the Digger's rank score goes up, and the log no longer lists that block. The run does not log `[Crew-Blink]`.
   - **Wrong log:** `job` other than `last` or the saved job id is refused. A worker with no log is refused.
   - **Team:** two Diggers on one leftover list break two obsidian blocks between them. Each block is broken once.
   - **Scout:** a Miner walks a staked box and the action log names an exposed spawner and an exposed diamond. A diamond with no face in air is not named. No block in the box changes type. A Digger is refused and the message names the Miner. `report: ores` does not classify a spawner; `report: structures` does not classify diamond ore.
   - **Rank:** from the same stand, a Novice Miner does not report an exposed diamond 20 blocks away through air. A Master Miner does. Neither reports a diamond behind stone.
   - **Day:** `planDay` at noon wants a break for a scout. A collect started by day, then caught by night, is paused for sleep and picked up in the morning, and the block is gone after dawn.
   - **Action bar:** while a quarry and a scout run, the owner's action bar receives lines that name the Quarry and the Scout.
2. **Scenario test on staging:** one Digger collects a logged obsidian after a diamond pick is given; one Miner scouts a staked box that contains a spawner and an exposed ore and digs nothing. Prints `[Crew-Test] PASS loose-ends`. Not built until layer 2 exists. GameTest stays out of the packs.
3. **Playtest check for Brian:** the action bar is readable while a quarry runs; a scout's report matches what you can see; sending the worker back for a leftover block feels like a normal walk, not a teleport.
4. **No new script errors** in the staging server log over a 30 minute run.

## Touches
- **Files:** `crew_bp/scripts/loose.js` (new), `catalog.js`, `orders.js`, `commands.js`, `runner.js`, `ui.js`, `marker.js`, `plans.js` (scout outline), `team.js` (`SHAREABLE`), `earthworks.js` and `plots.js` (remember a block left for lack of a tool), `guide_pages.js`. No new texture. No manifest change.
- **Saved data:** `crew:skipped` gains `role` and, on each block, `need`. Old logs without `role` still load. `crew:scoutSeen` is a world JSON object of finds already reported for a job or team, cleared when that scout finishes. Missing keys need no migration.
- **Player-facing:** CHANGELOG, QA.md, PLAN status, guide pages "Scout and leftovers", the stake page, the tools page, and the command list.
- **API:** `Player.onScreenDisplay.setActionBar` from `@minecraft/server` 2.2.0. No beta module.

## Open questions
1. Should `report` default to both, or to ores only?
2. Are the scout limits right: 64 by 64, 16 tall, stake default 16 by 16 by 8, lanes every 4 blocks?
3. Should a linked Miner's ground tap keep planning a mine in one tap, with scout only from the menu?
4. Is the leftover trip limited to the role that left the blocks, and should a log with no `role` still be collectable?
5. Should a second worker be allowed to join a collect or a scout, or are these solo?
6. Who should see the action bar: the owner and the player who gave the order, or also anyone standing nearby? Should the 10% chat lines stay?
7. Should night, the midday break, and the head-home hour pause a scout and a collect the same way they pause a quarry?
8. Should collected blocks require a deposit chest, or is carrying them (and using the last chest when there is one) right?
9. Is "exposed" the right rule: a face in air, line of sight, and the Master Miner's longer look, with buried ore unreported?
10. A block the worker still cannot reach stays on the log. Should it be dropped instead?
