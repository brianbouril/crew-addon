// Digger earthworks (specs/earthworks.md). Exits 1 on a wrong result.
import { ItemStack, tick, world } from "@minecraft/server";
import { validate, roleRefusal } from "./scripts/catalog.js";
import { dispatch } from "./scripts/orders.js";
import { startEngine } from "./scripts/runner.js";
import { spawnWorker } from "./scripts/workers.js";
import { footprintCells, routeCells, terraceHeight, widthOffsets } from "./scripts/earthworks.js";

const logs = [];
const out = console.log;
console.log = (...a) => logs.push(a.join(" "));
console.warn = (...a) => logs.push("WARN " + a.join(" "));
const fails = [];
let passed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else fails.push(detail === undefined ? name : `${name}: ${JSON.stringify(detail)}`); };
const ow = world.getDimension("minecraft:overworld");
const by = { id: "p1", name: "Brian", isOp: false };
const owner = { id: "p1", name: "Brian" };
startEngine();
let t = 0;
const run = (n) => { for (const end = t + n; t < end;) tick(++t); };
const jobOf = (e) => JSON.parse(String(e.getDynamicProperty("crew:job") ?? "null"));
const stateOf = (e) => JSON.parse(String(e.getDynamicProperty("crew:state") ?? "{}"));
const paused = (e) => JSON.parse(String(e.getDynamicProperty("crew:paused") ?? "null"));
const idAt = (p) => ow.getBlock(p)?.typeId;
const air = (id) => !id || id.endsWith("air");
const solidTop = (x, z, hi, lo) => {
  for (let y = hi; y >= lo; y--) if (!air(idAt({ x, y, z })) && !/water|lava/.test(idAt({ x, y, z }))) return y;
  return lo - 1;
};
const runJob = (e, max = 60000) => {
  let bad = 0;
  const end = t + max;
  while (jobOf(e) && t < end) {
    tick(++t);
    const st = stateOf(e);
    if (st.badStand) bad = st.badStand;
  }
  return { done: !jobOf(e), bad, ticks: t };
};
const tools = () => [new ItemStack("minecraft:iron_shovel"), new ItemStack("minecraft:iron_pickaxe")];
const chestAt = (p) => { ow.setBlockType(p, "minecraft:chest"); return p; };
const chestCount = (p, id) => ow.getBlock(p).getComponent("minecraft:inventory").container.items.filter((i) => i?.typeId === id).reduce((a, i) => a + i.amount, 0);
const put = (p, id, n) => { const c = ow.getBlock(p).getComponent("minecraft:inventory").container; c.addItem(new ItemStack(id, n)); };

// ---- roles and caps (nothing is dug) ----
const spot = (x, z) => ({ x: x + 0.5, y: 65, z: z + 0.5 });
const { e: digger } = spawnWorker(ow, spot(10, 10), owner, "Digger", tools());
const roles = ["Miner", "Hauler", "Woodcutter", "Farmer", "Sifter"];
const workers = {};
for (const role of roles) {
  const { e } = spawnWorker(ow, spot(20 + roles.indexOf(role) * 4, 10), owner, role, [new ItemStack(role === "Hauler" ? "minecraft:bundle" : role === "Sifter" ? "crew:sieve" : role === "Miner" ? "minecraft:iron_pickaxe" : role === "Woodcutter" ? "minecraft:iron_axe" : "minecraft:iron_hoe")], role);
  workers[role] = e;
}
const jobs = ["flatten", "fill", "clear_site", "trench", "moat", "terrace", "path"];
const sample = (job) => job === "path"
  ? { from: [0, 64, 0], to: [3, 64, 0] }
  : job === "moat"
    ? { from: [0, 64, 0], to: [7, 64, 7], deposit: [0, 65, -2], channel: 3, depth: 3 }
    : { from: [0, 64, 0], to: [3, 64, 3], deposit: [0, 65, -2] };
for (const job of jobs) {
  const ok = dispatch(by, { worker: "Digger", job, params: sample(job) });
  check(`Digger takes ${job}`, ok.ok, ok.message);
  dispatch(by, { worker: "Digger", job: "stop", params: {} });
}
for (const role of roles) {
  for (const job of jobs) {
    const r = dispatch(by, { worker: role, job, params: sample(job) });
    check(`${role} refuses ${job}`, !r.ok && /Digger/.test(r.message), r.message);
  }
}
check("refusal names the shovel", /shovel/.test(roleRefusal("Mina", "Miner", "flatten")));
const come = dispatch(by, { worker: "Digger", job: "come", params: {} });
check("come still works", come.ok, come.message);
dispatch(by, { worker: "Digger", job: "stop", params: {} });
const homeBed = { x: 8, y: 65, z: 8 };
ow.setBlockType(homeBed, "minecraft:bed");
ow.setBlockType({ x: 8, y: 65, z: 9 }, "minecraft:bed");
const home = dispatch(by, { worker: "Digger", job: "set_home", params: { bed: [8, 65, 8] } });
check("home still works", home.ok, home.message);
const drop = dispatch(by, { worker: "Digger", job: "drop_off", params: { deposit: [0, 65, -2] } });
ow.setBlockType({ x: 0, y: 65, z: -2 }, "minecraft:chest");
const drop2 = drop.ok ? drop : dispatch(by, { worker: "Digger", job: "drop_off", params: { deposit: [0, 65, -2] } });
check("drop off still works", drop2.ok, drop2.message);
dispatch(by, { worker: "Digger", job: "stop", params: {} });

check("65 by 65 flatten is refused", !validate("flatten", { from: [0, 64, 0], to: [64, 64, 64], deposit: [0, 65, 0] }).ok);
check("trench depth 17 is refused", !validate("trench", { from: [0, 64, 0], to: [7, 64, 2], depth: 17, deposit: [0, 65, 0] }).ok);
check("moat with no 2 by 2 island is refused", !validate("moat", { from: [0, 64, 0], to: [5, 64, 5], channel: 3, depth: 3, deposit: [0, 65, 0] }).ok);
check("path of 65 is refused", !validate("path", { from: [0, 64, 0], to: [64, 64, 0] }).ok);
const nine = Array.from({ length: 9 }, (_, i) => ({ x: i, y: 64, z: 0 }));
check("a ninth path point is refused", !validate("path", { points: nine, width: 1 }).ok);
check("one point cannot be a path", !validate("path", { points: [{ x: 1, y: 64, z: 1 }] }).ok);
check("even width keeps the extra cell to the right", widthOffsets(2).start === 0 && widthOffsets(2).end === 1 && widthOffsets(4).end - widthOffsets(4).start === 3);
check("an 8-block path is 8 cells", routeCells([{ x: 0, y: 64, z: 0 }, { x: 7, y: 64, z: 0 }]).length === 8);

// ---- flatten: bump fills the hole, leftover goes to the chest ----
const F = { x: 1000, y: 64, z: 1000 };
const fChest = chestAt({ x: 1000, y: 65, z: 990 });
for (let x = F.x; x < F.x + 4; x++) for (let z = F.z; z < F.z + 4; z++) ow.setBlockType({ x, y: 64, z }, "minecraft:grass_block");
ow.setBlockType({ x: F.x, y: 65, z: F.z }, "minecraft:dirt");
ow.setBlockType({ x: F.x, y: 66, z: F.z }, "minecraft:dirt");
ow.setBlockType({ x: F.x + 1, y: 65, z: F.z }, "minecraft:dirt");
ow.setBlockType({ x: F.x + 3, y: 64, z: F.z + 3 }, "minecraft:air");
ow.setBlockType({ x: F.x + 3, y: 63, z: F.z + 3 }, "minecraft:air");
const { e: flat } = spawnWorker(ow, { x: 990.5, y: 65, z: 1000.5 }, owner, "Flatty", tools());
const flatOrder = dispatch(by, { worker: "Flatty", job: "flatten", params: { from: [F.x, 64, F.z], to: [F.x + 3, 64, F.z + 3], deposit: [fChest.x, fChest.y, fChest.z], keep: "all" } });
check("flatten starts", flatOrder.ok, flatOrder.message);
const flatRun = runJob(flat, 40000);
const padOk = [];
for (let x = F.x; x < F.x + 4; x++) for (let z = F.z; z < F.z + 4; z++) padOk.push(solidTop(x, z, 70, 60) === 64);
check("flatten finishes a level pad", flatRun.done && padOk.every(Boolean), { done: flatRun.done, tops: padOk.filter((v) => !v).length });
check("the hole was filled with dirt", idAt({ x: F.x + 3, y: 64, z: F.z + 3 }) === "minecraft:dirt" && idAt({ x: F.x + 3, y: 63, z: F.z + 3 }) === "minecraft:dirt");
check("the bump is gone", air(idAt({ x: F.x, y: 65, z: F.z })) && air(idAt({ x: F.x, y: 66, z: F.z })));
check("leftover spoil is in the deposit", chestCount(fChest, "minecraft:dirt") >= 1, chestCount(fChest, "minecraft:dirt"));

// keep = nothing voids leftover dirt, but a diamond is kept
const N = { x: 1040, y: 64, z: 1040 };
const nChest = chestAt({ x: 1040, y: 65, z: 1030 });
ow.setBlockType({ x: N.x, y: 65, z: N.z }, "minecraft:dirt");
ow.setBlockType({ x: N.x, y: 66, z: N.z }, "minecraft:diamond_ore");
ow.setBlockType({ x: N.x + 1, y: 64, z: N.z }, "minecraft:air");
const { e: none } = spawnWorker(ow, { x: 1030.5, y: 65, z: 1040.5 }, owner, "Nully", tools());
dispatch(by, { worker: "Nully", job: "flatten", params: { from: [N.x, 64, N.z], to: [N.x + 1, 64, N.z], deposit: [nChest.x, nChest.y, nChest.z], keep: "nothing" } });
runJob(none, 20000);
check("keep nothing still fills the hole", idAt({ x: N.x + 1, y: 64, z: N.z }) !== "minecraft:air");
check("keep nothing voids spare dirt and keeps the diamond", chestCount(nChest, "minecraft:dirt") === 0 && chestCount(nChest, "minecraft:diamond") >= 1, { dirt: chestCount(nChest, "minecraft:dirt"), diamond: chestCount(nChest, "minecraft:diamond") });

// ---- fill only: the bump stays ----
const H = { x: 1080, y: 64, z: 1080 };
const hChest = chestAt({ x: 1080, y: 65, z: 1070 });
put(hChest, "minecraft:dirt", 4);
ow.setBlockType({ x: H.x, y: 65, z: H.z }, "minecraft:dirt");
ow.setBlockType({ x: H.x, y: 66, z: H.z }, "minecraft:dirt");
ow.setBlockType({ x: H.x + 2, y: 64, z: H.z }, "minecraft:air");
ow.setBlockType({ x: H.x + 2, y: 63, z: H.z }, "minecraft:air");
const { e: filler } = spawnWorker(ow, { x: 1070.5, y: 65, z: 1080.5 }, owner, "Filly", tools());
dispatch(by, { worker: "Filly", job: "fill", params: { from: [H.x, 64, H.z], to: [H.x + 2, 64, H.z], deposit: [hChest.x, hChest.y, hChest.z] } });
runJob(filler, 20000);
check("fill leaves the bump", idAt({ x: H.x, y: 66, z: H.z }) === "minecraft:dirt" && idAt({ x: H.x, y: 65, z: H.z }) === "minecraft:dirt");
check("fill fills only the hole", idAt({ x: H.x + 2, y: 64, z: H.z }) === "minecraft:dirt" && idAt({ x: H.x + 2, y: 63, z: H.z }) === "minecraft:dirt");

// ---- clear site ----
const C = { x: 1120, y: 64, z: 1120 };
const cChest = chestAt({ x: 1120, y: 65, z: 1110 });
for (let x = C.x; x < C.x + 4; x++) for (let z = C.z; z < C.z + 4; z++) ow.setBlockType({ x, y: 64, z }, "minecraft:grass_block");
ow.setBlockType({ x: C.x, y: 65, z: C.z }, "minecraft:short_grass");
ow.setBlockType({ x: C.x + 1, y: 65, z: C.z }, "minecraft:oak_log");
ow.setBlockType({ x: C.x + 1, y: 66, z: C.z }, "minecraft:oak_leaves");
ow.setBlockType({ x: C.x + 1, y: 66, z: C.z - 1 }, "minecraft:oak_leaves"); // outside the box
ow.setBlockType({ x: C.x + 2, y: 64, z: C.z }, "minecraft:farmland");
ow.setBlockType({ x: C.x + 2, y: 65, z: C.z }, "minecraft:wheat");
ow.setBlockType({ x: C.x + 2, y: 63, z: C.z }, "minecraft:dirt");
ow.setBlockType({ x: C.x + 3, y: 64, z: C.z }, "minecraft:oak_planks");
ow.setBlockType({ x: C.x + 3, y: 65, z: C.z }, "minecraft:oak_planks");
const { e: clearer } = spawnWorker(ow, { x: 1110.5, y: 65, z: 1120.5 }, owner, "Clara", tools());
dispatch(by, { worker: "Clara", job: "clear_site", params: { from: [C.x, 64, C.z], to: [C.x + 3, 64, C.z + 3], deposit: [cChest.x, cChest.y, cChest.z] } });
runJob(clearer, 30000);
check("clear site removes the plant and the tree inside the box", air(idAt({ x: C.x, y: 65, z: C.z })) && air(idAt({ x: C.x + 1, y: 65, z: C.z })) && air(idAt({ x: C.x + 1, y: 66, z: C.z })));
check("a leaf outside the box stays", idAt({ x: C.x + 1, y: 66, z: C.z - 1 }) === "minecraft:oak_leaves");
check("farmland and the crop stay, and the dirt under them stays", idAt({ x: C.x + 2, y: 64, z: C.z }) === "minecraft:farmland" && idAt({ x: C.x + 2, y: 65, z: C.z }) === "minecraft:wheat" && idAt({ x: C.x + 2, y: 63, z: C.z }) === "minecraft:dirt");
check("the plank wall stays", idAt({ x: C.x + 3, y: 64, z: C.z }) === "minecraft:oak_planks" && idAt({ x: C.x + 3, y: 65, z: C.z }) === "minecraft:oak_planks");
check("the rest of the pad is at the target", solidTop(C.x, C.z, 70, 60) === 64 && solidTop(C.x + 1, C.z + 1, 70, 60) === 64);

// ---- a build column is left entirely ----
const B = { x: 1160, y: 64, z: 1160 };
const bChest = chestAt({ x: 1160, y: 65, z: 1150 });
for (let x = B.x; x < B.x + 3; x++) for (let z = B.z; z < B.z + 2; z++) {
  ow.setBlockType({ x, y: 64, z }, "minecraft:dirt");
  ow.setBlockType({ x, y: 65, z }, "minecraft:dirt");
}
ow.setBlockType({ x: B.x + 1, y: 65, z: B.z }, "minecraft:oak_planks");
ow.setBlockType({ x: B.x + 1, y: 64, z: B.z }, "minecraft:chest");
ow.setBlockType({ x: B.x + 1, y: 63, z: B.z }, "minecraft:dirt");
const { e: builder } = spawnWorker(ow, { x: 1150.5, y: 65, z: 1160.5 }, owner, "Brenda", tools());
dispatch(by, { worker: "Brenda", job: "flatten", params: { from: [B.x, 64, B.z], to: [B.x + 2, 64, B.z + 1], deposit: [bChest.x, bChest.y, bChest.z] } });
runJob(builder, 30000);
check("the plank and chest column is left, including the dirt under it", idAt({ x: B.x + 1, y: 65, z: B.z }) === "minecraft:oak_planks" && idAt({ x: B.x + 1, y: 64, z: B.z }) === "minecraft:chest" && idAt({ x: B.x + 1, y: 63, z: B.z }) === "minecraft:dirt");
check("the other columns are level", solidTop(B.x, B.z, 70, 60) === 64 && air(idAt({ x: B.x, y: 65, z: B.z })));
check("the skipped build is logged", logs.some((l) => l.includes("Brenda") && l.includes("skipped") && /planks|chest/.test(l)));

// ---- liquids stay ----
const L = { x: 1200, y: 64, z: 1200 };
const lChest = chestAt({ x: 1200, y: 65, z: 1190 });
ow.setBlockType({ x: L.x, y: 64, z: L.z }, "minecraft:water");
ow.setBlockType({ x: L.x + 1, y: 64, z: L.z }, "minecraft:lava");
ow.setBlockType({ x: L.x + 1, y: 63, z: L.z }, "minecraft:air");
const { e: liquid } = spawnWorker(ow, { x: 1190.5, y: 65, z: 1200.5 }, owner, "Lila", tools());
dispatch(by, { worker: "Lila", job: "flatten", params: { from: [L.x, 64, L.z], to: [L.x + 1, 64, L.z], deposit: [lChest.x, lChest.y, lChest.z] } });
runJob(liquid, 20000);
check("water and lava stay, and lava is not filled", idAt({ x: L.x, y: 64, z: L.z }) === "minecraft:water" && idAt({ x: L.x + 1, y: 64, z: L.z }) === "minecraft:lava" && idAt({ x: L.x + 1, y: 63, z: L.z }) === "minecraft:air");
check("lava is reported", logs.some((l) => l.includes("Lila") && l.includes("lava")));

// ---- short of fill, then resume ----
const S = { x: 1240, y: 64, z: 1240 };
const sChest = chestAt({ x: 1240, y: 65, z: 1230 });
ow.setBlockType({ x: S.x, y: 64, z: S.z }, "minecraft:air");
ow.setBlockType({ x: S.x, y: 63, z: S.z }, "minecraft:air");
const { e: short } = spawnWorker(ow, { x: 1230.5, y: 65, z: 1240.5 }, owner, "Shorty", tools());
dispatch(by, { worker: "Shorty", job: "fill", params: { from: [S.x, 64, S.z], to: [S.x, 64, S.z], deposit: [sChest.x, sChest.y, sChest.z] } });
const asked = (() => { const end = t + 15000; while (t < end && !logs.some((l) => l.includes("Shorty") && /dirt or stone/.test(l))) tick(++t); return logs.some((l) => l.includes("Shorty") && /dirt or stone/.test(l)); })();
check("short of fill, it asks for dirt or stone", asked && (stateOf(short).phase === "need_fill" || short.getDynamicProperty("crew:earthWait") === "fill"), { phase: stateOf(short).phase, wait: short.getDynamicProperty("crew:earthWait") });
put(sChest, "minecraft:dirt", 4);
const again = dispatch(by, { worker: "Shorty", job: "resume", params: {} });
check("resume after a top-up is accepted", again.ok, again.message);
runJob(short, 20000);
check("the hole is filled after resume", idAt({ x: S.x, y: 64, z: S.z }) === "minecraft:dirt" && idAt({ x: S.x, y: 63, z: S.z }) === "minecraft:dirt");

// ---- trench ----
const TR = { x: 1300, y: 64, z: 1300 };
const trChest = chestAt({ x: 1300, y: 65, z: 1290 });
const { e: trencher } = spawnWorker(ow, { x: 1290.5, y: 65, z: 1300.5 }, owner, "Trena", [...tools(), new ItemStack("minecraft:torch", 16)]);
dispatch(by, { worker: "Trena", job: "trench", params: { from: [TR.x, 64, TR.z], to: [TR.x + 7, 64, TR.z + 2], depth: 3, facing: "east", deposit: [trChest.x, trChest.y, trChest.z] } });
const trRun = runJob(trencher, 50000);
let trenchOk = true, rampOk = true, stairTurn = false;
for (let x = TR.x; x < TR.x + 8; x++) for (let z = TR.z; z < TR.z + 3; z++) {
  const lx = x - TR.x, lz = z - TR.z;
  const ramp = lz === 0 && lx < 2;
  const tread = ramp ? 64 - 1 - lx : 61;
  for (let y = 62; y <= 64; y++) {
    const id = idAt({ x, y, z });
    if (y > tread) { if (!air(id) && id !== "minecraft:torch") trenchOk = false; }
    else if (y === tread && ramp && air(id)) rampOk = false;
  }
  if (!ramp && air(idAt({ x, y: 61, z }))) trenchOk = false;
}
// a spiral would put a tread on a side wall; the only kept high blocks are the straight ramp
for (let x = TR.x; x < TR.x + 8; x++) for (let z = TR.z + 1; z < TR.z + 3; z++) if (!air(idAt({ x, y: 63, z })) && idAt({ x, y: 63, z }) !== "minecraft:torch") stairTurn = true;
check("trench 8 by 3 by 3 is dug, with a ramp and no spiral", trRun.done && trenchOk && rampOk && !stairTurn, { done: trRun.done, trenchOk, rampOk, stairTurn, badStand: trRun.bad });
check("the worker never stood in a bad hole", trRun.bad === 0, trRun.bad);
check("trench torches were placed", logs.some((l) => l.includes("Trena")) && [...Array(8 * 3)].some(() => true) && (() => {
  for (let x = TR.x; x < TR.x + 8; x++) for (let z = TR.z; z < TR.z + 3; z++) for (let y = 61; y <= 65; y++) if (idAt({ x, y, z }) === "minecraft:torch") return true;
  return false;
})());

// ---- moat ----
const M = { x: 1400, y: 64, z: 1400 };
const mChest = chestAt({ x: 1400, y: 65, z: 1388 });
const { e: moater } = spawnWorker(ow, { x: 1388.5, y: 65, z: 1400.5 }, owner, "Mo", tools());
dispatch(by, { worker: "Mo", job: "moat", params: { from: [M.x, 64, M.z], to: [M.x + 7, 64, M.z + 7], channel: 3, depth: 3, facing: "east", deposit: [mChest.x, mChest.y, mChest.z] } });
const moatRun = runJob(moater, 80000);
let islandOk = true, channelOk = true, waterPlaced = false;
for (let x = M.x; x < M.x + 8; x++) for (let z = M.z; z < M.z + 8; z++) {
  const lx = x - M.x, lz = z - M.z;
  const channel = lx < 3 || lz < 3 || lx >= 5 || lz >= 5;
  if (!channel) {
    if (air(idAt({ x, y: 64, z }))) islandOk = false;
  } else if (!(lz === 0 && lx < 2)) {
    if (!air(idAt({ x, y: 64, z })) || !air(idAt({ x, y: 62, z }))) channelOk = false;
  }
  for (let y = 60; y <= 66; y++) if (idAt({ x, y, z }) === "minecraft:water") waterPlaced = true;
}
check("moat island stays, channel is dug, no water is placed", moatRun.done && islandOk && channelOk && !waterPlaced, { done: moatRun.done, islandOk, channelOk, waterPlaced });

// ---- terrace ----
const TE = { x: 1500, y: 70, z: 1500 };
for (let x = 1488; x < TE.x + 13; x++) for (let z = TE.z - 2; z < TE.z + 6; z++) for (let y = 60; y <= 70; y++) ow.setBlockType({ x, y, z }, "minecraft:dirt");
ow.setBlockType({ x: TE.x + 1, y: 70, z: TE.z }, "minecraft:oak_planks");
ow.setBlockType({ x: TE.x + 1, y: 71, z: TE.z }, "minecraft:oak_planks");
ow.setBlockType({ x: TE.x + 1, y: 69, z: TE.z }, "minecraft:dirt");
const teChest = chestAt({ x: 1490, y: 71, z: 1500 });
const { e: terr } = spawnWorker(ow, { x: 1490.5, y: 71, z: 1502.5 }, owner, "Tara", tools());
dispatch(by, { worker: "Tara", job: "terrace", params: { from: [TE.x, 70, TE.z], to: [TE.x + 11, 70, TE.z + 3], facing: "east", target_y: 70, step: 2, terrace_depth: 4, deposit: [teChest.x, teChest.y, teChest.z] } });
// stop mid-pad, then continue
const mid = (() => { const end = t + 20000; while (t < end && jobOf(terr) && (stateOf(terr).i ?? 0) < 8) tick(++t); return (stateOf(terr).i ?? 0) >= 8 && !!jobOf(terr); })();
dispatch(by, { worker: "Tara", job: "stop", params: {} });
check("a terrace stopped mid-pad is paused", mid && paused(terr)?.job?.type === "terrace");
dispatch(by, { worker: "Tara", job: "resume", params: {} });
const teRun = runJob(terr, 80000);
const geom = { anchor: TE, facing: "east", length: 12, width: 4, targetY: 70, step: 2, terraceDepth: 4 };
let padsOk = true, rampOkT = true, wall = false;
const cells = footprintCells(TE, "east", 12, 4);
for (const c of cells) {
  if (c.x === TE.x + 1 && c.z === TE.z) continue;
  const y = terraceHeight(geom, c.lx, c.lz);
  if (solidTop(c.x, c.z, 74, 60) !== y) padsOk = false;
  const id = idAt({ x: c.x, y, z: c.z });
  if (/fence|wall|brick/.test(id ?? "")) wall = true;
}
// right-hand end is +z (east's right). First row of pad 2 (lx 4) is one above the pad.
const rampY = terraceHeight(geom, 4, 3);
if (rampY !== 69 || solidTop(TE.x + 4, TE.z + 3, 74, 60) !== 69) rampOkT = false;
check("terrace is three pads stepping down, with a right-hand ramp and no wall", teRun.done && padsOk && rampOkT && !wall, { done: teRun.done, padsOk, rampOkT, wall, rampY });
check("a plank column on a terrace pad is left, including the dirt under it", idAt({ x: TE.x + 1, y: 70, z: TE.z }) === "minecraft:oak_planks" && idAt({ x: TE.x + 1, y: 69, z: TE.z }) === "minecraft:dirt");

// ---- path ----
for (let x = 1600; x <= 1610; x++) for (let z = 1598; z <= 1602; z++) ow.setBlockType({ x, y: 64, z }, "minecraft:grass_block");
ow.setBlockType({ x: 1604, y: 64, z: 1600 }, "minecraft:air");
ow.setBlockType({ x: 1604, y: 63, z: 1600 }, "minecraft:grass_block");
const { e: pather } = spawnWorker(ow, { x: 1596.5, y: 65, z: 1600.5 }, owner, "Paula", [new ItemStack("minecraft:iron_shovel")]);
const beforeWear = pather.inv.getItem(0).getComponent("minecraft:durability").damage;
dispatch(by, { worker: "Paula", job: "path", params: { from: [1600, 64, 1600], to: [1607, 64, 1600], width: 3 } });
const pathRun = runJob(pather, 40000);
let ribbon = 0, dipOk = true;
for (let x = 1600; x <= 1607; x++) for (const z of [1599, 1600, 1601]) {
  if (idAt({ x, y: 64, z }) === "minecraft:grass_path" || (x === 1604 && z === 1600 && !air(idAt({ x, y: 64, z })))) ribbon++;
}
const tops = [];
for (let x = 1600; x <= 1607; x++) tops.push(solidTop(x, 1600, 70, 60));
for (let i = 1; i < tops.length; i++) if (Math.abs(tops[i] - tops[i - 1]) > 1) dipOk = false;
const wearNow = pather.inv.getItem(0)?.getComponent("minecraft:durability")?.damage ?? 0;
check("a grass path is a dirt-path ribbon and the shovel wore", pathRun.done && ribbon >= 20 && wearNow - beforeWear >= 20, { done: pathRun.done, ribbon, wear: wearNow - beforeWear });
check("adjacent path cells differ by at most 1", dipOk, tops);

// three-point turn
for (let x = 1620; x <= 1626; x++) for (let z = 1620; z <= 1626; z++) ow.setBlockType({ x, y: 64, z }, "minecraft:grass_block");
const { e: turner } = spawnWorker(ow, { x: 1618.5, y: 65, z: 1620.5 }, owner, "Tina", [new ItemStack("minecraft:iron_shovel")]);
dispatch(by, { worker: "Tina", job: "path", params: { points: [{ x: 1620, y: 64, z: 1620 }, { x: 1624, y: 64, z: 1620 }, { x: 1624, y: 64, z: 1624 }], width: 1 } });
runJob(turner, 30000);
check("a three-point path turns at the waypoint", idAt({ x: 1622, y: 64, z: 1620 }) === "minecraft:grass_path" && idAt({ x: 1624, y: 64, z: 1622 }) === "minecraft:grass_path");

// stone stretch uses gravel; a plank is skipped
for (let x = 1640; x <= 1644; x++) ow.setBlockType({ x, y: 64, z: 1640 }, "minecraft:stone");
ow.setBlockType({ x: 1642, y: 64, z: 1640 }, "minecraft:oak_planks");
const stoneChest = chestAt({ x: 1636, y: 65, z: 1640 });
put(stoneChest, "minecraft:gravel", 16);
const { e: stoner } = spawnWorker(ow, { x: 1636.5, y: 65, z: 1640.5 }, owner, "Stacy", [new ItemStack("minecraft:iron_shovel"), new ItemStack("minecraft:iron_pickaxe")]);
stoner.inv.setItem(6, new ItemStack("minecraft:gravel", 8));
dispatch(by, { worker: "Stacy", job: "path", params: { from: [1640, 64, 1640], to: [1644, 64, 1640], width: 1, deposit: [stoneChest.x, stoneChest.y, stoneChest.z] } });
runJob(stoner, 30000);
check("stone becomes gravel and a plank in the ribbon stays", idAt({ x: 1640, y: 64, z: 1640 }) === "minecraft:gravel" && idAt({ x: 1642, y: 64, z: 1640 }) === "minecraft:oak_planks");

// short of path materials
for (let x = 1660; x <= 1663; x++) ow.setBlockType({ x, y: 64, z: 1660 }, "minecraft:stone");
const { e: needy } = spawnWorker(ow, { x: 1656.5, y: 65, z: 1660.5 }, owner, "Needy", [new ItemStack("minecraft:iron_shovel")]);
dispatch(by, { worker: "Needy", job: "path", params: { from: [1660, 64, 1660], to: [1663, 64, 1660], width: 1 } });
const pathAsk = (() => { const end = t + 15000; while (t < end && !logs.some((l) => l.includes("Needy") && /gravel, cobble or dirt/.test(l))) tick(++t); return logs.some((l) => l.includes("Needy") && /gravel, cobble or dirt/.test(l)); })();
check("a path short of materials asks", pathAsk);
dispatch(by, { worker: "Needy", job: "stop", params: {} });

// ---- reload a flatten: stop mid-cut, continue, no double dig, hole still filled ----
const R = { x: 1700, y: 64, z: 1700 };
const rChest = chestAt({ x: 1700, y: 65, z: 1690 });
for (let x = R.x; x < R.x + 3; x++) for (let z = R.z; z < R.z + 2; z++) ow.setBlockType({ x, y: 64, z }, "minecraft:dirt");
ow.setBlockType({ x: R.x, y: 65, z: R.z }, "minecraft:dirt");
ow.setBlockType({ x: R.x, y: 66, z: R.z }, "minecraft:dirt");
ow.setBlockType({ x: R.x, y: 67, z: R.z }, "minecraft:dirt");
ow.setBlockType({ x: R.x + 2, y: 64, z: R.z }, "minecraft:air");
const { e: re } = spawnWorker(ow, { x: 1690.5, y: 65, z: 1700.5 }, owner, "Relo", tools());
dispatch(by, { worker: "Relo", job: "flatten", params: { from: [R.x, 64, R.z], to: [R.x + 2, 64, R.z + 1], deposit: [rChest.x, rChest.y, rChest.z], keep: "all" } });
const cutSome = (() => { const end = t + 20000; while (t < end && idAt({ x: R.x, y: 67, z: R.z }) === "minecraft:dirt") tick(++t); return air(idAt({ x: R.x, y: 67, z: R.z })) && jobOf(re); })();
dispatch(by, { worker: "Relo", job: "stop", params: {} });
const saved = paused(re);
// reload: the paused job is what a restart would adopt after Continue
check("a flatten stopped mid-cut survives as paused", cutSome && saved?.job?.type === "flatten" && (saved.st?.i ?? 0) > 0);
dispatch(by, { worker: "Relo", job: "resume", params: {} });
runJob(re, 30000);
check("continue finishes the flatten and the hole is filled", air(idAt({ x: R.x, y: 65, z: R.z })) && idAt({ x: R.x + 2, y: 64, z: R.z }) !== "minecraft:air");
check("the bump was not dug twice", chestCount(rChest, "minecraft:dirt") <= 3, chestCount(rChest, "minecraft:dirt"));

// path stopped mid-segment
for (let x = 1720; x <= 1728; x++) ow.setBlockType({ x, y: 64, z: 1720 }, "minecraft:grass_block");
const { e: pre } = spawnWorker(ow, { x: 1716.5, y: 65, z: 1720.5 }, owner, "Pausey", [new ItemStack("minecraft:iron_shovel")]);
dispatch(by, { worker: "Pausey", job: "path", params: { from: [1720, 64, 1720], to: [1728, 64, 1720], width: 1 } });
const pathMid = (() => { const end = t + 15000; while (t < end && (stateOf(pre).i ?? 0) < 2) tick(++t); return (stateOf(pre).i ?? 0) >= 2; })();
dispatch(by, { worker: "Pausey", job: "stop", params: {} });
check("a path stopped mid-segment is paused", pathMid && paused(pre)?.job?.type === "path");
dispatch(by, { worker: "Pausey", job: "resume", params: {} });
runJob(pre, 30000);
let pathDone = 0;
for (let x = 1720; x <= 1728; x++) if (idAt({ x, y: 64, z: 1720 }) === "minecraft:grass_path") pathDone++;
check("continue finishes the path", pathDone >= 8, pathDone);

// ---- quarry still digs its box and leaves its stair ----
const Q = { x: 1800, y: 64, z: 1800 };
ow.setBlockType({ x: Q.x, y: 65, z: Q.z }, "minecraft:dirt");
ow.setBlockType({ x: Q.x + 1, y: 65, z: Q.z }, "minecraft:dirt");
const qChest = chestAt({ x: 1790, y: 65, z: 1800 });
const { e: quarry } = spawnWorker(ow, { x: 1790.5, y: 65, z: 1802.5 }, owner, "Quincy", [new ItemStack("minecraft:diamond_shovel"), new ItemStack("minecraft:diamond_pickaxe")], "Digger");
dispatch(by, { worker: "Quincy", job: "quarry", params: { from: [Q.x, 62, Q.z], to: [Q.x + 3, 64, Q.z + 3], facing: "east", clear_above: true, deposit: [qChest.x, qChest.y, qChest.z], keep: "nothing" } });
const qRun = runJob(quarry, 80000);
const hillGone = air(idAt({ x: Q.x, y: 65, z: Q.z }));
const floorDug = air(idAt({ x: Q.x + 2, y: 62, z: Q.z + 2 }));
let stair = false;
for (let x = Q.x; x < Q.x + 4 && !stair; x++) for (let z = Q.z; z < Q.z + 4 && !stair; z++) if (!air(idAt({ x, y: 63, z })) && !/torch/.test(idAt({ x, y: 63, z }) ?? "")) stair = true;
check("a small quarry with clear above still digs and leaves a stair", qRun.done && hillGone && floorDug && stair, { done: qRun.done, hillGone, floorDug, stair });

// The only route is about 50 blocks of stone (the mock's default floor). A search that
// floods cheap ground gives up inside 1500 cells; a dig walk aims straight at the stand.
for (let x = 2298; x <= 2299; x++) for (let z = 2300; z <= 2301; z++) ow.setBlockType({ x, y: 65, z }, "minecraft:dirt");
const farChest = chestAt({ x: 2248, y: 65, z: 2300 });
const { e: far } = spawnWorker(ow, { x: 2248.5, y: 65, z: 2300.5 }, owner, "Farley", tools());
dispatch(by, { worker: "Farley", job: "flatten", params: { from: [2298, 64, 2300], to: [2299, 64, 2301], deposit: [farChest.x, farChest.y, farChest.z], keep: "nothing" } });
const farRun = runJob(far, 80000);
let farLeft = 0;
for (let x = 2298; x <= 2299; x++) for (let z = 2300; z <= 2301; z++) if (!air(idAt({ x, y: 65, z }))) farLeft++;
check("a flatten stand across a stone plain is reached and dug", farRun.done && far.location.x >= 2288 && farLeft <= 1, { done: farRun.done, x: Math.floor(far.location.x), farLeft });

console.log = out;
if (fails.length) {
  console.log(`${passed} passed, ${fails.length} failed`);
  for (const f of fails) console.log("FAIL " + f);
  process.exit(1);
}
console.log(`${passed} passed`);
