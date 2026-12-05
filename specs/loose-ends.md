# Spec: Loose ends (v0.9)

Owner: Brian · Status: **building** · Branch: `feat/loose-ends`

<!-- Status stays building while the pull request is open (knowledge/skills/spec-status.md).
Brian delegated the open questions on 2026-12-05. The Worker recorded the answers. -->

## Player story
"When a job leaves a block, I send a worker who can break it back for that block. I can also send one Miner across a staked patch to tell me about structures and ore it can see, without digging. While any of them work, I glance at the action bar to see how far along the job is."

## Decisions (from Brian, dated)
- 2026-11-12 (CLAUDE.md decision 5): a block no tool can harvest is left, logged, and dug around. The log is what `collect_skipped` goes back for.
- 2026-11-12 (decision 14) and the direct-stand path already on `main`: a worker walks to a known work stand. It does not smooth that path across the hole, and it does not hover or pass through blocks.
- 2026-11-13 (decisions 23 and 25) and the day plan in `character.js`: night pauses a work job and morning picks it up. An order given at night keeps the worker up until that order is done (decision 28).
- 2026-11-15 (decision 32): each role takes only its own jobs. Come, stop, resume, status, drop off, and home stay open to every role.
- 2026-11-29 (teamwork, `team.js`): two workers may share a shareable job. The cap is 2.
- Ranks already on `main` (`character.js`): `noteWork` raises the score for the worker's current role. A higher rank breaks blocks a little faster. Prospecting still uses `oreSightReach`. A scout uses its own, shorter look.

## Decisions (2026-12-05, Worker on Brian's delegation)
Brian asked for answers that make sense in real life and keep the game challenging. The Worker decided:

1. **Report.** A scout reports both structures and ores. The catalog default stays `both`. A player can still narrow `report` to structures or ores.
2. **Size.** A scout box is at most 48 by 48 and 16 blocks tall. The stake still starts at 16 by 16 by 8. Lanes stay 4 blocks apart.
3. **Stake.** A linked Miner's ground tap keeps the menu: "Plan a mine" or "Scout this area".
4. **Who collects.** Any worker whose role uses the tool that block wants, and whose kit can harvest it now, may go back for it. The role that left the block is not required. An older log entry with no `role` is collectable by any role that can harvest it. A Woodcutter cannot collect obsidian, even with a diamond pick in the barrel, because that role does not use a pickaxe.
5. **Teams.** Collect may take a team of 2, and the helper must also be able to harvest the blocks. Scout is solo. A third worker is still refused.
6. **Action bar.** The action bar goes to the owner and the player who gave the order, about once a second. Jobs that show it do not also chat a line at every 10%. Chat stays for the start, the finish, and problems.
7. **The day.** Night, the midday break, and the head-home hour pause a scout and a collect the same way they pause a quarry. Morning resumes them.
8. **Carrying.** The worker carries what it collects. When the inventory is full it walks to the nearest known deposit chest (its home chest or the last chest it used), empties, and resumes. With no chest at all it stops and tells the owner it is full.
9. **Exposed.** A block is exposed when at least one face touches air and the scout has a clear line of sight from the lane it is walking, within 8 blocks (12 for a Master Miner). Nothing is seen through a solid block. This look is not the Miner's tunnel ore-sight.
10. **Unreachable.** A skipped block with no stand, or no path, is retried once on the next trip. After that it is marked unreachable on the log and the owner is told once. Later trips do not try it again.

## Out of scope
- Moving like a villager. That work is already on `main` (`specs/move-like-a-villager.md`).
- Digging during a scout, or breaking a container to see what is inside.
- A Nether scout, ancient-debris quotas, or naming a scout the way a mine sign is named.
- More than two workers on a collect, or a second Miner on a scout.
- A new skin, item, or block.
- Changing how far a Miner follows ore inside a tunnel (`oreSightReach` stays 16, or 24 for a Master).

## Done criteria
1. **Mock tests** (`tools/sim/loose_test.mjs`, in `run.mjs`, exit non-zero on a wrong result):
   - **Collect:** a Digger's quarry leaves obsidian its iron pick cannot harvest, on `crew:skipped`, with `role` Digger. Collect before a diamond pick is refused and names the pick. The same worker as a Miner, still on an iron pick, is refused the same way and is not told the block belongs to a Digger. With the Digger role and a diamond pick, it walks back, the obsidian is gone, the drop is carried, the Digger's rank score goes up, and the log no longer lists that block. The run does not log `[Crew-Blink]` or `[Crew-Inside]`. A Woodcutter is refused even with a diamond pick. A log with no `role` is collected by a Miner who has a diamond pick.
   - **Wrong log:** `job` other than `last` or the saved job id is refused. A worker with no log is refused.
   - **Team:** two Diggers on one leftover list break two obsidian blocks between them. Each block is broken once. A second Miner cannot join a scout.
   - **Carry:** a full inventory empties at the nearer of the home chest and the last deposit, then the worker goes back and carries the block. With no chest, it stops and the owner is told it is full. The block is still there.
   - **Unreachable:** a sealed block is tried once, stays on the log, and the owner is told it will try once more. The next trip marks it unreachable and tells the owner once. A third trip does not try it. The block is still there.
   - **Scout:** a Miner walks a staked box and names an exposed spawner and an exposed diamond. A diamond with no face in air is not named. No block in the box changes type. A Digger is refused and the message names the Miner. `report: ores` does not classify a spawner; `report: structures` does not classify diamond ore. A box of 48 by 48 by 16 is within the limit. One block larger is refused and the message names 48 and 16.
   - **Look:** from the same stand, a Novice Miner does not report an exposed diamond 10 blocks away through air. A Master Miner does. Neither reports one 20 blocks away, or one behind stone.
   - **Day:** `planDay` at noon wants a break for a scout. A collect started by day, then caught by night, is paused for sleep and picked up in the morning, and the block is gone after dawn.
   - **Action bar:** while a quarry and a scout run, the owner's action bar receives lines that name the Quarry and the Scout. The quarry does not emit a `progress` chat line or a "% done." line. Start and finish are still announced.
2. **Scenario test on staging:** one worker collects a logged obsidian after a diamond pick is given and carries it; one Miner scouts a staked box that contains a spawner and an exposed ore and digs nothing. Prints `[Crew-Test] PASS loose-ends`. Not built until layer 2 exists. GameTest stays out of the packs.
3. **Playtest check for Brian:** the action bar is readable and chat is quiet between start and finish; a scout's report matches what you can see from the lane; a full worker walks to the near chest instead of the far one.
4. **No new script errors** in the staging server log over a 30 minute run.

## Touches
- **Files:** `crew_bp/scripts/loose.js`, `catalog.js`, `orders.js`, `commands.js`, `runner.js`, `ui.js`, `marker.js`, `plans.js` (scout outline), `team.js` (`SHAREABLE` includes collect, not scout), `earthworks.js` and `plots.js` (remember a block left for lack of a tool), `guide_pages.js`. No new texture. No manifest change.
- **Saved data:** `crew:skipped` stores `role` when the job that left the block recorded one, and on each block `need`, `tries`, `unreachable`, and `told`. Old logs without `role` still load. `crew:scoutSeen` is a world JSON object of finds already reported for a scout, cleared when that scout finishes. Missing keys need no migration.
- **Player-facing:** CHANGELOG, QA.md, PLAN status, guide pages "Scout and leftovers", the tools page, and teamwork.
- **API:** `Player.onScreenDisplay.setActionBar` from `@minecraft/server` 2.2.0. No beta module.

## Open questions
None. The Worker answered the ten questions on 2026-12-05, on Brian's delegation. The answers are the Decisions section above.
