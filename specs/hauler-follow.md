# Spec: Hauler follows you

Owner: Brian · Status: **building** · Branch: `feat/hauler-follow`

<!-- Drafted 2026-12-01 from docs/PLAN.md Later, "Hauler follows you (Brian, Nov 16)".
Brian's only words are in Decisions. Everything under Proposed defaults is a default this
branch implements so the feature can be playtested. Those defaults are still Open questions.
Status stays building while the draft pull request is open (Brian, 2026-11-27). -->

**Depends on the Hauler already on main** (`specs/hauler.md`, `specs/hauler-supplies.md`): rounds,
the depot, supply trips, cargo slots, `noteWork`, and the day routine. It also uses the shared-job
cap (`specs/teamwork.md`), direct and villager walking (`specs/move-like-a-villager.md`), and ranks
(`specs/character.md`).

## Player story
"I tell my Hauler to follow me, like a tamed wolf. I hand it things as we walk, and it carries them
until I say we're done."

## Decisions (from Brian, dated)
- 2026-11-16 (`docs/PLAN.md`, Later): **Hauler follows you.** "A Hauler can be told to follow a
  player like a tamed wolf, carrying what they hand it."
- Standing rules that still apply: the Hauler never breaks blocks; workers never hover, pass
  through blocks, or teleport (decision 14); stable Script API only; pack UUIDs and the `crew:`
  namespace stay as they are; come, stop, resume, drop off, and go home stay open to every role.
  A Hauler still refuses dig, forest, field, sift, prospect, and smith jobs. Those roles still
  refuse `haul`, the round orders, `supply`, and `follow`.

## Proposed defaults (this branch, pending Brian)
These are not dated answers. The done criteria describe this behavior. The same list is the Open
questions.

1. **Order.** Menu: **Follow me**. Slash: `/crew:follow <worker> [player]`. The job is `follow`
   (Hauler only). It follows the named player, or the player who gave the order. From the console
   the player name is required. Follow me again for that same player, **Stop following**, or
   `/crew:follow <worker> stop` ends it.
2. **Distance.** It stands within 3 blocks and turns to face the player. A second Hauler who joined
   stands 3 blocks further back so the two do not stack.
3. **Catching up.** It walks. It never blinks or teleports. Within 12 blocks it uses the villager
   path (straight when the way is clear, dirt paths and roads preferred). Past 12 it aims straight
   at the player (the direct path) and keeps a moving ticking area, the same way a dig does. If the
   player is offline or in another dimension, it waits where it is, says so once, and walks again
   when it can see them.
4. **What they hand it.** A plain tap with an item puts that item in the cargo slots (18 at Novice,
   more at higher ranks, never past the rank cap). Chests still go to the depot supply slots, not
   cargo. A full Hauler takes nothing and says so. **Stop following** does not empty it. The items
   stay until **Take what it carries** or **Drop off** (or the next round, which stores cargo the
   way a round already does). Food and torches in the cargo slots count as carried, so they can be
   taken back. Food and chests in the supply slots stay with the Hauler.
5. **Rounds and supplies.** While it is following, it does not start a round, an extra trip, a tidy,
   or a supply delivery, including an urgent one. A round that was already going is paused and
   picked up when following ends. **Stop following** waits the usual minute (`crew:hold`), then
   returns to rounds. **Stop** ends the follow and leaves rounds off until Continue, Do a round now,
   or Deliver supplies now. Do a round now replaces the follow.
6. **Night and the day.** At dusk, if it was already following, it sleeps like any worker and
   follows again in the morning. The items stay in cargo. A follow ordered at night keeps it up,
   the same as Come here. Noon, the gathering, and the head-home hour do not pull it off follow
   (a Hauler's break is still "rounds", and follow is one of those jobs). Worn out, it rests, then
   follows again. Walking still tires it, a little more when the cargo is full, and a higher rank
   still walks a little faster.
7. **Teams.** `follow` is a shared job. One other Hauler may join (the cap stays 2). A third is
   refused. A Digger cannot join. Two Haulers can also each be given their own follow order; that
   does not make a team.
8. **Rank.** Each stack the player hands over counts as `delivered` through `noteWork`, the same
   kind a stack stored in the depot already counts. The cargo cap is `cargoLimit` (18 Novice, 26
   Master).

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
     has no `[Crew-Blink]`. While the player is in another dimension it stays put and says so once,
     then follows again when the player is back.
   - **Cargo:** a tap with an item moves it into cargo and nowhere else. Nothing is lost. The 19th
     stack is refused at Novice. A Master accepts up to 26. A chest still goes to the supply slots.
     A tool goes to cargo, not the kit. `noteWork` of `delivered` rises by the stacks accepted.
     Food in a cargo slot counts as carried. Ending the follow leaves the items in cargo.
   - **Rounds:** with a depot and a pickup chest, a due morning round does not start while it
     follows. A round already running is paused, then picked up after following ends. Stop following
     does not start a round during the one-minute hold.
   - **Night:** at dusk it sleeps and in the morning the job is `follow` again, with the same
     cargo. A follow ordered at night stays `follow` (it does not go straight to bed). Worn out, it
     rests, then follows again. `planDay` at noon and at the head-home hour is `none`.
   - **Reload:** the follow job is still its job after it is dropped and loaded again.
   - **Team:** a second Hauler can join. A third is refused. A Digger is refused. Both followers
     keep the same player.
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
- **Files:** `hauler.js` (the `follow` step, cargo from a tap, status). `catalog.js`, `orders.js`,
  `commands.js` (`/crew:follow`). `ui.js` (Follow me, Stop following, handing an item, take-back of
  cargo food and torches). `main.js` (plain tap on a Hauler). `runner.js` (no new blink while
  following; sleep then resume follow; a smooth close walk and a direct far walk). `character.js`
  (`follow` stays out of the midday break). `team.js` (`follow` is shareable, cap 2, the helper
  copies the player being followed). `guide_pages.js`.
- **Entity and pack:** no new block, item, or skin. The backpack already bulges when it is carrying.
  Pack UUIDs and the `crew:` namespace do not change. No beta module.
- **Saved data:** the live job is `crew:job` with `type: "follow"` and `target: { id, name }`.
  Progress is `crew:state`. A night or a tired rest stores `crew:followHold` (JSON: target, team id,
  who ordered it) and `crew:followResume` (present until it wakes). `crew:followKeep` is set only
  for the instant a shared follow is paused, then cleared. No old key is renamed. A follow ordered
  over a round still uses `crew:paused` for that round.
- **Player-facing text:** CHANGELOG, QA.md checks, the Haulers guide page, and `/crew:follow` on
  the commands page.

## Open questions
The builder did not treat these as answered. The branch implements the proposed defaults above so
Brian can playtest them. Each one is a one-line change if he wants the other behavior.
1. Is Follow me / Stop following / `/crew:follow`, with a second follow for the same player ending
   it, the right way to start and stop?
2. Is 3 blocks the right distance (6 for a helper)?
3. Is 12 blocks the right line between a villager path and a straight catch-up, and should a very
   long gap give up instead of walking?
4. Should handed items stay in cargo until Take or Drop off, and should food and torches in those
   slots come back out? Should chests keep going to the depot supply slots?
5. Should an urgent supply trip (a worker out of tools or torches) pull the Hauler off follow?
6. Should dusk always send it to bed, even if follow was just ordered at night? Should noon or the
   head-home hour interrupt?
7. Should a second Hauler join a follow (cap 2), or should follow stay a solo order?
8. Should a handed stack count as `delivered` for rank, and should that stack count again when a
   later round stores it in the depot?
9. May it follow any named player, or only someone who can already give it orders?
10. Pause-this-job on a shared follow replaces whatever round was saved under it. Is that acceptable?
