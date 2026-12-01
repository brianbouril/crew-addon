# Spec: Teamwork

Owner: Brian · Status: **building** · Branch: `feat/teamwork`

<!-- 2026-12-01: main is e0a22ba and already contains earthworks, the Smith, Hauler
supplies, worker character, and villager-style movement. Brian (art-director)
said this build shares Digger earthworks jobs as well as quarries, Woodcutter
and Farmer plots, and two Miners on one prospect. The linked worker leads.
Helpers join from the confirm list, Add a helper, or /crew:join at any time.
Claiming stays dynamic with 3-block separation. TEAM_MAX is 2. One worker
stopping does not stop the other. A short chest or tool trip keeps the strip.
The whole team goes home at night. On a prospect the lead cuts the shaft and
the trunk, the helper takes whole right-hand branches, and a vein is claimed
whole. Known dig stands keep direct pathing (walkTo's toStand / noShortcut).
path.js is not edited. noteWork runs for the worker who did the team block.
The follow-up notes below that said to wait for #28 are superseded for this
branch because those jobs are on main. -->

<!-- Drafted 2026-11-29 from docs/PLAN.md "Later: Teamwork" (Brian, Nov 17), CLAUDE.md
rule 8 and decisions 14, 16, 18, 32, specs/_TEMPLATE.md, the job and order code on
main (catalog.js, orders.js, runner.js, plans.js, plots.js, marker.js, ui.js,
commands.js, prospect.js, path.js, settlement.js), and specs/earthworks.md on
feat/earthworks (draft PR #28). Open questions Q1–Q5 answered by Brian on
2026-11-29 (art-director). Status is ready (CLAUDE.md rule 8 / specs/_TEMPLATE.md).
Remaining small details are Worker defaults, reversible and low impact. Nothing
under Decisions is a guess. -->

**Builds from `main`.** Do not stack this on the open draft pull requests: #20
Smith (`feat/smith`), #23 Hauler supplies (on smith), #25 movement, #26 character,
or #28 earthworks. Those stay independently mergeable (factory rule 9: do not
share those files while those reviews are open).

Teamwork is a generic split layer (new `crew_bp/scripts/team.js`) that any
shareable job can hook into. On this branch it hooks the shareable jobs that
already exist on `main`: `quarry`, `prospect`, `forest`, and `field`.
Earthworks jobs (`flatten`, `fill`, `clear_site`, `trench`, `moat`, `terrace`,
`path`) live on unmerged `feat/earthworks`. This branch does not copy or
restack that work. After #28 merges, a small follow-up adds those job types
to the shareable set (`workColumns` in `earthworks.js` is already the right
work-item list; paths use route segments). Until that hook lands, two Diggers
can already share a quarry.

Stacking this on `feat/earthworks` instead would put earthworks in the first
teamwork pull request, but it would also block this branch until #28 merges and
would touch the same files that review is already on. Building the generic
layer on `main` keeps #28 independently mergeable, and the earthworks hook is
a short follow-up.

## Player story
"I stake a job the way I already do, start it with one worker, and add a
second of the same role to help. Two Diggers share a quarry, two Miners
share one mine, or two Woodcutters work one forest, in about half the time.
They don't dig the same block or get in each other's way. If one goes to
fetch a tool or is sent away, the other keeps going and finishes what is
left."

## Decisions (from Brian, dated)
- 2026-11-12 (CLAUDE.md **14**): workers never hover or pass through blocks.
  Teamwork keeps that rule: a helper walks by A*, stands only on a floor with
  2 blocks of air, and never steps into a hole a teammate is still cutting or
  onto the block a teammate is standing on.
- 2026-11-12 (**16**): stopping keeps an unfinished dig as paused
  (`crew:paused`); Continue, `/crew:continue` or `resume` picks it up. A new
  dig order replaces it. Teamwork uses the same pause and resume, at team
  level: see Design.
- 2026-11-12 (**18**): never break a block no tool can harvest; leave it, log
  it, dig around it. A team does not assign a teammate to "finish" a block
  another left for that reason; it is skipped for everyone.
- 2026-11-13 (`docs/PLAN.md`): home every night. A team does not keep a night
  shift. Food is optional and restores energy, the same as today. No x-ray:
  a Miner still only knows ore it has uncovered. Vein rules below do not
  scan through stone.
- 2026-11-15 (**32**, `docs/PLAN.md` v0.5): a **hard split**. A worker's role
  decides which orders it takes, and it refuses the rest with the usual
  message. Teamwork does not mix roles: a Miner cannot join a Digger's quarry
  or flatten, a Woodcutter cannot join a field, a Hauler cannot join a dig.
  `come`, `stop`, `resume`, `status`, `drop_off` and home stay open to every
  role. `join` / `leave` are open to every role to issue, but they still
  refuse when the lead's job is not that worker's role.
- 2026-11-17 (`docs/PLAN.md`, Later): **Teamwork:** "two or more workers of
  the same role split one staked job, e.g. two Diggers level an area together
  in half the time."
- 2026-11-17 (`docs/PLAN.md`, Later): **Contractor mode** (Phase 3) is a
  later feature: multi-step plans, several workers splitting one *goal*, an
  approval step before big jobs. This spec is only same-role workers on one
  already-typed job. Mixed-role crews and multi-step plans stay out of scope.
- 2026-11-15 and 2026-11-28 (`specs/earthworks.md`): earthworks are Digger
  jobs, staked like a quarry, and list Teamwork as out of scope for that
  branch. This spec is that later feature. Earthworks defaults already
  decided (target Y, spoil order, build-column rule, dry moats, terrace and
  path geometry) are not reopened here.
- 2026-11-27 (`specs/miner-prospecting.md`): one shaft and one entrance per
  mine; a 64-block claim; a 2-wide trunk with 1-wide branches and 2 solid
  blocks between them; optional quota; paid wooden entrance; overworld only;
  wall veins dug and filled, no x-ray. Teamwork does not reopen those
  decisions. Two Miners share that same claim and entrance; they do not get
  a second shaft or a second sign.
- 2026-11-29 (Brian, art-director, Q1–Q5):
  - **Jobs (Q1, option D):** this version shares **Digger area jobs**
    (quarry now; earthworks too once #28 merges), **Woodcutter and Farmer
    plots**, **and two Miners on one prospecting claim**. Not Hauler rounds,
    Sifter, or Smith.
  - **Forming (Q2, option A):** start with the linked worker as you do now,
    then add a helper from the confirm screen or from Add a helper on the
    lead's menu. A helper may also join later. `/crew:join <helper> [lead]`.
  - **Split (Q3, option A):** dynamic claiming. Each worker takes the
    nearest free strip, column, tree, or (for a mine) branch that is a few
    blocks from their teammate, and releases it when they finish or leave.
    No fixed halves. They never stand on the same block.
  - **Cap (Q4, option B):** **2 only** (the lead and one helper). A third
    worker is refused.
  - **Stops (Q5, option A):** the other keeps working. A helper who is only
    dropping off or fetching a tool keeps their current strip until they
    get back. A helper who is stopped, dismissed, or sent away releases it.
    At night the whole team goes home and resumes together in the morning.
    If the last one leaves, the job pauses.
- Standing rules that still apply: stable Script API only
  (`@minecraft/server` 2.2.0, `@minecraft/server-ui` 2.0.0); never change
  pack UUIDs or the `crew:` namespace; no beta modules; one worker still
  starts from the linked Survey Stake; the per-player / per-settlement
  worker cap (`crew:cap`, default 6) is unchanged; the world still has 10
  ticking areas.

## Design

### What ships in this version
A team is **two** workers of **the same role** on **one** already-staked
job (the lead and one helper). They share one plan, one deposit, one
progress percentage, and a pool of work items. Each worker claims one
item at a time, does it, and takes the next free one. The job finishes
when no items are left, the same way a single-worker job does.

Shareable in this version:

- **Digger, now:** `quarry` (alias `mine_area`), and the earthworks jobs
  that are on main: `flatten`, `fill`, `clear_site`, `trench`, `moat`,
  `terrace`, `path`. A column from `workColumns` (a path segment of 8)
  is one claim. Cut-and-fill order, the build-column rule, ramps, and
  spoil rules stay as `specs/earthworks.md`. Remembered spoil for a team
  is a shared pool (4 stacks) so one Digger can fill with dirt the other
  just cut.
- **Woodcutter and Farmer, now:** `forest` and `field`. The plot stays
  ongoing: the team scans, claims trees or crop patches, sleeps at night,
  and starts again in the morning. See Forests and fields below.
- **Miner, now:** `prospect`. Two Miners share one claim, one entrance,
  and one shaft. See Shared prospecting below.

Not shareable:

- **Hauler** rounds and `haul` / `haul_now`. A route is already one
  Hauler's loop. Two Haulers are two routes, not one split job.
- **Sifter** and **Smith.** One sieve or one forge, one worker on duty.
- `come`, `drop_off`, `rest`, and other non-area jobs.
- Offering `branch_mine` as a player order (it stays hidden). Prospecting
  still builds on that geometry.

The hard role split is unchanged. Starting or joining a job the worker's
role does not take is refused with the existing `roleRefusal` message.

### How a team is formed
Starting a job stays as it is today: the Survey Stake is still linked to
**one** worker, and confirm still offers "Start this quarry with Alice
now?". What is new:

- On that confirm screen, if there is at least one other **idle**,
  same-role worker you can command, a second button offers "Start with
  Alice and a helper…". You pick **one** helper (the cap is 2, so this
  is a list, not a multi-tick checklist). The linked worker is the lead
  and is always on the team.
- On a worker already doing (or paused on) a shareable job, the menu gets
  **Add a helper** while the team has a free slot. The list is the same:
  idle, same role, you can command them, not already on this team. The
  pick joins immediately and walks to the job. Once the team is two, the
  button is hidden (or refused with the cap named).
- An idle worker of that role can open **Join a job** and pick an active
  (or paused) shareable job of that role you can command that is not
  already a pair.
- A helper may join a job that is already under way, not only at the
  start, as long as the lead is still alone.
- `/crew:join <helper> [lead]` does the same thing. If `lead` is omitted,
  the helper joins the job of the worker your stake is linked to. Refused
  when the lead has no shareable job, the helper is the wrong role, the
  helper is busy on a different job, or the team is already two.
- `/crew:leave <worker>` takes that worker off the team (same as Stop on
  one helper; see below).

No auto-join. Nearby idle workers do not walk over on their own. The one
linked-stake model does not change: the stake stays a remote for the lead;
you do not link it to a whole team.

### How the work is split
**Dynamic claiming**, not a fixed half and half. Workers work at different
speeds (tool tier, trips to the chest, a helper who joins late), so a
static strip would leave one idle while the other finishes a larger half.
Claiming also means that when someone leaves, what they had not finished
is just another free item.

A **work item** is a small, exclusive piece of the plan:

- **Quarry:** a short run of cells in the current top incomplete layer
  (default 8 cells along the existing serpentine, or whatever is left in
  that row). The team does not start the next layer until the one above
  is done, so one worker never undermines another. Already-dug cells are
  skipped without walking to them, the same as today's quarry restart.
- **Earthworks (follow-up):** a column from `workColumns` (flatten, fill,
  clear site, trench, moat, terrace). A path is a short segment of the
  route ribbon (default 8 cells along the line). Cut-and-fill order,
  the build-column rule, ramps, and spoil rules stay exactly as
  `specs/earthworks.md`.
- **Forest:** one tree, including its leaves, logs, and the replant on
  its stumps (see Forests and fields).
- **Field:** a short run of tiles from the shared field queue (default
  8), or one water channel (see Forests and fields).
- **Prospect:** a shaft flight, a short trunk run, a whole branch, or a
  whole uncovered vein (see Shared prospecting).

Each worker claims the **nearest free** item that is at least **3 blocks**
from the teammate's current claim (centre to centre, ignoring Y for
columns). If nothing is that far, they take the nearest free item anyway
(the leftover). Prospecting adds a side preference on top of that (left
vs right branches) so they stay on opposite walls of the trunk when they
can. The claim is exclusive until they finish it, release it, or (in the
cases below) keep it while they step away briefly.

They never break, fill, or stand on the same block. They never stand in
a column, branch, or trench cell a teammate still has claimed. If a walk
would end on a teammate's claim or on a teammate, the walker waits a
moment and pathfinds around; if they are stuck for about 5 seconds, they
release the item (unless they are only dropping off or fetching a tool)
and claim a different one. Decision 14 still holds: no hovering, no
shortcuts through blocks.

A block no tool can harvest, a protected block, a liquid, or a
build-column skip is marked done-for-everyone and not re-claimed.

### Shared prospecting
Two Miners share **one** `prospect` job: one claim square (`CLAIM_RADIUS`,
default 64), one paid wooden entrance, one shaft, one entrance chest, one
optional quota, and the same level list already saved on `crew:mine.levels`.
They do not open a second entrance, spend a second 8 planks, plant a
second sign, or start a second shaft. The existing prospecting decisions
(overworld only, home column of 8, no x-ray, 2-wide trunk, 1-wide
branches, 2 solid blocks between branches, lava sealed or left, keep
everything) stay as they are. `branch_mine` stays hidden.

**Who builds the entrance.** The lead builds it at the start, exactly as
a solo Miner does today (wood from the home chest or a deposit, or a
chest the player already placed). The helper waits beside the entrance,
not in the shaft column, until the first flight is walkable. If a helper
joins a mine that is already under way, they walk to that same entrance
and use the same chest. `crew:mine` (name, number, chest, quota, handoff)
stays on the lead and is copied onto the team record; the helper's
`crew:lastDeposit` points at the same entrance chest. The home chest is
still not the ore chest.

**Shaft and levels.** Only **one** Miner cuts the shaft at a time, and
that is the lead while the lead is still on the team. The helper never
stands on a tread being cut and never starts the next flight. Levels
still run shallowest first. The lead may begin the shaft down to the
next level only when the helper is off the stair and off the shaft
column (the helper may still be finishing far branches of the current
level; that does not undermine the shaft). The next level's trunk is
not claimed until that flight is finished. If the lead leaves, the
helper may claim the shaft and the trunk so the mine can be finished.

**Trunk.** The trunk stays 2 wide. Only **one** Miner cuts a given
level's trunk at a time (they would crowd each other in two lanes). The
trunk is claimed in short runs (default 8 cells) so progress is saved
the usual way, but a second Miner does not take a trunk run on that
level while the first still holds one. Trunk torches are placed only by
the Miner cutting the trunk, on the existing spacing.

**Branches.** A work item is **one whole branch** (the 1-wide, 2-tall
tunnel from the trunk to its far end, up to the claim range). A branch
becomes claimable only when the trunk has already been dug through that
junction **and** at least the next 2 solid blocks of trunk beyond it, so
the brancher never walks into the trunk face or thins a wall the trunk
cutter still needs. The lead prefers **left-hand** branches (the side
opposite the trunk's extra lane); the helper prefers **right-hand**
branches. If their preferred side has no free, already-opened branch,
they take the nearest free branch on the other side. They never stand
in the same 1-wide branch. The 2 solid blocks between neighbouring
branches stay; a Miner does not cut through that wall to reach a
teammate's branch.

This is a different *assignment* than the solo "trunk to the far end,
then branches from the far end back" order, and only applies when a
helper is on the mine. A solo Miner keeps today's order. When a helper
is present, branches can start as soon as their junction is safely
open, so the helper is not idle for a 64-block trunk.

**Veins and cave ore.** After each tunnel step, ore touching the tunnel
is still followed, up to 32 connected blocks, and each hole is filled,
exactly as today. No x-ray: only ore uncovered by a tunnel or visible
through air that Miner just opened. To keep two Miners out of the same
vein:

- The Miner who first uncovers a cell of a connected ore group **claims
  the whole vein** (the same flood fill, cap 32). The teammate does not
  start that group, even if they can see another block of it from the
  other side of a wall or from a cave opening.
- Cells the plan will dig later (`inProspectPlan`) and blocked cells
  (home column, claim edge, entrance) are still left alone.
- A vein must not undermine a teammate: never dig a block that is the
  floor, stair tread, or trunk floor a teammate is standing on, and
  never enter a 1-wide hole the teammate already occupies. Those ore
  blocks wait until the teammate has moved, then the claim-holder may
  take them.
- Each Miner fills the holes they opened, from their own remembered
  spoil and then what they carry. Do not leave a hole in a teammate's
  floor.
- Lava in a block either of them was going to dig is sealed with
  cobblestone they are carrying, or left in place, as today. The other
  treats that cell as done and does not also swing at it.

**Quota.** The count is shared on the team (`quotaGot`). Either Miner
digging a block of the quota ore increments it. When the quota is
reached, both finish the block or vein they are already on, walk to the
entrance chest if they are carrying ore, and the job ends once for the
team. They do not start a new branch or shaft after the quota hits.

**Travel, chests, and tools.** Both use the same stair and the same
entrance chest, and take turns: only one stands at the chest or on a
given tread at a time; the other waits at the level landing or beside
the chest. A Miner who is only dropping off, fetching a pickaxe, or
crafting a replacement at their own home (the Nov 14 rule) **keeps**
their current branch or vein claim until they get back. Torches are
placed by the Miner cutting that tunnel; they do not share a torch
count.

**Progress and "mined out".** The shared percent is planned tunnel work
(shaft, trunk, and branches) done over the plan total, the same
denominator a solo prospect uses. Veins are extra and are reported in
`ore_from_walls` as today (summed for the team). The mine is mined out
when no unclaimed shaft, trunk, or branch items remain and no claimed
vein is still in progress. `job_done` fires once.

**Safety, in short.** No two Miners on the same shaft flight, the same
trunk face, or the same branch. No digging the floor or stair the
teammate is standing on. No cutting through the 2-solid spacing. No
second entrance or second claim. Home column, liquids, and protected
blocks stay skipped for both.

### Forests and fields
Two Woodcutters may share one `forest`, and two Farmers may share one
`field`. The plot is still the staked box you already marked (max
64 × 64, 48 tall), still ongoing, and still uses one deposit chest.
Natural-trees-only, always-replant, leave-and-report beehives, "plant
what the player provides," water-channel and bonemeal rules, and "do
not step on crops" are unchanged. The hard role split is unchanged: a
Farmer cannot join a forest, a Woodcutter cannot join a field.

**One shared scan.** The team runs a single scan per pass (the existing
`forestQueue` / `fieldQueue`) and stores that queue on the team, not
one copy per worker. When the queue is empty they dump if needed, then
share one watch timer and one rescan, so they do not invent two
competing lists of the same trees or tiles.

**Forest claims.** A work item is **one tree**: its leaves and logs
(top down, as today) and the replant on its stumps. The Woodcutter who
claims the tree finishes it, including the replant, so two workers
never cut the same trunk or plant on the same stump. If that Woodcutter
leaves mid-tree, the claim is released and the partner may take the
remaining breaks and the replant. Beehives next to a tree are reported
**once** (the first worker whose scan noticed them) and are never
broken. Built wood without leaves is still not a tree.

**Field claims.** A work item is a short run of tiles from the shared
queue (default 8): till, plant, harvest, or bonemeal as that pass
requires. A **water channel** is one work item for the whole channel
line (the existing every-9-blocks layout), so both Farmers do not place
water in the same ditch. They never till, plant, or harvest the same
tile, and they still path around crops. If one is short of seeds,
saplings, bonemeal, or water, they skip those actions the way a solo
worker does and say so; the partner may keep working tiles they *can*
do. The plot is not paused just because one Farmer ran out of seeds.

**Chests and night.** One deposit, with the same take-turns rule as
other team jobs. At night both go home; in the morning they resume the
same plot together and start a fresh shared scan. `keep` and the
morning restock from each worker's own home chest stay as they are
(saplings, seeds, and so on are not shared from the partner's kit).

### Shared spoil, the deposit, and chests
One deposit chest for the whole team (the one the lead's order already
named, or the mine entrance chest). Workers take turns at that chest:
only one stands at it at a time; the next waits beside it, then steps
up. They do not stuff the same slot at once.

For earthworks (follow-up): remembered spoil is a **team pool**, not
one list per Digger, so dirt one of them just cut can fill a hole
another is standing at. Same-job spoil still comes first, then what
that worker carries, then the deposit, then the team pauses and asks
for fill (`need_fill`), as already decided. While one helper walks to
the deposit for fill, the other may keep cutting (which adds to the
pool). The pause lifts as soon as either of them can fill again.

`keep`, pace, and torch rules are unchanged. Torches a worker carries
are still placed by that worker; teammates do not share a torch count.

### Team size
**2 only:** the lead and one helper. A third worker is refused with a
short message that names the cap ("This job already has two workers").
Add a helper and Join a job are hidden or refused once the team is a
pair. The settlement worker cap (`crew:cap`, default 6) is separate and
is not changed.

### When one leaves, sleeps, or runs out of tools
- **The other keeps working.** The job is not paused just because one
  helper stepped away.
- **Dropping off or fetching a tool** (or waiting at the chest for one,
  walking home for one, or a Miner crafting a replacement pickaxe): that
  worker **keeps** their current claim, so the teammate does not take a
  half-cut column, branch, or tree. When they get back they finish it.
  If they are dismissed, or you give them a different job, the claim is
  released first.
- **Stop** (`/crew:halt`, the menu's Stop) on **one** worker: that
  worker leaves the team and goes idle. Their claim is released. The
  other continues. Chat: "Bob left the quarry; Alice is still on it
  (42%)." If they were the last one, the job pauses the way a solo job
  does today (`crew:paused` on that worker, team record marked paused).
- **Pause this job** (new menu button on any member of a pair, and a
  settlement Stop that hits the team) pauses **both**, keeps the team
  together, and holds every claim. Continue or `/crew:continue` or
  `resume` on **either** member resumes both. A helper who already left
  is not pulled back.
- **A new dig or plot order** to a member takes them off the team first
  (today's "a new dig replaces a paused one"), then starts the new job.
  `come` and `drop_off` also take them off, the same way they pull a
  worker off a solo dig; the other keeps the shared job.
- **Night:** both go home and sleep, as every worker already does.
  Claims are held on the paused team. In the morning they resume
  together, the way a solo dig already picks back up. No night shift.
- **Midday break and the dusk gathering** (after #26 character merges,
  not this branch): the team follows those rules as a pair (on-site
  break when home is far; gather at the bell from 10000 to 11000). Until
  then, only today's routine applies.
- **Unloaded or dismissed:** if a member's chunk unloads, their claim is
  held until they load again or are forgotten. If they are dismissed or
  the registry drops them, the claim is released and they are removed
  from the team. If that was the last member, the job pauses.
- **Out of fill or path materials** (earthworks follow-up): team-wide
  `need_fill` / `need_path` as above; Continue after you top up the
  deposit, same as a solo Digger.

### Progress, status, and events
One progress percentage for the team, from work items done (and, for a
quarry, already-air cells skipped) over the plan total. It is the same
number on both members and in the settlement roster. A prospect also
shows the shared quota count when one is set.

Status examples:

- "Quarry 42% · Alice and Bob"
- On Alice: "Quarry 42% with Bob, cutting the west side"
- A helper fetching a tool: "Quarry 42% with Alice, fetching a tool"
- "Prospect 30% · Alice and Bob, quota 4/16 diamonds"
- "Forest · Alice and Bob, cutting"
- Paused team: "Quarry 42% paused · Alice and Bob"

`status` and the worker menu show the shared percent, who is on the
team, and what that worker is doing (cutting, dropping off, waiting for
a tool, walking in, following a vein).

Events stay the existing names. `job_started` includes the member names
and a `team` id. `progress` fires every 10% **once for the team**, not
once per worker. `job_done` fires when the last item is finished, from
the worker who closed it, and names the team. `tool_broke`, `stuck`,
`hazard`, `need_fill`, and quota-met still come from the worker who hit
them. `[Crew-Event]` JSON is unchanged in shape, with optional `team`
and `members` fields so a later LLM bridge can see the crew.

### Persistence and reload
A team is saved on the world so a reload does not split the job or
double-assign a column, branch, or tree.

- World dynamic property `crew:teams`: a map of team id to `{id, type,
  params` (including geom, deposit, keep, and for a prospect the mine
  name, chest, levels, quota, and `quotaGot`), `members` (id and name),
  `claims` (worker id → work-item id, including any vein claim),
  `queue` (the shared forest or field pass, when that is the job),
  `paused`, `by`}`. If that blob would get near the 32,767-character
  limit, split to one property per team (`crew:team:<id>`) and keep only
  the id list in `crew:teams`. No existing key is renamed.
- Each member's `crew:job` points at the team (`teamId`) and still has
  its own unique `id` (for a following ticking area if one is needed)
  and its own personal step state (`st`: phase, walk, tool wait). The
  shared geom and mine metadata live on the team record so they are not
  copied twice. The lead still holds `crew:mine` as today.
- Finished work is **not** stored cell by cell. On resume or reload it
  is inferred from the world, the way a restarted quarry already skips
  air and already-dug cells (`restart_test`), and the way a forest
  rescan only sees trees still standing.
- Current claims (and a prospect's shared `quotaGot` and any in-flight
  vein) are stored, so the two workers do not pick the same column,
  branch, or tree after a reload, and a quota does not reset.
- Old saves have no `crew:teams` and load as they do today. No
  migration function. A team whose lead and helper are both gone is
  dropped on load.

### Ticking areas and load
The world still allows 10 ticking areas. Today each working worker tries
to hold a following circle named `crew_<job.id>` (radius 2 chunks), and
if the limit is hit the job only runs while a player is near.

For a team, the first choice is **one shared area for the job**, named
`crew_team_<teamId>`: a box over the plan (the quarry, plot, or claim
footprint, plus an 8-block margin) so two workers on one job use **one**
of the 10 slots, not two. If that command fails (the box is larger than
the server will accept, or no slot is free), fall back to today's
per-worker following circles, each named `crew_<memberJobId>` so the
names never clash.

If no area is free, a helper without one works only while a player (or
the teammate's area) keeps their chunks loaded, and may say once that
they are waiting for a free work area, the way a Hauler already does.
Starting a team is not refused just because areas are tight.

Areas are removed when the team job is done, when the last member
pauses, and when a fallback per-worker area's owner leaves the team.
Reload must not leak names; a stale `crew_team_*` from a missing team
is removed on load.

Catch-up for far-away workers (PLAN, Later, Nov 16) is **not** this
branch. An unloaded teammate simply holds their claim until they load.

### Orders, menus, and commands
New catalog jobs, no `roles` list (every role may issue them; dispatch
enforces the rest):

- `join` — params: `lead` (worker name, optional; default is the linked
  worker). Joins that worker's current or paused shareable job.
- `leave` — no params. Leaves the team. The same effect as Stop on one
  helper; kept so a script or a later LLM can say "leave" without
  stopping a solo job by mistake. On a worker who is not on a team,
  `leave` says they are not on one and does nothing else.

New and extended commands:

- `/crew:join <helper> [lead]`
- `/crew:leave <worker>`

Existing `stop` / `/crew:halt`, `resume` / `/crew:continue`, `status`,
and the stake confirm stay; their team behaviour is in the sections
above. Settlement Stop on a role or on everyone pauses intact teams
those workers are on (it does not dissolve them). Settlement Continue
resumes them.

No new item, block, texture, or worker type.

### Guide, changelog, tests
A guide page **Teamwork**, plus a line on the Quarry, Prospecting, and
Forests and fields pages that you can add one helper of the same role.
After the earthworks hook, a line on the Earthworks page too. Changelog
under Unreleased. Mock tests in `tools/sim/teamwork_test.mjs`, named in
`tools/sim/run.mjs`. QA checks TW1–TW9 below.

### Follow-ups after the open pull requests (not this branch)
- Earthworks claiming and the shared spoil pool ship in this branch
  (those jobs are on main). `noteWork` counts on the worker who broke
  the block, including a team earthworks break.
- The midday break and the dusk gathering already run per worker from
  the character work on main. A pair follows that same routine.
- After **#23 Hauler supplies** merges: the Hauler can bring fill or
  path materials to a team that paused short, and can top up both
  teammates on the same visit.
- After **#25 movement** merges: walking around a teammate should look
  better for free (gradual turns, cheaper paths). This branch does not
  edit `path.js`.
- Later: Contractor mode (mixed roles, multi-step goals). A third
  worker on one job is not this version.

## Worker defaults

Small, reversible calls the Worker made so the builder is not guessing.
Brian can retune any of these after playtest (most are one-line
changes). They are not product questions.

- Team size cap: **2** (lead + one helper). Constant `TEAM_MAX = 2`.
- Claim size: **8** cells (quarry run, field tiles, path segment, mine
  trunk run). A forest claim is always one tree. An earthworks claim
  (follow-up) is one column. A prospect branch is always one whole
  branch. A prospect vein is the whole connected group, cap 32.
- Minimum separation when picking a free item: **3** blocks. Leftover
  items ignore the margin. Prospect branches use the side preference
  first, then this margin.
- Quarry **layer lock**: only the top incomplete layer is claimed.
- Stuck-and-reclaim wait: about **5 seconds** (100 ticks).
- Shared ticking area margin: **8** blocks around the plan.
- Remembered spoil cap for an earthworks team (follow-up): **4** stacks,
  not the solo 64-block spare, so two Diggers cutting a hill can
  actually use what they just dug.
- The linked worker on confirm is the **lead**. The lead is only a
  label (stake remote, default `/crew:join` target). If the lead leaves
  and the helper remains, the helper becomes the lead. Pause and status
  work from either member.
- "Pause this job" is a menu button only when the worker is on a team
  of 2. A solo job keeps today's single Stop.
- No nametag or hat change for being on a team; rank badges stay with
  the character branch. The status line and the menu are how you see
  the team.
- `join` / `leave` are offered in the menu and as slash commands, and
  they go through `catalog.js` so a later LLM uses the same orders.
- **Prospect assignment:** while both are on the mine, the lead prefers
  shaft, then trunk, then left-hand branches; the helper prefers
  right-hand branches, then leftover left-hand branches, and does not
  claim the shaft. The helper waits at the entrance or the current
  level landing until the shaft to that level is done and the first
  trunk junction is safely open. A branch is claimable only after the
  trunk has passed that junction by 2 solid blocks. If the lead leaves,
  the helper may claim shaft and trunk.
- **Prospect travel:** on the shared stair, wait if the teammate is on
  an adjacent tread; wait at a level landing rather than squeezing past
  in the shaft.
- **Plots:** one shared watch timer after an empty scan (the same 600
  ticks a solo worker already uses, or 40 in tests). A field water
  channel is one claim for the whole line. Seeds, saplings, bonemeal,
  and water buckets come from each worker's own inventory and home
  restock, not from the partner's kit.

## Out of scope
- Mixed-role teams, multi-step plans, and an approval step before a big
  job (Contractor mode, Phase 3).
- A third worker on one job (the cap is 2).
- Auto-joining idle workers who happen to be nearby.
- Changing how a solo job is staked, started, paused, or resumed, except
  for the extra confirm button and the team menu items above. A solo
  Miner still runs today's trunk-then-far-branches order.
- Changing prospecting geometry, the paid entrance, the home column,
  the quota list, or the no-x-ray rule, except for the team assignment
  and shared claims above.
- Editing `path.js` (open on #25), `life.js` beyond a one-line status if
  it is unavoidable, Hauler / Sifter / Smith job loops, or any
  earthworks file on this branch.
- Depending on, or restacking, #20, #23, #25, #26, or #28.
- Catch-up work for workers who were unloaded (PLAN, Later).
- A new worker type, a new item, or a texture.
- Raising or lowering `crew:cap`, or raising the world's 10 ticking-area
  limit.
- Breaking the hard role split.

## Done criteria
Every one of these must pass before the branch merges. The `reviewer`
subagent checks each.
1. **Mock test:** `tools/sim/teamwork_test.mjs`:
   - Two Diggers on one 4 × 4 × 2 quarry never claim or break the same
     cell; every cell in the box is dug (or skipped as already air);
     both finish; the shared percent reaches 100; `job_done` fires once.
   - A helper who joins mid-job is assigned only remaining cells; the
     lead does not redo them.
   - Stop on one helper: that worker goes idle, the other finishes the
     released cells and the rest of the box.
   - Stop / leave on the last member: the job pauses; Continue on that
     worker resumes it; already-dug cells are not retraced (same promise
     as `restart_test`).
   - Pause this job on a two-worker team: both pause; Continue on either
     resumes both; claims are kept.
   - Reload (rehydrate `crew:teams` and each `crew:job`): both workers
     still on the same team, no double claim, progress matches the
     world. A prospect team's `quotaGot` does not reset.
   - A Miner is refused as a helper on a quarry (menu, `join`, and
     `/crew:join`) with the usual Digger-named role message. A third
     worker is refused at the cap of 2, with the cap named in the
     message.
   - Two Woodcutters on one forest never claim the same tree; one
     leaving mid-tree lets the other finish the remaining breaks and
     the replant. Two Farmers never till or water the same tile, and a
     water channel is claimed once.
   - Two Miners on one prospect: one entrance and one shaft only; they
     never occupy the same branch or the same trunk face; a vein
     uncovered by one is not also claimed by the other; a quota of N is
     met once for the team; the home column is untouched; a helper who
     leaves lets the remaining Miner take leftover branches (and the
     shaft, if the lead left).
   - Night: both members go to rest; morning resume keeps the team and
     the remaining work.
   - Ticking-area names: a team allocates `crew_team_<id>` (or unique
     `crew_<memberJobId>` fallbacks) and removes them on done and on
     last-member pause; a second team does not reuse a live name.
   Runs in `node tools/sim/run.mjs` and exits non-zero on a wrong
   result.
2. **Scenario test on staging:** two linked Diggers, a confirmed 8 × 8
   × 3 quarry, start with a helper from the confirm screen → both walk
   in and dig different cells; one is halted mid-job → the other
   finishes; a reload mid-job → both pick it up without overlapping;
   prints `[Crew-Test] PASS teamwork`. A second scene: two Miners on
   one short prospect (small range, one level) → one entrance, branches
   on opposite sides, quota or mined-out ends the job once. (Staging
   when it exists.)
3. **Playtest check for Brian:** start a quarry (and, once #28 is in, a
   flatten) with two Diggers on a real hillside or pit, and a short
   prospect with two Miners. Watch that they fan out instead of
   following each other, that they do not stand in the same hole or the
   same branch, that a chest trip does not let the partner steal a
   half-cut column or vein, and that the status percent looks right.
   Try a third worker and a wrong-role helper, and confirm both are
   refused.
4. **No new script errors** in the server log over a 30 minute run on
   staging (or on the local Addon Test world until staging exists),
   including a reload while a team is working.

## Touches
Best guesses from the current code; the builder confirms before starting.
- **Files:** new `crew_bp/scripts/team.js` (create / join / leave /
  pause / resume, work-item iterators for quarry, prospect, forest and
  field, claim and release, shared progress and quota, persistence,
  shared ticking area). `catalog.js` (`join`, `leave`, validation).
  `orders.js` (dispatch, settlement Stop / Continue vs a team).
  `commands.js` (`/crew:join`, `/crew:leave`). `marker.js` (the confirm
  helper picker when another idle same-role worker is available).
  `ui.js` (Add a helper, Join a job, Pause this job, team status lines).
  `runner.js` (start / stop / resume / status / events hook into the
  team; a member's step claims and releases items; prospect vein and
  quota go through the shared claim and `quotaGot`; do not fold team
  state into `st.i` alone). `plots.js` (claim from a shared queue, no
  second scan). `prospect.js` (a hook so entrance, mine metadata, and
  quota sit on the team; no second entrance). `guide_pages.js`, then
  `node tools/make_guide.mjs`. Test: `tools/sim/teamwork_test.mjs` and
  a line in `tools/sim/run.mjs`. `CHANGELOG.md`, `docs/QA.md`.
- **Not touched:** `path.js` (known dig stands already use direct
  pathing; teamwork calls that path), `hauler.js`, `sift.js`, `smith.js`,
  `life.js` (unless a one-line status string is unavoidable), `plans.js`
  (quarry and branch geometry stay the source of cells; the team only
  groups and claims them), entity JSON, textures, pack UUIDs, and
  `knowledge/`. `earthworks.js` gets a claim hook only: the cut and fill
  rules stay in that file.
- **Saved data:** new world property `crew:teams` (or split
  `crew:team:<id>` keys if needed), as in Design. Each member's
  `crew:job` and `crew:paused` gain a `teamId` and, when paused as a
  team, enough to resume together. The lead's `crew:mine` is unchanged
  in name and shape. No world key is renamed. Old saves without these
  keys load as they do today. No migration function.
- **Player-facing text:** CHANGELOG Unreleased, along the lines of:
  **Teamwork.** Two workers of the same role can share one staked job:
  a quarry, a prospecting claim, a forest, or a field. Start it with
  the linked worker as you do now, then add one helper from the confirm
  screen or from Add a helper on that worker's menu. They split the
  work and keep going if one of them stops or runs out of tools.
  `/crew:join`, `/crew:leave`. QA.md checks TW1–TW9. Guide page
  "Teamwork". Lang strings as needed.

**Proposed QA checks (docs/QA.md, Next release):**
- TW1. Confirm a small quarry with a linked Digger. Use "Start with
  Alice and a helper…" and pick a second idle Digger. Both walk in and
  dig different blocks. The status on either names both and shows one
  shared percent. The pit finishes with no undug cell and no two
  workers on the same block.
- TW2. Start the same quarry with the lead alone, then mid-job use Add
  a helper. The new one takes only what is left. A third worker, from
  the menu or `/crew:join`, is refused with the cap of 2 named in the
  message.
- TW3. Stop one helper mid-quarry. They go idle; the other finishes,
  including the strip the helper had started. Pause this job on the
  remaining member: both stop together; Continue on the other member
  starts them both again.
- TW4. Reload mid-job (leave the area and come back, or restart the
  world). Both workers are still on the same quarry, do not retrace
  finished cells, and do not claim the same column.
- TW5. One helper runs out of tools mid-job, walks to the chest, and
  comes back to the same strip. The partner does not take it while
  they are away. At dusk both go home; in the morning they resume the
  same job together.
- TW6. A Miner is refused from Add a helper, Join a job, and
  `/crew:join` on a Digger's quarry, with the Digger named in the
  usual role message. `/crew:leave` on a helper takes only that
  helper off.
- TW7. Two Woodcutters on one staked forest: they never cut the same
  tree; one stopped mid-tree, the other finishes the remaining blocks
  and replants; the plot keeps going the next day. Two Farmers on one
  field: they never till or water the same tile, and a water channel
  is placed once.
- TW8. Two Miners on one short prospect (home or a staked start): one
  wooden entrance (or one player-placed chest) and one sign; they take
  opposite-side branches and never stand in the same tunnel; a vein
  one of them opens is not also dug by the other; a small quota ends
  the job once for both; the bed and home column are untouched. Stop
  the lead mid-mine: the helper may finish the shaft and the leftover
  branches.
- TW9. `tickingarea list` shows one `crew_team_*` area for the job (or
  unique per-worker fallbacks if the shared box cannot be placed).
  When the job is done, those names are gone. A second pair (or a solo
  worker) prospecting far away at the same time still gets an area if
  one is free.

## Open questions
None: Brian answered Q1–Q5 on 2026-11-29 (see Decisions). Remaining
small details are in Worker defaults.
