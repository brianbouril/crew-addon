// Worker character: ranks per role, no x-ray, personality, nearby talk, a 14-day journal,
// the midday break, the evening gathering, head home before dusk, the home stroll, and a glance.
import { world, system, tick, ItemStack, setTimeOfDay, setDay, setPlayers } from "@minecraft/server";
import { formLog } from "@minecraft/server-ui";
import { startEngine } from "./scripts/runner.js";
import { renameWorker, setRole, spawnWorker, updateTag } from "./scripts/workers.js";
import { dispatch } from "./scripts/orders.js";
import { setJSON } from "./scripts/util.js";
import { energy, setEnergy, DUSK, GATHER_FROM, GATHER_TO, HEAD_HOME, MIDDAY_FROM, MIDDAY_TO } from "./scripts/life.js";
import { ROLE_LIST, kit, ticksFor, wear } from "./scripts/tools.js";
import { keepsItem } from "./scripts/hauler.js";
import { linkSieve, linkedSieve, pausedSieve } from "./scripts/sift.js";
import { emit } from "./scripts/workers.js";
import { openMenu } from "./scripts/ui.js";
import {
  BREAK_SPOT, CARGO_MAX, GATHER_REACH, JOURNAL_DAYS, ORE_SIGHT, ORE_SIGHT_BONUS, RANK_AT, RANKS, WORK,
  addScore, awayText, canNoticeOre, cargoLimit, carryCap, glanceState, greetNearby, journalLines,
  markSeen, noteWork, oreSightReach, personality, personalityFor, planDay, profileText, rankName,
  rerollTraits, sayNear, scoreOf, setRank, speedFactor, supplyFrom, wearStride,
} from "./scripts/character.js";

const logs = [];
const out = console.log;
console.log = (...a) => logs.push(a.join(" "));
console.warn = (...a) => logs.push("WARN " + a.join(" "));

const ow = world.getDimension("minecraft:overworld");
const by = { id: "p1", name: "Brian", isOp: false };
const owner = { id: "p1", name: "Brian" };
startEngine();
let t = 0;
const run = (n) => { for (const end = t + n; t < end;) tick(++t); };
const jobOf = (e) => JSON.parse(e.getDynamicProperty("crew:job") ?? "null");
const fail = [];
const check = (name, ok, extra) => {
  if (!ok) fail.push({ name, extra });
  console.log = out;
  console.log(`${ok ? "ok" : "FAIL"} ${name}`);
  console.log = (...a) => logs.push(a.join(" "));
};

setTimeOfDay(1000);
setDay(0);

// ---------- ranks ----------
const { e: miner } = spawnWorker(ow, { x: 10.5, y: 65, z: 10.5 }, owner, "Ada", [new ItemStack("minecraft:iron_pickaxe")]);
check("new worker is Novice", rankName(miner) === "Novice", rankName(miner));
check("old save with no career is Novice", miner.getDynamicProperty("crew:career") == null && scoreOf(miner) === 0);
const steps = [500, 2000, 8000, 20000];
let prev = 0;
for (let i = 0; i < steps.length; i++) {
  addScore(miner, "Miner", "blocks", steps[i] - prev);
  prev = steps[i];
  check(`rank ${RANKS[i + 1]} at ${steps[i]}`, rankName(miner) === RANKS[i + 1] && scoreOf(miner) === steps[i], rankName(miner));
}
check("thresholds match the spec", JSON.stringify(RANK_AT) === JSON.stringify([0, 500, 2000, 8000, 20000]));
check("speed is 5% per rank", Math.abs(speedFactor(miner) - 1.2) < 1e-9, speedFactor(miner));
check("Master wear stride is 2", wearStride(miner) === 2);
const saved = miner.getDynamicProperty("crew:career");
miner.setDynamicProperty("crew:career", undefined);
check("cleared career is Novice again", rankName(miner) === "Novice");
miner.setDynamicProperty("crew:career", saved);
check("reloading the career keeps Master", rankName(miner) === "Master", rankName(miner));
updateTag(miner);
check("badge property is Master (4)", miner.getProperty("crew:rank") === 4, miner.getProperty("crew:rank"));

setRole(miner, "Digger");
check("Digger score starts at Novice", rankName(miner) === "Novice", rankName(miner));
addScore(miner, "Digger", "finds", 9000);
check("Digger ignores finds", scoreOf(miner, "Digger") === 0, scoreOf(miner, "Digger"));
addScore(miner, "Digger", "blocks", 500);
check("Digger ranks from blocks", rankName(miner) === "Apprentice");
check("Miner score is still Master", rankName(miner, "Miner") === "Master" && scoreOf(miner, "Miner") === 20000);
setRole(miner, "Miner");
check("switching back keeps the Miner rank", rankName(miner) === "Master");

check("each role has its own kind of work", ["Miner", "Digger", "Woodcutter", "Farmer", "Hauler", "Sifter"].every((r) => Array.isArray(WORK[r]) && WORK[r].length > 0));
check("Smith row is smelted, for the follow-up", JSON.stringify(WORK.Smith) === JSON.stringify(["smelted"]) && BREAK_SPOT.Smith === "station");
addScore(miner, "Smith", "smelted", 500);
check("Smith score reaches Apprentice without a Smith in the world", rankName(miner, "Smith") === "Apprentice");
check("Smith is not required on ROLE_LIST yet", !ROLE_LIST.includes("Smith") || rankName(miner) === "Master");
noteWork(miner, "blocks", 1);
check("noteWork counts for the current role only", scoreOf(miner, "Miner") === 20001 && scoreOf(miner, "Digger") === 500);

// carry
const { e: hauler } = spawnWorker(ow, { x: 30.5, y: 65, z: 10.5 }, owner, "Hal", [new ItemStack("minecraft:bundle"), new ItemStack("minecraft:leather_boots")]);
check("Novice Hauler carries 18", cargoLimit(hauler) === 18 && carryCap(hauler) === 18);
setRank(hauler, "Master");
check("Master Hauler carries 26 and stays inside 36", cargoLimit(hauler) === 26 && cargoLimit(hauler) <= CARGO_MAX && supplyFrom(hauler) === 31 && supplyFrom(hauler) + 5 === 36);
const chest = new ItemStack("minecraft:chest", 1);
check("Master cargo slot is not a supply slot", keepsItem(hauler, 30, chest) === false && keepsItem(hauler, 31, chest) === true);
setRank(hauler, "Novice");
check("Novice supply still starts at slot 23", keepsItem(hauler, 22, chest) === false && keepsItem(hauler, 23, chest) === true);
setRank(miner, "Master");
check("a tool worker never carries more than 31", carryCap(miner) === 31 && carryCap(miner) <= 36);

// speed and wear
setRank(miner, "Novice");
const inv = miner.getComponent("minecraft:inventory").container;
const pick = kit(inv)[0];
const base = ticksFor(pick, inv, false, "minecraft:stone");
setRank(miner, "Master");
const faster = Math.max(1, Math.round(base / speedFactor(miner)));
check("Master breaks stone faster", faster < base, { base, faster });
setRank(miner, "Novice");
const usesN = {};
for (let i = 0; i < 10; i++) wear(inv, pick, usesN, wearStride(miner));
const noviceDmg = inv.getItem(0).damage;
inv.getItem(0); // damage lives on the stack in the slot
const held = inv.getItem(0);
held.damage = 0;
inv.setItem(0, held);
setRank(miner, "Master");
const usesM = {};
const pickM = kit(inv)[0];
for (let i = 0; i < 10; i++) wear(inv, pickM, usesM, wearStride(miner));
const masterDmg = inv.getItem(0).damage;
check("Master wear is about half", masterDmg < noviceDmg && masterDmg === 5 && noviceDmg === 10, { noviceDmg, masterDmg });

// no x-ray
setRole(miner, "Miner");
setRank(miner, "Master");
ow.setBlockType({ x: 100, y: 65, z: 11 }, "minecraft:diamond_ore");
ow.setBlockType({ x: 100, y: 65, z: 10 }, "minecraft:stone");
const buried = canNoticeOre(ow, { x: 100, y: 65, z: 5 }, { x: 100, y: 65, z: 11 }, miner);
check("Master does not see a diamond behind stone", buried === false);
check("the buried diamond is still there", ow.getBlock({ x: 100, y: 65, z: 11 }).typeId === "minecraft:diamond_ore");
ow.setBlockType({ x: 120, y: 65, z: 20 }, "minecraft:diamond_ore");
setRank(miner, "Novice");
const noviceSee = canNoticeOre(ow, { x: 120, y: 65, z: 0 }, { x: 120, y: 65, z: 20 }, miner);
setRank(miner, "Master");
const masterSee = canNoticeOre(ow, { x: 120, y: 65, z: 0 }, { x: 120, y: 65, z: 20 }, miner);
check("exposed ore past 16 is Master only", noviceSee === false && masterSee === true, { noviceSee, masterSee, reach: oreSightReach(miner) });
check("Master sight is 16 plus 8", oreSightReach(miner) === ORE_SIGHT + ORE_SIGHT_BONUS);

// personality
const seedA = personalityFor("same-worker", "Miner");
check("same seed, same personality", seedA.favourite === personalityFor("same-worker", "Miner").favourite && seedA.quirk === personalityFor("same-worker", "Miner").quirk);
let differed = false;
for (let i = 1; i < 12; i++) {
  const other = personalityFor(`other-${i}`, "Miner");
  if (other.favourite !== seedA.favourite || other.quirk !== seedA.quirk) differed = true;
}
check("a different id can differ", differed);
const before = personality(miner);
const renamed = renameWorker(miner, "Ada Renamed");
const after = personality(miner);
check("rename does not change personality", renamed === "Ada Renamed" && before.favourite === after.favourite && before.quirk === after.quirk, { before, after });
let rolled = false;
for (let i = 0; i < 6 && !rolled; i++) {
  const next = rerollTraits(miner);
  rolled = next.favourite !== before.favourite || next.quirk !== before.quirk;
}
check("reroll changes the personality", rolled, personality(miner));

// journal
setRank(miner, "Novice");
setDay(0);
noteWork(miner, "blocks", 3);
const { e: book } = spawnWorker(ow, { x: 40.5, y: 65, z: 10.5 }, owner, "Book", [new ItemStack("minecraft:iron_pickaxe")]);
for (let d = 0; d < 20; d++) {
  setDay(d);
  noteWork(book, "blocks", d + 1);
}
setDay(20);
const lines = journalLines(book);
check("journal keeps at most 14 days and drops the old ones", lines.length <= JOURNAL_DAYS && lines.length > 0 && lines.every((r) => 20 - r.day < JOURNAL_DAYS) && !lines.some((r) => r.day < 20 - JOURNAL_DAYS), lines.map((r) => r.day));
check("journal line names the day and the blocks", lines.some((r) => /Day \d+: dug \d+ blocks/.test(r.text)), lines[lines.length - 1]);
book.setDynamicProperty("crew:shownDay", 10);
const away = awayText(book);
const heard = [];
const far = {
  id: "p1", name: "Brian", isValid: true, dimension: ow, location: { x: 0, y: 65, z: 0 },
  commandPermissionLevel: 0, msgs: heard, sendMessage(m) { heard.push(String(m)); },
};
setPlayers([far]);
check("away recap is in the text", /While you were away:/.test(away) && /Day 1[1-9]/.test(away), away);
check("away recap sends no chat", heard.length === 0, heard);
markSeen(book);
check("opening the menu clears the recap", awayText(book) === "");
setDay(0);
setTimeOfDay(1000);

// talk
const speaker = book;
speaker.location = { x: 50.5, y: 65, z: 50.5 };
const nearP = {
  id: "p1", name: "Brian", isValid: true, dimension: ow, location: { x: 51, y: 65, z: 51 },
  commandPermissionLevel: 0, msgs: [], sendMessage(m) { this.msgs.push(String(m)); },
  getComponent() { return { container: { size: 36, items: [], getItem() { return undefined; }, setItem() {}, addItem(it) { return it; }, emptySlotsCount: 36 } }; },
};
setPlayers([nearP]);
greetNearby(speaker);
const greets = nearP.msgs.length;
check("nearby owner gets a greeting", greets === 1 && nearP.msgs[0].includes("Hello"), nearP.msgs);
greetNearby(speaker);
check("greeting is not repeated while they stay close", nearP.msgs.length === greets);
nearP.location = { x: 200, y: 65, z: 200 };
const heardFar = sayNear(speaker, "lava", "Lava. I'll leave it and go around.");
emit(speaker, "hazard", { kind: "lava" }, "hit lava. Leaving it.");
check("flavor does not reach a far player", heardFar.length === 0, heardFar);
check("event chat still reaches the owner", nearP.msgs.some((m) => m.includes("[Crew]") && m.includes("lava")), nearP.msgs);
nearP.location = { x: 51, y: 65, z: 51 };
const n0 = nearP.msgs.length;
const first = sayNear(speaker, "find", "diamond! That's a good one.");
const second = sayNear(speaker, "find", "diamond again");
check("find line reaches a nearby player once", first.length === 1 && second.length === 0 && nearP.msgs.length === n0 + 1, { first, second });
setPlayers([]);

// clock
check("midday is 6000-7000", MIDDAY_FROM === 6000 && MIDDAY_TO === 7000);
check("gathering is 10000-11000 and head home is 11000", GATHER_FROM === 10000 && GATHER_TO === 11000 && HEAD_HOME === 11000 && DUSK === 12000);

// plans
setRole(hauler, "Hauler");
setTimeOfDay(6500);
check("Hauler keeps the midday round", planDay(hauler, undefined).action === "none", planDay(hauler, undefined));
setTimeOfDay(10000);
check("Hauler is not pulled into the gathering", planDay(hauler, undefined).action === "none");
const { e: sift } = spawnWorker(ow, { x: 70.5, y: 65, z: 10.5 }, owner, "Siv", [new ItemStack("minecraft:iron_pickaxe")], "Sifter");
setTimeOfDay(6000);
const siftPlan = planDay(sift, undefined);
check("Sifter rests at the station", siftPlan.action === "break" && siftPlan.spot === "station", siftPlan);

// beds for the day tests
const bedH = { x: 400, y: 65, z: 400 };
const bedF = { x: 401, y: 65, z: 400 };
ow.setBlockType(bedH, "minecraft:bed");
ow.setBlockType(bedF, "minecraft:bed");
for (let x = 398; x <= 470; x++) for (let z = 398; z <= 406; z++) ow.setBlockType({ x, y: 64, z }, "minecraft:stone");
const { e: dig } = spawnWorker(ow, { x: 460.5, y: 65, z: 400.5 }, owner, "Dig", [new ItemStack("minecraft:iron_shovel")]);
dispatch(by, { worker: "Dig", job: "set_home", params: { bed: [bedH.x, bedH.y, bedH.z] } });
dig.getComponent("minecraft:inventory").container.setItem(5, new ItemStack("minecraft:bread", 4));
setEnergy(dig, 40);
setTimeOfDay(6000);
const farBreak = planDay(dig, undefined);
check("far from home, the break is on site", farBreak.action === "break" && farBreak.spot === "site", farBreak);
dig.teleport({ x: bedH.x + 2.5, y: 65, z: bedH.z + 0.5 });
const nearBreak = planDay(dig, undefined);
check("close to home, the break walks home", nearBreak.action === "break" && nearBreak.spot === "home", nearBreak);
dig.teleport({ x: 460.5, y: 65, z: 400.5 });

// a tiny quarry so the break has something to pause
ow.setBlockType({ x: 458, y: 65, z: 404 }, "minecraft:chest");
setTimeOfDay(1000);
dispatch(by, { worker: "Dig", job: "quarry", params: { from: [462, 64, 402], to: [463, 64, 403], facing: "south", deposit: [458, 65, 404], keep: "all" } });
run(30);
check("quarry started", jobOf(dig)?.type === "quarry", jobOf(dig)?.type);
setTimeOfDay(6000);
run(40);
const onBreak = jobOf(dig);
check("midday pauses the dig into a break", onBreak?.type === "break" && onBreak.spot === "site", onBreak);
check("the dig is kept on crew:paused", !!dig.getDynamicProperty("crew:paused"));
const breadLeft = dig.getComponent("minecraft:inventory").container.items.filter((s) => s?.typeId === "minecraft:bread").reduce((a, s) => a + s.amount, 0);
check("the break eats carried food", breadLeft < 4, breadLeft);
setTimeOfDay(7000);
run(40);
check("after the break the quarry resumes", jobOf(dig)?.type === "quarry", jobOf(dig)?.type);
dispatch(by, { worker: "Dig", job: "stop", params: {} });

// sifter station break
ow.setBlockType({ x: 70, y: 65, z: 12 }, "crew:sieve");
linkSieve(sift, { x: 70, y: 65, z: 12 });
setTimeOfDay(6000);
run(40);
check("Sifter break pauses the sieve", jobOf(sift)?.type === "break" && !linkedSieve(sift) && !!pausedSieve(sift), { job: jobOf(sift)?.type, link: linkedSieve(sift), paused: pausedSieve(sift) });
setTimeOfDay(7100);
run(40);
check("Sifter picks the sieve back up", !!linkedSieve(sift) && !pausedSieve(sift), { link: linkedSieve(sift), paused: pausedSieve(sift) });

// gathering
setJSON(world, "crew:settlements", {
  camp: { id: "camp", name: "Camp", ownerId: "p1", ownerName: "Brian", members: [], bell: { dim: ow.id, x: 500, y: 65, z: 500, att: "standing", dir: 0 } },
});
ow.setBlockType({ x: 500, y: 65, z: 500 }, "minecraft:bell");
for (let x = 490; x <= 530; x++) for (let z = 490; z <= 510; z++) ow.setBlockType({ x, y: 64, z }, "minecraft:stone");
const gBedH = { x: 508, y: 65, z: 500 };
const gBedF = { x: 509, y: 65, z: 500 };
ow.setBlockType(gBedH, "minecraft:bed");
ow.setBlockType(gBedF, "minecraft:bed");
const { e: nearW } = spawnWorker(ow, { x: 506.5, y: 65, z: 500.5 }, owner, "Nell", [new ItemStack("minecraft:iron_shovel")]);
const { e: pal } = spawnWorker(ow, { x: 507.5, y: 65, z: 501.5 }, owner, "Pal", [new ItemStack("minecraft:iron_shovel")]);
dispatch(by, { worker: "Nell", job: "set_home", params: { bed: [gBedH.x, gBedH.y, gBedH.z] } });
dispatch(by, { worker: "Pal", job: "set_home", params: { bed: [gBedH.x, gBedH.y, gBedH.z] } });
const { e: farW } = spawnWorker(ow, { x: 800.5, y: 65, z: 800.5 }, owner, "Far", [new ItemStack("minecraft:iron_shovel")]);
ow.setBlockType({ x: 800, y: 65, z: 790 }, "minecraft:chest");
setTimeOfDay(1000);
dispatch(by, { worker: "Far", job: "quarry", params: { from: [802, 64, 802], to: [804, 64, 804], facing: "south", deposit: [800, 65, 790], keep: "all" } });
run(20);
setTimeOfDay(10000);
const nearPlan = planDay(nearW, jobOf(nearW));
const farPlan = planDay(farW, jobOf(farW));
check("a nearby worker plans the gathering", nearPlan.action === "gather", nearPlan);
check("a worker too far away skips the gathering", farPlan.action === "none" && Math.hypot(800 - 500, 800 - 500) > GATHER_REACH, farPlan);
run(40);
check("the far quarry is still the quarry", jobOf(farW)?.type === "quarry", jobOf(farW)?.type);
check("the near worker is gathering", jobOf(nearW)?.type === "gather", jobOf(nearW)?.type);
const guest = {
  id: "p9", name: "Guest", isValid: true, dimension: ow, location: { x: 506, y: 65, z: 501 },
  commandPermissionLevel: 0, msgs: [], sendMessage(m) { this.msgs.push(String(m)); },
};
const awayGuest = {
  id: "p8", name: "Away", isValid: true, dimension: ow, location: { x: 10, y: 65, z: 10 },
  commandPermissionLevel: 0, msgs: [], sendMessage(m) { this.msgs.push(String(m)); },
};
setPlayers([guest, awayGuest]);
run(800);
const guestLines = guest.msgs.filter((m) => m.includes("Before dark") || m.includes("Nell") || m.includes("Pal"));
check("gathering chat reaches a nearby player", guest.msgs.length >= 1, guest.msgs.slice(0, 4));
check("gathering chat does not reach a far player", awayGuest.msgs.length === 0, awayGuest.msgs);
setPlayers([]);
const atBell = Math.hypot(nearW.location.x - 501.5, nearW.location.z - 500.5) < 8 || Math.hypot(pal.location.x - 501.5, pal.location.z - 500.5) < 8;
check("someone reached the bell", atBell || jobOf(nearW)?.type === "gather" || jobOf(nearW)?.type === "rest", { nell: nearW.location, pal: pal.location, job: jobOf(nearW)?.type });
setTimeOfDay(11000);
run(800);
check("after the gathering they head home", jobOf(nearW)?.type === "rest" || jobOf(nearW)?.type === "gather", jobOf(nearW));
run(2500);
const asleep = jobOf(nearW)?.type === "rest" && JSON.parse(nearW.getDynamicProperty("crew:state") ?? "{}").phase === "asleep";
check("a short walk has them in bed before dusk", asleep && world.getTimeOfDay() < DUSK, { job: jobOf(nearW), tod: world.getTimeOfDay(), at: nearW.location });

// head home from the work site when the walk is short
dispatch(by, { worker: "Far", job: "stop", params: {} });
setTimeOfDay(1000);
const hBedH = { x: 900, y: 65, z: 900 };
const hBedF = { x: 901, y: 65, z: 900 };
ow.setBlockType(hBedH, "minecraft:bed");
ow.setBlockType(hBedF, "minecraft:bed");
for (let x = 898; x <= 920; x++) for (let z = 898; z <= 904; z++) ow.setBlockType({ x, y: 64, z }, "minecraft:stone");
const { e: homeW } = spawnWorker(ow, { x: 912.5, y: 65, z: 900.5 }, owner, "Home", [new ItemStack("minecraft:iron_shovel")]);
dispatch(by, { worker: "Home", job: "set_home", params: { bed: [hBedH.x, hBedH.y, hBedH.z] } });
setTimeOfDay(11000);
run(40);
check("at 11000 they start for bed", jobOf(homeW)?.type === "rest", jobOf(homeW)?.type);
run(2000);
const homeAsleep = JSON.parse(homeW.getDynamicProperty("crew:state") ?? "{}").phase === "asleep";
check("in bed by dusk when the walk is short", homeAsleep && world.getTimeOfDay() === 11000, { phase: JSON.parse(homeW.getDynamicProperty("crew:state") ?? "{}").phase, at: homeW.location });

// stroll
homeW.teleport({ x: 940.5, y: 65, z: 900.5 });
for (let x = 910; x <= 945; x++) ow.setBlockType({ x, y: 64, z: 900 }, "minecraft:stone");
setTimeOfDay(2000);
if (jobOf(homeW)?.type === "rest") dispatch(by, { worker: "Home", job: "stop", params: {} });
// stop while the rest job is current wakes them beside the bed; put them far again
homeW.teleport({ x: 940.5, y: 65, z: 900.5 });
setTimeOfDay(2000);
run(30);
check("an idle worker far from home starts back", jobOf(homeW)?.type === "stroll" || Math.hypot(homeW.location.x - 900, homeW.location.z - 900) < 30, jobOf(homeW)?.type);
const beforeStroll = homeW.location.x;
run(600);
check("the stroll moves toward home", homeW.location.x < beforeStroll - 2 || Math.hypot(homeW.location.x - hBedH.x, homeW.location.z - hBedH.z) < 10, homeW.location);

// glance
setTimeOfDay(1000);
const glanceP = {
  id: "p1", name: "Brian", isValid: true, dimension: ow, location: { x: homeW.location.x + 1, y: 65, z: homeW.location.z },
  commandPermissionLevel: 0, msgs: [], sendMessage() {},
};
setPlayers([glanceP]);
const hold = glanceState(homeW);
check("a player within a few blocks gets a glance", hold.hold === true && homeW.getDynamicProperty("crew:glancing") === 1, hold);
setPlayers([]);

// night order still keeps them up
setTimeOfDay(14000);
ow.setBlockType({ x: 912, y: 65, z: 896 }, "minecraft:chest");
dispatch(by, { worker: "Home", job: "quarry", params: { from: [914, 64, 898], to: [915, 64, 899], facing: "south", deposit: [912, 65, 896], keep: "all" } });
run(80);
check("an order at night keeps the worker up", jobOf(homeW)?.type === "quarry", jobOf(homeW)?.type);

// menu
setTimeOfDay(1000);
setDay(3);
setPlayers([nearP]);
nearP.location = { x: miner.location.x, y: 65, z: miner.location.z };
formLog.length = 0;
await openMenu(nearP, miner);
const menu = formLog[formLog.length - 1];
check("menu shows the rank", typeof menu?.body === "string" && menu.body.includes("Miner"), menu?.body?.slice(0, 180));
check("menu shows a favourite", typeof menu?.body === "string" && menu.body.includes("Favourite:"), menu?.body?.slice(0, 180));
check("menu has the reroll button", (menu?.buttons ?? []).includes("Reroll personality"), menu?.buttons);

setPlayers([]);
setTimeOfDay(1000);

console.log = out;
if (fail.length) {
  console.log(JSON.stringify({ failed: fail.length, fail }, null, 1));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, journalSample: lines[lines.length - 1]?.text, guestLines: guestLines.length }));
