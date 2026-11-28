# Spec: Hauler delivers supplies

Owner: Brian · Status: **ready** · Branch: `feat/hauler-supplies`

<!-- Drafted 2026-11-28. Brian answered every open question the same day (see Decisions,
2026-11-28). Status is ready: the questions are answered. The Smith (specs/smith.md, PR #20)
is not merged; this branch is cut from feat/smith and must merge after that pull request. -->

**Depends on the shipped Hauler** (`specs/hauler.md`) **and the Smith** (`specs/smith.md` on
`feat/smith`, PR #20, not merged). Both need `hauler.js` and `runner.js` (factory rule 9).

## Player story
"My Hauler doesn't only bring ore home. When a worker is running low on torches or food, or a
tool breaks, the Hauler brings what they need from the depot and puts it straight into their
inventory at the job, and it takes the Smith's new tools out to the workers who need them, and
worn tools back to the Smith, so they can keep working."

## Decisions (from Brian, dated)
- 2026-11-16 (`docs/PLAN.md`; `specs/settlement-layer.md`): the Hauler's depot is the settlement's
  central store of raw materials. A Smith takes what it needs from the depot and keeps what it
  makes in its own storage chest. Both count in the settlement ledger.
- 2026-11-18 (`docs/PLAN.md`, Later): **Hauler delivers supplies.** "The Hauler brings torches,
  food and spare tools from the depot to workers running low; with the Smith, it takes the Smith's
  new tools to the workers who need them."
- 2026-11-18 (`specs/hauler.md` Q9): delivering supplies was left out of the V1 Hauler and put on
  the roadmap with the Smith. This spec is that follow-up.
- 2026-11-18 (`specs/hauler.md`): the Hauler still never breaks blocks, never crafts, and keeps
  the same daily routine (home, sleep, energy from walking). It still carries **18 cargo slots**.
  Collection still runs as a **morning, midday and evening** loop of drop-off chests and stake
  pickup points, plus an extra trip when a chest is about 3/4 full. A `haul` job and "Do a round
  now" stay as they are.
- 2026-11-18 and 2026-11-19 (`specs/hauler.md`): **never home chests** for collection: it never
  takes goods from a home chest and never puts collected goods into one. "Never home chests" does
  not stop a Hauler taking its own food from its own home chest at the morning restock. It never
  takes a worker's inventory, kit tools or the torches a worker is carrying.
- 2026-11-27 (`specs/smith.md`): the Smith takes over all tool making. Workers no longer craft a
  replacement at home. On its own, the Smith keeps two wooden tools of each tool-using worker's
  main kind in the forge output chest. A worker may take a replacement that is the best tier
  **not above** the tool it lost (or the lowest, if it never had a tier).
- 2026-11-27 (`specs/smith.md`): delivery was out of the Smith. Workers walked to the Smith's
  chest. This spec changes that when a Hauler is present (2026-11-28, below).
- 2026-11-28 (Brian): **Where supplies go.** Straight into the worker's inventory at the job
  site. Not the drop-off chest. Not the home chest.
- 2026-11-28 (Brian): **When.** On the three daily rounds (morning, midday and evening), plus an
  urgent trip when a worker is out of tools or out of torches. If a collection round is in
  progress, the Hauler finishes the chest it is at, then goes. Items already picked up still
  reach the depot. A collection round is not abandoned mid-chest.
- 2026-11-28 (Brian): **Running low.** Under 16 torches, under 2 food, or no spare of the main
  tool. Top them up to 64 torches, 8 food, and one spare of the right kind, at a tier they are
  allowed to take. Out of tools means none of the main kind. Out of torches means none. The main
  tool is a Miner's pickaxe, a Digger's shovel, a Woodcutter's axe, a Farmer's hoe.
- 2026-11-28 (Brian): **A broken tool.** If the settlement has a Hauler, the worker waits and the
  Hauler brings a replacement from the Smith's output chest or the depot. If there is no Hauler,
  the worker still walks to the Smith's output chest. If there is no tool anywhere, the worker
  waits and says so. It does not craft one at home.
- 2026-11-28 (Brian): **Sources.** Torches, food and spare tools from the depot, then other
  settlement storage if the depot is out. New tools from the Smith's output chest. Worn tools go
  back to the Smith for repair (damaged tools left in a worker's drop-off, of a kind that worker
  uses, and damaged tools of those kinds that a round has already put in the depot). Never a home
  chest. Never a worker's kit or the inventory they are already carrying.
- 2026-11-28 (Brian): **Kinds and the order.** Only torches, food and tools. Woodcutters and
  Farmers still restock saplings and seeds from their home chests in the morning. Add a "Deliver
  supplies now" order and `/crew:supply`, like "Do a round now". Only a Hauler accepts it.
- 2026-11-28 (Brian): **Missing supplies.** When the depot, other settlement storage, and the
  Smith's chest have none of what is needed, the Hauler says so once, does not invent items, and
  retries on a later trip.
- 2026-11-28 (Brian): **Who gets a tool.** A Hauler, a Sifter, or a Smith is not given a stock
  tool. Tool-using workers only, and never a tier above the tool they lost (or above the tool
  they are holding, when this is a spare). No tier recorded means the lowest tier only.

Standing rules that still apply: stable Script API only; never change pack UUIDs or the `crew:`
namespace; the hard role split (the Hauler still refuses dig, forest, field, sift, prospect and
smith jobs; those roles still refuse `haul`, the round orders, and `supply`); come, stop, resume,
drop off and go home stay open to every role.

## Out of scope
- Hauler follows a player (roadmap, Brian Nov 16): a separate later spec.
- Teamwork between two Haulers, and the depot as a building (Builder).
- Catch-up for a Hauler that was unloaded far away.
- Changing how collection rounds sort and which chests they visit, except the urgent detour
  above (finish the current chest, then deliver, and items already picked up still reach the depot).
- Workers crafting tools at home (already removed by the Smith).
- A carry filter, custom supply lists, and role-specific plant supplies (saplings, seeds, bonemeal).
- The LLM bridge.

## Done criteria
Every one of these must pass before the branch merges. The reviewer checks each.
1. **Mock tests** (`tools/sim/hauler_supplies_test.mjs`, in `run.mjs`, exit non-zero on a wrong
   result):
   - **Delivery:** a worker under 16 torches, under 2 food, or with no spare main tool receives
     torches, food and/or a spare tool straight into their inventory, topped toward 64 torches,
     8 food, and one spare. Totals before equal totals after: nothing is lost or duplicated. The
     Hauler never carries more than 18 cargo slots.
   - **Smith's tools:** with a linked forge, a new tool in the Smith's output chest is taken to
     the worker who needs it. The worker does not take a tier above the tool it lost. A Hauler,
     Sifter or Smith is not given a stock tool.
   - **What it must not touch:** it never takes from a home chest, never puts collected goods
     into a home chest, and never takes a worker's inventory, kit tools or the torches a worker
     is already carrying. Collection rounds, pickup points and depot sorting still behave as in
     `specs/hauler.md`.
   - **Worn tools:** a damaged tool of a kind that worker uses, left in that worker's drop-off,
     is taken to the Smith's output chest. The worker's own kit is not taken.
   - **Missing supplies:** when the depot and the Smith's chest have none of what is needed, it
     says so once, does not invent items, and retries on a later trip.
   - **Schedule:** the morning, midday and evening rounds also deliver. An urgent trip runs when
     a worker is out of tools or out of torches. A collection round in progress is not abandoned
     mid-chest; items already picked up still reach the depot.
   - **Reload:** a delivery mid-trip survives a reload with nothing lost.
   - **Orders and roles:** existing Hauler orders still work. "Deliver supplies now" and
     `/crew:supply` are accepted only by a Hauler. Come, stop, resume, drop off and go home still
     work. After Stop, it starts no deliveries on its own until Continue, Deliver supplies now,
     or Do a round now.
2. **Scenario test on staging:** one Hauler, one Miner at a distant entrance chest, a depot with
   torches, food and a spare tool, and a Smith with a tool in the output chest. The Miner runs
   low and gets the supplies and the tool without walking home to craft. Prints
   `[Crew-Test] PASS hauler-supplies`. Not built until layer 2 exists. GameTest stays out of the
   packs.
3. **Playtest check for Brian:** with a Miner in a mine and a Hauler at the depot, does a broken
   tool or a low torch count get restocked in time, and does the Hauler still keep the depot
   sorted?
4. **No new script errors** in the staging server log over a 30 minute run.

## Touches
- **Files:** `hauler.js` (delivery trips, sources, worn-tool return, status). `runner.js` (wait
  for a tool: with a Hauler, stay and wait; with none, keep the walk to the Smith's chest; remember
  the tier of a tool that just broke). `catalog.js`, `orders.js`, `commands.js` (`supply`,
  `/crew:supply`). `ui.js` (Hauler menu: Deliver supplies now). `guide_pages.js` (Haulers, the
  Smith, prospecting, commands). Not `smith.js`: the output chest is read, not rewritten.
- **Entity and pack:** no new block or skin. The pack UUIDs and the `crew:` namespace do not
  change. The backpack already bulges when the Hauler is carrying.
- **Saved data:** delivery progress lives in the existing job / paused properties on the Hauler
  (`crew:job`, `crew:state`, `crew:paused`), the same way a collection round does. No old key is
  renamed. A mid-trip reload uses that state. Stop uses the existing `crew:haulOff` rule. The tier
  of a tool that just broke is `crew:lostTier` (a number) and `crew:lostKind` (a string) on that
  worker, so a Hauler can choose a legal spare after a reload. `crew:supplyTold` on the Hauler is
  the list of shortages already announced. `crew:urgentDone` is the out-of-tools / out-of-torches
  set already answered, so it does not loop the same urgent trip.
- **Player-facing text:** CHANGELOG, QA.md checks, the Haulers guide page, a note on the Smith
  page and the prospecting page that a Hauler brings the replacement when the settlement has one,
  and `/crew:supply` on the commands page.

## Open questions
None. Brian answered them on 2026-11-28 (see Decisions).
