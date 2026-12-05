// v0.9 loose ends: collect blocks a job left, scout a box without digging, action-bar progress.
import { world, tick, ItemStack, setPlayers, setTimeOfDay } from "@minecraft/server";
import { startEngine } from "./scripts/runner.js";
import { spawnWorker, setRole } from "./scripts/workers.js";
import { setHome } from "./scripts/life.js";
import { dispatch } from "./scripts/orders.js";
import { addToKit } from "./scripts/tools.js";
import { planDay, scoreOf, setRank } from "./scripts/character.js";
import { wouldReport } from "./scripts/loose.js";
import { getJSON, setJSON } from "./scripts/util.js";
import { quarryGeom } from "./scripts/plans.js";

const logs = [];
const out = console.log;
console.log = (...a) => logs.push(a.join(" "));
console.warn = (...a) => logs.push("WARN " + a.join(" "));
const ow = world.getDimension("minecraft:overworld");
const fails = [];
const check = (name, ok, detail) => { if (!ok) fails.push(detail === undefined ? name : `${name}: ${JSON.stringify(detail)}`); };
globalThis.crewTestFast = true;
const by = { id: "p1", name: "Brian", isOp: false };
const bars = [];
const said = [];
const brian = {
  id: "p1", name: "Brian", isValid: true, dimension: ow, location: { x: 0, y: 200, z: 0 },
  sendMessage(m) { said.push(String(m)); },
  onScreenDisplay: { setActionBar(text) { bars.push(String(text)); } },
};
setPlayers([brian]);
startEngine();
let t = 0;
const run = (n) => { for (const end = t + n; t < end;) tick(++t); };
const until = (pred, cap) => { const start = t; while (!pred() && t - start < cap) tick(++t); return pred(); };

// ---- quarry leaves obsidian; the log remembers the Digger ----
ow.setBlockType({ x: 8, y: 65, z: 6 }, "minecraft:chest");
const g = quarryGeom({ x: 10, y: 64, z: 10 }, "south", 2, 2, 1);
const spot = { x: g.max.x, y: g.max.y, z: g.max.z };
ow.setBlockType(spot, "minecraft:obsidian");
const { e: dig } = spawnWorker(ow, { x: 8.5, y: 65, z: 8.5 }, { id: "p1", name: "Brian" }, "Digby", [new ItemStack("minecraft:iron_shovel"), new ItemStack("minecraft:iron_pickaxe")]);
const quarry = dispatch(by, { worker: "Digby", job: "quarry", params: { from: g.min, to: g.max, facing: "south", deposit: [8, 65, 6], keep: "all" } });
check("quarry accepted", quarry.ok, quarry.message);
const dug = until(() => !dig.getDynamicProperty("crew:job"), 40000);
const skipped = getJSON(dig, "crew:skipped", undefined);
check("quarry finished", dug, { ticks: t });
check("obsidian stayed", ow.typeAt(spot) === "minecraft:obsidian", ow.typeAt(spot));
check("log names the Digger and the obsidian", skipped?.role === "Digger" && skipped.blocks?.some((b) => b.t === "minecraft:obsidian" && b.x === spot.x && b.y === spot.y && b.z === spot.z), skipped);

const tooSoon = dispatch(by, { worker: "Digby", job: "collect_skipped", params: {} });
check("iron pick cannot collect obsidian", !tooSoon.ok && /diamond|pickaxe/i.test(tooSoon.message), tooSoon.message);
const wrongJob = dispatch(by, { worker: "Digby", job: "collect_skipped", params: { job: "nope" } });
check("unknown leftover list is refused", !wrongJob.ok, wrongJob.message);
setRole(dig, "Miner");
const minerIron = dispatch(by, { worker: "Digby", job: "collect_skipped", params: {} });
check("a Miner with an iron pick still needs diamond", !minerIron.ok && /diamond|pickaxe/i.test(minerIron.message) && !minerIron.message.includes("left by"), minerIron.message);
setRole(dig, "Digger");
const nobody = dispatch(by, { worker: "Digby", job: "scout", params: { from: [1, 65, 1], to: [2, 66, 2] } });
check("a Digger is refused a scout", !nobody.ok && nobody.message.includes("Miner"), nobody.message);
const fit = dispatch(by, { worker: "Digby", job: "scout", params: { from: [0, 65, 0], to: [47, 80, 47] } });
check("48 by 48 by 16 passes the size check", !fit.ok && fit.message.includes("Miner") && !/at most/.test(fit.message), fit.message);
const huge = dispatch(by, { worker: "Digby", job: "scout", params: { from: [0, 65, 0], to: [48, 81, 48] } });
check("an oversized scout is refused", !huge.ok && /48/.test(huge.message) && /16/.test(huge.message), huge.message);
check("quarry did not chat each 10 percent", !logs.some((l) => l.includes('"type":"progress"') || l.includes("% done.")));
check("quarry still announced start and finish", logs.some((l) => l.includes('"job_started"')) && logs.some((l) => l.includes('"job_done"')));

// ---- collect with a diamond pick, no blink, score rises, drop in the chest ----
addToKit(dig.getComponent("minecraft:inventory").container, new ItemStack("minecraft:diamond_pickaxe"));
const beforeScore = scoreOf(dig, "Digger");
const mark = logs.length;
const back = dispatch(by, { worker: "Digby", job: "collect_skipped", params: {} });
check("collect accepted", back.ok, back.message);
const collected = until(() => !dig.getDynamicProperty("crew:job"), 40000);
const blinks = logs.slice(mark).some((l) => l.includes("[Crew-Blink]") || l.includes("[Crew-Inside]"));
const carriedObs = dig.inv.items.filter((s) => s?.typeId === "minecraft:obsidian").reduce((a, s) => a + s.amount, 0);
const still = getJSON(dig, "crew:skipped", undefined);
check("collect finished", collected, { ticks: t });
check("obsidian is gone", ow.typeAt(spot).endsWith("air"), ow.typeAt(spot));
check("obsidian is carried", carriedObs >= 1, carriedObs);
check("the log dropped that block", !still?.blocks?.some((b) => b.x === spot.x && b.y === spot.y && b.z === spot.z), still);
check("Digger score rose", scoreOf(dig, "Digger") > beforeScore, { before: beforeScore, after: scoreOf(dig, "Digger") });
check("collect did not blink", !blinks);
check("action bar named the quarry", bars.some((l) => l.includes("Quarry")));
check("action bar named the collect", bars.some((l) => l.includes("Collecting leftovers") || l.includes("leftover")));

// ---- two Diggers split two leftover blocks ----
ow.setBlockType({ x: 220, y: 65, z: 220 }, "minecraft:obsidian");
ow.setBlockType({ x: 220, y: 65, z: 230 }, "minecraft:obsidian");
for (let i = 0; i < dig.inv.size; i++) if (dig.inv.getItem(i)?.typeId === "minecraft:obsidian") dig.inv.setItem(i, undefined);
setJSON(dig, "crew:lastDeposit", undefined);
setJSON(dig, "crew:skipped", { job: "teamlog", role: "Digger", total: 2, counts: { "minecraft:obsidian": 2 }, blocks: [{ t: "minecraft:obsidian", x: 220, y: 65, z: 220 }, { t: "minecraft:obsidian", x: 220, y: 65, z: 230 }] });
dig.teleport({ x: 218.5, y: 65, z: 220.5 });
const { e: dot } = spawnWorker(ow, { x: 218.5, y: 65, z: 230.5 }, { id: "p1", name: "Brian" }, "Dot", [new ItemStack("minecraft:iron_shovel"), new ItemStack("minecraft:diamond_pickaxe")]);
const lead = dispatch(by, { worker: "Digby", job: "collect_skipped", params: { job: "teamlog" } });
const join = dispatch(by, { worker: "Dot", job: "join", params: { lead: "Digby" } });
check("team collect accepted", lead.ok && join.ok, { lead: lead.message, join: join.message });
const teamDone = until(() => !dig.getDynamicProperty("crew:job") && !dot.getDynamicProperty("crew:job"), 80000);
const leftA = ow.typeAt({ x: 220, y: 65, z: 220 });
const leftB = ow.typeAt({ x: 220, y: 65, z: 230 });
const carried = [...dig.inv.items, ...dot.inv.items].filter((s) => s?.typeId === "minecraft:obsidian").reduce((a, s) => a + s.amount, 0);
check("team finished", teamDone, { ticks: t, a: leftA, b: leftB });
check("both obsidian blocks are gone", leftA.endsWith("air") && leftB.endsWith("air"), { a: leftA, b: leftB });
check("each obsidian was broken once", carried === 2, carried);

// ---- scout: reports what it can see, digs nothing ----
const boxMin = { x: 500, y: 65, z: 500 };
const boxMax = { x: 503, y: 67, z: 503 };
ow.setBlockType({ x: 500, y: 65, z: 503 }, "minecraft:mob_spawner");
ow.setBlockType({ x: 502, y: 65, z: 502 }, "minecraft:diamond_ore");
ow.setBlockType({ x: 501, y: 66, z: 501 }, "minecraft:diamond_ore");
for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
  ow.setBlockType({ x: 501 + dx, y: 66 + dy, z: 501 + dz }, "minecraft:stone");
}
const before = new Map();
for (let x = 499; x <= 504; x++) for (let y = 64; y <= 69; y++) for (let z = 499; z <= 504; z++) before.set(`${x},${y},${z}`, ow.typeAt({ x, y, z }));
const { e: picky } = spawnWorker(ow, { x: 498.5, y: 65, z: 498.5 }, { id: "p1", name: "Brian" }, "Picky", [new ItemStack("minecraft:iron_pickaxe")]);
const scout = dispatch(by, { worker: "Picky", job: "scout", params: { from: [boxMin.x, boxMin.y, boxMin.z], to: [boxMax.x, boxMax.y, boxMax.z], report: "both" } });
check("scout accepted", scout.ok, scout.message);
const scoutMark = logs.length;
const scoutDone = until(() => !picky.getDynamicProperty("crew:job"), 80000);
const scoutLogs = logs.slice(scoutMark).join("\n");
let changed = 0;
for (let x = 499; x <= 504; x++) for (let y = 64; y <= 69; y++) for (let z = 499; z <= 504; z++) if (before.get(`${x},${y},${z}`) !== ow.typeAt({ x, y, z })) changed++;
check("scout finished", scoutDone, { ticks: t });
check("spawner reported", scoutLogs.includes("monster spawner") && scoutLogs.includes("500 65 503"), scoutLogs.slice(0, 500));
check("exposed diamond reported", scoutLogs.includes("diamonds") && scoutLogs.includes("502 65 502"));
check("buried diamond not reported", !scoutLogs.includes("501 66 501"));
check("scout dug nothing", changed === 0, changed);
check("action bar named the scout", bars.some((l) => l.includes("Scout")));
check("Miner score rose from the finds", scoreOf(picky, "Miner") > 0, scoreOf(picky, "Miner"));

// rank and report filters, from a stand, without a job
const stand = { x: 700, y: 65, z: 700 };
const midOre = { x: 710, y: 66, z: 700 };
const farOre = { x: 720, y: 66, z: 700 };
ow.setBlockType(midOre, "minecraft:diamond_ore");
ow.setBlockType(farOre, "minecraft:diamond_ore");
const buriedLook = { x: 700, y: 64, z: 710 };
ow.setBlockType(buriedLook, "minecraft:diamond_ore");
ow.setBlockType({ x: 700, y: 65, z: 710 }, "minecraft:stone");
const noviceMid = wouldReport(ow, stand, midOre, picky, "ores");
const noviceFar = wouldReport(ow, stand, farOre, picky, "ores");
setRank(picky, "Master");
const masterMid = wouldReport(ow, stand, midOre, picky, "ores");
const masterFar = wouldReport(ow, stand, farOre, picky, "ores");
const masterBuried = wouldReport(ow, stand, buriedLook, picky, "both");
const spawnerAt = { x: 500, y: 65, z: 503 };
check("a Novice does not report ore 10 blocks away", noviceMid === undefined, noviceMid);
check("a Master reports that ore through air", masterMid === "diamonds", masterMid);
check("neither reports ore 20 blocks away", noviceFar === undefined && masterFar === undefined, { noviceFar, masterFar });
check("a Master does not report ore behind stone", masterBuried === undefined, masterBuried);
check("ores report ignores a spawner", wouldReport(ow, { x: 500, y: 66, z: 503 }, spawnerAt, picky, "ores") === undefined);
check("structures report names the spawner", typeof wouldReport(ow, { x: 500, y: 66, z: 503 }, spawnerAt, picky, "structures") === "string");
check("structures report ignores diamond ore", wouldReport(ow, { x: 502, y: 65, z: 501 }, { x: 502, y: 65, z: 502 }, picky, "structures") === undefined);

// day plan, then a collect caught by night and picked up at dawn
setTimeOfDay(6500);
const noon = planDay(dig, { type: "scout" });
setTimeOfDay(1000);
check("noon pauses a scout", noon.action === "break", noon);

ow.setBlockType({ x: 320, y: 65, z: 300 }, "minecraft:obsidian");
const { e: nap } = spawnWorker(ow, { x: 300.5, y: 65, z: 300.5 }, { id: "p1", name: "Brian" }, "Nap", [new ItemStack("minecraft:diamond_shovel"), new ItemStack("minecraft:diamond_pickaxe")]);
setJSON(nap, "crew:skipped", { job: "nightlog", role: "Digger", total: 1, counts: { "minecraft:obsidian": 1 }, blocks: [{ t: "minecraft:obsidian", x: 320, y: 65, z: 300 }] });
const nightOrder = dispatch(by, { worker: "Nap", job: "collect_skipped", params: {} });
check("night collect accepted", nightOrder.ok, nightOrder.message);
setTimeOfDay(13000);
const slept = until(() => getJSON(nap, "crew:job", undefined)?.type === "rest" || !!getJSON(nap, "crew:paused", undefined)?.job, 2000);
check("night pauses the collect", slept, getJSON(nap, "crew:job", undefined)?.type);
setTimeOfDay(1000);
const woke = until(() => ow.typeAt({ x: 320, y: 65, z: 300 }).endsWith("air") && !nap.getDynamicProperty("crew:job"), 80000);
check("morning finishes the leftover", woke, { block: ow.typeAt({ x: 320, y: 65, z: 300 }), job: getJSON(nap, "crew:job", undefined)?.type, ticks: t });

const { e: pal } = spawnWorker(ow, { x: 490.5, y: 65, z: 490.5 }, { id: "p1", name: "Brian" }, "Pal", [new ItemStack("minecraft:iron_pickaxe")]);
const hold = dispatch(by, { worker: "Picky", job: "scout", params: { from: [500, 65, 500], to: [508, 67, 508], report: "both" } });
const palJoin = dispatch(by, { worker: "Pal", job: "join", params: { lead: "Picky" } });
check("scout is solo", hold.ok && !palJoin.ok && /join/i.test(palJoin.message), palJoin.message);
dispatch(by, { worker: "Picky", job: "stop", params: {} });

const { e: woody } = spawnWorker(ow, { x: 40.5, y: 65, z: 40.5 }, { id: "p1", name: "Brian" }, "Woody", [new ItemStack("minecraft:iron_axe"), new ItemStack("minecraft:diamond_pickaxe")]);
ow.setBlockType({ x: 42, y: 65, z: 40 }, "minecraft:obsidian");
setJSON(woody, "crew:skipped", { job: "woodlog", total: 1, counts: { "minecraft:obsidian": 1 }, blocks: [{ t: "minecraft:obsidian", x: 42, y: 65, z: 40 }] });
const woodNo = dispatch(by, { worker: "Woody", job: "collect_skipped", params: {} });
check("a Woodcutter cannot harvest obsidian", !woodNo.ok && woodNo.message.includes("Woodcutter"), woodNo.message);

ow.setBlockType({ x: 44, y: 65, z: 40 }, "minecraft:obsidian");
setJSON(pal, "crew:skipped", { job: "norole", total: 1, counts: { "minecraft:obsidian": 1 }, blocks: [{ t: "minecraft:obsidian", x: 44, y: 65, z: 40 }] });
addToKit(pal.getComponent("minecraft:inventory").container, new ItemStack("minecraft:diamond_pickaxe"));
const anyRole = dispatch(by, { worker: "Pal", job: "collect_skipped", params: {} });
check("a log with no role is collectable", anyRole.ok, anyRole.message);
const anyDone = until(() => !pal.getDynamicProperty("crew:job"), 20000);
check("the Miner collected a Digger-less leftover", anyDone && ow.typeAt({ x: 44, y: 65, z: 40 }).endsWith("air"), ow.typeAt({ x: 44, y: 65, z: 40 }));

// full inventory: empty at the nearer chest, then keep digging
const { e: full } = spawnWorker(ow, { x: 600.5, y: 65, z: 600.5 }, { id: "p1", name: "Brian" }, "Full", [new ItemStack("minecraft:diamond_shovel"), new ItemStack("minecraft:diamond_pickaxe")]);
ow.setBlockType({ x: 604, y: 65, z: 600 }, "minecraft:obsidian");
ow.setBlockType({ x: 601, y: 65, z: 600 }, "minecraft:chest");
ow.setBlockType({ x: 601, y: 65, z: 630 }, "minecraft:chest");
setHome(full, { dim: ow.id, head: { x: 601, y: 65, z: 599 }, foot: { x: 601, y: 65, z: 598 }, chest: { x: 601, y: 65, z: 600 } });
setJSON(full, "crew:lastDeposit", { x: 601, y: 65, z: 630, dim: ow.id, label: "the far chest" });
const fullInv = full.getComponent("minecraft:inventory").container;
for (let i = 5; i < fullInv.size; i++) fullInv.setItem(i, new ItemStack("minecraft:cobblestone", 64));
setJSON(full, "crew:skipped", { job: "fullog", role: "Digger", total: 1, counts: { "minecraft:obsidian": 1 }, blocks: [{ t: "minecraft:obsidian", x: 604, y: 65, z: 600 }] });
const fullOrder = dispatch(by, { worker: "Full", job: "collect_skipped", params: {} });
check("a full worker still starts", fullOrder.ok, fullOrder.message);
const fullDone = until(() => !full.getDynamicProperty("crew:job"), 40000);
const nearChest = ow.getBlock({ x: 601, y: 65, z: 600 }).getComponent("minecraft:inventory").container;
const farChest = ow.getBlock({ x: 601, y: 65, z: 630 }).getComponent("minecraft:inventory").container;
const nearCobble = nearChest.items.filter(Boolean).some((s) => s.typeId === "minecraft:cobblestone");
const farCobble = farChest.items.filter(Boolean).some((s) => s.typeId === "minecraft:cobblestone");
check("full worker finished", fullDone, { ticks: t });
check("emptied at the nearer chest", nearCobble && !farCobble, { nearCobble, farCobble });
check("then carried the obsidian", full.inv.items.some((s) => s?.typeId === "minecraft:obsidian"));

const { e: bare } = spawnWorker(ow, { x: 800.5, y: 65, z: 800.5 }, { id: "p1", name: "Brian" }, "Bare", [new ItemStack("minecraft:diamond_shovel"), new ItemStack("minecraft:diamond_pickaxe")]);
ow.setBlockType({ x: 804, y: 65, z: 800 }, "minecraft:obsidian");
const bareInv = bare.getComponent("minecraft:inventory").container;
for (let i = 5; i < bareInv.size; i++) bareInv.setItem(i, new ItemStack("minecraft:cobblestone", 64));
setJSON(bare, "crew:skipped", { job: "barelog", role: "Digger", total: 1, counts: { "minecraft:obsidian": 1 }, blocks: [{ t: "minecraft:obsidian", x: 804, y: 65, z: 800 }] });
const bareMark = logs.length;
const bareOrder = dispatch(by, { worker: "Bare", job: "collect_skipped", params: {} });
check("a worker with no chest still accepts", bareOrder.ok, bareOrder.message);
const bareStopped = until(() => !bare.getDynamicProperty("crew:job"), 5000);
const bareLogs = logs.slice(bareMark).join("\n");
check("no chest stops a full worker", bareStopped && ow.typeAt({ x: 804, y: 65, z: 800 }) === "minecraft:obsidian", ow.typeAt({ x: 804, y: 65, z: 800 }));
check("the owner is told it is full", said.some((l) => /no chest/i.test(l)), said.slice(-4));

const sealed = { x: 900, y: 65, z: 900 };
ow.setBlockType(sealed, "minecraft:obsidian");
for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
  ow.setBlockType({ x: sealed.x + dx, y: 65, z: sealed.z + dz }, "minecraft:stone");
  ow.setBlockType({ x: sealed.x + dx, y: 66, z: sealed.z + dz }, "minecraft:stone");
}
const { e: lost } = spawnWorker(ow, { x: 890.5, y: 65, z: 900.5 }, { id: "p1", name: "Brian" }, "Lost", [new ItemStack("minecraft:diamond_shovel"), new ItemStack("minecraft:diamond_pickaxe")]);
setJSON(lost, "crew:skipped", { job: "lostlog", role: "Digger", total: 1, counts: { "minecraft:obsidian": 1 }, blocks: [{ t: "minecraft:obsidian", x: 900, y: 65, z: 900 }] });
const firstTry = dispatch(by, { worker: "Lost", job: "collect_skipped", params: {} });
check("first reach attempt starts", firstTry.ok, firstTry.message);
const firstDone = until(() => !lost.getDynamicProperty("crew:job"), 10000);
const afterFirst = getJSON(lost, "crew:skipped", undefined);
check("first miss stays on the log", firstDone && afterFirst?.blocks?.[0]?.tries === 1 && !afterFirst.blocks[0].unreachable, afterFirst);
check("the owner hears it will try once more", said.some((l) => l.includes("try once more")));
const told = said.filter((l) => l.includes("marked unreachable")).length;
const secondTry = dispatch(by, { worker: "Lost", job: "collect_skipped", params: {} });
const secondDone = until(() => !lost.getDynamicProperty("crew:job"), 10000);
const afterSecond = getJSON(lost, "crew:skipped", undefined);
check("second miss is unreachable", secondTry.ok && secondDone && afterSecond?.blocks?.[0]?.unreachable === true, afterSecond);
check("the owner is told once", said.filter((l) => l.includes("marked unreachable")).length === told + 1);
const third = dispatch(by, { worker: "Lost", job: "collect_skipped", params: {} });
check("it is not tried a third time", !third.ok, third.message);
check("still told only once", said.filter((l) => l.includes("marked unreachable")).length === told + 1);
check("the sealed obsidian is still there", ow.typeAt(sealed) === "minecraft:obsidian");

const empty = dispatch(by, { worker: "Dot", job: "collect_skipped", params: {} });
check("a worker with no log is refused", !empty.ok, empty.message);

console.log = out;
if (fails.length) {
  console.log(fails.join("\n"));
  console.log(logs.filter((l) => /WARN|failed|job_error|Crew-Blink/.test(l)).slice(0, 20).join("\n"));
  process.exit(1);
}
console.log(`loose ends ok (${t} ticks, ${bars.length} action-bar lines)`);
