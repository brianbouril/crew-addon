// Move like a villager: straight walks, no corner cuts, no hovering over a hole, paths and
// crops and job blocks, a gradual corner, and a cliff that costs the same as a jump.
import { world, tick, ItemStack, setPlayers } from "@minecraft/server";
import { startEngine } from "./scripts/runner.js";
import { spawnWorker } from "./scripts/workers.js";
import { dispatch } from "./scripts/orders.js";
import { footCost, passable } from "./scripts/blocks.js";
import { advance, lineWalkable, newSearch } from "./scripts/path.js";

const logs = [];
const out = console.log;
console.log = (...a) => logs.push(a.join(" "));
console.warn = (...a) => logs.push("WARN " + a.join(" "));

const ow = world.getDimension("minecraft:overworld");
const fails = [];
const fail = (m) => fails.push(m);
const player = { id: "p1", name: "Brian", isValid: true, dimension: ow, location: { x: 0.5, y: 65, z: 0.5 }, sendMessage() {} };
setPlayers([player]);
const by = { id: "p1", name: "Brian", isOp: false };
startEngine();
let clock = 0;

/** @param {number} x @param {number} z @param {string} floorId @param {string} [standId] */
function costAt(x, z, floorId, standId) {
  ow.setBlockType({ x, y: 80, z }, floorId);
  if (standId) ow.setBlockType({ x, y: 81, z }, standId);
  return footCost(ow, { x, y: 81, z });
}

const costs = {
  path: costAt(1, 1, "minecraft:dirt_path"),
  grassPath: costAt(2, 1, "minecraft:grass_path"),
  stone: costAt(3, 1, "minecraft:stone"),
  planks: costAt(4, 1, "minecraft:oak_planks"),
  stairs: costAt(5, 1, "minecraft:oak_stairs"),
  bricks: costAt(6, 1, "minecraft:stone_bricks"),
  grass: costAt(7, 1, "minecraft:grass_block"),
  barrel: costAt(8, 1, "minecraft:barrel"),
  chest: costAt(9, 1, "minecraft:chest"),
  bed: costAt(10, 1, "minecraft:bed"),
  composter: costAt(11, 1, "minecraft:composter"),
  sieve: costAt(12, 1, "crew:sieve"),
  wheat: costAt(13, 1, "minecraft:farmland", "minecraft:wheat"),
};
if (costs.path !== 0 || costs.grassPath !== 0) fail(`dirt path cost ${costs.path}/${costs.grassPath}`);
if (costs.stone !== 1 || costs.planks !== 1 || costs.stairs !== 1 || costs.bricks !== 1) fail(`easy floor ${JSON.stringify(costs)}`);
if (costs.grass !== 3 || costs.barrel !== 3 || costs.chest !== 3) fail(`default floor ${costs.grass} ${costs.barrel} ${costs.chest}`);
if (costs.bed !== 50 || costs.composter !== 50 || costs.sieve !== 50) fail(`job floor ${costs.bed} ${costs.composter} ${costs.sieve}`);
if (costs.wheat !== 24) fail(`wheat ${costs.wheat}`);

/** @param {{x:number,y:number,z:number}} from @param {{x:number,y:number,z:number}} goal */
function findPath(from, goal) {
  const s = newSearch(ow, from, goal, 0.5, false, 20000);
  let r = "searching";
  for (let i = 0; i < 80 && r === "searching"; i++) r = advance(s, 800);
  return { r, path: s.path ?? [] };
}
/** @param {{x:number,y:number,z:number}} start @param {{x:number,y:number,z:number}[]} path */
function stepDrops(start, path) {
  const pts = [start, ...path];
  /** @type {number[]} */
  const ds = [];
  for (let i = 1; i < pts.length; i++) ds.push(pts[i].y - pts[i - 1].y);
  return ds;
}

// A pillar between the corners. The straight line clips it, and so would a diagonal through it.
ow.setBlockType({ x: 521, y: 65, z: 521 }, "minecraft:stone");
ow.setBlockType({ x: 521, y: 66, z: 521 }, "minecraft:stone");
if (lineWalkable(ow, { x: 520, y: 65, z: 520 }, { x: 522, y: 65, z: 522 })) fail("line cut the solid corner");
const cornerPath = findPath({ x: 520, y: 65, z: 520 }, { x: 522, y: 65, z: 522 });
if (cornerPath.r !== "found") fail(`corner path ${cornerPath.r}`);
if (cornerPath.path.some((p) => p.x === 521 && p.z === 521)) fail("path stepped on the corner");
for (let i = 0; i < cornerPath.path.length; i++) {
  const a = i === 0 ? { x: 520, y: 65, z: 520 } : cornerPath.path[i - 1];
  const b = cornerPath.path[i];
  if (Math.abs(b.x - a.x) === 1 && Math.abs(b.z - a.z) === 1) {
    const sideA = { x: a.x, y: a.y, z: b.z };
    const sideB = { x: b.x, y: a.y, z: a.z };
    if (!passable(ow, sideA) || !passable(ow, sideB)) fail(`diagonal cut a corner ${a.x},${a.z} -> ${b.x},${b.z}`);
  }
}

// Two blocks of floor gone, and deep enough that a drop of 3 still finds no floor.
for (const z of [503, 504]) for (let y = 61; y <= 64; y++) ow.setBlockType({ x: 500, y, z }, "minecraft:air");
if (lineWalkable(ow, { x: 500, y: 65, z: 500 }, { x: 500, y: 65, z: 508 })) fail("line crossed the hole");

// High ledge with a stair around, and a 3-block drop that should lose.
for (let x = 100; x <= 106; x++) ow.setBlockType({ x, y: 67, z: 100 }, "minecraft:stone");
ow.setBlockType({ x: 106, y: 66, z: 101 }, "minecraft:stone");
ow.setBlockType({ x: 106, y: 65, z: 102 }, "minecraft:stone");
const around = findPath({ x: 100, y: 68, z: 100 }, { x: 100, y: 65, z: 103 });
const aroundDrops = stepDrops({ x: 100, y: 68, z: 100 }, around.path);
if (around.r !== "found") fail(`around cliff ${around.r}`);
if (aroundDrops.some((d) => d <= -2)) fail(`took the cliff drop ${aroundDrops.join(",")}`);

// The only way off this ledge is the drop.
ow.setBlockType({ x: 120, y: 67, z: 120 }, "minecraft:stone");
for (const [x, z] of [[119, 120], [121, 120], [120, 119]]) {
  ow.setBlockType({ x, y: 68, z }, "minecraft:stone");
  ow.setBlockType({ x, y: 69, z }, "minecraft:stone");
}
const dropOnly = findPath({ x: 120, y: 68, z: 120 }, { x: 120, y: 65, z: 124 });
const dropDs = stepDrops({ x: 120, y: 68, z: 120 }, dropOnly.path);
if (dropOnly.r !== "found") fail(`only drop ${dropOnly.r}`);
if (!dropDs.some((d) => d <= -2)) fail(`refused the only drop ${dropDs.join(",")}`);

/** @param {{x:number,y:number,z:number}} p */
const cellOf = (p) => ({ x: Math.floor(p.x), y: Math.floor(p.y + 0.01), z: Math.floor(p.z) });
/** Horizontal travel while the floor is missing. A one-block step off an edge stays under 1.25. */
function overAir(trace) {
  let over = 0;
  let prev = null;
  for (const p of trace) {
    const c = cellOf(p);
    if (!passable(ow, c) || !passable(ow, { x: c.x, y: c.y + 1, z: c.z })) return `inside ${c.x} ${c.y} ${c.z}`;
    const gap = passable(ow, { x: c.x, y: c.y - 1, z: c.z });
    if (!gap) over = 0;
    else if (prev) {
      over += Math.hypot(p.x - prev.x, p.z - prev.z);
      if (over > 1.25) return `over air ${over.toFixed(2)} at ${c.x} ${c.y} ${c.z}`;
    }
    prev = p;
  }
  return "";
}

/**
 * @param {string} name @param {{x:number,y:number,z:number}} from @param {{x:number,y:number,z:number}} to
 */
function walk(name, from, to) {
  const { e } = spawnWorker(ow, { x: from.x + 0.5, y: from.y, z: from.z + 0.5 }, { id: "p1", name: "Brian" }, name, [new ItemStack("minecraft:iron_pickaxe")]);
  player.location = { x: to.x + 0.5, y: to.y, z: to.z + 0.5 };
  const n0 = logs.length;
  const sent = dispatch(by, { worker: name, job: "come", params: { to: "Brian" } });
  /** @type {{x:number,y:number,z:number,yaw?:number,look?:number}[]} */
  const trace = [];
  let ticks = 0;
  for (; ticks < 2500; ticks++) {
    tick(++clock);
    trace.push({ x: e.location.x, y: e.location.y, z: e.location.z, yaw: e.rotation?.y, look: e.getProperty("crew:look") });
    if (!e.getDynamicProperty("crew:job")) break;
  }
  const slice = logs.slice(n0);
  return {
    e, sent: sent.message, trace, ticks, arrived: !e.getDynamicProperty("crew:job"),
    blink: slice.some((l) => l.includes("Crew-Blink") || l.includes('"stuck"')),
    inside: slice.some((l) => l.includes("Crew-Inside")),
    air: overAir(trace),
  };
}

const straight = walk("Lin", { x: 10, y: 65, z: 10 }, { x: 18, y: 65, z: 18 });
let diagonal = false;
for (let i = 1; i < straight.trace.length; i++) {
  const dx = Math.abs(straight.trace[i].x - straight.trace[i - 1].x);
  const dz = Math.abs(straight.trace[i].z - straight.trace[i - 1].z);
  if (dx > 0.02 && dz > 0.02) diagonal = true;
}
if (!straight.arrived || straight.blink || straight.inside || straight.air) fail(`straight walk ${straight.sent} ticks ${straight.ticks} blink ${straight.blink} inside ${straight.inside} air ${straight.air}`);
if (!diagonal) fail("straight walk was a right-angle L");

const hole = walk("Dot", { x: 500, y: 65, z: 500 }, { x: 500, y: 65, z: 508 });
const crossed = hole.trace.some((p) => {
  const c = cellOf(p);
  return c.x === 500 && (c.z === 503 || c.z === 504);
});
if (!hole.arrived || hole.blink || hole.inside || hole.air || crossed) fail(`hole walk blink ${hole.blink} inside ${hole.inside} air ${hole.air} crossed ${crossed}`);

const pillar = walk("Pia", { x: 520, y: 65, z: 520 }, { x: 522, y: 65, z: 522 });
const clipped = pillar.trace.some((p) => {
  const c = cellOf(p);
  return c.x === 521 && c.z === 521 && c.y === 65;
});
if (!pillar.arrived || pillar.blink || pillar.inside || pillar.air || clipped) fail(`pillar blink ${pillar.blink} inside ${pillar.inside} air ${pillar.air} clipped ${clipped}`);

// Grass everywhere in the box, dirt path the long way. The short line is the grass at z=400.
for (let x = 398; x <= 412; x++) for (let z = 398; z <= 406; z++) ow.setBlockType({ x, y: 64, z }, "minecraft:grass_block");
for (let x = 400; x <= 410; x++) ow.setBlockType({ x, y: 64, z: 403 }, "minecraft:dirt_path");
for (const z of [401, 402]) {
  ow.setBlockType({ x: 400, y: 64, z }, "minecraft:dirt_path");
  ow.setBlockType({ x: 410, y: 64, z }, "minecraft:dirt_path");
}
const roads = walk("Wes", { x: 400, y: 65, z: 400 }, { x: 410, y: 65, z: 400 });
const onPath = roads.trace.some((p) => ow.typeAt({ x: cellOf(p).x, y: 64, z: cellOf(p).z }) === "minecraft:dirt_path");
const cutGrass = roads.trace.some((p) => {
  const c = cellOf(p);
  return c.z === 400 && c.x >= 402 && c.x <= 408;
});
if (!roads.arrived || roads.blink || roads.air || !onPath || cutGrass) fail(`path blink ${roads.blink} air ${roads.air} onPath ${onPath} cut ${cutGrass}`);

for (let x = 420; x <= 426; x++) for (let z = 420; z <= 424; z++) {
  ow.setBlockType({ x, y: 64, z }, "minecraft:farmland");
  ow.setBlockType({ x, y: 65, z }, "minecraft:wheat");
}
const field = walk("Bea", { x: 419, y: 65, z: 422 }, { x: 428, y: 65, z: 422 });
const inWheat = field.trace.some((p) => {
  const c = cellOf(p);
  return c.x >= 420 && c.x <= 426 && c.z >= 420 && c.z <= 424;
});
if (!field.arrived || field.blink || field.air || inWheat) fail(`wheat blink ${field.blink} air ${field.air} in ${inWheat}`);

for (const z of [440, 441]) ow.setBlockType({ x: 450, y: 64, z }, "minecraft:bed");
ow.setBlockType({ x: 450, y: 64, z: 442 }, "minecraft:composter");
const jobs = walk("Bo", { x: 450, y: 65, z: 438 }, { x: 450, y: 65, z: 445 });
const onJob = jobs.trace.some((p) => {
  const c = cellOf(p);
  const id = ow.typeAt({ x: c.x, y: 64, z: c.z });
  return id === "minecraft:bed" || id === "minecraft:composter";
});
if (!jobs.arrived || jobs.blink || jobs.air || onJob) fail(`job blocks blink ${jobs.blink} air ${jobs.air} on ${onJob}`);

for (let x = 460; x <= 470; x++) for (let z = 458; z <= 464; z++) ow.setBlockType({ x, y: 64, z }, "minecraft:grass_block");
for (let x = 461; x <= 464; x++) ow.setBlockType({ x, y: 64, z: 460 }, "minecraft:barrel");
const barrels = walk("Ned", { x: 460, y: 65, z: 460 }, { x: 466, y: 65, z: 460 });
const onBarrel = barrels.trace.some((p) => ow.typeAt({ x: cellOf(p).x, y: 64, z: cellOf(p).z }) === "minecraft:barrel");
if (!barrels.arrived || barrels.blink || barrels.air || !onBarrel) fail(`barrels blink ${barrels.blink} air ${barrels.air} on ${onBarrel}`);

// Walled corridor: east, then a forced right angle to the south.
function box(x, y, z) {
  ow.setBlockType({ x, y, z }, "minecraft:stone");
  ow.setBlockType({ x, y: y + 1, z }, "minecraft:stone");
}
for (let x = 599; x <= 607; x++) box(x, 65, 599);
for (let x = 599; x <= 605; x++) box(x, 65, 601);
for (let z = 600; z <= 608; z++) box(599, 65, z);
for (let z = 601; z <= 608; z++) box(605, 65, z);
for (let z = 600; z <= 608; z++) box(607, 65, z);
const turn = walk("Tor", { x: 600, y: 65, z: 600 }, { x: 606, y: 65, z: 608 });
const yaws = turn.trace.map((p) => p.yaw).filter((y) => y !== undefined);
const deltas = [];
for (let i = 1; i < yaws.length; i++) {
  let d = yaws[i] - yaws[i - 1];
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  deltas.push(d);
}
const maxTurn = deltas.reduce((m, d) => Math.max(m, Math.abs(d)), 0);
const turning = deltas.filter((d) => Math.abs(d) > 1);
const turned = turning.reduce((s, d) => s + d, 0);
const led = turn.trace.some((p) => Math.abs(p.look ?? 0) > 15);
if (!turn.arrived || turn.blink || turn.inside || turn.air) fail(`turn blink ${turn.blink} inside ${turn.inside} air ${turn.air} ticks ${turn.ticks}`);
if (maxTurn >= 80) fail(`yaw jumped ${maxTurn.toFixed(1)}`);
if (Math.abs(turned) < 70 || turning.length < 3) fail(`yaw blend total ${turned.toFixed(1)} over ${turning.length} ticks`);
if (!led) fail("head did not lead the body");

console.log = out;
console.log(JSON.stringify({
  fails, costs,
  straight: { ticks: straight.ticks, diagonal },
  hole: { ticks: hole.ticks, crossed },
  around: aroundDrops, drop: dropDs,
  turn: { maxTurn, turned, steps: turning.length, led },
}, null, 1));
if (fails.length) {
  console.log(fails.join("\n"));
  process.exit(1);
}
