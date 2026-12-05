# QA list

The in-game test list. A running list: every change a player can see adds a check under
"Next release" when it's built. A test pass ticks what worked, writes the date, and notes anything
that broke under "Found while testing". When a release ships, its section moves down under
"Shipped" as the record.

Test in the local "Addon Test" world first (`/reload` picks up script changes; model, texture or
`worker.json` changes need Minecraft fully restarted). The server only gets a release after Brian
OKs it.

**While testing, watch for these log lines** (local: `%APPDATA%\Minecraft Bedrock\logs\ContentLog*.txt`;
server, which runs as SYSTEM: `C:\Windows\System32\config\systemprofile\AppData\Roaming\Minecraft Bedrock Server\logs\ContentLog*.txt`, admin to read):
- `[Crew] v<version> loaded`: the right version is running.
- `[Crew-Inside]`: a worker was inside a block (where, which block, what it was doing).
- `[Crew-NoSight]`: it had to dig a block it couldn't see.
- `[Crew-Blink]`: it found no way to walk and took a shortcut.
- Any script error.

---

## Next release (0.4.1, unreleased)

**Loose ends** (feat/loose-ends; mock-tested, needs a playtest)
- [ ] LE1. Quarry a spot that contains obsidian while the Digger has only an iron pick. It leaves the obsidian and says so. Give a Miner a diamond pick and pick Collect leftovers (or `/crew:collect`). It walks back and the obsidian is in its inventory, not dropped in a chest yet. An iron pick is still refused. A Woodcutter is refused even with a diamond pick in the barrel.
- [ ] LE2. Link a Miner, tap the ground, and see Plan a mine and Scout this area. Scout a small box that has a spawner and a diamond with a face in the air, plus a diamond sealed in stone. The Miner names the spawner and the exposed diamond, and not the sealed one. No block in the box changes. A second Miner cannot join.
- [ ] LE3. While the quarry or the scout runs, the action bar names the worker and how far along the job is, for you and for whoever gave the order. Chat does not add a line at every 10%. The start, the finish, and a problem still show in chat.
- [ ] LE4. Start a collect or a scout by day, then let night fall before it finishes. The worker sleeps and picks the same job up in the morning. The same pause happens at the midday break and on the walk home.
- [ ] LE5. Two workers who can break the leftovers share one list and take different blocks. A third is refused. A scout stays one Miner.
- [ ] LE6. `/crew:scout` with a box bigger than 48 by 48, or taller than 16, is refused and names the limit. 16 by 16 by 8 is what the stake offers first.
- [ ] LE7. Fill a collector's inventory, with a home chest close by and an older deposit chest farther off. It empties at the close chest, then goes back for the block. Take both chests away, fill it again, and it stops and tells you it is full.
- [ ] LE8. Wall a leftover block in so the worker cannot stand next to it. The first trip says it will try once more. The next trip marks it unreachable and tells you once. A third trip does not try it again.

**Teamwork** (feat/teamwork; mock-tested, needs a playtest)
- [ ] TW1. Confirm a small quarry with a linked Digger. Use "Start with Alice and a helper…" and pick a second idle Digger. Both walk in and dig different blocks. The status on either names both and shows one shared percent. The pit finishes with no undug cell and no two workers on the same block.
- [ ] TW2. Start the same quarry with the lead alone, then mid-job use Add a helper. The new one takes only what is left. A third worker, from the menu or `/crew:join`, is refused with the cap of 2 named in the message.
- [ ] TW3. Stop one helper mid-quarry. They go idle; the other finishes, including the strip the helper had started. Pause this job on the remaining pair (start a fresh pair if the first helper already left): both stop together; Continue on the other member starts them both again.
- [ ] TW4. Reload mid-job (leave the area and come back, or restart the world). Both workers are still on the same quarry, do not retrace finished cells, and do not claim the same column.
- [ ] TW5. One helper runs out of tools mid-job, walks to the chest, and comes back to the same strip. The partner does not take it while they are away. At dusk both go home; in the morning they resume the same job together.
- [ ] TW6. A Miner is refused from Add a helper, Join a job, and `/crew:join` on a Digger's quarry, with the Digger named in the usual role message. `/crew:leave` on a helper takes only that helper off.
- [ ] TW7. Two Woodcutters on one staked forest: they never cut the same tree; one stopped mid-tree, the other finishes the remaining blocks and replants; the plot keeps going the next day. Two Farmers on one field: they never till or water the same tile, and a water channel is placed once.
- [ ] TW8. Two Miners on one short prospect (home or a staked start): one wooden entrance (or one player-placed chest) and one sign; they take opposite-side branches and never stand in the same tunnel; a vein one of them opens is not also dug by the other; a small quota ends the job once for both; the bed and home column are untouched. Stop the lead mid-mine: the helper may finish the shaft and the leftover branches.
- [ ] TW9. `tickingarea list` shows one `crew_team_*` area for the job (or unique per-worker fallbacks if the shared box cannot be placed). When the job is done, those names are gone. A second pair (or a solo worker) prospecting far away at the same time still gets an area if one is free.

**Digger earthworks** (feat/earthworks; mock-tested, needs a playtest)
- [ ] EW1. Stake Level this ground > Flatten on a small bumpy patch; confirm; start with a linked Digger. The pad finishes at the height you stood on.
- [ ] EW2. Same stake, Fill holes: pits fill, bumps stay.
- [ ] EW3. Clear a build site: grass and a tree in the box go; a plank wall and a farmland patch stay, including the dirt under the wall.
- [ ] EW4. Stake a flatten that includes the corner of a house: that corner is skipped and the rest is levelled. The worker says it left those blocks.
- [ ] EW5. Trench, 3 wide and 3 deep: the ditch is that size, the start ramp is walkable, no spiral stair, torches along the floor if it had some.
- [ ] EW6. Moat around a 12 × 12: island stays, channel is dry, ramp at the start corner. It does not place water.
- [ ] EW7. Empty deposit and no dirt: it pauses and asks for fill; put dirt in the chest, Continue, it finishes.
- [ ] EW8. Terrace a short hillside, step height 2, facing down the slope: level pads step down the way you faced, a ramp is at the right-hand end of each 2-high riser, no retaining wall is placed, a build in one column is left alone.
- [ ] EW9. Lay a path: tap a start on grass, tap an end, width 3, confirm. The ribbon is dirt path and follows the ground. Add a third point on a second path and check the turn. A stretch over stone uses gravel or cobble if the Digger has some. A house corner in the ribbon is skipped.
- [ ] EW10. A Miner refuses Flatten, Terrace and Lay a path from the menu, the stake, and the slash commands, with the Digger named in the message. Stop and Continue a half-finished flatten, terrace and path after a reload.

**Hauler supplies (built with this branch, mock-tested; staging first)**

- [ ] HS1. A Miner in a mine with under 16 torches (or under 2 food, or no spare pick) is topped up by the
      Hauler on a daily round: the items land in the Miner's inventory, not in a chest. The depot
      still ends the day sorted.
- [ ] HS2. Break a Miner's last wooden pick while a Hauler and a Smith are in the settlement. The Miner
      waits. The Hauler brings the wooden pick from the Smith's chest (a diamond pick stays). With
      the Hauler dismissed, the Miner walks to that chest instead.
- [ ] HS3. A worn pick left in the Miner's drop-off chest is carried to the chest under the forge. The
      Miner's kit and a home chest are not touched.
- [ ] HS4. Empty the depot of torches. The Hauler says so once and does not invent any. After Stop it
      does not set off again until Continue, Deliver supplies now, or Do a round now.
- [ ] HS5. `/crew:supply <hauler>` and Deliver supplies now work for a Hauler. A Digger refuses them.

**Smith (built with this branch, mock-tested; staging first)**
- [ ] S1. Craft a forge (iron ingots around a furnace, three coal along the bottom). The icon has a
      black outline. Place it with coal in a chest on top and an empty chest underneath.
- [ ] S2. Build a Smith (an anvil in a barrel, carved pumpkin on top). It counts toward the worker
      limit (8 by default), the name tag says Smith, and the skin is the dark cap and soot-stained
      apron. Look at the forge and pick "Work the forge I'm looking at" (or `/crew:smith`).
- [ ] S3. Put raw iron in the depot or a settlement chest, and coal on the forge. Ingots show up in
      the chest under the forge. One coal smelts several. A log smelts one. A lava bucket comes
      back empty. Beef and sand are not smelted. Ore in a home chest stays there.
- [ ] S4. Order an iron sword, a piece of armor, and a repair of a damaged pick. The counts match
      what you put in, and nothing is duplicated. With no order, two wooden tools appear for each
      Digger, Miner, Woodcutter, and Farmer, and not a third.
- [ ] S5. Break a Miner's last wooden pick while a Smith has a wooden pick and a diamond pick in
      its chest. The Miner walks over and takes the wooden one. The diamond stays. With no Smith,
      and with planks and a crafting table by the bed, the Miner waits and says so. It does not
      craft a pick at home.
- [ ] S6. At night the Smith sleeps and the forge pauses. In the morning it continues. Stop, then
      Continue, picks up the same forge. A Digger refuses `/crew:smith`. A Smith refuses a quarry.
- [ ] S7. Dev mode, on: Spawn a Smith places a Smith and a forge. Give every test item includes a
      forge and an anvil. The worker limit is 8 again after `/crew:dev off` (unless you set another
      number). No new script errors over a 30 minute run. Brian: is the chest-on-top / chest-under
      setup obvious, and does a short run of iron tools feel fair?
**Worker character (built with this branch, mock-tested; staging first)**
- [ ] A new worker's menu says Novice, shows a favourite and a habit, and the chest has a small badge. Reroll personality changes the favourite. Renaming the worker does not.
- [ ] Dig, haul, or sift enough to see the rank change (Apprentice is 500). A Master Miner still does not dig ore that is behind a solid block. A Master's tool lasts longer than a Novice's on the same work. A Master Hauler carries more than 18 stacks and still has room for its own food and chests.
- [ ] Stand next to a worker: a short hello, and only if you are close. Walk away and it does not keep chatting. A lava scare or a diamond still sends you the usual message wherever you are.
- [ ] Around noon (time 6000 to 7000) a digger far from home pauses, eats if it has food, and then picks the job up. A Hauler at that hour still does its midday round. A Sifter rests at the sieve. A powered sieve keeps sifting.
- [ ] Before night (time 10000 to 11000) workers near the bell walk to it, talk briefly to each other (you hear it only if you are standing there), then head home and are in bed by dusk (12000) when the walk is short. A worker whose job is too far away keeps working through that hour, then heads home at 11000 without the detour.
- [ ] An idle worker with a home wanders near the bed, not out at the last place it worked. Walk within a few blocks of a working worker: it glances and pauses for a moment, then carries on.
- [ ] The menu shows up to 14 days of journal. After you have been away, opening the worker shows a "while you were away" line. Logging in does not put that recap in chat.
- [ ] Give an order at night: the worker stays up until the order is done.
- [ ] With dev mode on, "Set the nearest worker to Master" and "Give the nearest worker a sample journal" work on the closest worker within 8 blocks.
**Walking (move like a villager; mock-tested, playtest still open)**
- [ ] W1. In an open yard, a worker walks straight toward work, not only in right-angle steps. It does not hover or pass through a block. A 2-block hole in the floor is walked around, not crossed.
- [ ] W2. A dirt path that is a little longer than cutting across grass is the way it walks. It walks around a wheat field, a bed, and a workstation (a composter or a sieve) when there is a way around. A row of barrels is not treated like a workstation.
- [ ] W3. At a corridor corner the body turns over a few ticks and the head leads. Feet stay with the ground when it slows or climbs (no sliding).
- [ ] W4. Leave a wooden door open and let a worker walk through: it shuts the door once it is past, and the other half of a double door too. Same for a fence gate you left open. An iron door you left open stays open. A closed wooden door still opens, and shuts behind it.

**Sifter (built with this branch, mock-tested; staging first)**
- [ ] 14. Craft a sieve (eight iron bars around a stick). The icon has a black outline. Place it
      with a chest of gravel on top and an empty chest underneath. Use it once by hand: one gravel
      is gone and the result is in your inventory or the lower chest. Use it with an empty hand:
      it takes from the top chest.
- [ ] 14b. Put a lever on the sieve and switch it on. It keeps sifting about once a second while
      gravel remains, and it starts again if you add more gravel without touching the lever.
      Switch the lever off: it stops, even if gravel is still in the chest. Leave it powered
      overnight: it does not wait for morning.
- [ ] 14c. Put raw iron (or any ore) in the gravel chest. After a sift the ore is still there.
      Soul sand sifts only if you put it in. Red sand and grass do not.
- [ ] 14d. Build a Sifter (sieve in a barrel, carved pumpkin on top). It counts toward the worker
      limit, the name tag says Sifter, and the skin is the slate cap with the mesh apron. Look at
      the sieve and pick "Sift the sieve I'm looking at" (or `/crew:sift`). It sifts with the
      lever off, during the day. At night it sleeps and that pass pauses; in the morning it
      resumes. Stop, then Continue: it picks up the same sieve. A Digger refuses `/crew:sift`.
      A Sifter refuses a quarry.
- [ ] 14e. A short stack of gravel and a short stack of sand: the finds feel modest (mostly
      nothing, some flint and nuggets, almost no gems). Note whether the iron-bar recipe feels
      mid to late game.

- [ ] Survey Stake icon: fully restart Minecraft (a texture does not reload with `/reload`). In the inventory and in the hand, the icon is the wooden stick and orange flag with a black outline, and it reads larger than the old picture.

**Woodcutter and Farmer** (feat/woodcutter-farmer)
- [ ] W1. Barrel with an axe, carved pumpkin: a Woodcutter. A hoe makes a Farmer. The Woodcutter's
      menu offers Forest, not Quarry. A Digger refuses Plan a forest.
- [ ] W2. Stake: Plan a forest, sliders, outline up to 48 blocks tall, confirm, start with the
      linked Woodcutter. A 65 by 65 plan is refused. `/crew:forest` starts the same job.
- [ ] W3. An oak with leaves is cut, the leaves go, a sapling is planted on the stump. A log wall
      with no leaves, a plank house, and a chest stay. A bee nest stays and the worker says where
      it is. A 2 by 2 dark oak gets four saplings.
- [ ] W4. Take its saplings away and empty the chests: it cuts the tree, tells you it couldn't
      replant, and leaves the stump bare.
- [ ] W5. Stake a field. Dirt becomes farmland and your seeds are planted. Ripe wheat is picked
      into the deposit chest and replanted. One bonemeal grows a crop one stage. Nether wart on
      dirt waits until you give it soul sand. It does not cook.
- [ ] W5b. Give it water buckets. A water row appears every 9 blocks along the long side of the
      field (through the middle of each band). The empty buckets go to the deposit. With no
      bucket it says so and does not take water from a lake.
- [ ] W5c. Pumpkin and melon: the stem stays, the fruit is picked. Cocoa on a jungle log you
      gave it is picked and replanted. Sweet berries are picked and the bush stays. Sugar cane,
      cactus, and bamboo keep the bottom block. Cane and cactus are not planted without sand
      from you. Cactus is not planted against another block.
- [ ] W6. At dusk it goes to bed; at dawn it is back on the same forest or field. Stop, then
      Continue, picks the plot back up. It walks around the crops when there's a path around them.
- [ ] W7. No new script errors over a 30 minute run. Brian: does the replanting look right, and
      did the Farmer leave your water where you put it?

**Settlements and the rest of 0.4.1**
**Miner prospecting** (mock-tested; needs a playtest)

- [ ] Build a Miner (pickaxe first). Its menu has Prospect, not Quarry. A Digger refuses Prospect and names the Miner.
- [ ] Around its home: the bed, the home chest, and the ground within 8 blocks of them are still there after it has been digging. It does not start if it has no home and no staked start.
- [ ] Survey Stake, linked to the Miner: tap the ground, confirm, start. The outline is the claim. Tunnels stay within 64 blocks of that start.
- [ ] With no quota, from a start near Y 64, one shaft has branch levels at Y 48 (copper), Y 16 (iron), Y 0 (lapis), Y -16 (gold) and Y -59 (diamonds and redstone). A diamond quota branches only at Y -59. An iron quota branches only at Y 16. Coal from a low start says the richest coal is higher and branches at the entrance. Each level is a 2-wide trunk with branches and 2 solid blocks between them. Ore in a wall is taken and the hole filled. A diamond buried off the tunnel, with stone between, is still there (no x-ray).
- [ ] Home chest has 2 logs and a chest: a wooden entrance, a sign (automatic name, or the name you typed), and an entrance chest. Ore is in that chest, not the home chest. Take the wood away and place a chest yourself: it says the wood is missing, skips the posts, and uses your chest.
- [ ] Quota 5 diamonds: it stops and says so, and it has been keeping other ores too. It also stops at night and continues in the morning, and when the pickaxe breaks. With a crafting table within 8 blocks of the bed and cobblestone plus sticks in the home chest, it makes a stone pickaxe (not a diamond one, if the broken pick was stone) and says what it used.
- [ ] Nether: it refuses. A lava block in the tunnel becomes cobblestone if it is carrying cobblestone. Water stays.
- [ ] The entrance chest is a normal chest. Its spot is the worker's drop-off.

Built Nov 14 2026 and mock-tested. Nov 15 (Brian's OK) the server got all of it, through the
Depth wording (3d), as scripts under 0.4.0 (backup in `C:\MinecraftServer-backups\`), so 5, 7, 8
and 9 go out to friends before their local test. Nov 15 9:12 PM (Brian's OK) it also got the
light-block and chest-in-sight fix by `reload` (backup
`C:\MinecraftServer-backups\2026-11-15_2112_before-lightblock-fix`). A script change to a slash command's options needs
a full server restart: `reload` refuses to re-register it.

**What's left, in three test runs** (Nov 15; on the server, which has every fix):
- **Run A, one daytime quarry (4, 4b, 9, 3c, 8):** with the worker's Quarry menu, check there's no
  Pace option (8). Stake a small quarry (about 6x6x6) with Clear above **off** (3c), near its home,
  with its home chest against the inside of a house wall. Give it only a nearly worn pickaxe and let
  it run out (4); it waits beside the drop-off chest, so leave that chest empty and put a pickaxe in
  the home chest (4b). Let it finish the quarry and check the log for `[Crew-Inside]` and
  `[Crew-Blink]` (9). Also type `/crew:mine` and check it has no Pace option (8).
- **Run B, doors and the deep refusal (2, 3b):** put an iron door on its way home, shut, then open
  (2). Stake a quarry with a door or trapdoor inside the box: it digs around it. Then stake a quarry
  far underground with Clear above on: it's refused (3b).
- **Run D, Diggers and Miners (11, 11b, 11c):** on the **staging server** (Nov 16: it runs the role
  split on a copy of the live world from the 5 AM backup; join 127.0.0.1 port 19134). Do it first:
  Run A needs a Digger. The live server gets the split only after Run D is clean and Brian OKs it.
- **Run C, at night (7, 7b, 7c):** crouch-tap the sleeping worker and its bed (7), Wake up and wait a
  minute (7b), wake it again and give it a small dig (7c).

**Settlements, release 1 (built Nov 17, mock-tested; staging first)**
- [ ] 12. Place a bell yourself, crouch-tap it with an empty hand: it doesn't ring, villagers nearby
      don't run inside, and a "Found a settlement here?" form opens with "<your name>'s Settlement".
      Found it: the message says how many of your workers joined. A plain tap still rings it.
- [ ] 12b. Crouch-tap a village's own bell: "This bell belongs to the village", no ring. Crouch with
      a block in hand against a bell: the block is placed as usual.
- [ ] 12c. Try to break the settlement bell, and the block under it, as the owner and as someone
      else: refused with "Move the bell from the settlement menu". Blow up TNT next to it: the bell
      and its block stay. Move the bell: it's in your inventory, the menu says the bell isn't up;
      place it elsewhere and crouch-tap: it's back with the same name and workers.
      Repeat with a bell hung on a wall: the wall block is protected, the blocks either side of
      the bell along the wall can still be broken. Same with a bell hanging under a block.
- [ ] 12d. Workers list on a phone-size screen: each worker shows name and role, then what it's
      doing and how far/which way. Take a Digger's last tool: it shows red "Out of tools". Walk far
      away from a working Digger (still loaded by its ticking area): "Working far away". A worker in
      an unloaded area shows "Paused: nobody nearby" (or "last seen N min ago" if it was idle); give
      it Stop from its far menu, walk back: it stops. Forget a far-away worker: it leaves the list;
      walk back to it: it's on the list again. Kill a worker (/kill): it leaves the list by itself.
      A worker that dropped off at a friend's named place outside the settlement: that chest isn't in Storage.
- [ ] 12e. Add a friend as a member: their workers appear in the list, they can open and order your
      workers, and you theirs. They can add and remove members, rename and move the bell, but
      can't remove you (the founder). Make them the founder (every worker's owner becomes them), then make yourself founder again.
      Remove them: their workers stay in the list, now yours, and their orders are refused.
- [ ] 12f. Worker limit: `/crew:cap` alone shows the limit and how to change it. Alone in your
      settlement, count your workers (`/crew:workers`), then as an operator set the limit to that
      count with `/crew:cap <count>` (e.g. `/crew:cap 3`). Building one more is refused with "<settlement> has N workers, its limit is N" and
      the barrel keeps its tools. Add a member: the limit doubles and their build belongs to you.
      Set it back to 6 (`/crew:cap 6`), then build: it works. A non-operator can't run `/crew:cap 6`.
- [ ] 12g. Existing workers on the live-world copy (staging) all show up after founding, with their
      jobs, homes and tools unchanged.

**Settlements, release 2 (built Nov 18, mock-tested; staging first)**
- [ ] 13. Storage: put things in a worker's home chest and a named place, and tap a third chest with
      the Survey Stake, Add to settlement storage. The settlement menu's Storage adds all three up,
      most first; tap an item for which chests hold it. A double chest counts once. Two double chests side
      by side, both full of cobblestone and both added: both count (and nothing in them changes). Take a stack out
      and reopen Storage a few seconds later: the total dropped.
- [ ] 13b. Walk far from one storage chest (out of loaded range): Storage says it's far away and
      shows its last count ("as of N min ago" on the item and the chest list); come back and it updates.
      A worker's drop-off shows up straight away. In the morning, after a worker takes food, torches
      or a tool from its home chest, Storage drops by that amount straight away.
- [ ] 13c. Give orders to everyone: Come to the bell (everyone walks to the bell), All Diggers > Stop
      (only Diggers stop), Go home (workers with a bed walk home, the rest stay), Drop off, and
      Continue after a Stop (paused digs pick up). A worker far away does it when you come near.

**Dev mode (operators; mock-tested; staging first)**
- [ ] D1. As someone who is not an operator, `/crew:dev` does not turn anything on. The worker limit
      still stops a build past the limit.
- [ ] D2. As an operator, `/crew:dev` before turning it on says dev mode is off. `/crew:dev on`
      says Dev mode is ON. `/crew:dev` opens a menu titled Dev mode. `/crew:dev off` says it is off.
- [ ] D3. From that menu, give every test item. You get one Survey Stake (a second time does not
      give another), sieves, a forge, an anvil, a pickaxe, shovel, axe and hoe, a bundle, leather boots, torches,
      planks, seeds, wood, gravel, and a water bucket.
- [ ] D4. Spawn one of each: Digger, Miner, Hauler, Woodcutter, Farmer, Sifter, and Smith stand beside you.
      Each has the tool or gear for that job and a home chest with torches plus that job's supplies
      (pickaxes, seeds, wood, gravel, and the rest). A Sifter has a sieve. A Smith has a forge.
- [ ] D5. Set the limit to 1 with `/crew:cap 1` while dev mode is on and spawn more than one: they
      spawn, and `/crew:cap` still shows 1. Turn dev mode off: a barrel build past the limit is
      refused and the barrel keeps its tool. The extra workers stay. `/crew:cap` still shows 1.
- [ ] D6. With dev mode on, `/crew:dev night`: workers that have a home head to bed. `/crew:dev morning`:
      daytime returns. Turn dev mode off: the clock stays where you left it, and `/crew:dev night`
      no longer changes it.
- [ ] D7. The server log shows no new script errors from the menu. After `/crew:dev off` there is
      no dev-mode world property left.

**Diggers and Miners (built Nov 15, mock-tested; not on the server yet)**
- [ ] 11. Existing workers turn into Diggers the first time they load: the name tag says Digger, the
      skin changes, and the owner gets one "I'm a Digger now" message. A quarry it was digging (or
      had stopped) carries on / continues.
- [ ] 11b. Build a new worker with a shovel first (and a pickaxe): it's a Digger and digs a quarry,
      stone included. Build one with a pickaxe first: it's a Miner, its menu has no Quarry, and
      `/crew:minebox` or the stake's "Start it with" refuses with "Quarries are a Digger's job".
- [ ] 11c. Branch mine is gone: no button in the worker menu, the stake only plans quarries,
      `/crew:jobs` doesn't list it.

**Doors**
- [x] 1. A worker walking to a bed inside a house opens the wooden door, walks through and shuts it
      behind it. Same for a fence gate. (Brian, Nov 14)
- [ ] 2. An iron door: it only walks through if the door is already open, and it leaves that door open. It never breaks a door, gate or trapdoor in a quarry or branch mine. A wooden door or fence gate it walks through shuts behind it, even if you left it open (see W4).

**Quarry: Clear above**
- [x] 3. Stake a quarry under a hill or tree with Clear above on. The outline shows the full height,
      the worker clears it top down and no floating blocks are left. (Brian, Nov 14: good paths up)
- [ ] 3b. Stake one deep underground (over 48 blocks of rock overhead): it's refused with a message.
- [ ] 3c. Switch Clear above off in the size menu: it digs only the box.
- [x] 3d. Quarry size menu (stake and the worker's Quarry menu): the Depth slider says "how many
      blocks down" with the top layer's Y; the plan summary says "down to Y ..." and the outline's
      bottom is at that Y. (A friend on Xbox read Depth as a Y level and looked for a minus sign.)

**Tools**
- [ ] 4. Let its last pickaxe break. It drops off what it dug, stands **beside** the chest (not on
      it), and asks for a pickaxe. Put one in that chest: it takes it and goes back to work.
- [ ] 4b. Same, but put the pickaxe in its home chest instead: it walks home, takes it, goes back.
- [x] 5. Tools menu, "Use the fastest tool": with a stone and a diamond pickaxe, it uses the
      diamond one on stone. Switch back to "Save my best tools": it uses the stone one again. The
      status line says which setting it's on. (Brian, Nov 15, on the server)

**Restarting a quarry**
- [x] 6. Stop a half-dug quarry, then Continue: it walks straight to the first block still there,
      without retracing every dug-out spot. (Brian, Nov 15, on the server)

**Sleeping worker**
- [ ] 7. At night, crouch-tap a sleeping worker: its menu opens and it stays asleep. Crouch-tap its
      bed: same. The menu shows **Wake up** instead of Stop.
- [ ] 7b. Wake up: it gets up beside the bed (not on it) and says its energy. About a minute later,
      with nothing to do, it goes back to bed.
- [ ] 7c. Wake it and give it a dig: it works through the night, then sleeps when the dig is done.

**Fast pace removed**
- [ ] 8. No Pace option in the dig menus or in `/crew:mine` and `/crew:minebox`. An old job saved
      with Fast continues at normal speed.

**Line of sight**
- [ ] 9. Quarry next to the stair: it never digs through a stair step to reach a block behind it;
      it walks round to where it can see the block. No `[Crew-Inside]` lines in the log after a
      full quarry. (The stair pass-through Brian saw Nov 14 couldn't be reproduced in the mock.)

**Hauler** (feat/hauler; model, texture and entity changes need Minecraft fully restarted)
- [ ] H1. Build: barrel with a bundle and leather boots, carved pumpkin on top: a Hauler appears
      (leather cap, backpack, tan and brown clothes, leather boots; no hard hat, nothing in hand).
      A barrel with a pickaxe and a bundle still makes a Miner. At the settlement's limit it's refused.
- [ ] H2. Depot: tap the ground with the stake, Make a depot here, default 5 by 7: the outline
      shows; tap again and confirm. Refused on uneven ground or under a low roof. The sliders stop
      at 16 (a depot is at most 16 by 16).
- [ ] H3. Two Diggers drop off in their chests; at morning (or Do a round now) the Hauler walks to
      both (nearest first, same order each round), pausing longer at a full chest than an almost
      empty one, and back to the depot. Backpack bulges when carrying, flat when empty; a little
      slower with all 18 slots full. Status line: "On the morning round (1 of 2 chests)".
- [ ] H4. In the depot it places chests in rows with walkways (you can reach every one), one kind
      per chest, grouped by type. Totals in the bell's Storage match before and after.
- [ ] H5. No chests anywhere: it says "I need chests for the depot" once. Put chests in a storage
      chest (or tap it holding chests): it fetches them and carries on.
- [ ] H6. Fill every depot chest: it says "The depot is full" once (you and settlement members),
      waits at the depot with its load, and carries on when you empty a chest.
- [ ] H7. A drop-off chest past 3/4 full calls it for an extra trip between rounds.
- [ ] H8. Mix a stray item and two half stacks into a depot chest: between rounds it tidies them.
      A named item, a shulker box and a tool are left where they are. With chests in hand, a kind
      that had to share another kind's chest gets a chest of its own.
- [ ] H9. At dusk while carrying it delivers to the depot first, then goes home to sleep. Its home
      chest is never filled or emptied (it only takes food from it in the morning).
- [ ] H10. Stop mid-round: it stays put and starts no rounds by itself; Continue picks the round
      back up. Come here, Drop off (goes to the depot) and Go home work. A Digger refuses Do a round
      now; the Hauler refuses Quarry. Its menu has no Tools or Role.
- [ ] H11. `/crew:haul <hauler> "blue base" "x y z" minecraft:coal` moves only
      the coal. Server log: no script errors over a 30 minute run; `tickingarea list` shows its
      area during a round and not after.
- [ ] H13 (staging). Double chests: when it puts a second chest beside one of the same kind, they
      face the walkway and should join into one double chest. The row behind faces the other way,
      so those two rows (and two different kinds side by side) should not join. If kinds join, the
      depot's bookkeeping breaks: tell the lead. A torch or carpet in the area: marking the depot
      is refused (it never removes blocks).
- [ ] H14. `/crew:haul` from a chest that isn't the settlement's (or another settlement's) is
      refused; a haul to a nearly full chest puts the rest back where it came from.
- [ ] H12 (Brian's playtest). One Hauler serving two Diggers over an in-game day: does it keep up,
      does 18 slots feel right, does it look and move like a hauler, not a miner?

**Renamed commands**
- [x] 10. `/halt <worker>`, `/workers`, `/guide` and `/setplace "name"` work (short and with
      `crew:`). The server log has no "Custom Command alias ... already in use" warnings.
      (On the server since Nov 15, applied to its 0.4.0 scripts only; no warnings at load. Brian, Nov 15: all four work.)

---

## Every release (regression)

Quick pass before any server install. Takes about 15 minutes in the local world.

- [ ] Build a worker (barrel, tools, carved pumpkin): it appears with the right skin and name tag;
      shovel first = Digger, pickaxe first = Miner.
- [ ] Tap with a tool: it takes it. Tap with torches: it takes them. A stranger can't give it either.
- [ ] Crouch-tap: menu opens. A player who isn't allowed sees status only.
- [ ] Survey Stake: link a Digger, plan a quarry, confirm, start it.
- [ ] Quarry digs block by block at player speed, leaves a working stair, places torches on it;
      obsidian with an iron pickaxe skipped and logged.
- [ ] A Miner refuses a quarry with a message naming the Digger. (From v0.6: the Miner's
      prospecting replaces the old branch-mine check: stairs, trunk, branches with 2 solid blocks
      between, ore in the walls dug and filled.)
- [ ] Stop, then Continue: picks up where it left off.
- [ ] Drop off at a chest; Take what it carries.
- [ ] Home: set a bed and chest. At dusk it goes home, unloads, sleeps; at dawn it restocks and
      goes back to its dig.
- [ ] Leave the world and come back (or restart the server): it carries on.
- [ ] `/crew:guide` opens the guide and its pages match what the worker does.
- [ ] Log shows `[Crew] v<new version> loaded` and no script errors.

## Server install checks (after Brian's OK)

- [ ] Server stopped, whole server folder backed up.
- [ ] Both packs replaced, both world pack lists show the new version.
- [ ] Server started; its log shows `[Crew] v<version> loaded`.
- [ ] A friend joining gets the new resource pack (the new skin or text shows).
- [ ] Existing workers on the server still have their jobs, homes and tools.

---

## Found while testing

Write what went wrong here during a pass; it moves to `docs/PLAN.md` "Next fixes" once it's a task.

- Nov 15 (check 4, server): when its last pickaxe broke in the quarry it teleported to the chest
  (`[Crew-Blink]` to 12 blocks over the chest). Cause: a dynamic-light add-on on the server places
  `light_block_15` around the worker and it treated them as walls (the two `[Crew-Inside]` lines in
  that quarry were light blocks too). Fixed: walked through like air. Re-test 4.
- Nov 15 (check 4b, server): it walked to its home chest but stopped outside the house, a block from
  the chest through the wall. Fixed: it must see the chest from where it stops. Re-test 4b.
- Nov 15: a door that was already open stays open after a worker walks through (it only closes
  doors it opened). Now a task in `docs/PLAN.md` "Next fixes".

---

## Shipped

### 0.4.0 (Nov 14 2026)
Tested in the local world Nov 12 to 14: building, stake plan and confirm, crouch menu, quarry and
branch mine digging, obsidian skipped, resume after reopening the world, stake remote,
keep-everything and drop-off messages, night/dawn routine, sleep pose in bed and rough sleep, tool
in hand, block-by-block digging at player speed, food. Installed on the server Nov 14 (first BDS
install).
