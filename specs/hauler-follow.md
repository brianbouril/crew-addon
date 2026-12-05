# Spec: Hauler follows you

Owner: Brian · Status: **building** · Branch: `feat/hauler-follow`

<!-- Drafted 2026-12-01 from docs/PLAN.md Later, "Hauler follows you (Brian, Nov 16)".
Brian delegated the open questions on 2026-12-05. The Worker wrote those answers into Decisions.
Status stays building while the draft pull request is open (Brian, 2026-11-27). -->

**Depends on the Hauler already on main** (`specs/hauler.md`, `specs/hauler-supplies.md`): rounds,
the depot, supply trips, cargo slots, `noteWork`, and the day routine. Walking uses the direct
path and the villager path (`specs/move-like-a-villager.md`). Rank uses `noteWork`
(`specs/character.md`). Follow is not a shared job.

## Player story
"I tell my Hauler to follow me, like a tamed wolf. I hand it things as we walk, and it carries them
until I say we're done."

## Decisions (from Brian, dated)
- 2026-11-16 (`docs/PLAN.md`, Later): **Hauler follows you.** "A Hauler can be told to follow a
  player like a tamed wolf, carrying what they hand it."
- 2026-12-05 (Worker, on Brian's delegation of the open questions on this pull request):
  1. **Order.** Menu: **Follow me** and **Stop following**. Slash: `/crew:follow`. A second follow
     from the same player ends it.
  2. **Distance.** It stands within 3 blocks.
  3. **Catching up.** Within 12 blocks it uses the villager path. Past 12 it aims straight. If it
     falls more than 48 blocks behind, or cannot make progress for about 30 seconds, it stops
     where it is, says it lost you, and waits, still following, cargo kept, until you are within
     12 blocks again. It never teleports.
  4. **Cargo.** Handed items stay in cargo until Take or Drop off. Food and torches in those slots
     can be taken back. Chests still go to the depot supply slots.
  5. **Urgent supplies.** An urgent need does not end the follow. It tells the player it is
     following, once, which worker needs what, and keeps following.
  6. **Night.** At dusk it goes to bed unless the follow was ordered at night. Noon and the
     head-home hour do not interrupt.
  7. **Solo.** Follow is not a shared job. A second Hauler cannot join.
  8. **Rank.** A handed stack counts as `delivered` once, when it is handed over. Storing that
     stack at the depot later does not count it again.
  9. **Who.** It only follows a player who can already give it orders.
  10. **A saved round.** Starting a follow pauses the round that was going. Pausing or sleeping
      does not replace that saved round. The round resumes after the follow ends.
- Standing rules that still apply: the Hauler never breaks blocks; workers never hover, pass
  through blocks, or teleport (decision 14); stable Script API only; pack UUIDs and the `crew:`
  namespace stay as they are; come, stop, resume, drop off, and go home stay open to every role.
  A Hauler still refuses dig, forest, field, sift, prospect, and smith jobs. Those roles still
  refuse `haul`, the round orders, `supply`, and `follow`.

## Out of scope
- Any other role following a player.
- Teleporting to the player, or simulating the trip while the Hauler was unloaded (catch-up for
  far-away workers is a separate Later item).
- Taking items out of chests, or out of the player's inventory, except the stack in their hand
  when they tap.
- A carry filter, or refusing named items and shulker boxes the player chose to hand over.
- Changing how a round sorts the depot, except that cargo still in hand when a round runs is
  stored as it is today.
- The LLM bridge. `follow` is in the catalog, so a later bridge can send it. This spec does not
  add the bridge.

## Done criteria
Every one of these must pass before the branch merges. The reviewer checks each.
1. **Mock tests** (`tools/sim/hauler_follow_test.mjs`, in `run.mjs`, exit non-zero on a wrong
   result):
   - **Order:** a Hauler accepts `follow` and follows the player who ordered it. A Digger is
     refused, and the message names a Hauler. The console must name a player. Follow again for the
     same player ends it. A named player is who it follows.
   - **Distance and catch-up:** from 8 blocks away it walks to within 3 and stops. When the player
     moves past 12 blocks, it catches up. No single tick moves it more than 2 blocks, and the log
     has no `[Crew-Blink]`. Past 48 blocks it stops, says it lost you, and stays in follow until
     the player is within 12. The same wait happens if it cannot get closer for about 30 seconds.
     While the player is in another dimension it stays put and says so once, then follows again
     when the player is back.
   - **Cargo:** a tap with an item moves it into cargo and nowhere else. Nothing is lost. The 19th
     stack is refused at Novice. A Master accepts up to 26. A chest still goes to the supply slots.
     A tool goes to cargo, not the kit. `noteWork` of `delivered` rises by the stacks accepted, and
     does not rise again when that handed stack is stored at the depot. Food in a cargo slot counts
     as carried. Ending the follow leaves the items in cargo.
   - **Urgent:** a worker out of torches is named once in chat to the player being followed. The
     job stays `follow`.
   - **Rounds:** with a depot and a pickup chest, a due morning round does not start while it
     follows. A round already running is paused, then picked up after following ends. A night
     during the follow does not replace that saved round. Stop following does not start a round
     during the one-minute hold.
   - **Night:** at dusk it sleeps and in the morning the job is `follow` again, with the same
     cargo. A follow ordered at night stays `follow` (it does not go straight to bed). Worn out, it
     rests, then follows again. `planDay` at noon and at the head-home hour is `none`.
   - **Reload:** the follow job is still its job after it is dropped and loaded again.
   - **Solo:** a second Hauler cannot join a follow. The lead keeps following alone. A player who
     cannot give orders cannot be the follow target. A player who can is followed.
   - **Stop:** Stop ends the follow, does not resume it the next morning, and leaves rounds off
     until Continue.
2. **Scenario test on staging:** one Hauler follows a player along a path, through a door, and
   past a gap it must walk around. Hand it a stack, walk out of range, and see it catch up on
   foot. At dusk it goes home and in the morning it is behind the player again. Prints
   `[Crew-Test] PASS hauler-follow`. Not built until layer 2 exists. GameTest stays out of the packs.
3. **Playtest check for Brian:** does following feel like a wolf (close, not underfoot, catches
   up when you sprint), and is 18 stacks the right amount to hand it before you want a second trip?
4. **No new script errors** in the staging server log over a 30 minute run.

## Touches
- **Files:** `hauler.js` (the `follow` step, give-up, the one urgent line, cargo from a tap,
  handed stacks not scored twice). `catalog.js`, `orders.js` (only a player who can give orders),
  `commands.js` (`/crew:follow`). `ui.js` (Follow me, Stop following, handing an item, take-back of
  cargo food and torches). `main.js` (plain tap on a Hauler). `runner.js` (no new blink while
  following; sleep then resume follow; a saved round is not replaced). `character.js`
  (`follow` stays out of the midday break). `team.js` (follow is not shareable). `guide_pages.js`.
- **Entity and pack:** no new block, item, or skin. The backpack already bulges when it is carrying.
  Pack UUIDs and the `crew:` namespace do not change. No beta module.
- **Saved data:** the live job is `crew:job` with `type: "follow"` and `target: { id, name }`.
  Progress is `crew:state`. A night or a tired rest stores `crew:followHold` (JSON: target, who
  ordered it) and `crew:followResume` (present until it wakes). `crew:handed` is the amount of each
  item already scored at hand-off, so the depot store can skip it. `crew:followUrgent` is the
  shortage already said. No old key is renamed. A follow ordered over a round still uses
  `crew:paused` for that round, and nothing else overwrites it.
- **Player-facing text:** CHANGELOG, QA.md checks, the Haulers guide page, and `/crew:follow` on
  the commands page.

## Open questions
None. Brian delegated them on 2026-12-05, and the answers are in Decisions.
