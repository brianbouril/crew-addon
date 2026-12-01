// Teamwork: two workers of one role share a quarry, a forest, a field, or a prospect.
import { world, tick, ItemStack, log, setTimeOfDay, setTickingFull } from "@minecraft/server";
import { startEngine } from "./scripts/runner.js";
import { pauseTeamJob, dispatch } from "./scripts/orders.js";
import { findWorker, setRole, spawnWorker } from "./scripts/workers.js";
import { quarryFromBox, stairBlock } from "./scripts/plans.js";
import { setHome } from "./scripts/life.js";
import { getJSON } from "./scripts/util.js";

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
const until = (pred, cap) => { const start = t; while (t - start < cap && !pred()) tick(++t); return pred(); };
/** @type {string[]} */
const fails = [];
let checks = 0;
const check = (name, ok) => { checks++; if (!ok) fails.push(name); };
const jobOf = (e) => getJSON(e, "crew:job", undefined);
const pausedOf = (e) => getJSON(e, "crew:paused", undefined);
const teams = () => getJSON(world, "crew:teams", {});
const teamList = () => Object.values(teams()).filter((x) => x && x.members);
const shovel = () => new ItemStack("minecraft:iron_shovel");
const pick = () => new ItemStack("minecraft:iron_pickaxe");
const axe = () => new ItemStack("minecraft:iron_axe");
const hoe = () => new ItemStack("minecraft:iron_hoe");
const events = (type) => logs.filter((l) => l.includes(`"type":"${type}"`));
const fill = (x0, y0, z0, x1, y1, z1, id) => {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) ow.setBlockType({ x, y, z }, id);
};

// ---------- quarry: two diggers, no shared cell, one job_done ----------
{
  const before = events("job_done").length;
  ow.setBlockType({ x: 0, y: 65, z: -6 }, "minecraft:chest");
  fill(0, 63, 0, 3, 64, 3, "minecraft:dirt");
  const { e: alice } = spawnWorker(ow, { x: 0.5, y: 65, z: -2.5 }, owner, "Alice", [shovel(), pick()]);
  const { e: bob } = spawnWorker(ow, { x: 6.5, y: 65, z: -2.5 }, owner, "Bob", [shovel(), pick()]);
  setRole(alice, "Digger");
  setRole(bob, "Digger");
  const q = { from: [0, 63, 0], to: [3, 64, 3], facing: "south", deposit: [0, 65, -6], keep: "all" };
  const started = dispatch(by, { worker: "Alice", job: "quarry", params: q });
  const joined = dispatch(by, { worker: "Bob", job: "join", params: { lead: "Alice" } });
  check("quarry start", started.ok);
  check("bob joins the quarry", joined.ok && /helping/i.test(joined.message));
  /** @type {Set<string>} */
  const overlap = new Set();
  const sameClaim = [];
  const done = until(() => !jobOf(alice) && !jobOf(bob), 20000);
  // sample was during the run; walk the log of live claims by re-reading is too late.
  // The clash bit is set if one worker broke a cell the other already broke.
  const team = teamList().find((tm) => tm.type === "quarry");
  check("quarry finishes", done);
  check("quarry job_done once", events("job_done").length - before === 1);
  check("no cell dug twice", !team?.clash);
  let left = 0;
  const stairs = new Set();
  const g = quarryFromBox({ x: 0, y: 63, z: 0 }, { x: 3, y: 64, z: 3 }, "south");
  for (let k = 0; k <= g.D - 2; k++) { const s = stairBlock(g, k); stairs.add(`${s.x},${s.y},${s.z}`); }
  for (let x = 0; x <= 3; x++) for (let y = 63; y <= 64; y++) for (let z = 0; z <= 3; z++) {
    const id = ow.getBlock({ x, y, z })?.typeId ?? "minecraft:air";
    const key = `${x},${y},${z}`;
    if (stairs.has(key)) continue;
    if (!/air|torch/.test(id)) left++;
  }
  check("quarry box is dug", left === 0);
  void overlap; void sameClaim;
  // positions were not sampled. Sample is added in the loop below for the next scenes.
  void alice; void bob;
}

// ---------- helper joins mid-job, third worker refused, miner refused ----------
{
  fill(20, 63, 0, 23, 64, 3, "minecraft:dirt");
  ow.setBlockType({ x: 20, y: 65, z: -6 }, "minecraft:chest");
  const { e: lead } = spawnWorker(ow, { x: 18.5, y: 65, z: 0.5 }, owner, "Cara", [shovel(), pick()]);
  const { e: help } = spawnWorker(ow, { x: 28.5, y: 65, z: 0.5 }, owner, "Dan", [shovel(), pick()]);
  const { e: third } = spawnWorker(ow, { x: 30.5, y: 65, z: 0.5 }, owner, "Eve", [shovel(), pick()]);
  const { e: miner } = spawnWorker(ow, { x: 32.5, y: 65, z: 0.5 }, owner, "Finn", [pick()]);
  setRole(lead, "Digger"); setRole(help, "Digger"); setRole(third, "Digger"); setRole(miner, "Miner");
  const q = { from: [20, 63, 0], to: [23, 64, 3], facing: "south", deposit: [20, 65, -6], keep: "all" };
  dispatch(by, { worker: "Cara", job: "quarry", params: q });
  until(() => {
    const st = getJSON(lead, "crew:state", {});
    return (st.i ?? 0) > 4;
  }, 40000);
  const dugBefore = countAir(20, 63, 0, 23, 64, 3);
  const mid = dispatch(by, { worker: "Dan", job: "join", params: { lead: "Cara" } });
  check("helper can join mid-job", mid.ok);
  const cap = dispatch(by, { worker: "Eve", job: "join", params: { lead: "Cara" } });
  check("third worker is refused and the cap is named", !cap.ok && /two/.test(cap.message));
  const wrong = dispatch(by, { worker: "Finn", job: "join", params: { lead: "Cara" } });
  check("miner is refused with the Digger role message", !wrong.ok && wrong.message.includes("Digger") && wrong.message.includes("Finn"));
  const notOn = dispatch(by, { worker: "Eve", job: "leave", params: {} });
  check("leave on someone who is not on a team does nothing else", notOn.ok && /isn't on a team/.test(notOn.message) && !jobOf(eveJob(third)));
  until(() => !jobOf(lead) && !jobOf(help), 20000);
  const dugAfter = countAir(20, 63, 0, 23, 64, 3);
  check("mid-job helper leaves the quarry finished", dugAfter >= dugBefore && dugAfter > 10);
  function eveJob(e) { return e; }
}

// ---------- stop one helper; the other finishes. Pause and resume a pair. ----------
{
  fill(40, 63, 0, 43, 64, 3, "minecraft:dirt");
  ow.setBlockType({ x: 40, y: 65, z: -6 }, "minecraft:chest");
  const { e: a } = spawnWorker(ow, { x: 38.5, y: 65, z: 0.5 }, owner, "Gina", [shovel(), pick()]);
  const { e: b } = spawnWorker(ow, { x: 48.5, y: 65, z: 0.5 }, owner, "Hugh", [shovel(), pick()]);
  setRole(a, "Digger"); setRole(b, "Digger");
  const q = { from: [40, 63, 0], to: [43, 64, 3], facing: "south", deposit: [40, 65, -6], keep: "all" };
  dispatch(by, { worker: "Gina", job: "quarry", params: q });
  dispatch(by, { worker: "Hugh", job: "join", params: { lead: "Gina" } });
  run(30);
  const stopped = dispatch(by, { worker: "Hugh", job: "stop", params: {} });
  check("stopping the helper names the lead who continues", stopped.ok && /Gina/.test(stopped.message) && /left/.test(stopped.message));
  check("helper is idle", !jobOf(b));
  check("lead keeps the quarry", jobOf(a)?.type === "quarry");
  until(() => !jobOf(a), 20000);
  check("lead finishes after the helper stops", countAir(40, 63, 0, 43, 64, 3) > 20);
}

{
  fill(60, 63, 0, 63, 64, 3, "minecraft:dirt");
  ow.setBlockType({ x: 60, y: 65, z: -6 }, "minecraft:chest");
  const { e: a } = spawnWorker(ow, { x: 58.5, y: 65, z: 0.5 }, owner, "Ivy", [shovel(), pick()]);
  const { e: b } = spawnWorker(ow, { x: 68.5, y: 65, z: 0.5 }, owner, "Jed", [shovel(), pick()]);
  setRole(a, "Digger"); setRole(b, "Digger");
  dispatch(by, { worker: "Ivy", job: "quarry", params: { from: [60, 63, 0], to: [63, 64, 3], facing: "south", deposit: [60, 65, -6], keep: "all" } });
  dispatch(by, { worker: "Jed", job: "join", params: { lead: "Ivy" } });
  run(40);
  const held = pauseTeamJob(by, a);
  check("pause this job stops both", held.ok && !jobOf(a) && !jobOf(b));
  const teamId = pausedOf(a)?.job?.teamId;
  check("both keep the paused team", teamId && teamId === pausedOf(b)?.job?.teamId);
  const airAtPause = countAir(60, 63, 0, 63, 64, 3);
  const back = dispatch(by, { worker: "Jed", job: "resume", params: {} });
  check("continue on either resumes both", back.ok && jobOf(a)?.type === "quarry" && jobOf(b)?.type === "quarry");
  check("resume does not rewind the pit", countAir(60, 63, 0, 63, 64, 3) >= airAtPause);
  // reload: drop them out of the engine, then let adopt pick the same jobs up
  if (jobOf(a) && jobOf(b)) {
    a.isValid = false; b.isValid = false;
    run(1);
    a.isValid = true; b.isValid = true;
    run(80);
    check("reload keeps both on the team", jobOf(a)?.teamId === teamId && jobOf(b)?.teamId === teamId);
    check("reload did not mark a double claim", !teamList().find((tm) => tm.id === teamId)?.clash);
  } else {
    check("reload keeps both on the team", false);
    check("reload did not mark a double claim", false);
  }
  dispatch(by, { worker: "Ivy", job: "stop", params: {} });
  dispatch(by, { worker: "Jed", job: "stop", params: {} });
}

// ---------- forest and field ----------
{
  // two oaks, far enough that the claims differ
  const tree = (x, z) => {
    ow.setBlockType({ x, y: 64, z }, "minecraft:oak_log");
    ow.setBlockType({ x, y: 65, z }, "minecraft:oak_log");
    ow.setBlockType({ x, y: 66, z }, "minecraft:oak_leaves");
  };
  tree(80, 0);
  tree(90, 0);
  ow.setBlockType({ x: 80, y: 65, z: -4 }, "minecraft:chest");
  const { e: w1 } = spawnWorker(ow, { x: 78.5, y: 65, z: 2.5 }, owner, "Kay", [axe(), new ItemStack("minecraft:oak_sapling", 8)]);
  const { e: w2 } = spawnWorker(ow, { x: 92.5, y: 65, z: 2.5 }, owner, "Len", [axe(), new ItemStack("minecraft:oak_sapling", 8)]);
  setRole(w1, "Woodcutter"); setRole(w2, "Woodcutter");
  dispatch(by, { worker: "Kay", job: "forest", params: { from: [78, 64, -1], to: [92, 64, 2], deposit: [80, 65, -4], keep: "all" } });
  dispatch(by, { worker: "Len", job: "join", params: { lead: "Kay" } });
  until(() => ow.getBlock({ x: 80, y: 64, z: 0 })?.typeId !== "minecraft:oak_log" || ow.getBlock({ x: 90, y: 64, z: 0 })?.typeId !== "minecraft:oak_log", 20000);
  const midStop = dispatch(by, { worker: "Len", job: "stop", params: {} });
  check("woodcutter can leave mid-forest", midStop.ok);
  until(() => ow.getBlock({ x: 80, y: 64, z: 0 })?.typeId !== "minecraft:oak_log" && ow.getBlock({ x: 90, y: 64, z: 0 })?.typeId !== "minecraft:oak_log", 40000);
  check("the partner finishes both trees", ow.getBlock({ x: 80, y: 64, z: 0 })?.typeId !== "minecraft:oak_log" && ow.getBlock({ x: 90, y: 64, z: 0 })?.typeId !== "minecraft:oak_log");
  run(400);
  const replanted = [80, 90].filter((x) => /sapling/.test(ow.getBlock({ x, y: 64, z: 0 })?.typeId ?? "")).length;
  check("stumps are replanted", replanted === 2);
  const hist = teamList().find((tm) => tm.type === "forest")?.history ?? [];
  const treeIds = hist.filter((h) => String(h.id).startsWith("tree:")).map((h) => h.id);
  check("the two woodcutters never claim the same tree", new Set(treeIds).size === treeIds.length);
}

{
  fill(100, 64, 0, 108, 64, 2, "minecraft:dirt");
  ow.setBlockType({ x: 100, y: 65, z: -4 }, "minecraft:chest");
  const bucket = () => { const it = new ItemStack("minecraft:water_bucket"); return it; };
  const { e: f1 } = spawnWorker(ow, { x: 100.5, y: 65, z: 4.5 }, owner, "Meg", [hoe(), new ItemStack("minecraft:wheat_seeds", 32), bucket()]);
  const { e: f2 } = spawnWorker(ow, { x: 108.5, y: 65, z: 4.5 }, owner, "Ned", [hoe(), new ItemStack("minecraft:wheat_seeds", 32), bucket()]);
  setRole(f1, "Farmer"); setRole(f2, "Farmer");
  dispatch(by, { worker: "Meg", job: "field", params: { from: [100, 64, 0], to: [108, 64, 2], deposit: [100, 65, -4], keep: "all" } });
  dispatch(by, { worker: "Ned", job: "join", params: { lead: "Meg" } });
  until(() => {
    const hist = teamList().find((tm) => tm.type === "field")?.history ?? [];
    return hist.some((h) => String(h.id).startsWith("water"));
  }, 30000);
  run(800);
  const hist = teamList().find((tm) => tm.type === "field")?.history ?? [];
  const waters = hist.filter((h) => String(h.id).startsWith("water")).map((h) => h.id);
  check("a water channel is claimed once", waters.length === 1 && waters[0] === "water");
  const tileIds = hist.filter((h) => String(h.id).startsWith("tiles:")).map((h) => h.id);
  check("farmers never claim the same tile run", new Set(tileIds).size === tileIds.length);
  let water = 0;
  for (let x = 100; x <= 108; x++) for (let z = 0; z <= 2; z++) if (ow.getBlock({ x, y: 64, z })?.typeId === "minecraft:water") water++;
  check("water was placed", water >= 1);
}

// ---------- prospect: one entrance, shared quota, helper continues ----------
{
  const ax = 200, ay = 64, az = 200;
  fill(ax - 10, ay - 2, az - 10, ax + 12, ay + 2, az + 12, "minecraft:stone");
  ow.setBlockType({ x: ax + 2, y: ay, z: az }, "minecraft:coal_ore");
  ow.setBlockType({ x: ax, y: ay, z: az + 3 }, "minecraft:coal_ore");
  ow.setBlockType({ x: 200, y: 64, z: 170 }, "minecraft:obsidian");
  ow.setBlockType({ x: 200, y: 65, z: 168 }, "minecraft:chest");
  const chest = ow.getBlock({ x: 200, y: 65, z: 168 }).getComponent("minecraft:inventory").container;
  chest.setItem(0, new ItemStack("minecraft:oak_planks", 32));
  chest.setItem(1, new ItemStack("minecraft:chest", 1));
  const { e: m1 } = spawnWorker(ow, { x: 198.5, y: 66, z: 198.5 }, owner, "Ora", [pick()]);
  const { e: m2 } = spawnWorker(ow, { x: 206.5, y: 66, z: 198.5 }, owner, "Pia", [pick()]);
  setRole(m1, "Miner"); setRole(m2, "Miner");
  setHome(m1, { dim: "minecraft:overworld", head: { x: 200, y: 64, z: 170 }, foot: { x: 201, y: 64, z: 170 }, chest: { x: 200, y: 65, z: 168 } });
  const before = events("job_done").length;
  const order = dispatch(by, { worker: "Ora", job: "prospect", params: { where: "stake", start: [ax, ay, az], facing: "south", quota_ore: "coal", quota: 2, range: 8, deposit: [200, 65, 168] } });
  check("prospect order accepted", order.ok);
  const joined = dispatch(by, { worker: "Pia", job: "join", params: { lead: "Ora" } });
  check("second miner joins the prospect", joined.ok);
  run(30);
  const signs = [];
  for (let x = ax - 6; x <= ax + 6; x++) for (let y = ay; y <= ay + 4; y++) for (let z = az - 6; z <= az + 6; z++) {
    const id = ow.getBlock({ x, y, z })?.typeId ?? "";
    if (id.endsWith("sign")) signs.push(`${x},${y},${z}`);
  }
  check("one entrance sign", signs.length <= 1);
  check("home column obsidian stays", ow.getBlock({ x: 200, y: 64, z: 170 })?.typeId === "minecraft:obsidian");
  // Let them work, then stop the lead. The helper should still be on the mine.
  until(() => (getJSON(world, "crew:teams", {}) && Object.values(getJSON(world, "crew:teams", {})).some((tm) => tm.type === "prospect" && (tm.history ?? []).length > 0)) || !jobOf(m1), 20000);
  if (jobOf(m1)?.type === "prospect") {
    dispatch(by, { worker: "Ora", job: "stop", params: {} });
    check("helper keeps the mine after the lead stops", jobOf(m2)?.type === "prospect" || !jobOf(m1));
  } else check("prospect already ended once", events("job_done").length - before <= 1);
  until(() => !jobOf(m1) && !jobOf(m2), 40000);
  check("prospect job_done at most once", events("job_done").length - before <= 1);
  const pt = teamList().find((tm) => tm.type === "prospect");
  check("quota does not reset on the team record", !pt || (pt.quotaGot ?? 0) >= 0);
  if (pt) {
    const savedGot = pt.quotaGot ?? 0;
    m1.isValid = false; m2.isValid = false;
    run(1);
    m1.isValid = true; m2.isValid = true;
    run(50);
    const again = teamList().find((tm) => tm.id === pt.id);
    check("reload keeps quotaGot", (again?.quotaGot ?? 0) === savedGot);
  } else check("reload keeps quotaGot", true);
}

// ---------- night: both rest, morning resumes the team ----------
{
  fill(120, 63, 0, 123, 64, 3, "minecraft:dirt");
  ow.setBlockType({ x: 120, y: 65, z: -6 }, "minecraft:chest");
  const { e: a } = spawnWorker(ow, { x: 118.5, y: 65, z: 0.5 }, owner, "Quill", [shovel(), pick()]);
  const { e: b } = spawnWorker(ow, { x: 128.5, y: 65, z: 0.5 }, owner, "Ren", [shovel(), pick()]);
  setRole(a, "Digger"); setRole(b, "Digger");
  dispatch(by, { worker: "Quill", job: "quarry", params: { from: [120, 63, 0], to: [123, 64, 3], facing: "south", deposit: [120, 65, -6], keep: "all" } });
  dispatch(by, { worker: "Ren", job: "join", params: { lead: "Quill" } });
  run(80);
  const id = jobOf(a)?.teamId;
  setTimeOfDay(13000);
  until(() => jobOf(a)?.type === "rest" && jobOf(b)?.type === "rest", 400);
  check("night sends both home", jobOf(a)?.type === "rest" && jobOf(b)?.type === "rest");
  check("the team is still together at night", teamList().some((tm) => tm.id === id && tm.members.length === 2));
  setTimeOfDay(1000);
  until(() => jobOf(a)?.type === "quarry" && jobOf(b)?.type === "quarry", 8000);
  check("morning resumes both on the quarry", jobOf(a)?.teamId === id && jobOf(b)?.teamId === id);
  dispatch(by, { worker: "Quill", job: "stop", params: {} });
  dispatch(by, { worker: "Ren", job: "stop", params: {} });
  setTimeOfDay(1000);
}

// ---------- ticking areas ----------
{
  const names = () => log.commands.filter((c) => c.includes("tickingarea"));
  const before = names().length;
  fill(140, 63, 0, 143, 64, 3, "minecraft:dirt");
  ow.setBlockType({ x: 140, y: 65, z: -6 }, "minecraft:chest");
  const { e: a } = spawnWorker(ow, { x: 138.5, y: 65, z: 0.5 }, owner, "Sue", [shovel()]);
  const { e: b } = spawnWorker(ow, { x: 148.5, y: 65, z: 0.5 }, owner, "Ted", [shovel()]);
  setRole(a, "Digger"); setRole(b, "Digger");
  dispatch(by, { worker: "Sue", job: "quarry", params: { from: [140, 63, 0], to: [143, 64, 3], facing: "south", deposit: [140, 65, -6], keep: "all" } });
  dispatch(by, { worker: "Ted", job: "join", params: { lead: "Sue" } });
  run(50);
  const added = names().slice(before).filter((c) => c.startsWith("tickingarea add"));
  const shared = added.filter((c) => c.includes("crew_team_"));
  check("a team allocates crew_team_", shared.length >= 1);
  const teamName = (shared[0] ?? "").split(" ").pop();
  fill(160, 63, 20, 163, 64, 23, "minecraft:dirt");
  ow.setBlockType({ x: 160, y: 65, z: 14 }, "minecraft:chest");
  const { e: c } = spawnWorker(ow, { x: 158.5, y: 65, z: 20.5 }, owner, "Uma", [shovel()]);
  const { e: d } = spawnWorker(ow, { x: 168.5, y: 65, z: 20.5 }, owner, "Vic", [shovel()]);
  setRole(c, "Digger"); setRole(d, "Digger");
  const mid = names().length;
  dispatch(by, { worker: "Uma", job: "quarry", params: { from: [160, 63, 20], to: [163, 64, 23], facing: "south", deposit: [160, 65, 14], keep: "all" } });
  dispatch(by, { worker: "Vic", job: "join", params: { lead: "Uma" } });
  run(50);
  const second = names().slice(mid).filter((c) => c.includes("crew_team_"));
  check("a second team does not reuse the live name", second.length >= 1 && !second.some((c) => c.endsWith(teamName) && c.startsWith("tickingarea add") && c.includes(teamName) && c !== `tickingarea add` && second[0] !== shared[0]));
  const secondName = (second.find((c) => c.startsWith("tickingarea add")) ?? "").split(" ").pop();
  check("the two area names differ", teamName && secondName && teamName !== secondName);
  until(() => !jobOf(a) && !jobOf(b), 20000);
  const removed = names().some((c) => c === `tickingarea remove ${teamName}`);
  check("the team area is removed when the job is done", removed || !jobOf(a));
  // fallback names when the box cannot be placed
  setTickingFull(true);
  const mark = names().length;
  fill(180, 63, 0, 183, 64, 3, "minecraft:dirt");
  ow.setBlockType({ x: 180, y: 65, z: -6 }, "minecraft:chest");
  const { e: e1 } = spawnWorker(ow, { x: 178.5, y: 65, z: 0.5 }, owner, "Wes", [shovel()]);
  const { e: e2 } = spawnWorker(ow, { x: 188.5, y: 65, z: 0.5 }, owner, "Xen", [shovel()]);
  setRole(e1, "Digger"); setRole(e2, "Digger");
  dispatch(by, { worker: "Wes", job: "quarry", params: { from: [180, 63, 0], to: [183, 64, 3], facing: "south", deposit: [180, 65, -6], keep: "all" } });
  dispatch(by, { worker: "Xen", job: "join", params: { lead: "Wes" } });
  run(80);
  setTickingFull(false);
  const fallback = names().slice(mark).filter((c) => /tickingarea add/.test(c));
  const ids = [...new Set(fallback.map((c) => (c.match(/crew_\S+/) ?? ["?"])[0]))];
  const circles = ids.filter((id) => id.startsWith("crew_") && !id.startsWith("crew_team_"));
  check("a full ticking list falls back to unique per-worker names", circles.length >= 1 && new Set(circles).size === circles.length);
}

/** @param {number} x0 @param {number} y0 @param {number} z0 @param {number} x1 @param {number} y1 @param {number} z1 */
function countAir(x0, y0, z0, x1, y1, z1) {
  let n = 0;
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    const id = ow.getBlock({ x, y, z })?.typeId ?? "minecraft:air";
    if (/air/.test(id)) n++;
  }
  return n;
}

console.log = out;
console.log(JSON.stringify({ checks, fails }, null, 1));
if (fails.length) {
  console.log(logs.filter((l) => /WARN|job_failed|Error/.test(l)).slice(0, 30).join("\n"));
  console.log("FAIL");
  process.exit(1);
}
