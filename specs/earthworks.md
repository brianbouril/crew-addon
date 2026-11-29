# Spec: Digger earthworks

Owner: Brian · Status: **building** · Branch: `feat/earthworks`

<!-- Drafted 2026-11-28 from docs/PLAN.md "Later: Digger earthworks" and "v0.5 Two digging
roles", CLAUDE.md decisions 5, 9, 11, 14, 16, 18, 22, 26, 32, the quarry / Clear above /
Survey Stake code on main, and blocks.js FILL (already used to patch ore-vein holes).
Open questions Q1–Q5 answered by Brian on 2026-11-28 (art-director). Status is ready
(CLAUDE.md rule 8 / specs/_TEMPLATE.md). Remaining small details are Worker defaults,
reversible and low impact, listed in their own section. Nothing under Decisions is a
guess. -->

**Builds from `main`.** Do not stack this on the open draft pull requests: #20 Smith
(`feat/smith`), #23 Hauler supplies (on smith), #25 movement, or #26 character. Those can
merge in any order without this branch, and this branch does not need them. Small hooks
after they merge are listed under Out of scope, not built here (factory rule 9: do not
share those files while those reviews are open).

## Player story
"I stake a patch of land the way I stake a quarry, and my Digger shapes it: it flattens
the ground to the height I stood on, fills the holes, clears a pad I can build on,
terraces a hillside, digs a trench or a dry moat, or lays a path from here to there.
It uses the dirt and stone it dug, leaves my house and farms alone, and puts the rest
in the chest I marked."

## Decisions (from Brian, dated)
- 2026-11-12 (CLAUDE.md **14**): workers never hover or pass through blocks. They stand
  only where there's a floor and 2 blocks of air, drop straight down rather than gliding
  over air, and walk by A* when the next spot is more than a step away. Earthworks keeps
  that rule throughout.
- 2026-11-12 (**5**, **18**): never break a block no tool can harvest: leave it, log it,
  dig around it. A diggable block at head height over a standing spot may be cleared
  (even just outside the box). Never that way: stair or ramp blocks, containers with
  items, liquids, protected blocks, or blocks its tools can't harvest.
- 2026-11-12 (**11**, **16**, **22**): the Survey Stake draws a particle outline, direction
  from facing, size by sliders, preview then confirm. Stopping keeps an unfinished job
  as paused (`crew:paused`); Continue, `/crew:continue` or `resume` picks it up. A new
  dig order replaces it. Torches the worker carries are placed so hostile mobs can't
  spawn (every tunnel or trench block within 6 of a torch).
- 2026-11-14 (**26**): quarry "Clear above" is the existing model for stripping what sits
  over a staked box (top down, up to open sky, refused past 48, worker reaches up from
  the ground and never climbs onto what it clears). Earthworks reuses that scan, it does
  not reinvent it.
- 2026-11-15 (**32**, `docs/PLAN.md` v0.5): a **hard split**. The Digger (shovel) shapes
  the land to a plan you stake. It already takes `quarry` (alias `mine_area`) with Clear
  above and the walk-up stair. Its kit is led by shovels but holds pickaxes too, so a
  cut through rock still works (`chooseTool` already picks the right kind per block).
  A Miner, Hauler, Woodcutter, Farmer or Sifter refuses these jobs with the usual role
  message; come, stop, resume, status, drop off and home stay open to every role.
- 2026-11-15 (`docs/PLAN.md`, Later): **Digger earthworks:** "flatten an area to a level,
  fill holes (with dirt or stone it carries), dig a trench or moat, terrace a hillside,
  lay paths, clear a build site. All staked like a quarry."
- 2026-11-17 (`docs/PLAN.md`, Later): **Teamwork** (two or more Diggers split one staked
  job) is a later feature, not this one.
- 2026-11-28 (Brian, art-director, Q1–Q5):
  - **Scope (Q1, option C):** this version ships **everything** on that roadmap line:
    flatten, fill holes, clear a build site, trench, dry moat, **terrace a hillside**,
    and **lay paths**.
  - **Target level (Q2, option A):** the block you tap is the level (you stand on the
    height you want). A slider can shift it up or down by up to 16, and shows the Y.
  - **Fill (Q3, option A):** same-job spoil first, then what the Digger already carries,
    then the deposit chest you marked. If that is still short, it pauses and asks for
    dirt or stone. **No Hauler work in this spec**; a later hook can have the Hauler
    bring fill after #23 merges.
  - **Builds in the area (Q4, option A):** it only reshapes natural terrain (dirt,
    grass, stone, sand, gravel, and the like). If a column has a built block — planks,
    bricks, wool, a chest, a farm — it leaves that whole column alone, including the
    ground under it, and tells you. It never undermines a build.
  - **Moats (Q5, option A):** the Digger digs a dry channel (with a small ramp you can
    remove) and leaves water to you. It does not place water.
- Standing rules that still apply: stable Script API only (`@minecraft/server` 2.2.0,
  `@minecraft/server-ui` 2.0.0); never change pack UUIDs or the `crew:` namespace; no
  beta modules; liquids are left in place and lava is reported; containers holding
  items are never broken; doors, gates and trapdoors are never broken; `keep` defaults
  to `all`; Fast pace is not an order param. A deposit chest is required for the
  cut-and-fill jobs (flatten, fill, clear site, trench, moat, terrace), the same way
  a quarry requires one. Paths are the exception in Worker defaults (the common case
  is a shovel on grass and needs no chest).

## Design

The Bedrock reading of those decisions, so a builder is not inventing geometry.
Worker defaults (reversible, low impact) are marked as such and collected in the
Worker defaults section.

### What ships in this version
Seven Digger-only jobs, each in the catalog (`roles: ["Digger"]`), sharing one engine:

| Job | What the player gets |
| --- | --- |
| `flatten` | Cut highs and fill lows so the staked footprint becomes a level pad at a target Y. |
| `fill` | Fill holes only. Nothing above the target is dug. |
| `clear_site` | Flatten, and also strip plants, snow layers, and trees (logs, stems, leaves) *inside the box*, so the pad is ready to build on. |
| `trench` | A straight ditch: length forward, width to the right, depth down from the staked top. |
| `moat` | A rectangular channel around the inside edge of the footprint, leaving an island in the middle. Dug dry; the player floods it. |
| `terrace` | Cut and fill a hillside into level pads that step down the way you face, each of a set height and depth. |
| `path` | Lay a walkable path along a line (or a series of points) you stake, following the ground. |

Quarry stays as it is: a volume dig with a spiral stair, up to 128 on a side.
Earthworks is for shaping the surface, not for mining a pit.

### How each job is staked
Same Survey Stake flow as a quarry or a forest: tap the ground, pick the job, set sizes
with sliders, check the white outline, confirm, start it with the linked Digger (or
from the Digger's menu, or a slash command). For box jobs, length runs the way you
face, width to your right. The outline is the footprint (and, for a trench, moat or
terrace, a hint of the steps or depth). Paths are a line, not a box: see Lay paths
below. "Put the stake away" and one stake per player stay as they are (decision 21).

The stake's "Plan here" menu already has Quarry, Forest, Field, and Make a depot.
Do not add seven more top-level buttons. Add three:

- **Level this ground** — then a choice of Flatten, Fill holes, Clear a build site,
  or Terrace a hillside, then that job's size sliders (and, for flatten / fill /
  clear site / terrace, the target-level slider).
- **Dig a trench or moat** — then Trench or Moat, then the size sliders for that kind.
- **Lay a path** — then the path width slider; further taps add points (below).

The Digger's crouch menu keeps **Quarry** as its own button, and adds **Earthworks**,
which opens the same kind picker and uses the confirmed stake plan (or starts the
size form if there isn't one). A linked Miner, or confirming with a non-Digger, gets
the usual `roleRefusal` line, extended for the new job names ("Flattening is a
Digger's job: build a Digger (put a shovel in the barrel first), or change …").

`planOrder` grows the new modes so a confirmed earthworks plan can be started the
same way a quarry is. `/crew:mine` already starts whatever confirmed plan
`planOrder` returns; it keeps doing that. Dedicated commands (below) still exist
for the LLM and for two-corner (or two-point) orders.

### Target level
The block you tap is the target Y: you stand on the height you want. The size form
has a slider, **Target level**, from 16 below that block to 16 above it, defaulting
to the tapped block, labelled with the actual Y ("Target level (Y 64)"). Flatten,
fill, clear-site and terrace use this (for terrace, it is the Y of the first pad,
at the staked edge). A trench or moat uses the tapped block as the *top* of the
cut, and a Depth slider, the same way a quarry does (depth is how many blocks
down, not a Y the player has to type). Paths have no target level; they follow
the ground.

### Cut, fill, and spoil
Work only inside the staked box or path ribbon (the quarry rule). The one existing
exception is decision 18 (head-height unblock at a standing spot).

- **Cut** goes top down, serpentine, like Clear above and a quarry, so nothing is
  left floating. The worker reaches up from a solid floor; it never climbs onto
  what it is clearing (decision 26).
- **Fill** goes after the cut, low spots first, so there is always a floor to
  stand on (decision 14). It never walks onto a cell until the fill block is
  actually placed.
- **Same-job spoil first.** Dirt and stone it just dug are used to fill. The
  branch-mine vein filler already remembers voided `FILL` blocks (`SPARE_MAX` is
  64 in `runner.js`); earthworks uses the same idea and may hold several stacks
  of remembered spoil, because a flatten can cut far more than it fills, or the
  other way around.
- Then what the Digger **already carries** (`FILL` items in inventory, never kit
  tools or torches).
- Then the **deposit chest** marked for this job (the same chest a quarry uses).
  Never a home chest, and never another settlement's chest.
- If it is still short, it pauses, says once "I need dirt or stone to fill", and
  waits. Continue or a top-up of that chest starts it again. This spec does not
  wait on the Hauler or the Smith.

`keep` is the quarry setting (default `all`). Valuables are always kept. Leftover
spoil after the fill pass goes to the deposit chest. With `keep = valuables` or
`nothing`, remembered spoil may still be used to fill (the way voided stone
already fills ore holes); the rest is voided or deposited as that setting says.

A deposit chest is required for flatten, fill, clear site, trench, moat and
terrace, just as it is for a quarry. Paths: see Worker defaults.

### What counts as fill
Reuse and slightly extend the existing `FILL` list in `blocks.js`
(cobblestone, cobbled deepslate, stone, deepslate, dirt, tuff, andesite, diorite,
granite, netherrack, blackstone). **Sources** also include grass, coarse dirt,
rooted dirt and podzol; those are **placed as dirt**. Prefer a block that matches
what is already underfoot in that column (dirt on dirt, cobble or stone on stone);
otherwise dirt for the dirt family and cobblestone for the stone family.

Not fill (dug as terrain where allowed, but never placed as fill): gravel and sand
(they fall), ores, and anything in the player-build list below. Paths use a
narrower material list of their own (below).

### Max sizes
- Flatten, fill, clear site, terrace: **64 × 64** (the same cap as a forest or
  field, `PLOT_MAX`). Cut up to **48** blocks above the relevant pad or target
  (Clear above's `CLEAR_ABOVE_MAX`); if the scan is still solid after that, refuse
  and say the area looks underground, the way a quarry does. Fill holes down to
  **16** below the relevant pad or target; deeper holes are left and reported.
- Trench: length up to **64**, width **1–8** (default 3), depth **1–16** (default 3).
- Moat: footprint up to **64 × 64**, channel width **1–8** (default 3), depth
  **1–16** (default 3). The island in the middle must be at least **2 × 2**; a
  footprint too small for that is refused.
- Path: see Lay paths (max 64 blocks along the route, width 1–5, at most 8 points).

Defaults for a new stake plan: flatten / fill / clear site 16 × 16; terrace 16
forward × 16 wide, step height 2, terrace depth 4; trench 16 forward × 3 wide ×
3 deep; moat 16 × 16 footprint, channel 3, depth 3; path width 3.

### Trench and moat geometry
- **Trench:** a straight box from the staked top, no spiral stair. A **1-wide ramp**
  is left at the staked end (patched with dirt or cobble if the step would be air
  or a gravity block, like a quarry stair) so a player and the worker can walk in
  and out. The worker stands on the bank or the ramp and reaches in up to 3
  blocks, the way it already does in a quarry; it does not stand in a hole it
  cannot climb out of.
- **Moat:** the channel runs around the inside of the footprint; the interior
  island is not dug. Same ramp at the staked corner, which the player can remove
  after. **No water is placed.** Liquids already in the way are left (below).

### Terrace a hillside
Stake a box the way you stake a flatten (length forward, width to the right).
Stand on the height you want for the **first pad** (the strip along the staked
edge); the target-level slider can shift that Y by up to 16. The terraces then
**step down in the direction you face**, one pad after another, across the full
width.

Each pad is a level strip: **terrace depth** (how many blocks of length each pad
takes, along the facing) and **step height** (how many blocks each next pad drops).
Sliders: step height **1–4**, default **2**; terrace depth **2–8**, default **4**.
The last pad takes whatever length is left (at least 1). If the facing length is
shorter than one terrace depth, the job is a single pad (the same as flattening
that strip).

Each pad is cut and filled to its own Y with the same spoil rules, terrain-only
rule, and build-column rule as flatten. Work from the top pad downward so the
worker always has a floor (decision 14). The face between pads is the cut or
filled terrain; **no placed retaining walls** (the player or a later Builder can
add them). When step height is more than 1, a **1-wide ramp** is left at the
right-hand end of each riser (to your right when facing down the slope), patched
like a quarry stair, so a player and the worker can walk the flight. A 1-block
step needs no ramp (vanilla step-up).

### Lay paths
A path is a **line**, or a short series of lines, not a box.

**Staking.** Plan here → Lay a path, on the start block, then set the width.
The next tap with the stake (on the ground) is the end of the first segment.
The outline is a ribbon of the chosen width along that line. The plan menu then
offers **Confirm**, **Add another point** (the next tap extends the path),
**Change the width**, and **Cancel**. Two points is the usual case (a straight
path from here to there). Further taps add waypoints, up to **8** points. The
whole route may be at most **64** blocks long (the sum of the segment lengths
on the ground grid). A path with only one point cannot be confirmed.

The line between two points is a straight grid line on XZ (Bresenham). Width is
centered on that line, 1–5 blocks, default **3**. For an even width, the extra
cell goes to the right of the direction of travel.

**Following the ground.** The path follows the existing surface (the top terrain
block in each column of the ribbon). It does not flatten the hillside first.
Adjacent path cells are smoothed so the surface differs by **at most 1 block**,
by a single-block cut or fill using the same spoil rules, so the path stays
walkable for a player and the worker (decision 14). Deeper natural drops are
turned into a 1-block stair of dirt or cobble, not a cliff.

**Surface.** Where the surface is grass, dirt, coarse dirt, podzol or mycelium
(or already a dirt path), the Digger **turns it into a dirt path** with its
shovel: the vanilla path block (`minecraft:grass_path`, also accepted as
`minecraft:dirt_path` if the world uses that id), and the shovel takes 1 wear,
like digging. It does not replace a cell that is already a dirt path.

Where the surface is not one of those (stone, sand, and so on), it places a
block from this list, first from what it carries, then from the deposit chest
if one was marked: **gravel, then cobblestone, then dirt** (dirt is then
shovelled into a dirt path). Same-job spoil from any 1-block smoothing can
feed that list. If it is still short, it pauses and says once "I need gravel,
cobble or dirt for the path." If it has no shovel left, it does not convert
dirt to a path: it places gravel or cobble instead, or pauses for a shovel if
it has neither.

**What a path leaves alone.** The build-column rule still applies: a house,
wall, chest or farm in the ribbon is skipped, including the ground under it,
and the worker says so. Liquids are left and lava is reported. Logs and stems
in a path cell are skipped (that is the Woodcutter's job); wild grass and snow
layers on a path cell are cleared so the path is usable. The ribbon is not
followed outside the staked points, and trees are not chased off the path.

**Deposit.** Optional for `path`. The usual case is a shovel on grass and needs
no chest. If a deposit was marked, it is used for fallback gravel, cobble or
dirt. If none was marked and the job needs those, it pauses and asks.

### Safety
- **Decision 14** the whole time: solid floor, 2 blocks of air, no hovering, no
  walking through blocks, drop straight down over air, A* when the next spot is
  more than a step away.
- **Only natural terrain is reshaped.** A terrain set (new, next to `FILL`) covers
  the dirt family (grass, dirt, coarse dirt, rooted dirt, podzol, mycelium, mud,
  dirt path), the stone family (stone, cobble, the andesites, tuff, deepslate and
  cobbled deepslate, sandstone, terracotta, calcite, basalt, netherrack,
  blackstone), plus sand, gravel, clay, snow, moss, and nylium. `clear_site` also
  treats plants, leaves, logs and stems in the box as clearable. Everything else
  stays: planks, fences, chests, furniture, wool, glass, brick and copper and
  concrete, beds, bells, workstations, farmland, crops, doors, gates, trapdoors,
  and the usual `PROTECTED` / `keepIntact` list.
- **Do not undermine a build.** If a column in the footprint or path ribbon has a
  non-terrain block at or above the work level (a house wall, a chest, a farm),
  the whole column is left alone and logged as skipped, and the status line says
  so. The worker does not dig the dirt out from under it.
- Farmland and crops are left even by `clear_site` (that's the Farmer's job).
  Wild plants and trees in the box are what `clear_site` strips. A tree is not
  followed outside the stake (a quarry never touches blocks outside its box);
  a canopy hanging in is cleared only where it sits inside the box.
- **Liquids stay.** Water and lava are left in place; lava is reported, as today.
  The worker does not try to drain or fill a spring, and it does not place fill
  in a still-liquid cell. A trench or moat that hits water is a wet cut the
  player can deal with, not a bug to "fix" by placing or removing water.
- Falling sand and gravel stay best-effort, the same known quarry limit.
- Blocks no tool can harvest are left and dug around (decision 5).

### Torches
Surface flatten, fill, a flush clear-site pad, and terrace pads do not get a
grid of torches (it would look messy on a finished floor, and a hillside is
open sky). A trench, a moat, or a flatten that finishes more than 2 blocks
below the surrounding ground, gets floor torches every 12 blocks if the worker
has them, so every cell of that cut is within 6 of a torch (decision 16). A
path also gets a torch every 12 blocks along the route if the worker has them,
on the path surface. It says when it runs out. Torches never go to the deposit
chest.

### Orders, menus, commands
Catalog jobs as named above, all `roles: ["Digger"]`, offered to players and the
LLM (`/crew:jobs` lists them with the Digger role).

Slash commands, same pattern as `/crew:forest` / `/crew:minebox` (deposit and
`keep` optional when the player already marked a chest):

- `/crew:flatten <worker> <from> <to>` (optional target Y; default is the higher
  of the two corners' Y)
- `/crew:fill <worker> <from> <to>`
- `/crew:clearsite <worker> <from> <to>`
- `/crew:trench <worker> <from> <to>` (the two corners are the top of the trench;
  depth is a slider in the stake plan, or an optional depth argument, default 3)
- `/crew:moat <worker> <from> <to>` (optional channel width and depth, defaults 3
  and 3)
- `/crew:terrace <worker> <from> <to>` (optional target Y, step height default 2,
  terrace depth default 4)
- `/crew:path <worker>` starts the confirmed path plan; or
  `/crew:path <worker> <from> <to>` for a two-point line (optional width, default 3)

New slash commands need a full server restart to register. `/crew:continue` and
Stop already cover any paused dig once `isDig` / pause in `runner.js` includes
these job types.

### Pause, night, tools
An unfinished earthworks job is paused and resumed exactly like a quarry
(decision 22), including dusk sleep and the morning restart. `chooseTool` is
unchanged (shovel for dirt, pickaxe for stone, save-the-best unless the player
picked fastest). Out of tools: it goes to the home chest or waits and says so,
the same as a quarry. Energy drains from digging the way it already does.
Laying a dirt path wears the shovel once per cell, as a dig would.

### Guide, changelog, tests
A new guide page **Earthworks**, and a short mention on the Survey Stake and
Quarry pages (these are a Digger's other jobs; quarry is still the pit with a
stair). `guide_pages.js` then `node tools/make_guide.mjs`. A CHANGELOG
Unreleased paragraph in player wording (below). QA checks EW1–EW10. Mock tests
in `tools/sim/earthworks_test.mjs`, listed in `run.mjs`, exit non-zero on a
wrong result. A new Script API call (none is expected; placing fill already
exists for vein holes and stair patches, and a dirt path is a `setBlock`) gets
a mock under `tools/sim/mock/`.

### Follow-ups after the open pull requests (not this branch)
- After **#26 character** merges: one `noteWork` call so blocks cut, filled or
  pathed here count toward the Digger's rank, the same way a quarry will.
- After **#23 Hauler supplies** merges: the Hauler can bring dirt, stone or
  path materials to a Digger that paused because it was short of fill, from
  the depot (and the Digger's deposit). Until then, the player tops up the
  deposit chest.

## Worker defaults

Small, reversible calls the Worker made so the builder is not guessing. Brian
can retune any of these after playtest (most are one-line changes). They are
not product questions.

- Terrace **steps down in the facing direction**, not by auto-detecting the
  slope. You face down the hill.
- Terrace **step height** defaults to **2** (slider 1–4). **Terrace depth**
  (the run of each pad, along the facing) defaults to **4** (slider 2–8).
- **No placed retaining walls.** The riser is the cut or filled terrain face.
- When step height is more than 1, a **1-wide ramp sits at the right-hand end**
  of each riser. Step height 1 needs no ramp.
- The **last terrace takes the leftover length** (at least 1). A facing length
  shorter than one terrace depth is a single pad.
- A path is a **polyline of stake points**: first tap is the start, the next
  tap is the end, further taps add waypoints. At most **8** points and **64**
  blocks of total length. Two points is the usual case.
- Path **width** defaults to **3** (slider 1–5). For an even width, the extra
  cell goes to the **right of the direction of travel**.
- The path **follows the ground** and is smoothed so adjacent cells differ by
  at most **1** block of height.
- Path surface: **shovel grass and dirt into a dirt path**. Fallback, in
  order: **gravel, cobblestone, dirt** (then shovelled), from what it carries,
  then the deposit if one was marked. No shovel left: place gravel or cobble,
  or pause for a shovel, but do not convert dirt by hand.
- **Deposit is optional for `path` only.** Cut-and-fill jobs still require one.
- A path **skips logs and stems** in the ribbon (Woodcutter), and **clears wild
  grass and snow layers** on path cells. It does not chase trees off the path.
- **No torch grid** on terrace pads or flush flatten / clear-site floors. Paths
  and sunken cuts (trench, moat, a flatten more than 2 below the ground) still
  get a torch every 12 if the worker has them.
- Plan here grouping: **Level this ground** (flatten, fill, clear site,
  terrace), **Dig a trench or moat**, **Lay a path**.

## Out of scope
- Teamwork (two Diggers on one stake).
- Placing water in a moat, or draining liquids. Placed retaining walls on a
  terrace (the player can add them).
- Digging under or through player builds (the safety rule above is in scope as
  a skip, not as a later "break my house" mode).
- Changing quarry, Clear above, or the spiral stair.
- Depending on, or touching in a conflicting way, the Smith, Hauler supplies,
  movement, or character branches.
- The `noteWork` rank hook and Hauler fill delivery, until those PRs merge.
- A new worker type, a new item, or a texture. The Digger already exists.
- Nether-only or End-only special cases beyond using the existing `FILL` blocks
  (netherrack, blackstone) when the job runs there.

## Done criteria
Every one of these must pass before the branch merges. The `reviewer` subagent
checks each.
1. **Mock tests** (`tools/sim/earthworks_test.mjs`, in `run.mjs`, exit non-zero
   on a wrong result):
   - **Roles:** a Digger takes each of the seven jobs; a Miner, Hauler,
     Woodcutter, Farmer and Sifter refuse with a message that names the Digger;
     come, stop, resume, drop off and home still work for a Digger mid-job.
   - **Flatten:** a 4 × 4 footprint with a 2-high bump and a 2-deep hole, target
     at the staked Y, becomes a level pad; spoil from the bump fills the hole;
     leftover spoil is in the deposit (or voided under `keep = nothing`, except
     valuables).
   - **Fill only:** the bump is still there; only the hole is filled.
   - **Clear site:** plants and a tree whose trunk is in the box are cleared;
     farmland and a plank wall are left; the ground is level at the target.
   - **Builds:** a column with a plank or a chest at or above the target is left
     entirely, including the dirt under it, and is logged as skipped.
   - **Liquids:** a water or lava cell is still that liquid; fill is not placed
     in it; lava is reported.
   - **Short of fill:** with no spoil, no carried `FILL`, and an empty deposit,
     the job pauses and the worker says it needs dirt or stone; after the chest
     is topped up, resume finishes the hole.
   - **Trench:** a 8 × 3 × 3 trench has those bounds, a walkable ramp at the
     start, and no spiral stair; the worker never stands in a cell with no
     floor or only 1 block of air (decision 14).
   - **Moat:** the island is untouched, the channel has the requested width and
     depth, no water is placed, and a too-small footprint is refused.
   - **Terrace:** a 12-long × 4-wide slope, step height 2, terrace depth 4,
     first-pad Y at the staked block, becomes three level pads stepping down
     in the facing direction (last pad takes leftover length); a 1-wide ramp
     sits at the right-hand end of each 2-high riser; a plank wall in one
     column of a pad is left, including the ground under it; no retaining-wall
     blocks are placed.
   - **Path:** a two-point line 8 blocks long and 3 wide over grass becomes a
     dirt-path ribbon of that width; the shovel has worn once per converted
     cell; a three-point path turns at the waypoint and stays within 64; a
     1-block dip in the ground is filled or cut so adjacent path cells differ
     by at most 1; a stone stretch receives gravel (or cobble, or dirt-then-path)
     from what it carries or the deposit; a plank in the ribbon is skipped; a
     path short of materials pauses and asks; a one-point plan cannot be
     confirmed.
   - **Size caps:** a 65 × 65 flatten, a trench depth 17, a moat with no
     2 × 2 island, a path 65 blocks long, and a ninth path point are refused
     before anything is dug or placed.
   - **Reload:** a flatten stopped mid-cut, a terrace stopped mid-pad, and a
     path stopped mid-segment survive reload and Continue; no block is dug
     twice and no hole is left that the plan still owed a fill.
   - **Quarry unchanged:** a small quarry with Clear above still digs its box
     and leaves its stair.
2. **Scenario test on staging:** a 16 × 16 bumpy plot, one Digger, a deposit
   chest with a little extra dirt: flatten finishes to the staked level within
   a few minutes of day time; a second plot with a 2-block-wide house corner in
   it leaves that corner standing; a short hillside is terraced; a grass path
   of 20 blocks is dirt path at the end. Prints `[Crew-Test] PASS earthworks`.
   Not built until layer 2 exists. GameTest stays out of the packs.
3. **Playtest check for Brian:** stake a real hillside next to a small build,
   flatten to the height you stood on, terrace the slope, lay a path from the
   pad to the house, then a trench and a dry moat. Do the pads and the path
   look like land you would walk and build on, did it leave the build alone,
   and did the Digger ever look like it was hovering or stuck in a hole?
4. **No new script errors** in the staging server log over a 30 minute run.

## Touches
Best guesses from the current code; the builder confirms before starting.
- **Files:** new `crew_bp/scripts/earthworks.js` (geometry, cut/fill order,
  terrain vs build columns, trench and moat rings, terrace pads and riser
  ramps, path polyline and ribbon, remembered spoil). `plans.js` only if a
  tiny shared helper is cleaner than duplicating `quarryGeom` for a 2-D
  footprint. `blocks.js` (terrain set, slight `FILL` extension, dirt-path ids).
  `catalog.js` (seven jobs, `roleRefusal` phrases, validation and size caps).
  `orders.js`. `commands.js` (the seven slash commands). `marker.js` (Plan here
  buttons, size forms, box and path-ribbon outlines, waypoints, `planOrder`).
  `ui.js` (Earthworks in the Digger menu, `digForm` for the new modes).
  `runner.js` (job types in `isDig` / start / stop / resume / status, dispatch
  into `earthworks.js`; do not fold the new geometry into the quarry stair
  path). `guide_pages.js`, then `node tools/make_guide.mjs`. Test:
  `tools/sim/earthworks_test.mjs` and a line in `tools/sim/run.mjs`.
- **Not touched:** `path.js` (the walker; the new `path` *job* lives in
  `earthworks.js`), `hauler.js`, `sift.js`, `prospect.js`, `life.js` (unless a
  one-line status string is unavoidable), entity JSON, textures, pack UUIDs,
  `knowledge/`, and the open feature branches.
- **Saved data:** the existing `crew:job` and `crew:paused` properties hold
  the new job types and step, the same way a quarry does. The player's
  `crew:plan` (already used by the stake) gains modes `flatten`, `fill`,
  `clear_site`, `trench`, `moat`, `terrace`, `path`, plus `targetY`, step
  height, terrace depth, channel width, and a list of path points where
  needed. No world key is renamed. Old saves without these modes load as
  they do today. No migration function.
- **Player-facing text:** CHANGELOG Unreleased, along the lines of: **Digger
  earthworks.** With the Survey Stake, Level this ground (flatten, fill holes,
  clear a build site, or terrace a hillside), Dig a trench or moat, or Lay a
  path. The Digger levels the staked patch to the height you stood on, cuts a
  hillside into stepped pads, fills holes with the dirt and stone it dug, and
  leaves houses and farms alone. A trench and a dry moat get a small ramp at
  the start (you flood the moat). A path is a line you stake from one block
  to another, or a few turns; on grass and dirt it uses a shovel to make a
  dirt path, and on stone it lays gravel or cobble it is carrying. `/crew:flatten`,
  `/crew:fill`, `/crew:clearsite`, `/crew:trench`, `/crew:moat`, `/crew:terrace`,
  `/crew:path`. QA.md checks EW1–EW10. Guide page "Earthworks". Lang strings
  as needed.

**Proposed QA checks (docs/QA.md, Next release):**
- EW1. Stake Level this ground > Flatten on a small bumpy patch; confirm;
  start with a linked Digger. The pad finishes at the height you stood on.
- EW2. Same stake, Fill holes: pits fill, bumps stay.
- EW3. Clear a build site: grass and a tree in the box go; a plank wall and
  a farmland patch stay, including the dirt under the wall.
- EW4. Stake a flatten that includes the corner of a house: that corner is
  skipped and the rest is levelled. The worker says it left those blocks.
- EW5. Trench, 3 wide and 3 deep: the ditch is that size, the start ramp is
  walkable, no spiral stair, torches along the floor if it had some.
- EW6. Moat around a 12 × 12: island stays, channel is dry, ramp at the
  start corner. It does not place water.
- EW7. Empty deposit and no dirt: it pauses and asks for fill; put dirt in
  the chest, Continue, it finishes.
- EW8. Terrace a short hillside, step height 2, facing down the slope: level
  pads step down the way you faced, a ramp is at the right-hand end of each
  2-high riser, no retaining wall is placed, a build in one column is left
  alone.
- EW9. Lay a path: tap a start on grass, tap an end, width 3, confirm. The
  ribbon is dirt path and follows the ground. Add a third point on a second
  path and check the turn. A stretch over stone uses gravel or cobble if
  the Digger has some. A house corner in the ribbon is skipped.
- EW10. A Miner refuses Flatten, Terrace and Lay a path from the menu, the
  stake, and the slash commands, with the Digger named in the message. Stop
  and Continue a half-finished flatten, terrace and path after a reload.

## Open questions
None: Brian answered Q1–Q5 on 2026-11-28 (see Decisions). Remaining small
details are in Worker defaults.
