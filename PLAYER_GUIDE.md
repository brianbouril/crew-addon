# Crew Workers: player guide

Little workers that dig for you on this server. The same guide is in game: type `/crew:guide`,
or pick "How workers work" in any worker's menu.

1. [Build a worker](#build-a-worker)
2. [Talk to your worker](#talk-to-your-worker)
3. [The Survey Stake (your remote)](#the-survey-stake-your-remote)
4. [Quarry](#quarry)
5. [Earthworks](#earthworks)
6. [Forests and fields](#forests-and-fields)
7. [Prospecting](#prospecting)
8. [Scout and leftovers](#scout-and-leftovers)
9. [Teamwork](#teamwork)
10. [Tools and tough blocks](#tools-and-tough-blocks)
11. [Torches](#torches)
12. [Getting your stuff](#getting-your-stuff)
13. [Home, sleep and energy](#home-sleep-and-energy)
14. [Ranks and journal](#ranks-and-journal)
15. [Your settlement](#your-settlement)
16. [Haulers](#haulers)
17. [Stop and continue](#stop-and-continue)
18. [Sharing and good manners](#sharing-and-good-manners)
19. [The Sifter](#the-sifter)
20. [The Smith](#the-smith)
21. [Dev mode](#dev-mode)
22. [Commands](#commands)
23. [Tips](#tips)

## Build a worker

1. Place a **barrel** and put **1 to 5 tools** in it (pickaxes, shovels, axes or hoes).
2. Add **torches** too if you want it to light its quarry stairs.
3. Place a **carved pumpkin** on top of the barrel.

The barrel and pumpkin turn into a little worker in a hard hat. It's yours: you're its owner.

The **first tool you put in the barrel decides its job**:
- a **shovel** makes a **Digger**: it digs quarries and shapes the ground (see Earthworks). Give it pickaxes too, for stone.
- a **pickaxe** makes a **Miner**: it prospects for ore, around its home or from a spot you stake.
- an **axe** makes a **Woodcutter**: it keeps a forest (see Forests and fields).
- a **hoe** makes a **Farmer**: it keeps a field (see Forests and fields).
- a **sieve** makes a **Sifter**. See "The Sifter". The sieve is used up.
- an **anvil** makes a **Smith**. See "The Smith". The anvil is used up.
No tools at all, but a **bundle** and **leather boots**? That makes a **Hauler**: it carries, it doesn't dig (see Haulers).
Each worker only takes its own jobs. Workers from before this update are Diggers now.

Better tools let it mine more and dig faster, just like yours.

Its name tag shows its name, its job and its best tool.

## Talk to your worker

- **Crouch and tap it** to open its menu (whatever you're holding).
- **Tap it holding a tool** to give it that tool (5 at most).
- **Tap it holding torches** to give it torches.
- **Tap it holding the Survey Stake** to link the stake to it, so you can give it orders from anywhere.

The menu has its jobs (a Digger's: Quarry and Earthworks, a Miner's: Prospect and Scout, and Collect leftovers when a job left blocks), Come here, Stop, Continue, Drop off, Take what it carries, Home (its bed and chest), and Tools (see how worn each tool is).

Owners also get: Name, Role, Who can give orders, and Dismiss.

If it isn't yours and you haven't been allowed, you'll only see what it's doing.

## The Survey Stake (your remote)

Get one: pick **Get a Survey Stake** in a worker's menu, type **/crew:stake**, or craft one (string on top of two sticks).

**Link a worker:** tap one of your workers with the stake. From then on the stake works for that worker, from any distance:
- **Tap a bed**: make it the worker's home.
- **Tap a chest**: its home chest, the drop-off for digs you plan, or a named place.
- **Tap the air**: the worker's orders, your dig plan, or link another worker.

Plan a dig
1. **Face the way you want to dig** and tap the ground block where it should start.
2. Pick **Plan a quarry**, **Plan a forest**, **Plan a field**, **Level this ground**, **Dig a trench or moat** or **Lay a path**, and set the size with the sliders. **Clear above** also takes off the hill or trees on top of a quarry. A Miner: the tap asks **Plan a mine** or **Scout this area**. Earthworks is on its own page.
3. A **white outline** shows the plan while you hold the stake (flames point forward).
4. Tap with the stake again (any block, or the air) and pick **Confirm**. The outline turns green.
5. **Start it with** the linked worker right there, or later from its orders. A quarry asks where it drops off and what to bring back. A mine uses a chest at the entrance.

Done with the stake? Every stake menu has **Put the stake away**. Your plan and link are kept.

A worker far from everyone may be out of reach (its area isn't loaded). Go a bit closer.

## Quarry

A **Digger's** job. Digs out a whole box, top layer first, row by row. The block you staked is the top corner: it digs forward (the way you faced), to your right, and down.

**Depth** is how many blocks down, not a Y level, so it never needs a minus sign: from Y 64, a depth of 20 digs down to Y 45. The plan's summary says where the bottom ends up.

It leaves a **staircase in the wall** spiralling down, so you and the worker can walk in and out.

**Clear above** (on unless you switch it off): before digging, it clears everything over the box up to open sky, top down, so no hill, tree or overhang is left floating. The outline shows how high that goes. It won't do this for a quarry staked underground (more than 48 blocks overhead).

Otherwise it only digs inside the box. The one exception: if a block is in its way at head height just above the box, it clears it.

Up to 128 blocks on each side.

Shaping the surface (a flat pad, a trench, a path) is **Earthworks**, not a quarry. The quarry is still the pit with the stair.

Add one helper of the same role and the two of them share the pit. See **Teamwork**.

## Earthworks

A **Digger's** other jobs. Stake the ground the way you stake a quarry, then pick one group:
- **Level this ground**: Flatten, Fill holes, Clear a build site, or Terrace a hillside.
- **Dig a trench or moat**.
- **Lay a path**.

The block you tap is the height you are standing on. A slider can shift a flatten, fill, clear or terrace by up to 16, and it shows the Y. A trench or moat uses that block as the top and a depth slider for how far down.

**Flatten** cuts the high ground and fills the holes so the patch is one level. **Fill holes** only fills. **Clear a build site** also takes off plants and trees inside the box. **Terrace** cuts the hill into level pads that step down the way you are facing.

It uses the dirt and stone it just dug, then what it is already carrying, then the chest you marked. If that is still not enough it stops and asks. Put dirt or stone in that chest and pick Continue.

It only reshapes natural ground. A house, a chest or a farm in the patch is left alone, including the ground under it, and it tells you. Water and lava stay. A moat is dug dry: you flood it. The trench and the moat get a small ramp at the start.

A **path** is a line. Tap the start, set the width, tap the end. More taps add turns, up to 8 points. On grass and dirt it uses a shovel to make a dirt path. On stone it lays gravel or cobble it is carrying. It follows the ground, one step at a time. A path does not need a chest unless the ground is not grass.

From the Digger's menu pick **Earthworks**, or use **/crew:flatten**, **/crew:fill**, **/crew:clearsite**, **/crew:trench**, **/crew:moat**, **/crew:terrace** and **/crew:path**.

One other Digger can share the same stake. See **Teamwork**.

## Forests and fields

Stake the ground once, the way you stake a quarry: **Plan a forest** for a Woodcutter, **Plan a field** for a Farmer. Set the width and length (up to 64 by 64), check the outline, confirm, and start it with the linked worker. **/crew:forest** and **/crew:field** start the same job. It keeps working that plot: it sleeps at night and goes back in the morning.

**Woodcutter.** It cuts a tree only when the logs or stems are connected to leaves (nether stems, to wart blocks). Planks, fences, chests and a bare log wall stay put. It strips the leaves and picks up the apples, sticks and saplings, then plants the same tree on the stump. Saplings come from the cut first, then its home chest, then the deposit. A 2 by 2 tree needs four. If it hasn't enough it leaves the stump and tells you. A beehive is left where it is, and it tells you where.

**Farmer.** It hoes empty dirt, plants what you give it, picks a crop when it's ready, and plants the same one again. One piece of bonemeal you give it grows a crop one stage. It lays a **water channel every 9 blocks** along the long side of the field, from water buckets in its home chest or the deposit. The empty bucket goes back to the deposit. No bucket: it tells you and skips the channel. It does not take water out of the world.

Pumpkin and melon stems stay put and it picks the fruit. Cocoa goes on jungle logs you give it. It picks sweet berries without breaking the bush. Sugar cane, cactus, and bamboo keep their bottom block. Cane and cactus need sand from you, cane wants that sand beside the water, and cactus needs empty space on every side. Nether wart needs soul sand from you. It will not dig any of that ground up, and it does not cook.

Both need a **deposit chest**, like a quarry. The home chest is where they restock tools, saplings and seeds. They keep everything they pick up. They walk around crops when there's a way around.

A second Woodcutter can share a forest, and a second Farmer can share a field. They take different trees or different tiles. See **Teamwork**.

## Prospecting

A **Miner's** job, in the overworld. It hunts **any valuables** it uncovers (coal, copper, iron, gold, redstone, lapis, emerald, diamonds). It does not look through stone. You can add a quota, such as 10 diamonds, and it still digs the other ores on the way.

Two ways to start it: **Around its home**, or **stake a start** with the Survey Stake (link the Miner, face the way the tunnels should run, tap the ground, then confirm). The claim is 64 blocks from the entrance. The bed, and the ground within 8 blocks of the bed and the home chest, is never dug.

It digs one stair shaft and branches off it at the depth that suits the ore. With no quota, from a start around Y 64, that is copper at Y 48, iron at Y 16, lapis at Y 0, gold at Y -16, and diamonds and redstone together at Y -59. A quota uses just that ore's level: diamonds and redstone at Y -59 (the floor is bedrock, so the tunnel stays one layer above it), gold at Y -16, iron at Y 16 unless you start high enough for the mountain iron at Y 232, copper at Y 48, coal at Y 136 (or Y 96 if you start below 136). If an ore's richest layer is above the start, the branch stays at the entrance, as close as a downward shaft gets. Each level is a 2-wide tunnel with side branches and 2 solid blocks between them. Ore in the walls is dug out and the holes filled. Torches go in as it goes, close enough that monsters can't spawn.

Before it digs, it builds a small wooden entrance (posts, a beam, a lantern if you have one, and a named sign) if the home chest or a deposit chest has wood: 8 planks, and a log counts as 4. It also needs a chest for the ore. If the wood or the chest is missing, it says so, skips the woodwork, and uses a chest you placed by the start. The sign defaults to a name like **Digby's Diamond Mine No. 1** (the ore is named when you set a quota). You can type your own.

The ore chest is an ordinary chest. A Hauler will collect it like any other drop-off. Gravel, sand, dirt and ores in that chest are ordinary items, so a Sifter can use the chest as a material source.

It stops for the night and starts again in the morning, when it runs out of pickaxes, when the quota is met, or when the claim is mined out. It says which. Out of pickaxes, if the settlement has a Hauler, the Hauler brings a replacement no better than the one it lost. With no Hauler, the Miner walks to the Smith's chest and takes that tool. No tool it may take: it waits and tells you. It does not craft one at home.

Branch mines still can't be ordered on their own. One a worker had already started can still be continued.

A second Miner can share the same claim. One entrance, one shaft. The lead cuts the shaft and the trunk. The helper takes whole branches on the right. See **Teamwork**.

## Scout and leftovers

A **Miner** can **scout** a box you stake. Link the Miner, tap the ground, and pick **Scout this area** (or **Plan a mine**). It walks the box and tells you about **structures** (a spawner, rails, a geode, an ancient city) and **exposed ore**. Exposed means one face is in the air, and the Miner can see that face from the lane it is walking, within 8 blocks (12 for a Master). It cannot see through stone. It does not dig, and it does not open chests. One Miner scouts. A second cannot join.

The box can be up to 48 by 48 and 16 blocks tall. The stake starts at 16 by 16 by 8. The outline shows it. **/crew:scout** takes the two corners.

When a job leaves a block because no tool could break it, that spot is logged. Any worker whose job uses that tool, and who is carrying one that can break it, can pick **Collect leftovers** or use **/crew:collect**. A Miner can go back for obsidian a Digger had to leave, once the Miner has a diamond pick. It carries what it breaks. When it is full, it empties at the nearest deposit chest, or the last chest it used, and then goes on. With no chest at all, it stops and tells you it is full. A block it cannot reach is tried once more next time. After that it is marked unreachable and you are told once. A second worker who can break those blocks can help. Anything it still cannot break stays on the list.

While a worker is on a job, the action bar shows how far along it is, for you and for the player who gave the order. Chat is for the start, the finish, and problems, not a note at every 10%.

## Teamwork

Two workers of the same role can share one job you already staked: a quarry, earthworks, a forest, a field, or a prospect. Two workers who can break the blocks can also share a trip back for leftovers. A scout stays one Miner.

Start it with the linked worker, the way you do now. On the confirm screen, **Start with Alice and a helper…** picks one idle worker of the same role. The linked worker leads.

You can add that helper later: **Add a helper** on the lead's menu, **Join a job** on the helper's menu, or **/crew:join <helper> [lead]**. **/crew:leave <worker>** takes one worker off. The other keeps going.

They claim the nearest free strip, column, tree, or branch, a few blocks apart, so they don't dig the same block or stand in the same hole. A third worker is refused. A Miner can't join a Digger's quarry.

A trip to the chest or to fetch a tool keeps that worker's strip. Stop one worker and the other finishes it. Pause this job stops both and keeps them a team. Continue on either one starts both.

At night they both go home. In the morning they pick the same job up together.

On a prospect there is still one entrance and one shaft. The lead cuts the shaft and the trunk. The helper takes whole branches on the right-hand side. A vein one of them opens is theirs until it's filled back in. A quota ends the job once for both.

## Tools and tough blocks

It mines like you do: **one block at a time**, with the right tool, and **takes as long as you would** with that tool (stone with an iron pickaxe: under half a second; obsidian with diamond: about 9 seconds). It uses a shovel on dirt and gravel and a pickaxe on stone. It uses the weakest pickaxe that works, so your best one is saved for ore. Rather it used its best tool for everything (faster, but it wears out)? Pick **Use the fastest tool** in its Tools menu.

Same rules as you: a stone pickaxe for iron, iron for diamonds, diamond for obsidian.

Tools wear out. It **warns you at 10%** and switches tools when one breaks. Out of pickaxes? It takes what it dug to its drop-off chest and waits there. **Put a new one in that chest or its home chest** (it fetches it), or tap it holding one, and it goes back to work.

If none of its tools can break a block (obsidian with an iron pickaxe), it **leaves it and digs around it**, and logs the spot. A worker who can break it, with a tool that can, picks **Collect leftovers** to go back. Nothing is wasted.

## Torches

Give it torches (in the barrel when you build it, or tap it holding torches) and it places them on the **quarry staircase** as it goes down, so the stairs stay lit.

Miners light their tunnels the same way, close enough that monsters can't spawn.

It tells you when it runs out. Torches never go into the chest.

## Getting your stuff

It carries what it digs and **drops it in your chest** when it's full and when it's done.

"Bring back" when you start a job: **Everything** (the default) keeps all it digs, like you would. **Valuables** keeps ores, gems and raw metals and throws away stone and dirt. **Nothing** just digs.

It carries 36 slots like you do (its tools take the first 5), and every drop-off message says which chest it used.

Any time, from its menu:
- **Take what it carries**: straight into your inventory.
- **Drop off at a chest**: it walks it all to a chest.

Its tools, torches and food always stay with it.

## Home, sleep and energy

Workers live by the day, like villagers. **Give yours a home**: with the Survey Stake linked to it, tap a bed (from any distance). Or stand next to a bed, crouch-tap the worker, pick **Home**, then **Make the bed next to me its home**. One worker per bed. The nearest chest or barrel (within 8 blocks) becomes its **home chest**; tap another chest with the stake to change it.

- **Around noon** it takes a short break and eats if it has food. When home is close it walks there. When home is far it eats where it is working. A Hauler keeps its rounds. A Sifter rests at the sieve (a powered sieve keeps running).
- **Before night** workers near the settlement gather at the bell (or by home, if there is no bell), talk for a little while, then head home. A worker who is too far away to make it skips the gathering and keeps working until it is time to leave.
- **Before dusk** it starts home, so a short walk has it in bed by sunset. It still pauses the job, drops off what it dug in the home chest, and sleeps.
- **In the morning** it takes torches, food and spare tools from the home chest and goes back to its job where it left off.
- **A safe bed** has a roof over it and no monsters nearby. It sleeps badly in an unsafe one and tells you why.
- With no home it sleeps wherever it is, and rests less.
- **Asleep?** Crouch and tap it (or its bed) for its menu: it keeps sleeping. Pick **Wake up** to get it up, or just give it an order. At night it stays up while it has something to do, then goes back to bed.

**Energy:** digging tires it out. A tired worker digs slower; a worn-out one stops for a rest. Sleep gets its energy back. **Food** does too (bread, cooked meat or fish, baked potatoes and more): put some in its home chest, or give it some when you build it, and it eats when it's tired. Food is never required.

Tip: put a bed and a chest near a mine so its walk home is short.

## Ranks and journal

Each worker has a **rank** for the job it is doing now: Novice, Apprentice, Journeyman, Expert, then Master. Mining, digging, cutting, harvesting, hauling, and sifting each keep their own score. A higher rank works a little faster. A Hauler can carry a few more stacks. A Master wears tools down more slowly, and a Master Miner notices exposed ore from a bit farther along a tunnel. They still only know what they can see.

The rank shows as a small **badge** on the chest, and in the menu under the name. With nothing to do, a worker with a home strolls near that home. When you walk past, it glances at you.

Each worker also has a **personality** (a favourite and a little habit) that stays if you rename them. The menu has **Reroll personality** if you want a new one.

Open the menu to read the **journal**: the last 14 days, one line each. If you have been away, that menu says what this worker did while you were gone. It does not send that as chat when you log in.

Stand close and it may say hello, or react when it finds something or meets lava. Those lines stay short, and only people nearby hear them. The usual messages (job done, tool broke, and the rest) still reach you wherever you are.

## Your settlement

**Found one:** place a **bell** yourself, then **crouch and tap it** (empty hand, or holding anything that isn't a block). Name it, and every worker you've built (and every one you build later) belongs to it, wherever it is.

Crouch-tap the bell any time for the settlement menu:
- **Workers**: all your settlement's workers, what each is doing and where. **Out of tools** (red) and **Tools low** (yellow) show who needs tools. Far-away workers show **Working far away** or **Paused: nobody nearby**. Tap one for its menu; orders to a far-away worker wait until its area loads. A worker that was killed can be taken off the list with **Forget this worker** (if it was only far away, it comes back when its area loads).
- **Storage**: everything in the settlement's chests, added up (most first). Tap an item to see which chests hold it. Storage chests are your workers' home chests and drop-offs, your named places, and any chest you tap with the Survey Stake and pick **Add to settlement storage**. The total changes as soon as a worker puts something in or takes something out, including food, torches and tools it takes from its home chest in the morning. Chests far away show what they held when they were last loaded, marked with how long ago.
- **Give orders to everyone**: Stop, Continue, Drop off, Go home or Come to the bell, for every worker or just one kind (All Diggers). Far-away workers do it when their area loads.
- **Members**: add friends. Everyone in a settlement runs it together: their workers become the settlement's, and they can give orders to every worker, add and remove members, rename it and move its bell. The **founder** (who rang it first) can't be removed and can hand that role to someone else; the founder leaves only after doing that.
- **Name** and **Move the bell**. The bell can't be broken, by you or anyone, and explosions skip it: Move the bell puts it in your inventory, then place it and crouch-tap it again.

A plain tap still rings the bell. Village bells aren't yours to claim (for now).

Workers belong to the settlement (on paper, to its founder), so someone who leaves takes none with them. A settlement can have **8 workers for each person in it**; on your own you can have 8. A server operator can change the 8 to keep the server running smoothly.

## Haulers

**Build one:** a barrel holding a **bundle** and **leather boots** (no tools), carved pumpkin on top. It wears a leather cap and a backpack. It never digs.

**Mark a depot** first: tap the ground with the Survey Stake, pick **Make a depot here**, set the width and length, check the outline, then tap again and confirm. It needs a flat floor with 2 blocks of room. One per settlement, up to 16 by 16; 5 by 7 holds 16 chests, a bigger area more.

**Three rounds a day** (morning, midday and evening) it walks the same loop of chests, nearest first: your settlement's Diggers' and Miners' drop-off chests, plus any chest you tap with the stake while it's linked (**Hauler pickup**). It carries 18 stacks at a time and brings everything back to the depot. A drop-off chest that gets about 3/4 full calls it for an extra trip. It never takes goods from home chests or puts anything in them. It still takes its own food from its own home chest in the morning, like the other workers.

**Supplies.** On those same three rounds it also tops up workers who are running low: under 16 torches, under 2 food, or no spare tool. It puts torches (up to 64), food (up to 8) and one spare tool straight into that worker's inventory at the job. Torches, food and spare tools come from the depot, or from other settlement storage if the depot is out. A new tool comes from the chest under the Smith's forge. A worn tool in a drop-off goes back to the Smith. If someone is out of tools or out of torches, it makes an extra trip after it finishes the chest it is at. It never takes a worker's kit, and it never takes from a home chest.

**In the depot** it sets up chests in rows with walkways and sorts as it stores: one kind of item per chest, grouped (stone and dirt, ores and metals, wood, food, other). Between rounds it tidies: it merges half stacks and moves strays (never shulker boxes, named items or tools).

**Chests:** it takes them from your settlement's storage chests, or tap it holding chests. It never crafts them. With none it says **I need chests for the depot**. When every chest is full it keeps what it carries, waits at the depot and says **The depot is full** once, then carries on when there's room.

Its menu: **Do a round now**, **Deliver supplies now**, Come here, Stop, Continue, Drop off (at the depot), Go home, and its **Pickup points**. Stop means no rounds and no supply trips until Continue, Do a round now, or Deliver supplies now. It sleeps at night and tires from walking (more when loaded); carrying at dusk, it delivers first.

**/crew:haul <worker> <from> <to> [items]** moves things from one chest to another (places by name or as "x y z"; items comma separated). **/crew:round <worker>** does a round now. **/crew:supply <worker>** delivers supplies now.

## Stop and continue

**Stop** asks: stop here, or stop and drop off what it carries.

Either way it **remembers where it was**. Pick **Continue** in its menu and it walks back and picks the job up where it left off. Sending it to drop off or calling it over works the same way.

Starting a new quarry forgets the old one.

It also carries on by itself after the server restarts, and after a night's sleep.

## Sharing and good manners

Only the **owner** and the players they allow can give a worker orders or tools. Owners add friends under **Who can give orders**. Everyone in your settlement can give orders to all its workers. Server operators can always help out.

**Workers dig whatever is inside the plan**, whoever built it, and with Clear above, everything over a quarry too. So stake your digs away from other people's builds, and check the outline (it shows the full height) before you confirm.

**Dismiss** (owners only) gives back its tools, what it carries, the barrel and the pumpkin.

## The Sifter

Craft a **sieve**: eight **iron bars** in a ring around one **stick**. That is three iron ingots of bars. The sieve has a black outline so it reads clearly in your hand.

1. Place the sieve. Put a **chest on top** (gravel, sand, dirt, or soul sand) and a **chest underneath** for the finds.
2. **Use the sieve** to sift one piece. Holding a piece sifts that one into your inventory. An empty hand takes one from the chest on top.
3. Power it with **redstone** and it keeps sifting whenever more input arrives, day or night, until the power goes off.

A sieve in a barrel, with a carved pumpkin on top, builds a **Sifter**. It counts toward your worker limit. Look at a sieve and pick **Sift the sieve I'm looking at**, or type **/crew:sift**. It sifts through the day, sleeps at night, and picks up in the morning. Stop pauses it. Continue starts it again.

Most pieces yield nothing. About 1 in 10 gravel gives flint. Nuggets show up a few times in a hundred. A diamond is about 1 in 5,000 gravel, and rarer from sand. Dirt can give seeds. Soul sand, which you have to bring yourself, can give quartz or a gold nugget.

Anything that isn't gravel, sand, dirt, or soul sand stays in the input chest, ore included. Red sand and grass are left alone. The Miner and the Hauler can fill that top chest; the sieve only reads it.

## The Smith

Craft a **forge**: three coal along the bottom, a furnace in the middle, and iron ingots in the other six squares. The picture has a black outline.

1. Place the forge. Put a **chest on top** for fuel and materials, and a **chest underneath** for what it makes.
2. Put an **anvil** in a barrel and a carved pumpkin on top. That builds a **Smith**. The anvil is used up. It counts toward your worker limit.
3. Look at the forge and pick **Work the forge I'm looking at**, or type **/crew:smith**.

On its own it smelts raw iron, gold, and copper ore into ingots, and it leaves **two wooden tools** for each Digger, Miner, Woodcutter, and Farmer. You can also order a tool, a sword, armor, horse armor, a repair, or a smelt. Fuel is coal, charcoal, a lava bucket, wood, or planks. A lava bucket comes back empty.

It takes ore and metal from your depot and your settlement chests, and from the chest on top. It never takes from a home chest. Ingots and finished pieces go in the chest under the forge. In a settlement that chest counts in Storage.

When a worker breaks its last tool and the settlement has a Hauler, the Hauler brings one of the same kind from that chest, no better than the one it lost, and puts it in the worker's inventory. With no Hauler, the worker walks to that chest and takes it. If there is nothing it may take, it waits and tells you. It does not make a tool at its own crafting table. Worn tools the Hauler finds are brought back here to be repaired.

It sleeps at night and picks the forge up in the morning. Stop pauses it. Continue starts it again.

## Dev mode

For testing. It is off unless a server operator turns it on, and it does nothing while it is off.

**/crew:dev on** turns it on. **/crew:dev off** turns it off. **/crew:dev** opens the menu. **/crew:dev morning** and **/crew:dev night** skip the clock.

The menu is labelled **Dev mode**. It gives a Survey Stake, sieves, forges, and the tools and supplies each job uses, and it can spawn a Digger, Miner, Hauler, Woodcutter, Farmer, Sifter, or Smith with a home chest.

While it is on, the worker limit is lifted for the world. Skip to morning or night only works while it is on. Turning it off does not rewind the clock, and workers already spawned stay. The limit applies again.

## Commands

- **/crew:guide**: this guide
- **/crew:stake**: get a Survey Stake
- **/crew:menu <worker>**: open a worker's menu from anywhere
- **/crew:workers**: the workers you can give orders to
- **/crew:status <worker>**: what it's doing
- **/crew:come <worker>**: call it to you
- **/crew:halt <worker>**: stop it
- **/crew:join <helper> [lead]**: the helper joins the lead's shared job (or the worker your stake is linked to)
- **/crew:leave <worker>**: take that worker off a shared job. The other keeps going
- **/crew:continue <worker>**: pick its dig, forest, field, sifting, forge, or a Hauler's round back up
- **/crew:smith <worker>**: set a Smith working at the forge you are looking at
- **/crew:collect <worker> [job]**: go back for blocks that job left, once this worker has a tool that can break them
- **/crew:scout <worker> <from> <to> [report]**: a Miner walks that box and reports structures, ores, or both. It does not dig
- **/crew:forest <worker> <from> <to> [deposit]**: a Woodcutter keeps that forest
- **/crew:field <worker> <from> <to> [deposit]**: a Farmer keeps that field
- **/crew:flatten**, **/crew:fill**, **/crew:clearsite**, **/crew:trench**, **/crew:moat**, **/crew:terrace**: a Digger shapes that ground. **/crew:path** lays a path (two corners, or the one you staked)
- **/crew:round <worker>**: a Hauler does a round now
- **/crew:supply <worker>**: a Hauler delivers torches, food and a spare tool
- **/crew:haul <worker> <from> <to> [items]**: a Hauler moves things from one chest to another
- **/crew:sift <worker>**: set a Sifter working at the sieve you are looking at
- **/crew:allow <worker> <player>**: let a friend give orders
- **/crew:setplace "name"**: save the chest you're looking at as a named drop-off (add **true** to share it with everyone)
- **/crew:places**: list saved places
- **/crew:jobs**: every job and its options
- **/crew:cap [number]**: (operators) the worker limit, per person in a settlement and on your own
- **/crew:dev**: (operators) testing mode. Off unless you turn it on

## Tips

- Workers keep working when you walk away (up to 10 working at once far from everyone).
- It digs as fast as you would with the same tool. Better tools (and Efficiency) make it faster.
- If it can't find a way somewhere, it takes a shortcut once and tells you.
- It opens wooden doors and fence gates as it walks and shuts them behind it, even if you left them open. An iron door stays as it found it, and it only walks through when that door is already open.
- It walks in a straight line when the way is clear, and it uses dirt paths, stone, and planks you build. It goes around crops, beds, and workstations when there's another way.
- It never breaks doors, gates, trapdoors, chests with items in them, spawners or bedrock, and it leaves water and lava alone. It tells you about lava, spawners and diamonds it finds.
- Its menu status shows the job, how far along it is, its energy, its home, and any blocks it had to leave. The action bar shows the same progress while it works.
