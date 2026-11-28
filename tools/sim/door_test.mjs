// Doors: a worker whose bed is inside a closed house walks in through the door (opening it and
// shutting it behind), with no shortcut. A door left open is shut the same way. A door inside a
// quarry box is never broken.
import { world, tick, ItemStack, setPlayers, setTimeOfDay } from "@minecraft/server";
import { startEngine } from "./scripts/runner.js";
import { findWorker, setRole, spawnWorker } from "./scripts/workers.js";
import { dispatch } from "./scripts/orders.js";

const logs = []; const out = console.log; console.log = (...a) => logs.push(a.join(" ")); console.warn = (...a) => logs.push("WARN " + a.join(" "));
const ow = world.getDimension("minecraft:overworld");
// a 7x7 plank house (walls y 65-67, roof 68) with an oak door in the north wall at x 803
for (let x = 800; x <= 806; x++) for (let z = 800; z <= 806; z++) {
  for (let y = 65; y <= 67; y++) if (x === 800 || x === 806 || z === 800 || z === 806) ow.setBlockType({ x, y, z }, "minecraft:oak_planks");
  ow.setBlockType({ x, y: 68, z }, "minecraft:oak_planks");
}
const door = [{ x: 803, y: 65, z: 800 }, { x: 803, y: 66, z: 800 }];
for (const d of door) ow.setBlockType(d, "minecraft:wooden_door");
ow.setBlockType({ x: 803, y: 65, z: 803 }, "minecraft:bed"); ow.setBlockType({ x: 803, y: 65, z: 804 }, "minecraft:bed");
ow.setBlockType({ x: 805, y: 65, z: 803 }, "minecraft:chest");
const isOpen = (p) => !!ow.getBlock(p).permutation.getState("open_bit");

startEngine();
const by = { id: "p1", name: "Brian", isOp: false };
const { e } = spawnWorker(ow, { x: 803.5, y: 65, z: 794.5 }, { id: "p1", name: "Brian" }, "Wren", [new ItemStack("minecraft:iron_pickaxe"), new ItemStack("minecraft:iron_axe")]);
const home = dispatch(by, { worker: "Wren", job: "set_home", params: { bed: [803, 65, 803] } });
const st = () => JSON.parse(e.getDynamicProperty("crew:state") ?? "{}");
const inside = () => e.location.x > 800 && e.location.x < 806 && e.location.z > 800 && e.location.z < 806;
let t = 0, sawOpen = false, openTicks = 0;
setTimeOfDay(13000);
while (st().phase !== "asleep" && t < 3000) { tick(++t); if (isOpen(door[0])) { sawOpen = true; openTicks++; } }
const night = { asleep: st().phase === "asleep", inside: inside(), doorOpenedOnTheWay: sawOpen, ticksDoorOpen: openTicks,
  doorClosedAfter: !isOpen(door[0]) && !isOpen(door[1]), doorStillThere: door.every((d) => ow.typeAt(d) === "minecraft:wooden_door"), ticks: t };

// a door inside a quarry box is left standing (and so are trapdoors and gates)
const keepers = [{ p: { x: 902, y: 63, z: 902 }, id: "minecraft:spruce_door" }, { p: { x: 902, y: 64, z: 902 }, id: "minecraft:spruce_door" },
  { p: { x: 904, y: 64, z: 903 }, id: "minecraft:oak_trapdoor" }, { p: { x: 901, y: 63, z: 904 }, id: "minecraft:oak_fence_gate" }];
for (const k of keepers) ow.setBlockType(k.p, k.id);
ow.setBlockType({ x: 899, y: 65, z: 899 }, "minecraft:chest");
setTimeOfDay(1000);
const { e: e2 } = spawnWorker(ow, { x: 899.5, y: 65, z: 897.5 }, { id: "p1", name: "Brian" }, "Pike", [new ItemStack("minecraft:iron_pickaxe"), new ItemStack("minecraft:iron_axe")]);
setRole(findWorker("Pike"), "Digger"); dispatch(by, { worker: "Pike", job: "quarry", params: { from: [900, 62, 900], to: [905, 64, 905], facing: "south", deposit: [899, 65, 899], keep: "all" } });
let t2 = 0;
while (e2.getDynamicProperty("crew:job") && t2 < 40000) { tick(++t); t2++; }
const quarry = { finished: !e2.getDynamicProperty("crew:job"), keptIntact: keepers.filter((k) => ow.typeAt(k.p) === k.id).length + "/" + keepers.length };

// A door, a fence gate, and an iron door that were already open. The worker walks through each.
// Wooden ones shut behind it (a double door's other leaf too). The iron door stays open.
const earlierShortcuts = logs.filter((l) => l.includes('"stuck"')).length;
const fails = [];
/** @param {number} ox @param {number} oz @param {string} id @param {boolean} open @param {boolean} [gate] */
function doorway(ox, oz, id, open, gate = false) {
  for (let x = ox; x <= ox + 6; x++) for (let z = oz; z <= oz + 6; z++) {
    for (let y = 65; y <= 67; y++) if (x === ox || x === ox + 6 || z === oz || z === oz + 6) ow.setBlockType({ x, y, z }, "minecraft:oak_planks");
    ow.setBlockType({ x, y: 68, z }, "minecraft:oak_planks");
  }
  const lower = { x: ox + 3, y: 65, z: oz };
  const upper = { x: ox + 3, y: 66, z: oz };
  ow.setBlockType(lower, id);
  if (!gate) ow.setBlockType(upper, id);
  else ow.setBlockType(upper, "minecraft:air");
  if (open) {
    for (const p of gate ? [lower] : [lower, upper]) {
      const b = ow.getBlock(p);
      b.setPermutation(b.permutation.withState("open_bit", true));
    }
  }
  return { lower, upper };
}
/** @param {string} name @param {number} ox @param {number} oz */
function walkIn(name, ox, oz) {
  const n0 = logs.length;
  const { e } = spawnWorker(ow, { x: ox + 3.5, y: 65, z: oz - 4.5 }, { id: "p1", name: "Brian" }, name, [new ItemStack("minecraft:iron_pickaxe")]);
  const who = { id: "walker", name: "Ada", isValid: true, dimension: ow, location: { x: ox + 3.5, y: 65, z: oz + 3.5 } };
  setPlayers([who]);
  dispatch(by, { worker: name, job: "come", params: { to: "Ada" } });
  let n = 0;
  while (e.getDynamicProperty("crew:job") && n < 2000) { tick(++t); n++; }
  const slice = logs.slice(n0);
  const inside = e.location.x > ox && e.location.x < ox + 6 && e.location.z > oz && e.location.z < oz + 6;
  return { inside, ticks: n, blink: slice.some((l) => l.includes("Crew-Blink") || l.includes('"stuck"')) };
}
setTimeOfDay(1000);
const openDoor = doorway(1400, 1400, "minecraft:wooden_door", true);
const throughDoor = walkIn("Ash", 1400, 1400);
if (!throughDoor.inside || throughDoor.blink || isOpen(openDoor.lower) || isOpen(openDoor.upper)) fails.push(`open door ${JSON.stringify(throughDoor)} still ${isOpen(openDoor.lower)}`);
const gate = doorway(1500, 1500, "minecraft:oak_fence_gate", true, true);
const throughGate = walkIn("Bay", 1500, 1500);
if (!throughGate.inside || throughGate.blink || isOpen(gate.lower)) fails.push(`open gate ${JSON.stringify(throughGate)} still ${isOpen(gate.lower)}`);
const iron = doorway(1600, 1600, "minecraft:iron_door", true);
const throughIron = walkIn("Cade", 1600, 1600);
if (!throughIron.inside || throughIron.blink || !isOpen(iron.lower) || !isOpen(iron.upper)) fails.push(`iron door ${JSON.stringify(throughIron)} open ${isOpen(iron.lower)}`);
// Double door, both leaves left open. Walking through one shuts the other too.
const dbl = doorway(1700, 1700, "minecraft:oak_door", true);
const mate = { x: 1704, y: 65, z: 1700 };
const mateUp = { x: 1704, y: 66, z: 1700 };
ow.setBlockType(mate, "minecraft:oak_door");
ow.setBlockType(mateUp, "minecraft:oak_door");
for (const p of [mate, mateUp]) ow.getBlock(p).setPermutation(ow.getBlock(p).permutation.withState("open_bit", true));
const throughDbl = walkIn("Dell", 1700, 1700);
if (!throughDbl.inside || throughDbl.blink || isOpen(dbl.lower) || isOpen(mate)) fails.push(`double door ${JSON.stringify(throughDbl)} leaf ${isOpen(dbl.lower)} mate ${isOpen(mate)}`);

const closedOk = night.asleep && night.inside && night.doorOpenedOnTheWay && night.doorClosedAfter && night.doorStillThere && earlierShortcuts === 0;
if (!closedOk) fails.push(`closed door ${JSON.stringify(night)}`);
if (quarry.keptIntact !== "4/4") fails.push(`quarry broke a door ${quarry.keptIntact}`);

console.log = out;
console.log(JSON.stringify({
  setHome: home.message, night, quarry, shortcutsTaken: logs.filter((l) => l.includes('"stuck"')).length,
  openDoor: throughDoor, openGate: throughGate, iron: throughIron, doubleDoor: throughDbl, fails,
}, null, 1));
console.log(logs.filter((l) => /stuck|WARN|failed/.test(l)).join("\n"));
if (fails.length) process.exit(1);
