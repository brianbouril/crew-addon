# Spec: Worker character (v0.8)

Owner: Brian · Status: **building** · Branch: `feat/character`

<!-- Ready 2026-11-28: Brian answered Q1–Q7 in the task, and the evening gathering the same day.
Building on this branch. spec-status.md: a pull request stays at building until it is merged and tagged. -->

## Player story
"My workers feel like people. Each one has a rank I can see on a badge and in its menu, and a personality I can reroll. It greets me when I walk up. I can read the last two weeks in its menu, and what it did while I was away, only there. Around noon they take a short break. Before night, the ones who can get there gather at the bell, talk a little, and head home so they are in bed by dusk. When they have nothing to do they stroll near home, and they glance at me when I walk past."

## Decisions (from Brian, dated)
- 2026-11-13 (docs/PLAN.md, direction): workers are living workers with a home and a daily routine. Orders stay small typed objects. **No x-ray** (workers only know what they uncover). **Home every night.** **Food is optional.**
- 2026-11-12 (docs/PLAN.md): villager-style worker, **one skin per role**.
- 2026-11-14 (docs/PLAN.md, v0.8 item 5): add a head-home hour so they are in bed by dusk, and a midday break. Pausing uses `crew:paused`, the same as night.
- 2026-11-14 (docs/PLAN.md, v0.8 item 6): glance at a player within a few blocks, including while working. With nothing to do, stroll near home instead of wherever they stopped.
- 2026-11-28 (Q1): **each role has its own rank score.** Miner: blocks and finds. Digger: blocks dug. Woodcutter: logs. Farmer: crops. Hauler: stacks delivered. Sifter: pieces sifted. Smith: items smelted, crafted, or repaired (one `smelted` total until the forge exists). Same five names. Changing role keeps the old score and uses the new role's score. Thresholds, retunable: Apprentice 500, Journeyman 2,000, Expert 8,000, Master 20,000. Speed about +5% per rank above Novice. Extra cargo is a Hauler perk: +2 stacks per rank, still inside the 36-slot inventory (Master 26 cargo stacks, 5 supply slots left). A tool worker's carry space does not grow. An old save with no career loads as Novice.
- 2026-11-28 (Q2): **the Master perk is not x-ray.** Master tools take damage half as often (on top of Unbreaking). A Master Miner notices *exposed* ore from farther along open air (16 blocks, plus 8) and still has to see it. A diamond behind one solid block stays put.
- 2026-11-28 (Q3): **midday break is on site when home is far** (the bed is farther than 24 blocks, so the round trip does not fit the break). The Hauler keeps its three rounds and is not pulled off them for the break, the gathering, or the early walk home. The Sifter and the Smith rest at the sieve or the forge. A redstone-powered sieve keeps running. Everyone else still starts home at the head-home hour, and a short walk has them in bed by dusk. come and drop_off finish first. A job given during the midday window runs through that window (it was ordered then); the next noon still pauses work that was already going. An order at night still keeps the worker up (decision 28).
- 2026-11-28 (Q4): **talking is short, rate-limited chat to players within 6 blocks.** A greeting when the owner walks up, and a reaction to a big find or lava, on top of that limit. Today's event messages (`emit`) still reach the owner and the order-giver wherever they are.
- 2026-11-28 (Q5): **the journal keeps 14 days in the menu.** The "while you were away" recap is in the menu only. No chat at login.
- 2026-11-28 (Q6): **personality comes from the worker's id** (favourite for that role, a quirk, and its lines), shown in the menu, and **a reroll button**. Renaming does not change it.
- 2026-11-28 (Q7): **rank shows as a badge** (new art from `make_textures.mjs`, black outline, not painted onto the role skins) **and in the menu.** One skin per role stays. The nametag is unchanged.
- 2026-11-28 (evening gathering, added the same day): in the villager-style day, workers gather before the head-home hour. Workers near the settlement walk to the settlement bell, or near home if there is no bell, mingle, and chat with each other. Those lines are rate-limited and only nearby players hear them. Then they go home so they are in bed by dusk. A worker whose job site is too far to make it in time skips the gathering.
- 2026-11-28 (this task): the Smith is role index 6 on unmerged PR #20 (`feat/smith`). This branch builds for the roles on main. `WORK` and `BREAK_SPOT` already have a Smith row. A follow-up calls `noteWork(e, "smelted", n)` from the forge. The station break applies as soon as `ROLE_LIST` includes Smith.

Clock, retunable, written next to `DUSK` in `life.js`. A flat step is about 7 ticks; "in time" uses 8 ticks a block.

| Window | Time of day | What they do |
| --- | --- | --- |
| Morning work | 0–6000 | The job. |
| Midday break | 6000–7000 | Eat. Home if the bed is within 24 blocks, otherwise on site. Sifter and Smith stay at the station. Hauler keeps the midday round. |
| Afternoon work | 7000–10000 | The job again. |
| Evening gathering | 10000–11000 | Walk to the bell (or home), mingle, chat. Skip it if the walk is over 64 blocks, or the mingle would run past 11000, or the walk from the bell to bed would not fit in 11000–12000. |
| Head home | 11000–12000 | Start for bed. In bed by dusk when the walk is short. Already asleep before dusk, they stay asleep. Hauler keeps the evening round until the usual night rest. |
| Night | 12000–23000 | Sleep, as today. |

## Out of scope
- **Move like a villager** (v0.9): feet, gradual turns, straight lines, path costs. This spec keeps today's A* glide and adds the glance and the home stroll.
- **Hauler supply delivery.** This branch only reads the Hauler's cargo cap. It does not add delivery.
- Chatting with each other all day, and bunkhouses. The gathering's short lines are the exception above.
- Mobs hurting workers.
- The LLM reading the journal. The lines are stored. No `/crew:ask`.
- A new skin per role, or a black outline on the role skins. The badge is a separate texture.
- Smith forging. The row is reserved. The forge code is not on this branch.
- `path.js`. Left alone so `feat/move-like-a-villager` does not have to merge a rewrite.
- Closing leftover-open doors.
- A GameTest pack.

## Done criteria
1. **Mock tests** (`tools/sim/character_test.mjs`, in `run.mjs`, exit non-zero on a wrong result):
   - A new worker is Novice. Scores hit Apprentice, Journeyman, Expert, and Master at 500, 2,000, 8,000, and 20,000. Speed is +5% per rank. Master wear stride is 2. A Hauler's cargo cap is 18 plus 2 per rank, at most 26, and supply slots still fit in 36. A tool worker's carry cap stays 31. Reloading the saved career keeps the rank. An old save with no career keys is Novice.
   - Miner, Digger, Woodcutter, Farmer, Hauler, and Sifter each gain rank only from their own kind of work. `WORK.Smith` is `smelted` and `BREAK_SPOT.Smith` is `station`, so a Smith gains rank from that kind when the role exists.
   - A diamond behind one solid block is still there for a Master Miner. Exposed ore farther than 16 and within 24 is noticed only at Master, and only with a clear line of sight.
   - The same id returns the same favourite and quirk. Another id can differ. Rename does not change it. Reroll does. The menu text shows the rank and the traits, and the menu has "Reroll personality".
   - A nearby owner gets one greeting. A second call in the same approach does not repeat it. A find or lava flavor line is not sent to a player out of range. `emit` still reaches that player. Two flavor lines inside the gap produce one.
   - A day's work writes a journal line. Only 14 days are kept. The away recap lists days after the menu was last opened, and it does not send chat.
   - At 6000 a far digger's job becomes a break and the dig is paused. After 7000 the dig resumes. A near worker's break walks home. A Hauler's plan at 6500 and at 10000 is none. A Sifter's plan is a station break, and the sieve link pauses and comes back.
   - Windows are 6000–7000, 10000–11000, head home 11000, dusk 12000. A worker within reach at 10000 plans a gather. A worker farther than 64 blocks does not. After the gather window the near worker is heading home or in bed. A short walk from 11000 is asleep before the clock reaches dusk.
   - An idle worker far from its bed is walked back toward it. A player within 5 blocks sets `crew:glancing` and the glance holds.
   - An order at night still leaves the worker on that job (decision 28).
2. **Scenario test on staging:** one digger and, if the world has one, a Hauler, over a day: midday pause and resume, gathering or a skipped gathering, in bed by dusk, a journal line, a menu recap. Prints `[Crew-Test] PASS character`. Not built until layer 2 exists. GameTest stays out of the packs.
3. **Playtest check for Brian:** they feel like villagers with a bit of character, without flooding chat or making a far mine spend the day commuting.
4. **No new script errors** in the staging server log over a 30 minute run.

## Touches
- **Files:** new `crew_bp/scripts/character.js`. Hooks in `life.js` (the clock), `runner.js` (routine, glance, break, gather, stroll, rank on a dug block, speed, wear), `workers.js` (badge property), `ui.js` (menu text and reroll), `devmode.js` (set rank, sample journal), `hauler.js` (cargo cap and delivered stacks only), `plots.js` (logs, crops, speed, wear), `sift.js` (pieces sifted, sieve pause hook). Not `path.js`. Not `smith.js` (that file is not on main).
- **Entity:** `crew:rank` int 0–4, client synced, default 0. Badge bone `rankBadge` on the existing geometry. Textures `crew_rp/textures/entity/rank_novice.png` through `rank_master.png`, drawn by `tools/make_textures.mjs`. Role skins are not given a black outline.
- **Saved data:** `crew:career` (scores per role), `crew:journal`, `crew:today`, `crew:shownDay`, `crew:traitSalt`, talk and glance cooldowns. Missing keys mean Novice, an empty journal, and traits from the id. No old key is renamed.
- **Player-facing:** CHANGELOG Unreleased, QA.md Next release, guide page "Ranks and journal" plus the home page, then `node tools/make_guide.mjs`. Dev mode can set Master and fill a sample journal.

## Open questions
None. Brian answered them on 2026-11-28.
