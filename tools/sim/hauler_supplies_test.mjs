// Hauler delivers supplies (specs/hauler-supplies.md, done criterion 1).
// One settlement ("Supplyton") around x 8000: a Hauler, a Miner who runs low, a depot chest,
// another storage chest, a home chest, a Smith's output chest, and a drop-off of worn tools.
import { world, ItemStack, setPlayers, setTimeOfDay, fire } from "@minecraft/server";
import {
  ow, logs, check, fails, finish, run, runUntil, mkPlayer, asBy, placeBell, chest, fill, sumOf, same, events, jobOf, stateOf, flat,
} from "./hauler_common.mjs";
import "./scripts/main.js";
import { foundSettlement, settlementOf, addStorage, saveDepotUnits } from "./scripts/settlement.js";
import { spawnWorker, roleOf, meta } from "./scripts/workers.js";
import { dispatch } from "./scripts/orders.js";
import { setEnergy, setHome } from "./scripts/life.js";
import { setJSON } from "./scripts/util.js";
import { markDepot, depotLayout } from "./scripts/hauler.js";
import { linkForge } from "./scripts/smith.js";
import { stopJob } from "./scripts/runner.js";

const TITLE = "hauler supplies";
const brian = mkPlayer("p1", "Brian", false, { x: 8002, y: 65, z: 7994 });
setPlayers([brian]);
const by = asBy(brian);
fire("world.afterEvents.worldLoad", {});
setTimeOfDay(1000);
const OW = "minecraft:overworld";
const owner = { id: "p1", name: "Brian" };

check("setup: Supplyton founded", foundSettlement(brian, placeBell(brian, { x: 8000, y: 65, z: 7988 }), "Supplyton").ok);
const S = () => settlementOf(owner);
const marked = markDepot(by, S(), { dim: OW, from: { x: 8000, y: 64, z: 8000 }, to: { x: 8004, y: 64, z: 8006 } });
check("setup: depot marked", marked.ok, marked.message);
const cell = depotLayout(S().depot).chestCells[0];
const depotC = chest(cell);
saveDepotUnits(S().id, [{ cells: [{ x: cell.x, y: cell.y, z: cell.z }], kind: "minecraft:torch", group: "other" }]);
fill(depotC, "minecraft:torch", 64);
fill(depotC, "minecraft:wooden_pickaxe", 1);

const storeAt = { x: 8030, y: 65, z: 8002 };
const storeC = chest(storeAt, [["minecraft:bread", 16]]);
check("setup: other storage", addStorage(by, S(), ow.getBlock(storeAt)).ok);

const homeAt = { x: 8060, y: 65, z: 8004 };
const homeC = chest(homeAt, [["minecraft:torch", 32], ["minecraft:diamond_pickaxe", 1]]);
const dropAt = { x: 8016, y: 65, z: 8010 };
const dropC = chest(dropAt);

const forgeAt = { x: 8024, y: 65, z: 8016 };
ow.setBlockType(forgeAt, "crew:forge");
const smithAt = { x: 8024, y: 64, z: 8016 };
const smithC = chest(smithAt, [["minecraft:wooden_pickaxe", 1], ["minecraft:diamond_pickaxe", 1]]);

const gear = () => [new ItemStack("minecraft:bundle"), new ItemStack("minecraft:leather_boots")];
const H = spawnWorker(ow, { x: 8002.5, y: 65, z: 7996.5 }, owner, "Porter", gear()).e;
H.setDynamicProperty("crew:haulOff", true);
const hName = meta(H).name;
const miner = spawnWorker(ow, { x: 8012.5, y: 65, z: 8008.5 }, owner, "Pike", [new ItemStack("minecraft:wooden_pickaxe")]).e;
miner.inv.setItem(6, new ItemStack("minecraft:torch", 10));
miner.inv.setItem(7, new ItemStack("minecraft:bread", 1));
setJSON(miner, "crew:lastDeposit", { ...dropAt, dim: OW, label: "Pike's chest" });
for (const [x, z] of [[8062, 8004], [8063, 8004]]) ow.setBlockType({ x, y: 65, z }, "minecraft:bed");
setHome(miner, { dim: OW, head: { x: 8062, y: 65, z: 8004 }, foot: { x: 8063, y: 65, z: 8004 }, chest: homeAt });
const sif = spawnWorker(ow, { x: 8008.5, y: 65, z: 7998.5 }, owner, "Sieve", [], "Sifter").e;
const sm = spawnWorker(ow, { x: 8025.5, y: 65, z: 8016.5 }, owner, "Forge", [], "Smith").e;
linkForge(sm, forgeAt);
sm.setDynamicProperty("crew:smithOff", true);
const dig = spawnWorker(ow, { x: 8006.5, y: 65, z: 7998.5 }, owner, "Delve", [new ItemStack("minecraft:stone_shovel")]).e;
dig.inv.setItem(2, new ItemStack("minecraft:stone_shovel"));
dig.inv.setItem(6, new ItemStack("minecraft:torch", 64));
dig.inv.setItem(7, new ItemStack("minecraft:bread", 8));
run(120);

const amount = (c, id) => c.items.filter((i) => i?.typeId === id).reduce((a, i) => a + i.amount, 0);
const damaged = (c, id) => c.items.filter((i) => i?.typeId === id && (i.damage ?? 0) > 0).length;
const kitOf = (e, id) => {
  let n = 0;
  for (let i = 0; i < 5; i++) if (e.inv.getItem(i)?.typeId === id) n++;
  return n;
};
const boxes = () => {
  const out = [depotC, storeC, homeC, smithC, dropC];
  for (let x = 7998; x <= 8006; x++) for (let z = 7998; z <= 8008; z++) {
    const c = ow.getBlock({ x, y: 65, z })?.getComponent("minecraft:inventory")?.container;
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
};
const worldItems = () => sumOf([
  ...boxes().map((c) => c.items),
  miner.inv.items, H.inv.items, sif.inv.items, sm.inv.items, dig.inv.items,
]);
let maxCargo = 0;
const watchCargo = () => {
  let n = 0;
  for (let i = 5; i < 23; i++) if (H.inv.items[i]) n++;
  maxCargo = Math.max(maxCargo, n);
};
const untilSupplyDone = (max = 12000) => runUntil(() => jobOf(H)?.type !== "supply", max, watchCargo);

// ================= roles =================
{
  const no = dispatch(by, { worker: "Delve", job: "supply", params: {} });
  check("Roles: a Digger refuses deliver supplies", !no.ok && /Hauler/.test(no.message), no.message);
  const yes = dispatch(by, { worker: hName, job: "haul", params: { from: [storeAt.x, storeAt.y, storeAt.z], to: [dropAt.x, dropAt.y, dropAt.z] } });
  check("Roles: haul still starts for a Hauler", yes.ok, yes.message);
  dispatch(by, { worker: hName, job: "stop", params: {} });
  H.setDynamicProperty("crew:haulOff", true);
}

// ================= delivery =================
const before = worldItems();
const homeBefore = sumOf([homeC.items]);
const sifBefore = sumOf([sif.inv.items]);
const smBefore = sumOf([sm.inv.items]);
const digBefore = sumOf([dig.inv.items]);
const ordered = dispatch(by, { worker: hName, job: "supply", params: {} });
check("Delivery: supply order starts", ordered.ok && jobOf(H)?.type === "supply", ordered.message);
check("Delivery: the trip finishes", untilSupplyDone(), { job: jobOf(H), phase: stateOf(H).phase, at: H.location });
check("Delivery: nothing lost or duplicated", same(worldItems(), before), { before, now: worldItems() });
check("Delivery: never more than 18 cargo slots", maxCargo <= 18, maxCargo);
check("Delivery: miner is topped up (64 torches, 8 food, a spare wooden pick)", amount(miner.inv, "minecraft:torch") === 64 && amount(miner.inv, "minecraft:bread") === 8 && kitOf(miner, "minecraft:wooden_pickaxe") === 2, {
  torches: amount(miner.inv, "minecraft:torch"), food: amount(miner.inv, "minecraft:bread"), picks: kitOf(miner, "minecraft:wooden_pickaxe"),
});
check("Delivery: the spare came from the depot, not a better tool", amount(depotC, "minecraft:wooden_pickaxe") === 0 && amount(smithC, "minecraft:wooden_pickaxe") === 1 && amount(smithC, "minecraft:diamond_pickaxe") === 1 && kitOf(miner, "minecraft:diamond_pickaxe") === 0);
check("Delivery: bread came from other storage", amount(storeC, "minecraft:bread") === 9, amount(storeC, "minecraft:bread"));
check("Delivery: home chest untouched", same(sumOf([homeC.items]), homeBefore), sumOf([homeC.items]));
check("Delivery: a Sifter, a Smith and a stocked Digger are not given tools", same(sumOf([sif.inv.items]), sifBefore) && same(sumOf([sm.inv.items]), smBefore) && same(sumOf([dig.inv.items]), digBefore));
check("Delivery: the miner's own pick was not taken", kitOf(miner, "minecraft:wooden_pickaxe") === 2);

// tier cap: holding iron, a diamond spare stays, an iron spare is taken
{
  for (let i = 0; i < 5; i++) if (miner.inv.getItem(i)?.typeId === "minecraft:wooden_pickaxe") miner.inv.setItem(i, undefined);
  miner.inv.setItem(0, new ItemStack("minecraft:iron_pickaxe"));
  depotC.setItem(depotC.items.findIndex((i) => !i), new ItemStack("minecraft:iron_pickaxe"));
  const dia = amount(smithC, "minecraft:diamond_pickaxe");
  const snap = worldItems();
  const go = dispatch(by, { worker: hName, job: "supply", params: {} });
  check("Smith's tools: a second delivery starts", go.ok, go.message);
  check("Smith's tools: it finishes", untilSupplyDone(), { job: jobOf(H), phase: stateOf(H).phase });
  check("Smith's tools: iron spare taken, diamond left (not above the tool held)", kitOf(miner, "minecraft:iron_pickaxe") === 2 && amount(smithC, "minecraft:diamond_pickaxe") === dia && kitOf(miner, "minecraft:diamond_pickaxe") === 0, {
    iron: kitOf(miner, "minecraft:iron_pickaxe"), diamond: amount(smithC, "minecraft:diamond_pickaxe"),
  });
  check("Smith's tools: nothing lost", same(worldItems(), snap), { before: snap, now: worldItems() });
}

// no tier recorded and no tool in hand: lowest only, from the Smith's chest
{
  for (let i = 0; i < miner.inv.size; i++) if (/_pickaxe$/.test(miner.inv.getItem(i)?.typeId ?? "")) miner.inv.setItem(i, undefined);
  miner.setDynamicProperty("crew:lostTier", undefined);
  miner.setDynamicProperty("crew:lostKind", undefined);
  const woodBefore = amount(smithC, "minecraft:wooden_pickaxe");
  const diaBefore = amount(smithC, "minecraft:diamond_pickaxe");
  const snap = worldItems();
  dispatch(by, { worker: hName, job: "supply", params: {} });
  check("Smith's tools: out of picks, the trip finishes", untilSupplyDone(), stateOf(H));
  check("Smith's tools: wooden pick taken from the Smith, diamond stays", kitOf(miner, "minecraft:wooden_pickaxe") >= 1 && amount(smithC, "minecraft:diamond_pickaxe") === diaBefore && amount(smithC, "minecraft:wooden_pickaxe") === woodBefore - 1, {
    kit: kitOf(miner, "minecraft:wooden_pickaxe"), smithWood: amount(smithC, "minecraft:wooden_pickaxe"), smithDia: amount(smithC, "minecraft:diamond_pickaxe"),
  });
  check("Smith's tools: nothing lost on the smith pickup", same(worldItems(), snap));
  // put the miner back to stocked so later trips are not about this gap
  miner.inv.setItem(1, new ItemStack("minecraft:wooden_pickaxe"));
  miner.inv.setItem(6, new ItemStack("minecraft:torch", 64));
  miner.inv.setItem(7, new ItemStack("minecraft:bread", 8));
}

// ================= worn tools, 18 slot cap =================
{
  for (let i = 0; i < 20; i++) {
    const it = new ItemStack("minecraft:iron_pickaxe");
    it.damage = 40;
    dropC.setItem(i, it);
  }
  const snap = worldItems();
  maxCargo = 0;
  dispatch(by, { worker: hName, job: "supply", params: {} });
  check("Worn tools: the return trip finishes", untilSupplyDone(), { phase: stateOf(H).phase, job: jobOf(H) });
  check("Worn tools: 18 damaged picks moved, 2 stayed (cargo cap)", damaged(smithC, "minecraft:iron_pickaxe") === 18 && damaged(dropC, "minecraft:iron_pickaxe") === 2, {
    smith: damaged(smithC, "minecraft:iron_pickaxe"), drop: damaged(dropC, "minecraft:iron_pickaxe"), cargo: maxCargo,
  });
  check("Worn tools: cargo never passed 18", maxCargo <= 18 && maxCargo > 0, maxCargo);
  check("Worn tools: the miner's kit was not taken", kitOf(miner, "minecraft:wooden_pickaxe") >= 1 && amount(miner.inv, "minecraft:iron_pickaxe") === 0);
  check("Worn tools: nothing lost", same(worldItems(), snap));
  check("Worn tools: home chest still untouched", amount(homeC, "minecraft:torch") === 32 && amount(homeC, "minecraft:diamond_pickaxe") === 1);
}

// ================= missing supplies, said once =================
{
  for (const c of [depotC, storeC, smithC, dropC]) {
    for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === "minecraft:torch") c.setItem(i, undefined);
  }
  miner.inv.setItem(6, undefined);
  const torchesBefore = worldItems()["minecraft:torch"] ?? 0;
  const n0 = events("supply_short", hName).length;
  dispatch(by, { worker: hName, job: "supply", params: {} });
  check("Missing: the trip finishes with nothing to give", untilSupplyDone(), stateOf(H));
  check("Missing: it says so once", events("supply_short", hName).length === n0 + 1 && events("supply_short", hName).some((e) => /torches/.test(e.text ?? "") || e.kind === "torches"), events("supply_short", hName));
  dispatch(by, { worker: hName, job: "supply", params: {} });
  check("Missing: a later trip retries", untilSupplyDone());
  check("Missing: it does not say so again", events("supply_short", hName).length === n0 + 1, events("supply_short", hName).length);
  check("Missing: no torches invented", (worldItems()["minecraft:torch"] ?? 0) === torchesBefore, { before: torchesBefore, now: worldItems()["minecraft:torch"] });
  miner.inv.setItem(6, new ItemStack("minecraft:torch", 64));
  fill(depotC, "minecraft:torch", 64);
}

// ================= orders =================
{
  const come = dispatch(by, { worker: hName, job: "come", params: { to: "Brian" } });
  check("Orders: come works", come.ok && jobOf(H)?.type === "come", come.message);
  const stop = dispatch(by, { worker: hName, job: "stop", params: {} });
  check("Orders: stop works", stop.ok && !jobOf(H), stop.message);
  miner.inv.setItem(6, undefined);
  run(200, watchCargo);
  check("Orders: after Stop it does not deliver on its own", jobOf(H)?.type !== "supply", jobOf(H));
  const again = dispatch(by, { worker: hName, job: "supply", params: {} });
  check("Orders: Deliver supplies now clears the stop", again.ok && jobOf(H)?.type === "supply", again.message);
  check("Orders: that delivery finishes", untilSupplyDone(), stateOf(H));
  check("Orders: resume is accepted", dispatch(by, { worker: hName, job: "resume", params: {} }).ok);
  const home = dispatch(by, { worker: hName, job: "go_home", params: {} });
  check("Orders: go home is accepted", home.ok, home.message);
  dispatch(by, { worker: hName, job: "stop", params: {} });
  H.setDynamicProperty("crew:haulOff", true);
  miner.inv.setItem(6, new ItemStack("minecraft:torch", 64));
}

// ================= schedule: a daily round also delivers =================
{
  miner.inv.setItem(6, new ItemStack("minecraft:torch", 4));
  H.setDynamicProperty("crew:haulOff", undefined);
  H.setDynamicProperty("crew:hold", undefined);
  H.setDynamicProperty("crew:rounds", undefined);
  H.setDynamicProperty("crew:roundsDay", undefined);
  H.setDynamicProperty("crew:urgentDone", undefined);
  setTimeOfDay(1000);
  const started = runUntil(() => jobOf(H)?.type === "round" || jobOf(H)?.type === "supply", 400, watchCargo);
  check("Schedule: morning starts a round or a delivery", started, jobOf(H));
  check("Schedule: supplies arrive after the morning round", runUntil(() => amount(miner.inv, "minecraft:torch") >= 64 && jobOf(H)?.type !== "supply" && jobOf(H)?.type !== "round", 16000, watchCargo), {
    torches: amount(miner.inv, "minecraft:torch"), job: jobOf(H),
  });
}

// ================= urgent, and a round is not abandoned mid-chest =================
{
  fill(dropC, "minecraft:cobblestone", 64 * 3);
  fill(depotC, "minecraft:torch", 64);
  setEnergy(H, 100);
  for (let i = 0; i < miner.inv.size; i++) if (miner.inv.getItem(i)?.typeId === "minecraft:torch") miner.inv.setItem(i, undefined);
  const cobbleBefore = worldItems()["minecraft:cobblestone"] ?? 0;
  const now = dispatch(by, { worker: hName, job: "haul_now", params: {} });
  check("Schedule: a round starts while a miner is out of torches", now.ok && jobOf(H)?.type === "round", now.message);
  check("Schedule: the round finishes and the miner is topped up", runUntil(() => amount(dropC, "minecraft:cobblestone") === 0 && amount(miner.inv, "minecraft:torch") >= 64 && !jobOf(H), 16000, watchCargo), {
    drop: amount(dropC, "minecraft:cobblestone"), torches: amount(miner.inv, "minecraft:torch"), job: jobOf(H), phase: stateOf(H).phase,
  });
  const cobbleLeft = worldItems()["minecraft:cobblestone"] ?? 0;
  check("Schedule: cobble already picked up reached the depot (nothing lost)", cobbleLeft === cobbleBefore && amount(miner.inv, "minecraft:cobblestone") === 0, { before: cobbleBefore, now: cobbleLeft });
}

// ================= reload =================
{
  for (let i = 0; i < miner.inv.size; i++) if (miner.inv.getItem(i)?.typeId === "minecraft:torch") miner.inv.setItem(i, undefined);
  miner.inv.setItem(6, new ItemStack("minecraft:torch", 1));
  const snap = worldItems();
  const go = dispatch(by, { worker: hName, job: "supply", params: {} });
  check("Reload: the delivery starts", go.ok && jobOf(H)?.type === "supply", go.message);
  const id = jobOf(H)?.id;
  run(8, watchCargo);
  H.isValid = false;
  run(1);
  H.isValid = true;
  check("Reload: the delivery is still its job", jobOf(H)?.type === "supply" && jobOf(H)?.id === id, jobOf(H));
  check("Reload: it finishes", untilSupplyDone(), { job: jobOf(H), phase: stateOf(H).phase });
  check("Reload: nothing lost", same(worldItems(), snap), { before: snap, now: worldItems() });
  miner.inv.setItem(6, new ItemStack("minecraft:torch", 64));
}

// ================= with a Hauler, a broken tool waits =================
{
  H.setDynamicProperty("crew:haulOff", true);
  stopJob(H, undefined);
  const out = smithC;
  const wood = amount(out, "minecraft:wooden_pickaxe");
  const dia = amount(out, "minecraft:diamond_pickaxe");
  const start = { x: 8200, y: 64, z: 8200 };
  ow.setBlockType(start, "minecraft:stone");
  const dep = { x: 8200, y: 65, z: 8196 };
  chest(dep);
  const worn = new ItemStack("minecraft:wooden_pickaxe");
  worn.damage = 58;
  const pike2 = spawnWorker(ow, { x: 8200.5, y: 65, z: 8198.5 }, owner, "Pike2", [worn]).e;
  const started = dispatch(by, { worker: "Pike2", job: "prospect", params: { where: "stake", start: [start.x, start.y, start.z], facing: "south", range: 4, deposit: [dep.x, dep.y, dep.z] } });
  check("Broken tool: prospect starts", started.ok, started.message);
  const waited = runUntil(() => {
    const phase = stateOf(pike2).phase;
    return phase === "wait_tool" || (events("tool_needed", "Pike2").length > 0 && phase !== "fetch_smith" && phase !== "working");
  }, 20000);
  const phase = stateOf(pike2).phase;
  check("Broken tool: with a Hauler the miner waits and does not walk to the Smith", waited && phase !== "fetch_smith" && amount(out, "minecraft:wooden_pickaxe") === wood, { phase, wood: amount(out, "minecraft:wooden_pickaxe"), log: logs.filter((l) => /Pike2|tool_needed/).slice(-6) });
  check("Broken tool: the diamond pick stayed", amount(out, "minecraft:diamond_pickaxe") === dia);
  stopJob(pike2, undefined);
}

finish(TITLE);
