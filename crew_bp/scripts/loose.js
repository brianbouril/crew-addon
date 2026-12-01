// v0.9 loose ends (specs/loose-ends.md): go back for blocks a job left, and scout a box
// without digging. runner.js still walks and pauses the job. This file decides the targets.
import { world } from "@minecraft/server";
import { AIR, ORE, SIGNS, blockName, canSee, passable } from "./blocks.js";
import { noteEvent, noteWork, oreSightReach, react, speedFactor, wearStride } from "./character.js";
import { DRAIN_PER_BLOCK, EXHAUSTED, energy, isSupply, setEnergy } from "./life.js";
import { claimWork, markDone, passIndex, passedCount, progressMark, teamByWorker } from "./team.js";
import { KIT_SLOTS, chooseTool, freeHaulSlots, kit, stash, ticksFor, toolPref, wear } from "./tools.js";
import { dist, floorV, fmt, getJSON, setJSON } from "./util.js";
import { emit, holdTool, loadedWorkers, roleOf } from "./workers.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Container} Container */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {{x:number,y:number,z:number}} V3 */
/** @typedef {{t?: string, x:number, y:number, z:number, need?: string, index?: number}} SkipBlock */

/** How far apart the scout's walk columns sit. Eyes cover the gap. */
export const SCOUT_LANE = 4;
const SEEN_KEY = "crew:scoutSeen";
const DIR6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const DIR4 = [{ x: 1, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }];

/** Blocks that mean a structure. Ore entries in SIGNS stay ores. */
const STRUCTURES = new Set([
  "minecraft:mob_spawner",
  "minecraft:trial_spawner",
  "minecraft:vault",
  "minecraft:end_portal_frame",
  "minecraft:reinforced_deepslate",
  "minecraft:sculk_shrieker",
  "minecraft:rail",
  "minecraft:budding_amethyst",
  "minecraft:suspicious_sand",
  "minecraft:suspicious_gravel",
]);

const keyOf = (/** @type {V3} */ p) => `${p.x},${p.y},${p.z}`;
const laneKey = (/** @type {{x:number,z:number}} */ p) => `${p.x},${p.z}`;
const testFast = () => /** @type {any} */ (globalThis).crewTestFast === true;

/** @param {any} job */
export const isLooseJob = (job) => job?.type === "collect_skipped" || job?.type === "scout";

/** Roster / action-bar line. @param {any} job @param {any} st */
export function looseStatus(job, st) {
  if (job?.type === "scout") {
    const n = Math.max(1, job.lanes?.length ?? 1);
    const pct = Math.floor((100 * Math.min(st?.i ?? 0, n)) / n);
    const finds = st?.finds?.length ?? 0;
    return `Scout ${pct}%${finds ? `, ${finds} find${finds === 1 ? "" : "s"}` : ""}`;
  }
  const n = Math.max(1, job?.blocks?.length ?? 1);
  const pct = Math.floor((100 * Math.min(st?.i ?? 0, n)) / n);
  const phase = st?.phase === "to_deposit" ? ", dropping off" : "";
  return `Collecting leftovers ${pct}%${phase}`;
}

/**
 * Blocks this worker has logged, including a dig that is still running or paused.
 * @param {Entity} e
 * @returns {{ role?: string, job?: string, blocks: SkipBlock[] }}
 */
export function collectOrder(e) {
  const saved = getJSON(e, "crew:skipped", undefined);
  /** @type {SkipBlock[]} */
  const blocks = [];
  const push = (/** @type {SkipBlock[] | undefined} */ list) => {
    for (const b of list ?? []) if (b && Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z)) blocks.push(b);
  };
  push(saved?.blocks);
  push(getJSON(e, "crew:paused", undefined)?.st?.skipped);
  const live = getJSON(e, "crew:job", undefined);
  if (live && live.type !== "collect_skipped") push(getJSON(e, "crew:state", undefined)?.skipped);
  /** @type {SkipBlock[]} */
  const dedup = [];
  const seen = new Set();
  for (const b of blocks) {
    const id = keyOf(b);
    if (seen.has(id)) continue;
    seen.add(id);
    dedup.push({ t: b.t, x: b.x, y: b.y, z: b.z, need: b.need });
  }
  return { role: typeof saved?.role === "string" ? saved.role : undefined, job: saved?.job, blocks: dedup };
}

/** Menu label, or undefined when this worker should not offer the trip. @param {Entity} e */
export function skippedSummary(e) {
  const log = collectOrder(e);
  if (!log.blocks.length) return undefined;
  if (log.role && log.role !== roleOf(e)) return undefined;
  return log;
}

/**
 * Splits a log into blocks the kit can break now, blocks that still need a tool, and air.
 * @param {Entity} e @param {SkipBlock[]} blocks
 */
export function splitHarvest(e, blocks) {
  const inv = /** @type {Container | undefined} */ (e.getComponent("minecraft:inventory")?.container);
  const k = inv ? kit(inv) : [];
  const prefer = toolPref(e);
  /** @type {SkipBlock[]} */
  const ready = [];
  /** @type {SkipBlock[]} */
  const later = [];
  /** @type {SkipBlock[]} */
  const gone = [];
  for (const b of blocks) {
    const id = e.dimension.getBlock(b)?.typeId;
    if (!id || AIR.has(id)) {
      gone.push(b);
      continue;
    }
    const choice = chooseTool(k, id, prefer);
    if (choice.use === "tool" || choice.use === "hand") ready.push({ ...b, t: id });
    else later.push({ ...b, t: id, need: choice.need || b.need || "a better tool" });
  }
  return { ready, later, gone };
}

/** @param {Entity} e @param {SkipBlock[]} blocks @param {string | undefined} role @param {string | undefined} jobId */
export function writeSkipped(e, blocks, role, jobId) {
  if (!blocks.length) {
    setJSON(e, "crew:skipped", undefined);
    return;
  }
  /** @type {Record<string, number>} */
  const counts = {};
  for (const b of blocks) if (b.t) counts[b.t] = (counts[b.t] ?? 0) + 1;
  setJSON(e, "crew:skipped", { job: jobId, role, total: blocks.length, counts, blocks });
}

/**
 * Remember one block a job left because the tool could not harvest it.
 * Safe to call more than once for the same spot.
 * @param {Entity} e @param {string} blockId @param {V3} at @param {string} need
 */
export function rememberSkip(e, blockId, at, need) {
  const cur = getJSON(e, "crew:skipped", undefined) ?? { job: getJSON(e, "crew:job", undefined)?.id, role: roleOf(e), total: 0, counts: {}, blocks: [] };
  const blocks = /** @type {SkipBlock[]} */ (cur.blocks ?? []);
  if (blocks.some((b) => b.x === at.x && b.y === at.y && b.z === at.z)) return;
  if (blocks.length < 100) blocks.push({ t: blockId, x: at.x, y: at.y, z: at.z, need });
  cur.blocks = blocks;
  cur.total = (cur.total ?? 0) + 1;
  cur.counts = cur.counts ?? {};
  cur.counts[blockId] = (cur.counts[blockId] ?? 0) + 1;
  if (!cur.role) cur.role = roleOf(e);
  if (!cur.job) cur.job = getJSON(e, "crew:job", undefined)?.id;
  setJSON(e, "crew:skipped", cur);
}

/** Walk columns for a scout box, serpentine, every SCOUT_LANE blocks. @param {{min: V3, max: V3}} box */
export function lanesFor(box) {
  /** @type {{x:number, z:number, index:number}[]} */
  const lanes = [];
  /** @type {number[]} */
  const rows = [];
  for (let z = box.min.z; z <= box.max.z; z += SCOUT_LANE) rows.push(z);
  if (rows[rows.length - 1] !== box.max.z) rows.push(box.max.z);
  let flip = false;
  for (const z of rows) {
    /** @type {number[]} */
    const xs = [];
    for (let x = box.min.x; x <= box.max.x; x += SCOUT_LANE) xs.push(x);
    if (xs[xs.length - 1] !== box.max.x) xs.push(box.max.x);
    if (flip) xs.reverse();
    flip = !flip;
    for (const x of xs) lanes.push({ x, z, index: lanes.length });
  }
  return lanes;
}

/**
 * What a worker would report for one block from a stand, or undefined.
 * Exposed means a face in air. Buried ore, and anything past oreSightReach, is undefined.
 * @param {Dimension} dim @param {V3} stand @param {V3} at @param {Entity} e @param {string} report
 */
export function wouldReport(dim, stand, at, e, report) {
  const id = dim.getBlock(at)?.typeId ?? "";
  const kind = classify(id, report);
  if (!kind) return undefined;
  if (!exposed(dim, at)) return undefined;
  if (dist(stand, at) > oreSightReach(e)) return undefined;
  if (!canSee(dim, stand, at)) return undefined;
  return kind;
}

/** @param {string} id @param {string} report */
function classify(id, report) {
  const structure = STRUCTURES.has(id);
  const ore = ORE.test(id);
  if (structure && (report === "structures" || report === "both")) return /** @type {Record<string, string>} */ (SIGNS)[id] ?? "a structure";
  if (ore && (report === "ores" || report === "both")) return /** @type {Record<string, string>} */ (SIGNS)[id] ?? blockName(id);
  return undefined;
}

/** @param {Dimension} dim @param {V3} p */
function exposed(dim, p) {
  for (const [dx, dy, dz] of DIR6) {
    const n = { x: p.x + dx, y: p.y + dy, z: p.z + dz };
    const b = dim.getBlock(n);
    if (b && passable(dim, n)) return true;
  }
  return false;
}

/**
 * One tick of a collect or a scout.
 * @param {any} rt
 * @param {{ walkTo: Function, startRest: Function, stopJob: Function }} ctx
 */
export function stepLoose(rt, ctx) {
  if (rt.job.type === "scout") stepScout(rt, ctx);
  else stepCollect(rt, ctx);
}

/** @param {any} rt @param {{ walkTo: Function, startRest: Function, stopJob: Function }} ctx */
function stepCollect(rt, ctx) {
  const { e, job, st } = rt;
  const inv = /** @type {Container | undefined} */ (e.getComponent("minecraft:inventory")?.container);
  if (!inv) return;
  if (st.cool > 0) {
    st.cool--;
    try { e.setProperty("crew:anim", 2); } catch { /* cosmetic */ }
    if (st.cool > 0) return;
    if (st.aim) breakAt(rt, inv, st.aim);
    st.aim = undefined;
    return;
  }
  if (energy(e) < EXHAUSTED) {
    ctx.startRest(e, "tired");
    return;
  }
  if (st.phase === "to_deposit") {
    if (!job.deposit) {
      st.phase = "work";
      return;
    }
    try { e.setProperty("crew:anim", rt.walk?.path ? 1 : 0); } catch { /* cosmetic */ }
    if (ctx.walkTo(rt, job.deposit, 2.6, true) !== "arrived") return;
    unload(e, job, inv);
    if (st.final) finishCollect(rt, ctx);
    else st.phase = "work";
    return;
  }
  if (freeHaulSlots(inv) <= 1 && job.deposit) {
    st.phase = "to_deposit";
    return;
  }
  const target = nextBlock(rt);
  if (!target) {
    const carried = carriedCount(inv);
    if (carried && job.deposit) {
      st.final = true;
      st.phase = "to_deposit";
      return;
    }
    finishCollect(rt, ctx);
    return;
  }
  const stand = workStand(e.dimension, target, floorV(e.location));
  if (!stand) {
    miss(rt, target, `no place to stand beside ${blockName(target.t || "that block")} at ${fmt(target)}`);
    return;
  }
  try { e.setProperty("crew:anim", rt.walk?.path ? 1 : 0); } catch { /* cosmetic */ }
  const arrived = ctx.walkTo(rt, stand, 1.2, false, false, true);
  if (arrived === "failed") {
    miss(rt, target, `no path to ${blockName(target.t || "that block")} at ${fmt(target)}`);
    return;
  }
  if (arrived !== "arrived") return;
  const id = e.dimension.getBlock(target)?.typeId ?? "";
  if (!id || AIR.has(id)) {
    forget(rt, target);
    return;
  }
  const choice = chooseTool(kit(inv), id, toolPref(e));
  if (choice.use !== "tool" && choice.use !== "hand") {
    miss(rt, target, `${blockName(id)} at ${fmt(target)} still needs ${choice.need || "a better tool"}`);
    return;
  }
  const tool = choice.use === "tool" ? choice.tool : undefined;
  const ticks = Math.max(1, Math.round(ticksFor(tool, inv, testFast(), id) / speedFactor(e)));
  st.aim = { x: target.x, y: target.y, z: target.z, t: id };
  st.cool = ticks;
  try {
    e.setProperty("crew:anim", 2);
    holdTool(e, tool?.info.id);
    e.teleport(e.location, { facingLocation: { x: target.x + 0.5, y: target.y + 0.5, z: target.z + 0.5 } });
    e.dimension.playSound(digSound(id), target, { volume: 0.6 });
  } catch { /* cosmetic */ }
}

/** @param {any} rt @param {Container} inv @param {SkipBlock} at */
function breakAt(rt, inv, at) {
  const dim = rt.e.dimension;
  const block = dim.getBlock(at);
  if (!block || AIR.has(block.typeId)) {
    forget(rt, at);
    return;
  }
  const id = block.typeId;
  const choice = chooseTool(kit(inv), id, toolPref(rt.e));
  if (choice.use !== "tool" && choice.use !== "hand") {
    miss(rt, at, `${blockName(id)} at ${fmt(at)} still needs ${choice.need || "a better tool"}`);
    return;
  }
  const tool = choice.use === "tool" ? choice.tool : undefined;
  setEnergy(rt.e, energy(rt.e) - DRAIN_PER_BLOCK);
  const item = tool ? inv.getItem(tool.slot) : undefined;
  const drops = world.getLootTableManager().generateLootFromBlock(block, item) ?? [];
  dim.setBlockType(at, "minecraft:air");
  noteWork(rt.e, "blocks", 1);
  if (ORE.test(id)) {
    noteWork(rt.e, "finds", 1);
    if (/diamond|emerald/.test(id)) {
      noteEvent(rt.e, id.includes("diamond") ? "a diamond" : "an emerald");
      react(rt.e, "find");
    }
  }
  for (const drop of drops) {
    const left = stash(inv, drop);
    if (left) dim.spawnItem(left, rt.e.location);
  }
  if (tool) {
    const w = wear(inv, tool, (rt.st.uses ??= {}), wearStride(rt.e));
    if (w === "broke") emit(rt.e, "tool_broke", { tool: tool.info.label }, `my ${tool.info.label} broke.`);
  }
  try { holdTool(rt.e, undefined); } catch { /* cosmetic */ }
  forget(rt, at);
  noteProgress(rt, "collect");
}

/** @param {any} rt @param {{ stopJob: Function }} ctx */
function finishCollect(rt, ctx) {
  const missed = rt.st.missed?.length ?? 0;
  const why = missed ? ` ${missed} still need a tool or a place to stand; they stay on the list.` : "";
  emit(rt.e, "job_done", { mode: "collect_skipped", missed }, `finished the leftovers.${why}`);
  rt.st.finished = true;
  ctx.stopJob(rt.e, undefined, true);
}

/** @param {any} rt @param {{ walkTo: Function, stopJob: Function }} ctx */
function stepScout(rt, ctx) {
  const { e, job, st } = rt;
  const lane = nextLane(rt);
  if (!lane) {
    finishScout(rt, ctx);
    return;
  }
  const stand = standInColumn(e.dimension, lane.x, lane.z, job.box.min.y, job.box.max.y);
  if (!stand) {
    passLane(rt, lane);
    return;
  }
  try { e.setProperty("crew:anim", rt.walk?.path ? 1 : 0); } catch { /* cosmetic */ }
  const arrived = ctx.walkTo(rt, stand, 1.2, false, false, true);
  if (arrived === "failed") {
    passLane(rt, lane);
    return;
  }
  if (arrived !== "arrived") return;
  scan(rt, stand);
  passLane(rt, lane);
}

/** @param {any} rt @param {V3} stand */
function scan(rt, stand) {
  const dim = rt.e.dimension;
  const box = rt.job.box;
  const reach = oreSightReach(rt.e);
  const report = rt.job.report ?? "both";
  const x0 = Math.max(box.min.x, stand.x - reach);
  const x1 = Math.min(box.max.x, stand.x + reach);
  const y0 = Math.max(box.min.y, stand.y - reach);
  const y1 = Math.min(box.max.y, stand.y + reach);
  const z0 = Math.max(box.min.z, stand.z - reach);
  const z1 = Math.min(box.max.z, stand.z + reach);
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        const at = { x, y, z };
        const kind = wouldReport(dim, stand, at, rt.e, report);
        if (!kind) continue;
        const id = `${kind}@${x},${y},${z}`;
        if (!claimReport(rt.job.teamId || rt.job.id, id)) continue;
        const finds = /** @type {{kind:string,x:number,y:number,z:number}[]} */ (rt.st.finds ??= []);
        if (finds.length < 50) finds.push({ kind, x, y, z });
        noteWork(rt.e, "finds", 1);
        emit(rt.e, "found", { kind, at: fmt(at) }, `found §e${kind}§r at ${fmt(at)}.`);
      }
    }
  }
}

/** @param {any} rt @param {{ stopJob: Function }} ctx */
function finishScout(rt, ctx) {
  const n = rt.st.finds?.length ?? 0;
  emit(rt.e, "job_done", { mode: "scout", finds: n, report: rt.job.report }, `finished scouting. ${n} find${n === 1 ? "" : "s"} reported.`);
  if (!othersOn(rt)) clearReports(rt.job.teamId || rt.job.id);
  rt.st.finished = true;
  ctx.stopJob(rt.e, undefined, true);
}

/** @param {any} rt */
function nextBlock(rt) {
  const blocks = /** @type {SkipBlock[]} */ (rt.job.blocks ?? []);
  const missed = new Set(rt.st.missed ?? []);
  const solid = (/** @type {SkipBlock} */ b) => {
    const id = rt.e.dimension.getBlock(b)?.typeId;
    return !!id && !AIR.has(id);
  };
  if (rt.job.teamId) {
    const items = blocks.filter((b) => !missed.has(keyOf(b)) && solid(b)).map((b) => ({
      id: keyOf(b), center: { x: b.x, y: b.y, z: b.z }, kind: "block", open: true, block: b,
    }));
    const claim = claimWork(rt.job.teamId, rt.e.id, floorV(rt.e.location), items);
    return claim?.item?.block;
  }
  let i = rt.st.i ?? 0;
  while (i < blocks.length) {
    const b = blocks[i];
    if (missed.has(keyOf(b)) || !solid(b)) {
      i++;
      continue;
    }
    rt.st.i = i;
    return b;
  }
  rt.st.i = i;
  return undefined;
}

/** @param {any} rt */
function nextLane(rt) {
  const lanes = /** @type {{x:number,z:number,index:number}[]} */ (rt.job.lanes ?? []);
  if (rt.job.teamId) {
    const items = lanes.map((lane) => ({
      id: laneKey(lane), center: { x: lane.x, y: rt.job.box.min.y, z: lane.z }, kind: "lane", open: true, lane,
    }));
    const claim = claimWork(rt.job.teamId, rt.e.id, floorV(rt.e.location), items);
    return claim?.item?.lane;
  }
  return lanes[rt.st.i ?? 0];
}

/** @param {any} rt @param {SkipBlock} b @param {string} why */
function miss(rt, b, why) {
  rt.st.missed ??= [];
  const id = keyOf(b);
  if (!rt.st.missed.includes(id)) {
    rt.st.missed.push(id);
    if (!rt.st.saidMiss) {
      rt.st.saidMiss = true;
      emit(rt.e, "skipped", { at: fmt(b) }, `left ${why}.`);
    }
  }
  if (rt.job.teamId) {
    markDone(rt.job.teamId, id);
    if (Number.isFinite(b.index)) passIndex(rt.job.teamId, b.index);
  }
  rt.st.i = (rt.st.i ?? 0) + 1;
  rt.walk = undefined;
}

/** The block is gone (broken, or already air). Drop it from the log. @param {any} rt @param {V3} at */
function forget(rt, at) {
  const id = keyOf(at);
  const ids = new Set([rt.e.id]);
  const team = teamByWorker(rt.e.id);
  for (const m of team?.members ?? []) ids.add(m.id);
  for (const w of loadedWorkers()) if (ids.has(w.id)) dropFromLog(w, at);
  if (rt.job.teamId) {
    markDone(rt.job.teamId, id);
    const block = /** @type {SkipBlock[]} */ (rt.job.blocks ?? []).find((b) => keyOf(b) === id);
    if (block && Number.isFinite(block.index)) passIndex(rt.job.teamId, block.index);
  }
  rt.st.i = (rt.st.i ?? 0) + 1;
  rt.walk = undefined;
}

/** @param {Entity} e @param {V3} at */
function dropFromLog(e, at) {
  const saved = getJSON(e, "crew:skipped", undefined);
  if (!saved?.blocks) return;
  const blocks = /** @type {SkipBlock[]} */ (saved.blocks).filter((b) => b.x !== at.x || b.y !== at.y || b.z !== at.z);
  writeSkipped(e, blocks, saved.role, saved.job);
}

/** @param {any} rt @param {{x:number,z:number,index:number}} lane */
function passLane(rt, lane) {
  if (rt.job.teamId) {
    markDone(rt.job.teamId, laneKey(lane));
    passIndex(rt.job.teamId, lane.index);
  }
  rt.st.i = (rt.st.i ?? 0) + 1;
  rt.walk = undefined;
  noteProgress(rt, "scout");
}

/** @param {any} rt @param {"collect" | "scout"} kind */
function noteProgress(rt, kind) {
  const total = kind === "scout" ? (rt.job.lanes?.length ?? 1) : (rt.job.blocks?.length ?? 1);
  const done = rt.job.teamId ? passedCount(rt.job.teamId) : (rt.st.i ?? 0);
  const pct = Math.floor((100 * Math.min(total, done)) / Math.max(1, total));
  if (rt.job.teamId) {
    const mark = progressMark(rt.job.teamId, pct);
    if (mark !== undefined) emit(rt.e, "progress", { mode: rt.job.type, percent: mark }, `${mark}% done.`);
    return;
  }
  if (pct >= (rt.st.pct ?? 0) + 10) {
    rt.st.pct = pct - (pct % 10);
    emit(rt.e, "progress", { mode: rt.job.type, percent: rt.st.pct }, `${rt.st.pct}% done.`);
  }
}

/**
 * A floor with two blocks of air, beside the block, close enough to see it.
 * @param {Dimension} dim @param {V3} block @param {V3} from
 */
function workStand(dim, block, from) {
  /** @type {V3 | undefined} */
  let best;
  let bestD = Infinity;
  for (const d of DIR4) {
    for (let dy = 1; dy >= -2; dy--) {
      const p = { x: block.x + d.x, y: block.y + dy, z: block.z + d.z };
      if (!passable(dim, p) || !passable(dim, { x: p.x, y: p.y + 1, z: p.z })) continue;
      if (passable(dim, { x: p.x, y: p.y - 1, z: p.z })) continue;
      if (!canSee(dim, p, block)) continue;
      const distHere = dist(p, from);
      if (distHere < bestD) {
        bestD = distHere;
        best = p;
      }
    }
  }
  return best;
}

/**
 * Highest standable cell in this column inside the scout's vertical range.
 * @param {Dimension} dim @param {number} x @param {number} z @param {number} y0 @param {number} y1
 */
function standInColumn(dim, x, z, y0, y1) {
  for (let y = y1; y >= y0; y--) {
    const p = { x, y, z };
    if (!passable(dim, p) || !passable(dim, { x, y: y + 1, z })) continue;
    if (passable(dim, { x, y: y - 1, z })) continue;
    return p;
  }
  return undefined;
}

/** @param {any} rt */
function othersOn(rt) {
  if (!rt.job.teamId) return false;
  const team = teamByWorker(rt.e.id);
  if (!team) return false;
  return team.members.some((/** @type {{id:string}} */ m) => m.id !== rt.e.id && loadedWorkers().some((w) => w.id === m.id && getJSON(w, "crew:job", undefined)?.teamId === rt.job.teamId));
}

/** @param {string} scope @param {string} id */
function claimReport(scope, id) {
  const all = getJSON(world, SEEN_KEY, {});
  const list = Array.isArray(all[scope]) ? all[scope] : [];
  if (list.includes(id)) return false;
  list.push(id);
  all[scope] = list.slice(-200);
  setJSON(world, SEEN_KEY, all);
  return true;
}

/** @param {string} scope */
function clearReports(scope) {
  const all = getJSON(world, SEEN_KEY, {});
  if (!all[scope]) return;
  delete all[scope];
  setJSON(world, SEEN_KEY, Object.keys(all).length ? all : undefined);
}

/** @param {Entity} e @param {any} job @param {Container} inv */
function unload(e, job, inv) {
  let dim;
  try { dim = world.getDimension(job.deposit.dim); } catch { return; }
  const chest = dim.getBlock(job.deposit)?.getComponent("minecraft:inventory")?.container;
  if (!chest) {
    emit(e, "deposit_missing", { deposit: job.deposit.label }, `can't find a chest at ${job.deposit.label}, so I kept the leftovers.`);
    return;
  }
  let moved = 0;
  for (let i = 0; i < inv.size; i++) {
    const item = inv.getItem(i);
    if (!item || i < KIT_SLOTS || isSupply(item.typeId)) continue;
    const left = chest.addItem(item);
    inv.setItem(i, left);
    moved += item.amount - (left?.amount ?? 0);
    if (left) {
      emit(e, "deposit_full", { deposit: job.deposit.label }, `${job.deposit.label} is full, so I kept the rest.`);
      return;
    }
  }
  if (moved > 0) emit(e, "deposited", { items: moved, deposit: job.deposit.label }, `dropped off ${moved} items at ${job.deposit.label}.`);
}

/** @param {Container} inv */
function carriedCount(inv) {
  let n = 0;
  for (let i = KIT_SLOTS; i < inv.size; i++) if (inv.getItem(i) && !isSupply(inv.getItem(i)?.typeId ?? "")) n++;
  return n;
}

/** @param {string} id */
function digSound(id) {
  if (/sand/.test(id)) return "dig.sand";
  if (/gravel/.test(id)) return "dig.gravel";
  if (/dirt|grass|mud|clay|podzol|mycelium|farmland|snow/.test(id)) return "dig.grass";
  if (/_log$|_wood$|_planks$|_stem$/.test(id)) return "dig.wood";
  return "dig.stone";
}
