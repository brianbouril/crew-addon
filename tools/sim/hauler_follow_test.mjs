// Hauler follows you (specs/hauler-follow.md, done criterion 1).
// One settlement ("Followton") around x 200. The Hauler walks to Brian, catches up, carries
// what he hands it, sleeps at dusk, and leaves rounds alone while it is following.
import { world, ItemStack, setPlayers, setTimeOfDay, fire } from "@minecraft/server";
import {
  ow, logs, check, fails, finish, run, runUntil, mkPlayer, asBy, placeBell, chest, fill, events, jobOf, stateOf,
} from "./hauler_common.mjs";
import "./scripts/main.js";
import { addMember, foundSettlement, noteChestUse, saveDepotUnits, settlementOf } from "./scripts/settlement.js";
import { spawnWorker, meta } from "./scripts/workers.js";
import { dispatch } from "./scripts/orders.js";
import { setEnergy } from "./scripts/life.js";
import { getJSON, setJSON } from "./scripts/util.js";
import { FOLLOW_STALL, depotLayout, haulStatus, isCarried, markDepot } from "./scripts/hauler.js";
import { giveHeldCargo, giveHeldChests } from "./scripts/ui.js";
import { planDay, scoreOf, setRank } from "./scripts/character.js";

const TITLE = "hauler follow";
const brian = mkPlayer("p1", "Brian", false, { x: 200.5, y: 65, z: 200.5 });
brian.selectedSlotIndex = 0;
const ada = mkPlayer("p2", "Ada", false, { x: 200.5, y: 65, z: 150.5 });
ada.selectedSlotIndex = 0;
setPlayers([brian, ada]);
const by = asBy(brian);
fire("world.afterEvents.worldLoad", {});
setTimeOfDay(1000);
const OW = "minecraft:overworld";
const owner = { id: "p1", name: "Brian" };
const gap = (e, p) => Math.hypot(e.location.x - p.location.x, e.location.y - p.location.y, e.location.z - p.location.z);
const nether = world.getDimension("minecraft:nether");

check("setup: Followton founded", foundSettlement(brian, placeBell(brian, { x: 180, y: 65, z: 180 }), "Followton").ok);
const gear = () => [new ItemStack("minecraft:bundle"), new ItemStack("minecraft:leather_boots")];
const H = spawnWorker(ow, { x: 200.5, y: 65, z: 208.5 }, owner, "Porter", gear()).e;
const hName = meta(H).name;
const packer = spawnWorker(ow, { x: 300.5, y: 65, z: 200.5 }, owner, "Packer", gear()).e;
const toter = spawnWorker(ow, { x: 302.5, y: 65, z: 200.5 }, owner, "Toter", gear()).e;
packer.setDynamicProperty("crew:haulOff", true);
toter.setDynamicProperty("crew:haulOff", true);
const dig = spawnWorker(ow, { x: 304.5, y: 65, z: 200.5 }, owner, "Delve", [new ItemStack("minecraft:stone_shovel")]).e;
run(5);

// ================= orders =================
{
  const no = dispatch(by, { worker: "Delve", job: "follow", params: {} });
  check("Order: a Digger refuses follow", !no.ok && /Hauler/.test(no.message) && /Following/.test(no.message), no.message);
  const consoleNo = dispatch({ id: "c", name: "console", console: true }, { worker: hName, job: "follow", params: {} });
  check("Order: the console must name a player", !consoleNo.ok && /player/.test(consoleNo.message), consoleNo.message);
  const yes = dispatch(by, { worker: hName, job: "follow", params: {} });
  check("Order: a Hauler follows the player who ordered it", yes.ok && jobOf(H)?.type === "follow" && jobOf(H)?.target?.name === "Brian", yes.message);
}

// ================= distance and catch-up =================
{
  let maxStep = 0;
  let prev = { ...H.location };
  const watch = () => {
    const d = Math.hypot(H.location.x - prev.x, H.location.y - prev.y, H.location.z - prev.z);
    if (d > maxStep) maxStep = d;
    prev = { ...H.location };
  };
  const blinksBefore = logs.filter((l) => l.includes("[Crew-Blink]")).length;
  check("Distance: it walks to within 3", runUntil(() => gap(H, brian) <= 3.5, 4000, watch), { gap: gap(H, brian), at: H.location });
  brian.location = { x: 200.5, y: 65, z: 160.5 };
  run(30, watch);
  check("Catch-up: past 12 blocks the status says catching up", /Catching up/.test(haulStatus(H, jobOf(H), stateOf(H))), haulStatus(H, jobOf(H), stateOf(H)));
  check("Catch-up: it reaches the player again", runUntil(() => gap(H, brian) <= 3.5, 8000, watch), { gap: gap(H, brian), at: H.location });
  check("Catch-up: no tick jumps more than 2 blocks", maxStep < 2, maxStep);
  check("Catch-up: no blink shortcut", logs.filter((l) => l.includes("[Crew-Blink]")).length === blinksBefore);
}

// ================= lost, then back =================
{
  const at = { ...H.location };
  brian.dimension = nether;
  run(40);
  check("Lost: it stays put in the other dimension", gap(H, { location: at }) < 1.5, { at: H.location, was: at });
  check("Lost: it says so once", events("follow_lost", hName).length === 1, events("follow_lost", hName).length);
  run(40);
  check("Lost: it does not say so again", events("follow_lost", hName).length === 1);
  check("Lost: status is waiting", /Waiting/.test(haulStatus(H, jobOf(H), stateOf(H))), stateOf(H));
  brian.dimension = ow;
  brian.location = { x: H.location.x, y: 65, z: H.location.z + 8 };
  check("Lost: it follows again when the player is back", runUntil(() => gap(H, brian) <= 3.5, 4000), { gap: gap(H, brian) });
}

// ================= reload =================
{
  const id = jobOf(H)?.id;
  H.isValid = false;
  run(1);
  H.isValid = true;
  check("Reload: the follow job is still saved", jobOf(H)?.type === "follow" && jobOf(H)?.id === id, jobOf(H));
  run(45);
  brian.location = { x: brian.location.x, y: 65, z: brian.location.z + 10 };
  check("Reload: after it loads it walks to the player again", runUntil(() => gap(H, brian) <= 3.5, 4000), { gap: gap(H, brian), job: jobOf(H)?.type });
}

// ================= a named player, then toggle off =================
{
  const adaJoin = addMember(by, settlementOf(owner), { id: ada.id, name: ada.name });
  check("Order: a settlement member can be followed", adaJoin.ok, adaJoin.message);
  const sam = mkPlayer("p3", "Sam", false, { x: 10, y: 65, z: 10 });
  setPlayers([brian, ada, sam]);
  const noSam = dispatch(by, { worker: hName, job: "follow", params: { player: "Sam" } });
  check("Order: a player who cannot give orders is refused", !noSam.ok && /give it orders/.test(noSam.message), noSam.message);
  check("Order: the refusal leaves the current follow", jobOf(H)?.type === "follow" && jobOf(H)?.target?.name === "Brian", jobOf(H));
  const go = dispatch(by, { worker: hName, job: "follow", params: { player: "Ada" } });
  check("Order: a named player is who it follows", go.ok && jobOf(H)?.target?.name === "Ada", go.message);
  check("Order: it walks to Ada, not back to Brian", runUntil(() => gap(H, ada) < gap(H, brian) && gap(H, ada) <= 4, 6000), { ada: gap(H, ada), brian: gap(H, brian) });
  const end = dispatch(by, { worker: hName, job: "follow", params: { player: "Ada" } });
  check("Order: follow again for the same player ends it", end.ok && /stopped following/.test(end.message) && !jobOf(H), end.message);
  const again = dispatch(by, { worker: hName, job: "follow", params: {} });
  check("Order: Follow me starts it again", again.ok && jobOf(H)?.type === "follow" && jobOf(H)?.target?.name === "Brian", again.message);
  check("Order: it comes back to Brian", runUntil(() => gap(H, brian) <= 3.5, 8000), { gap: gap(H, brian) });
}

// ================= give up when too far, or stuck =================
{
  const lostYou = () => brian.msgs.filter((m) => m.includes("lost you")).length;
  const spot = { ...H.location };
  brian.location = { x: spot.x, y: 65, z: spot.z + 60 };
  run(15);
  check("Lost: past 48 blocks it stops and says it lost you", gap(H, brian) > 48 && jobOf(H)?.type === "follow" && lostYou() === 1, { gap: gap(H, brian), said: lostYou(), job: jobOf(H)?.type });
  const said = lostYou();
  run(30);
  check("Lost: it says so once and stays in follow", lostYou() === said && jobOf(H)?.type === "follow");
  brian.location = { x: H.location.x + 6, y: 65, z: H.location.z };
  check("Lost: within 12 blocks it follows again", runUntil(() => gap(H, brian) <= 3.5, 4000), { gap: gap(H, brian) });
  const c = { x: Math.floor(H.location.x), z: Math.floor(H.location.z) };
  /** @type {{x:number,y:number,z:number}[]} */
  const walls = [];
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (const y of [65, 66]) {
      const p = { x: c.x + dx, y, z: c.z + dz };
      ow.setBlockType(p, "minecraft:stone");
      walls.push(p);
    }
  }
  brian.location = { x: H.location.x, y: 65, z: H.location.z + 20 };
  const beforeStall = lostYou();
  run(FOLLOW_STALL - 80);
  check("Lost: 30 seconds have not passed, so it has not given up yet", lostYou() === beforeStall && jobOf(H)?.type === "follow", { said: lostYou(), gap: gap(H, brian) });
  run(160);
  check("Lost: stuck for about 30 seconds, it says it lost you and waits", lostYou() === beforeStall + 1 && jobOf(H)?.type === "follow" && gap(H, brian) > 12, { said: lostYou(), gap: gap(H, brian) });
  for (const p of walls) ow.setBlockType(p, "minecraft:air");
  brian.location = { x: H.location.x, y: 65, z: H.location.z + 6 };
  check("Lost: after the wait, coming within 12 starts it walking again", runUntil(() => gap(H, brian) <= 3.5, 4000), { gap: gap(H, brian) });
}

// ================= an urgent need is said once, and it keeps following =================
{
  const pike = spawnWorker(ow, { x: 330.5, y: 65, z: 200.5 }, owner, "Pike", [new ItemStack("minecraft:wooden_pickaxe")]).e;
  const urgent = () => brian.msgs.filter((m) => m.includes("Pike") && m.includes("torches") && m.includes("staying with you")).length;
  run(25);
  check("Urgent: it tells you once who needs what", urgent() === 1, brian.msgs.slice(-3));
  check("Urgent: it does not leave the follow", jobOf(H)?.type === "follow", jobOf(H));
  run(40);
  check("Urgent: it does not say the same need again", urgent() === 1);
  pike.inv.setItem(6, new ItemStack("minecraft:torch", 64));
}

// ================= one handed stack, then night =================
{
  brian.inv.setItem(0, new ItemStack("minecraft:bread", 4));
  const before = scoreOf(H);
  check("Cargo: a tap moves the stack into cargo", giveHeldCargo(brian, H) === true && brian.inv.getItem(0) === undefined, brian.inv.getItem(0));
  let slot = -1;
  for (let i = 5; i < 23; i++) if (H.inv.getItem(i)?.typeId === "minecraft:bread") slot = i;
  check("Cargo: bread sits in a cargo slot and counts as carried", slot >= 5 && isCarried(H, slot, H.inv.getItem(slot)), slot);
  check("Cargo: noteWork counts the stack as delivered", scoreOf(H) === before + 1, scoreOf(H));
  H.inv.setItem(23, new ItemStack("minecraft:bread", 2));
  check("Cargo: food in a supply slot is not carried", !isCarried(H, 23, H.inv.getItem(23)));
  setTimeOfDay(13000);
  check("Night: at dusk it goes to bed", runUntil(() => jobOf(H)?.type === "rest" && jobOf(H)?.reason === "night", 4000), jobOf(H));
  check("Night: the follow is bookmarked", H.getDynamicProperty("crew:followResume") === true && getJSON(H, "crew:followHold", {}).target?.name === "Brian", getJSON(H, "crew:followHold", undefined));
  check("Night: it lies down", runUntil(() => stateOf(H).phase === "asleep", 2000), stateOf(H).phase);
  setTimeOfDay(1000);
  check("Night: in the morning it follows again", runUntil(() => jobOf(H)?.type === "follow" && jobOf(H)?.target?.name === "Brian", 4000), jobOf(H));
  let bread = 0;
  for (let i = 5; i < 23; i++) if (H.inv.getItem(i)?.typeId === "minecraft:bread") bread += H.inv.getItem(i).amount;
  check("Night: the handed bread is still in cargo", bread === 4, bread);
}

// ================= worn out, then a follow ordered at night =================
{
  for (let i = 23; i < H.inv.size; i++) H.inv.setItem(i, undefined);
  setEnergy(H, 5);
  check("Energy: worn out, it rests", runUntil(() => jobOf(H)?.type === "rest" && jobOf(H)?.reason === "tired", 4000), jobOf(H));
  setEnergy(H, 100);
  check("Energy: after the rest it follows again", runUntil(() => jobOf(H)?.type === "follow", 4000), jobOf(H));
  const end = dispatch(by, { worker: hName, job: "follow", params: { end: true } });
  check("Order: Stop following ends it", end.ok && !jobOf(H), end.message);
  check("Order: rounds wait out the minute", H.getDynamicProperty("crew:hold") === 60, H.getDynamicProperty("crew:hold"));
  setTimeOfDay(13000);
  const night = dispatch(by, { worker: hName, job: "follow", params: {} });
  check("Night: a follow ordered at night starts", night.ok && jobOf(H)?.type === "follow", night.message);
  run(80);
  check("Night: that order keeps it up", jobOf(H)?.type === "follow", jobOf(H));
  setTimeOfDay(1000);
  run(25);
}

// ================= the day plan does not pull it off follow =================
{
  setTimeOfDay(6500);
  check("Day: noon does not pause a follow", planDay(H, jobOf(H)).action === "none", planDay(H, jobOf(H)));
  setTimeOfDay(11500);
  check("Day: the head-home hour does not pause a follow", planDay(H, jobOf(H)).action === "none", planDay(H, jobOf(H)));
  setTimeOfDay(1000);
}

// ================= follow is solo =================
{
  const joined = dispatch(by, { worker: "Packer", job: "join", params: { lead: hName } });
  check("Team: a second Hauler cannot join a follow", !joined.ok && /isn't on a job a helper can join/.test(joined.message), joined.message);
  check("Team: the lead keeps following alone", jobOf(H)?.type === "follow" && !jobOf(H)?.teamId && jobOf(packer)?.type !== "follow", { lead: jobOf(H), packer: jobOf(packer)?.type });
  void toter;
}

// ================= rounds wait =================
{
  const S = () => settlementOf(owner);
  const marked = markDepot(by, S(), { dim: OW, from: { x: 240, y: 64, z: 196 }, to: { x: 244, y: 64, z: 202 } });
  check("Rounds: depot marked", marked.ok, marked.message);
  const pickup = { dim: OW, x: 400, y: 65, z: 200, label: "the far pickup" };
  setJSON(H, "crew:pickups", [pickup]);
  const box = chest({ x: 400, y: 65, z: 200 });
  fill(box, "minecraft:cobblestone", 64 * 8);
  noteChestUse(OW, pickup);
  run(40);
  check("Rounds: a due morning round does not start while it follows", jobOf(H)?.type === "follow", jobOf(H));
  const held = dispatch(by, { worker: hName, job: "follow", params: { end: true } });
  check("Rounds: stop following does not start a round during the hold", held.ok && H.getDynamicProperty("crew:hold") === 60, held.message);
  run(40);
  check("Rounds: still not on a round during the hold", jobOf(H)?.type !== "round", jobOf(H));
  H.setDynamicProperty("crew:hold", undefined);
  check("Rounds: after the hold a round starts", runUntil(() => jobOf(H)?.type === "round", 4000), jobOf(H));
  const roundId = jobOf(H)?.id;
  const back = dispatch(by, { worker: hName, job: "follow", params: {} });
  check("Rounds: follow pauses the round that was going", back.ok && jobOf(H)?.type === "follow" && getJSON(H, "crew:paused", {}).job?.type === "round" && getJSON(H, "crew:paused", {}).job?.id === roundId, getJSON(H, "crew:paused", {}));
  setTimeOfDay(13000);
  check("Rounds: night does not replace the saved round", runUntil(() => jobOf(H)?.type === "rest", 4000) && getJSON(H, "crew:paused", {}).job?.id === roundId, getJSON(H, "crew:paused", {}));
  setTimeOfDay(1000);
  check("Rounds: morning follow still has that round saved", runUntil(() => jobOf(H)?.type === "follow", 4000) && getJSON(H, "crew:paused", {}).job?.id === roundId, { job: jobOf(H)?.type, paused: getJSON(H, "crew:paused", {}) });
  dispatch(by, { worker: hName, job: "follow", params: { end: true } });
  H.setDynamicProperty("crew:hold", undefined);
  check("Rounds: stopping the follow picks that round back up", runUntil(() => jobOf(H)?.type === "round" && jobOf(H)?.id === roundId, 4000), jobOf(H));
}

// ================= a handed stack is not scored again at the depot =================
{
  dispatch(by, { worker: hName, job: "stop", params: {} });
  setJSON(H, "crew:paused", undefined);
  setJSON(H, "crew:pickups", []);
  H.setDynamicProperty("crew:haulOff", undefined);
  H.setDynamicProperty("crew:hold", undefined);
  for (let i = 5; i < H.inv.size; i++) H.inv.setItem(i, undefined);
  brian.inv.setItem(0, new ItemStack("minecraft:bread", 4));
  const beforeHand = scoreOf(H);
  check("Rank: handing bread counts once", giveHeldCargo(brian, H) === true && scoreOf(H) === beforeHand + 1, { before: beforeHand, now: scoreOf(H) });
  const scored = scoreOf(H);
  const cell = depotLayout(settlementOf(owner).depot).chestCells[0];
  chest({ x: cell.x, y: cell.y, z: cell.z });
  saveDepotUnits(settlementOf(owner).id, [{ cells: [{ x: cell.x, y: cell.y, z: cell.z }], kind: "minecraft:bread", group: "food" }]);
  check("Rank: the depot stores that bread", runUntil(() => {
    let n = 0;
    for (let i = 5; i < 23; i++) if (H.inv.getItem(i)?.typeId === "minecraft:bread") n += H.inv.getItem(i).amount;
    return n === 0 && jobOf(H)?.type !== "round" && jobOf(H)?.type !== "tidy";
  }, 8000), { job: jobOf(H), bread: H.inv.items.slice(5, 23).filter(Boolean).map((i) => i.typeId) });
  check("Rank: storing the handed bread does not count it again", scoreOf(H) === scored, { scored, now: scoreOf(H) });
}

// ================= cargo cap, chest, tool =================
{
  dispatch(by, { worker: hName, job: "stop", params: {} });
  for (let i = 0; i < H.inv.size; i++) if (i >= 5) H.inv.setItem(i, undefined);
  setRank(H, "Novice");
  const score = scoreOf(H);
  let took = 0;
  for (let i = 0; i < 18; i++) {
    brian.inv.setItem(0, new ItemStack(`minecraft:stone_${i}`, 1));
    if (giveHeldCargo(brian, H)) took++;
  }
  brian.inv.setItem(0, new ItemStack("minecraft:stone_extra", 3));
  const refused = giveHeldCargo(brian, H);
  check("Cargo: Novice accepts 18 stacks and refuses the next", took === 18 && refused === false && brian.inv.getItem(0)?.amount === 3, { took, left: brian.inv.getItem(0)?.amount });
  check("Cargo: each accepted stack counted", scoreOf(H) === score + 18, { score, now: scoreOf(H) });
  setRank(H, "Master");
  let more = 0;
  for (let i = 0; i < 8; i++) {
    brian.inv.setItem(0, new ItemStack(`minecraft:extra_${i}`, 1));
    if (giveHeldCargo(brian, H)) more++;
  }
  brian.inv.setItem(0, new ItemStack("minecraft:extra_over", 1));
  const over = giveHeldCargo(brian, H);
  check("Cargo: a Master accepts 8 more stacks (26) and then refuses", more === 8 && over === false && brian.inv.getItem(0)?.typeId === "minecraft:extra_over", { more, left: brian.inv.getItem(0)?.typeId });
  setRank(H, "Novice");
  for (let i = 0; i < H.inv.size; i++) if (i >= 5) H.inv.setItem(i, undefined);
  const kit = [0, 1, 2, 3, 4].map((i) => H.inv.getItem(i)?.typeId ?? "");
  brian.inv.setItem(0, new ItemStack("minecraft:wooden_pickaxe", 1));
  check("Cargo: a tool goes to cargo, not the kit", giveHeldCargo(brian, H) === true);
  const kitAfter = [0, 1, 2, 3, 4].map((i) => H.inv.getItem(i)?.typeId ?? "");
  let pickSlot = -1;
  for (let i = 5; i < 23; i++) if (H.inv.getItem(i)?.typeId === "minecraft:wooden_pickaxe") pickSlot = i;
  check("Cargo: the kit slots are unchanged and the pick is in cargo", kitAfter.join() === kit.join() && pickSlot >= 5, { kit, kitAfter, pickSlot });
  brian.inv.setItem(0, new ItemStack("minecraft:chest", 2));
  giveHeldChests(brian, H);
  let chestCargo = 0;
  let chestSupply = 0;
  for (let i = 5; i < 23; i++) if (H.inv.getItem(i)?.typeId === "minecraft:chest") chestCargo += H.inv.getItem(i).amount;
  for (let i = 23; i < H.inv.size; i++) if (H.inv.getItem(i)?.typeId === "minecraft:chest") chestSupply += H.inv.getItem(i).amount;
  check("Cargo: a chest goes to the supply slots, not cargo", chestCargo === 0 && chestSupply === 2, { chestCargo, chestSupply });
}

// ================= Stop does not resume the follow in the morning =================
{
  dispatch(by, { worker: hName, job: "follow", params: {} });
  check("Stop: follow is running", jobOf(H)?.type === "follow");
  const stopped = dispatch(by, { worker: hName, job: "stop", params: {} });
  check("Stop: the follow ends and rounds stay off", stopped.ok && !jobOf(H) && H.getDynamicProperty("crew:haulOff") === true && H.getDynamicProperty("crew:followResume") !== true, stopped.message);
  setTimeOfDay(13000);
  run(80);
  setTimeOfDay(1000);
  run(80);
  check("Stop: the next morning does not start the follow again", jobOf(H)?.type !== "follow", jobOf(H));
}

finish(TITLE);
