// Digger earthworks: flatten, fill, clear a build site, trench, dry moat, terrace, paths.
// Geometry and the work loop live here. runner.js only starts, pauses and dispatches.
// A step is computed from the job and a small cursor, so a reload continues without a saved cell list.
import { BlockPermutation, ItemStack, world } from "@minecraft/server";
import {
  AIR, CLEAR_ABOVE_MAX, FILL, GRAVITY, ORE, TORCH, VALUABLE, blockName, isClearExtra, isColumnBuild,
  isDirtFamily, isDirtPath, isFillSource, isLiquidId, isTerrain, isWildPlant, keepIntact, passable, placeFillAs,
} from "./blocks.js";
import { DIRS, rightOf, torchAt } from "./plans.js";
import { KIT_SLOTS, chooseTool, kit, stash, ticksFor, toolPref, wear } from "./tools.js";
import { DRAIN_PER_BLOCK, setEnergy, energy } from "./life.js";
import { emit, holdTool } from "./workers.js";
import { noteWork } from "./character.js";
import { claimWork, currentClaim, eventFields, isClosed, markDone, otherHolds, rememberSpoil, takeSpoil, tryClose } from "./team.js";
import { floorV, fmt } from "./util.js";
import { rememberSkip } from "./loose.js";

/** @typedef {{x:number,y:number,z:number}} V3 */

export const EARTH_JOBS = ["flatten", "fill", "clear_site", "trench", "moat", "terrace", "path"];
export const EARTH_SIDE = 64;
export const FILL_BELOW = 16;
export const TRENCH_WIDTH_MAX = 8;
export const TRENCH_DEPTH_MAX = 16;
export const PATH_WIDTH_MAX = 5;
export const PATH_POINTS_MAX = 8;
export const PATH_LEN_MAX = 64;
export const STEP_MAX = 4;
export const TERRACE_RUN_MAX = 8;
export const TARGET_SHIFT = 16;
const SPARE_CAP = 4096;
const REACH = 6;

/** @param {string} name */
export const isEarth = (name) => EARTH_JOBS.includes(name);
/** @param {any} job */
export const isEarthJob = (job) => isEarth(job?.type);

const testFast = () => /** @type {any} */ (globalThis).crewTestFast === true;

/** @param {V3} a @param {V3} b */
export function bresenham(a, b) {
  /** @type {V3[]} */
  const cells = [];
  let x0 = Math.floor(a.x), z0 = Math.floor(a.z);
  const x1 = Math.floor(b.x), z1 = Math.floor(b.z);
  const dx = Math.abs(x1 - x0), dz = Math.abs(z1 - z0);
  const sx = x0 < x1 ? 1 : -1, sz = z0 < z1 ? 1 : -1;
  let err = dx - dz;
  const y = Math.floor(a.y);
  for (;;) {
    cells.push({ x: x0, y, z: z0 });
    if (x0 === x1 && z0 === z1) break;
    const e2 = 2 * err;
    if (e2 > -dz) { err -= dz; x0 += sx; }
    if (e2 < dx) { err += dx; z0 += sz; }
  }
  return cells;
}

/** Centerline cells of a path, joints counted once. @param {V3[]} points */
export function routeCells(points) {
  /** @type {V3[]} */
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const seg = bresenham(points[i], points[i + 1]);
    if (i > 0) seg.shift();
    out.push(...seg);
  }
  return out;
}

/** Width offsets across the ribbon. Even widths put the extra cell to the right. @param {number} w */
export function widthOffsets(w) {
  return { start: -Math.floor((w - 1) / 2), end: Math.floor(w / 2) };
}

/**
 * Footprint cells: length forward, width to the right.
 * @param {V3} anchor @param {string} facing @param {number} length @param {number} width
 */
export function footprintCells(anchor, facing, length, width) {
  const d = DIRS[facing] ?? DIRS.east, r = rightOf(d);
  /** @type {{x:number,z:number,lx:number,lz:number}[]} */
  const cells = [];
  for (let lx = 0; lx < length; lx++) {
    for (let lz = 0; lz < width; lz++) {
      cells.push({ x: anchor.x + d.x * lx + r.x * lz, z: anchor.z + d.z * lx + r.z * lz, lx, lz });
    }
  }
  return cells;
}

/**
 * Pad height for a terrace cell, including the 1-wide ramp at the right-hand end.
 * @param {any} geom @param {number} lx @param {number} lz
 */
export function terraceHeight(geom, lx, lz) {
  const run = geom.terraceDepth ?? 4;
  const step = geom.step ?? 2;
  const pads = Math.max(1, Math.ceil(geom.length / run));
  const idx = Math.min(Math.floor(lx / run), pads - 1);
  let y = geom.targetY - idx * step;
  if (step > 1 && lz === geom.width - 1 && idx > 0) {
    const into = lx - idx * run;
    if (into >= 0 && into < step - 1) y = geom.targetY - (idx - 1) * step - (into + 1);
    else if (into === step - 1 && step > 1) {
      /* the last ramp step lands on the pad */
    }
  }
  return y;
}

/** How many terrace pads a length and run make. The last one keeps the leftover. @param {number} length @param {number} run */
export const terracePads = (length, run) => Math.max(1, Math.ceil(length / Math.max(1, run)));

/**
 * Axis-aligned box from two corners, anchor at the facing's back-left.
 * @param {V3} from @param {V3} to @param {string} facing
 */
export function boxFromCorners(from, to, facing) {
  const min = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), z: Math.min(from.z, to.z) };
  const max = { x: Math.max(from.x, to.x), y: Math.max(from.y, to.y), z: Math.max(from.z, to.z) };
  const d = DIRS[facing] ?? DIRS.east, r = rightOf(d);
  const anchor = { x: d.x + r.x > 0 ? min.x : max.x, y: max.y, z: d.z + r.z > 0 ? min.z : max.z };
  const ext = { x: max.x - min.x + 1, z: max.z - min.z + 1 };
  const length = d.x !== 0 ? ext.x : ext.z;
  const width = d.x !== 0 ? ext.z : ext.x;
  return { anchor, length, width, top: max.y, min, max };
}

/**
 * Fills geom fields or returns an error. Called from catalog validate.
 * @param {string} jobName @param {Record<string, any>} out @param {Record<string, any>} [raw]
 * @returns {{ok: true} | {ok: false, error: string}}
 */
export function prepareEarth(jobName, out, raw) {
  if (jobName === "path") return preparePath(out, raw ?? {});
  const facing = out.facing || "east";
  const box = boxFromCorners(out.from, out.to, facing);
  if (box.length > EARTH_SIDE || box.width > EARTH_SIDE) {
    return { ok: false, error: `That area is ${box.length} by ${box.width}. Earthworks can be at most ${EARTH_SIDE} by ${EARTH_SIDE}.` };
  }
  if (box.length < 1 || box.width < 1) return { ok: false, error: "That area is empty." };
  const targetY = out.target_y ?? box.top;
  /** @type {any} */
  const geom = {
    anchor: { ...box.anchor, y: box.top }, facing, length: box.length, width: box.width, top: box.top,
    targetY, min: box.min, max: box.max, depth: out.depth ?? 3, channel: out.channel ?? 3,
    step: out.step ?? 2, terraceDepth: out.terrace_depth ?? 4,
  };
  if (jobName === "trench") {
    if (box.width > TRENCH_WIDTH_MAX) return { ok: false, error: `A trench can be at most ${TRENCH_WIDTH_MAX} wide (that one is ${box.width}).` };
    if (box.length > EARTH_SIDE) return { ok: false, error: `A trench can be at most ${EARTH_SIDE} long.` };
    if (geom.depth < 1 || geom.depth > TRENCH_DEPTH_MAX) return { ok: false, error: `Trench depth must be from 1 to ${TRENCH_DEPTH_MAX}.` };
  }
  if (jobName === "moat") {
    if (geom.channel < 1 || geom.channel > TRENCH_WIDTH_MAX) return { ok: false, error: `Moat channel width must be from 1 to ${TRENCH_WIDTH_MAX}.` };
    if (geom.depth < 1 || geom.depth > TRENCH_DEPTH_MAX) return { ok: false, error: `Moat depth must be from 1 to ${TRENCH_DEPTH_MAX}.` };
    const il = box.length - 2 * geom.channel, iw = box.width - 2 * geom.channel;
    if (il < 2 || iw < 2) return { ok: false, error: `That moat's island would be ${Math.max(0, il)} by ${Math.max(0, iw)}. It needs at least 2 by 2: make the footprint bigger or the channel narrower.` };
  }
  if (jobName === "terrace") {
    if (geom.step < 1 || geom.step > STEP_MAX) return { ok: false, error: `Terrace step height must be from 1 to ${STEP_MAX}.` };
    if (geom.terraceDepth < 2 || geom.terraceDepth > TERRACE_RUN_MAX) return { ok: false, error: `Terrace depth must be from 2 to ${TERRACE_RUN_MAX}.` };
  }
  geom.total = Math.max(1, workColumns(jobName, geom).length * 4 + 8);
  out.geom = geom;
  out.facing = facing;
  return { ok: true };
}

/** @param {Record<string, any>} out @param {Record<string, any>} raw */
function preparePath(out, raw) {
  /** @type {V3[] | undefined} */
  let points;
  if (Array.isArray(raw.points)) {
    points = raw.points.map((/** @type {any} */ p) => p && Number.isFinite(Number(p.x)) ? { x: Math.floor(Number(p.x)), y: Math.floor(Number(p.y)), z: Math.floor(Number(p.z)) } : undefined).filter((/** @type {any} */ p) => !!p);
  } else if (out.from && out.to) points = [out.from, out.to];
  if (!points || points.length < 2) return { ok: false, error: "A path needs two points. Stake a start and an end, or give from and to." };
  if (points.length > PATH_POINTS_MAX) return { ok: false, error: `A path can have at most ${PATH_POINTS_MAX} points.` };
  const line = routeCells(points);
  if (line.length > PATH_LEN_MAX) return { ok: false, error: `That path is ${line.length} blocks long. A path can be at most ${PATH_LEN_MAX}.` };
  const width = out.width ?? 3;
  if (width < 1 || width > PATH_WIDTH_MAX) return { ok: false, error: `Path width must be from 1 to ${PATH_WIDTH_MAX}.` };
  out.points = points;
  out.width = width;
  out.geom = { points, width, targetY: points[0].y, anchor: points[0], facing: "east", length: line.length, total: Math.max(1, line.length * width + 4), top: points[0].y };
  return { ok: true };
}

/** @param {string} type @param {any} geom */
export function workColumns(type, geom) {
  if (type === "path") return [];
  const cells = footprintCells(geom.anchor, geom.facing, geom.length, geom.width);
  const channel = geom.channel ?? 3;
  const use = type === "moat"
    ? cells.filter((c) => c.lx < channel || c.lz < channel || c.lx >= geom.length - channel || c.lz >= geom.width - channel)
    : cells;
  return use.map((c) => {
    const ramp = rampTread(type, geom, c);
    const target = type === "terrace" ? terraceHeight(geom, c.lx, c.lz) : geom.targetY;
    const digAbove = type === "fill" ? (geom.targetY + CLEAR_ABOVE_MAX + 1)
      : (type === "trench" || type === "moat") ? (ramp ? ramp.y : geom.top - (geom.depth ?? 3))
        : target;
    return { ...c, target, digAbove, ramp: !!ramp };
  });
}

/** Ramp tread to keep, or undefined. @param {string} type @param {any} geom @param {{lx:number,lz:number,x:number,z:number}} c */
function rampTread(type, geom, c) {
  const depth = geom.depth ?? 3;
  const step = geom.step ?? 2;
  if ((type === "trench" || type === "moat") && c.lz === 0 && c.lx < depth - 1 && depth > 1) {
    return { x: c.x, y: geom.top - 1 - c.lx, z: c.z };
  }
  if (type === "terrace" && step > 1 && c.lz === geom.width - 1) {
    const y = terraceHeight(geom, c.lx, c.lz);
    const run = geom.terraceDepth ?? 4;
    const idx = Math.min(Math.floor(c.lx / run), terracePads(geom.length, run) - 1);
    if (idx > 0 && c.lx - idx * run < step - 1) return { x: c.x, y, z: c.z };
  }
  return undefined;
}

/** Outline segments for the stake. @param {any} plan @returns {[V3, V3][]} */
export function earthOutline(plan) {
  /** @type {[V3, V3][]} */
  const segs = [];
  const yOf = plan.targetY ?? plan.anchor?.y ?? 0;
  if (plan.mode === "path") {
    const pts = plan.points ?? [plan.anchor];
    if (pts.length >= 2) {
      const line = routeCells(pts);
      const off = widthOffsets(plan.width ?? 3);
      const y = (pts[0].y ?? yOf) + 1.05;
      for (let i = 0; i < line.length - 1; i++) {
        segs.push([{ x: line[i].x + 0.5, y, z: line[i].z + 0.5 }, { x: line[i + 1].x + 0.5, y, z: line[i + 1].z + 0.5 }]);
      }
      const a = line[0], b = line[line.length - 1];
      const dir = { x: Math.sign(b.x - a.x), z: Math.sign(b.z - a.z) };
      const right = { x: -(dir.z || 0) || 0, z: dir.x || 1 };
      if (dir.x === 0 && dir.z === 0) right.z = 1;
      segs.push(
        [{ x: a.x + right.x * off.start, y, z: a.z + right.z * off.start }, { x: a.x + right.x * (off.end + 1), y, z: a.z + right.z * (off.end + 1) }],
        [{ x: b.x + right.x * off.start, y, z: b.z + right.z * off.start }, { x: b.x + right.x * (off.end + 1), y, z: b.z + right.z * (off.end + 1) }],
      );
    }
    return segs;
  }
  const g = {
    anchor: plan.anchor, facing: plan.facing, length: plan.length, width: plan.width, targetY: plan.targetY ?? plan.anchor.y,
    top: plan.anchor.y, depth: plan.depth ?? 3, channel: plan.channel ?? plan.width, step: plan.step ?? 2, terraceDepth: plan.terraceDepth ?? 4,
  };
  const cells = workColumns(plan.mode === "moat" ? "moat" : "flatten", { ...g, channel: plan.mode === "moat" ? (plan.channel ?? 3) : 0 });
  const xs = cells.map((c) => c.x), zs = cells.map((c) => c.z);
  if (!xs.length) return segs;
  const x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, z0 = Math.min(...zs), z1 = Math.max(...zs) + 1;
  const y = (plan.mode === "trench" || plan.mode === "moat" ? plan.anchor.y : (plan.targetY ?? plan.anchor.y)) + 1.05;
  const y2 = y - ((plan.mode === "trench" || plan.mode === "moat") ? (plan.depth ?? 3) : plan.mode === "terrace" ? (plan.step ?? 2) : 0);
  for (const yy of (y2 < y - 0.5 ? [y, y2] : [y])) {
    segs.push([{ x: x0, y: yy, z: z0 }, { x: x1, y: yy, z: z0 }], [{ x: x1, y: yy, z: z0 }, { x: x1, y: yy, z: z1 }],
      [{ x: x1, y: yy, z: z1 }, { x: x0, y: yy, z: z1 }], [{ x: x0, y: yy, z: z1 }, { x: x0, y: yy, z: z0 }]);
  }
  return segs;
}

/** Player-facing name. @param {string} type */
export const earthLabel = (type) => ({
  flatten: "flatten", fill: "fill", clear_site: "build site", trench: "trench", moat: "moat", terrace: "terrace", path: "path",
}[type] ?? type);

/** @param {any} job @param {any} st */
export function earthStatus(job, st) {
  const name = { flatten: "Flatten", fill: "Fill", clear_site: "Build site", trench: "Trench", moat: "Moat", terrace: "Terrace", path: "Path" }[/** @type {string} */ (job.type)] ?? "Earthworks";
  const total = job.geom?.total ?? 1;
  const pct = Math.floor((100 * Math.min(st?.i ?? 0, total)) / total);
  const doing = st?.phase === "need_fill" ? "waiting for dirt or stone" : st?.phase === "need_path" ? "waiting for path materials" : st?.phase === "dump" || st?.phase === "to_deposit" ? "dropping off" : "shaping the ground";
  let line = `${name} ${pct}%, ${doing}.`;
  if (st?.skipCols) line += ` Left ${st.skipCols} column${st.skipCols === 1 ? "" : "s"} with a build on them.`;
  if (st?.deepHoles) line += ` Left ${st.deepHoles} hole${st.deepHoles === 1 ? "" : "s"} deeper than ${FILL_BELOW}.`;
  return line;
}

/** True while an earthworks job is waiting on the player for fill or a path material. @param {import("@minecraft/server").Entity} e */
export function earthWaiting(e) {
  const w = e.getDynamicProperty("crew:earthWait");
  return w === "fill" || w === "path" || w === "shovel";
}

// ---------- the work loop ----------

/**
 * One tick of an earthworks job. `walkTo` is the runner's walker (decision 14).
 * @param {any} rt
 * @param {{walkTo: (rt: any, goal: V3, reach: number, beside?: boolean, noShortcut?: boolean) => "moving"|"arrived"|"failed"}} ctx
 */
export function stepEarth(rt, ctx) {
  const { e, job, st } = rt;
  const inv = e.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  if ((st.cool ?? 0) > 0) {
    st.cool--;
    if (st.cool > 0) return;
  }
  if (st.swing) {
    breakBlock(rt, inv, st.swing);
    st.swing = undefined;
    st.i = (st.i ?? 0) + 1;
    return;
  }
  const wait = e.getDynamicProperty("crew:earthWait");
  if (wait === "fill" || wait === "path" || wait === "shovel" || st.phase === "need_fill" || st.phase === "need_path") {
    const kicked = e.getDynamicProperty("crew:earthKick") === true;
    if (kicked) e.setDynamicProperty("crew:earthKick", undefined);
    const ready = wait === "shovel" ? !!kit(inv).find((t) => t.info.kind === "shovel")
      : wait === "path" || st.phase === "need_path" ? pathMaterial(rt, inv) || kicked
        : fillReady(rt, inv) || kicked;
    if (!ready && !kicked) return;
    e.setDynamicProperty("crew:earthWait", undefined);
    st.phase = "work";
  }
  if (st.phase === "done") return;
  if (st.phase === "dump" || st.phase === "to_deposit") {
    finishDump(rt, inv, ctx);
    return;
  }
  if (!st.pass) st.pass = job.type === "path" ? "path" : job.type === "fill" ? "fill" : "cut";
  const act = nextAction(rt, inv);
  if (!act) {
    if (job.teamId && advanceTeamColumn(rt)) return;
    if (job.teamId && (otherHolds(job.teamId, e.id) || !isClosed(job.teamId))) {
      // A partner may still be on a column. Don't finish the job out from under them.
      if (otherHolds(job.teamId, e.id)) {
        st.pass = undefined;
        st.cool = 8;
        return;
      }
      if (!tryClose(job.teamId)) {
        st.phase = "done";
        st.finished = true;
        return;
      }
    }
    st.phase = "dump";
    return;
  }
  if (act.kind === "walk") {
    e.setProperty("crew:anim", 1);
    const w = ctx.walkTo(rt, act.to, 0.6, false, true);
    if (w === "failed") {
      st.walkFail = (st.walkFail ?? 0) + 1;
      st.skipReach = act.forKey;
    }
    return;
  }
  if (!settledOk(rt)) st.badStand = (st.badStand ?? 0) + 1;
  if (act.kind === "dig") {
    const preview = assess(rt, inv, act.at);
    if (preview.res !== "dig") return;
    st.swing = act.at;
    st.cool = Math.max(0, preview.ticks - 1);
    face(rt, act.at, preview.toolId);
    e.setProperty("crew:anim", 2);
    if (st.cool > 0) return;
    breakBlock(rt, inv, act.at);
    st.swing = undefined;
    st.i = (st.i ?? 0) + 1;
    return;
  }
  if (act.kind === "fill") {
    const got = takeFill(rt, inv, act.want);
    if (!got) {
      st.retry = act;
      return need(rt, "fill", "I need dirt or stone to fill");
    }
    rt.e.dimension.setBlockType(act.at, got);
    st.i = (st.i ?? 0) + 1;
    return;
  }
  if (act.kind === "patch") {
    const id = blockId(rt, act.at);
    if (id && GRAVITY.test(id)) breakBlock(rt, inv, act.at);
    rt.e.dimension.setBlockType(act.at, "minecraft:cobblestone");
    st.i = (st.i ?? 0) + 1;
    return;
  }
  if (act.kind === "torch") {
    placeOneTorch(rt, inv, act.at);
    return;
  }
  if (act.kind === "path") {
    doPathCell(rt, inv, act);
  }
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv @param {{walkTo: Function}} ctx */
function finishDump(rt, inv, ctx) {
  const { e, job, st } = rt;
  if (!st.flushed) {
    flushSpare(rt, inv);
    st.flushed = true;
  }
  if (job.deposit && carried(inv)) {
    e.setProperty("crew:anim", rt.walk?.path ? 1 : 0);
    if (ctx.walkTo(rt, job.deposit, 2.4, true) !== "arrived") return;
    const dim = world.getDimension(job.deposit.dim ?? e.dimension.id);
    const chest = dim.getBlock(job.deposit)?.getComponent("minecraft:inventory")?.container;
    if (chest) {
      for (let i = KIT_SLOTS; i < inv.size; i++) {
        const it = inv.getItem(i);
        if (!it || it.typeId === TORCH) continue;
        const left = chest.addItem(it);
        inv.setItem(i, left);
        if (left) break;
      }
    }
  }
  const skipped = st.skipCols ? ` Left ${st.skipCols} column${st.skipCols === 1 ? "" : "s"} that have a build on them.` : "";
  const deep = st.deepHoles ? ` Left ${st.deepHoles} hole${st.deepHoles === 1 ? "" : "s"} deeper than ${FILL_BELOW}.` : "";
  emit(e, "job_done", { ...eventFields(job), mode: job.type, steps: st.i ?? 0, skipped: st.skipCols ?? 0 }, `finished the ${earthLabel(job.type)}.${skipped}${deep}`);
  st.i = job.geom?.total ?? st.i ?? 1;
  st.phase = "done";
  st.finished = true;
  e.setDynamicProperty("crew:earthWait", undefined);
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv */
function nextAction(rt, inv) {
  const st = rt.st;
  if (st.retry) {
    const again = st.retry;
    const cur = floorV(rt.e.location);
    if (inReach(cur, again.at) && legalStand(rt, cur) && !isMyFloor(cur, again.at)) {
      st.retry = undefined;
      st.standGoal = undefined;
      return again;
    }
    if (!st.standGoal) st.standGoal = findStand(rt, again.at, isMyFloor(cur, again.at));
    if (!st.standGoal || st.walkFail) {
      st.retry = undefined;
      st.standGoal = undefined;
      st.walkFail = undefined;
      st.gaveUp = st.gaveUp ?? {};
      st.gaveUp[`${again.at.x},${again.at.y},${again.at.z}`] = true;
    } else if (st.standGoal.x !== cur.x || st.standGoal.y !== cur.y || st.standGoal.z !== cur.z) {
      return { kind: "walk", to: st.standGoal, forKey: `${again.at.x},${again.at.y},${again.at.z}` };
    } else {
      st.retry = undefined;
      st.standGoal = undefined;
      return again;
    }
  }
  if (st.skipReach) {
    const key = st.skipReach;
    st.skipReach = undefined;
    st.gaveUp = st.gaveUp ?? {};
    st.gaveUp[key] = true;
  }
  for (let n = 0; n < 8; n++) {
    const act = seek(rt, inv);
    if (!act) return undefined;
    if (act.kind === "dig" || act.kind === "fill" || act.kind === "patch" || act.kind === "path" || act.kind === "torch") {
      const key = `${act.at.x},${act.at.y},${act.at.z}`;
      if (st.gaveUp?.[key]) continue;
      const cur = floorV(rt.e.location);
      if (act.kind !== "torch" && !inReach(cur, act.at)) {
        const stand = findStand(rt, act.at);
        if (!stand) {
          st.gaveUp = st.gaveUp ?? {};
          st.gaveUp[key] = true;
          continue;
        }
        if (stand.x !== cur.x || stand.y !== cur.y || stand.z !== cur.z) {
          st.retry = act;
          st.standGoal = stand;
          return { kind: "walk", to: stand, forKey: key };
        }
      }
      if (isMyFloor(cur, act.at)) {
        const stand = findStand(rt, act.at, true);
        if (stand && (stand.x !== cur.x || stand.z !== cur.z)) {
          st.retry = act;
          st.standGoal = stand;
          return { kind: "walk", to: stand, forKey: key };
        }
      }
      return act;
    }
    return act;
  }
  return undefined;
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv */
function seek(rt, inv) {
  const { job, st } = rt;
  const order = job.type === "path" ? ["path", "torch", "done"]
    : job.type === "fill" ? ["fill", "done"]
      : job.type === "trench" || job.type === "moat" ? ["cut", "ramp", "torch", "done"]
        : job.type === "terrace" ? ["cut", "fill", "ramp", "done"]
          : ["cut", "fill", "torch", "done"];
  while (st.pass && st.pass !== "done") {
    const hit = st.pass === "cut" ? seekCut(rt)
      : st.pass === "fill" ? seekFill(rt)
        : st.pass === "ramp" ? seekRamp(rt)
          : st.pass === "torch" ? seekTorch(rt, inv)
            : st.pass === "path" ? seekPath(rt, inv)
              : undefined;
    if (hit) return hit;
    const i = order.indexOf(st.pass);
    st.pass = order[i + 1] ?? "done";
    st.ci = 0;
    st.cy = undefined;
    st.fy = undefined;
    st.fi = 0;
    st.ri = 0;
    st.ti = 0;
    st.pi = 0;
  }
  return undefined;
}

/** @param {any} rt */
function columnItems(rt) {
  return workColumns(rt.job.type, rt.job.geom).map((c) => ({
    id: `c:${c.x},${c.z}`,
    center: { x: c.x, y: c.target ?? 0, z: c.z },
    col: c,
    kind: "column",
    open: true,
  }));
}

/** Marks the column just finished and resets the passes when another column is free. @param {any} rt */
function advanceTeamColumn(rt) {
  if (!rt.job.teamId || rt.job.type === "path") return false;
  const held = currentClaim(rt.job.teamId, rt.e.id);
  if (held?.id) markDone(rt.job.teamId, held.id);
  const next = claimWork(rt.job.teamId, rt.e.id, floorV(rt.e.location), columnItems(rt));
  if (!next) return false;
  rt.st.pass = rt.job.type === "fill" ? "fill" : "cut";
  rt.st.ci = 0;
  rt.st.cy = undefined;
  rt.st.fy = undefined;
  rt.st.fi = 0;
  rt.st.ri = 0;
  rt.st.ti = 0;
  return true;
}

/** @param {any} rt */
function cols(rt) {
  const all = workColumns(rt.job.type, rt.job.geom);
  if (!rt.job.teamId || rt.job.type === "path") return all;
  const hit = claimWork(rt.job.teamId, rt.e.id, floorV(rt.e.location), columnItems(rt));
  return hit?.item?.col ? [hit.item.col] : [];
}

/** @param {any} rt @param {ReturnType<typeof workColumns>[0]} col */
function blocked(rt, col) {
  const key = `${col.x},${col.z}`;
  const cache = (rt.st.blocks ??= {});
  if (key in cache) return cache[key];
  const from = rt.job.type === "trench" || rt.job.type === "moat" ? rt.job.geom.top : col.target;
  let found = "";
  for (let y = from; y <= from + CLEAR_ABOVE_MAX; y++) {
    const id = blockId(rt, { x: col.x, y, z: col.z });
    if (isColumnBuild(id, rt.job.type === "clear_site")) { found = id; break; }
  }
  cache[key] = found;
  if (found) {
    rt.st.skipCols = (rt.st.skipCols ?? 0) + 1;
    if (!rt.st.saidSkip) {
      rt.st.saidSkip = true;
      emit(rt.e, "skipped", { block: found, at: fmt({ x: col.x, y: from, z: col.z }) }, `left the column at ${col.x} ${from} ${col.z} (${blockName(found)}): I won't dig under a build.`);
    }
  }
  return found;
}

/** @param {any} rt */
function seekCut(rt) {
  const list = cols(rt);
  if (!list.length) return undefined;
  const tops = list.map((c) => c.digAbove + CLEAR_ABOVE_MAX);
  const hi = Math.max(...tops);
  const lo = Math.min(...list.map((c) => c.digAbove));
  if (rt.st.cy === undefined) rt.st.cy = hi;
  rt.st.ci ??= 0;
  while (rt.st.cy > lo) {
    const y = rt.st.cy;
    while (rt.st.ci < list.length) {
      const col = list[rt.st.ci++];
      if (y <= col.digAbove || y > col.digAbove + CLEAR_ABOVE_MAX) continue;
      if (blocked(rt, col)) continue;
      const at = { x: col.x, y, z: col.z };
      const id = blockId(rt, at);
      if (!id || AIR.has(id)) continue;
      if (isLiquidId(id)) { noteLiquid(rt, at, id); continue; }
      if (keepIntact(id)) continue;
      const clear = rt.job.type === "clear_site";
      const dig = isTerrain(id) || ORE.test(id) || (clear && (isClearExtra(id) || isWildPlant(id)));
      if (!dig) continue;
      return { kind: "dig", at };
    }
    rt.st.cy--;
    rt.st.ci = 0;
  }
  return undefined;
}

/** @param {any} rt */
function seekFill(rt) {
  if (rt.job.type === "trench" || rt.job.type === "moat" || rt.job.type === "path") return undefined;
  const list = cols(rt);
  if (!list.length) return undefined;
  const low = Math.min(...list.map((c) => c.target)) - (FILL_BELOW - 1);
  const high = Math.max(...list.map((c) => c.target));
  if (rt.st.fy === undefined) rt.st.fy = low;
  rt.st.fi ??= 0;
  while (rt.st.fy <= high) {
    const y = rt.st.fy;
    while (rt.st.fi < list.length) {
      const col = list[rt.st.fi++];
      if (y > col.target || y <= col.target - FILL_BELOW) continue;
      if (blocked(rt, col) || columnHasLiquid(rt, col)) continue;
      const at = { x: col.x, y, z: col.z };
      const id = blockId(rt, at);
      if (!id) continue;
      if (isLiquidId(id)) { noteLiquid(rt, at, id); continue; }
      if (!AIR.has(id)) continue;
      const below = blockId(rt, { x: at.x, y: y - 1, z: at.z });
      if (!below || AIR.has(below) || isLiquidId(below)) {
        if (y === col.target - (FILL_BELOW - 1)) noteDeep(rt, at);
        continue;
      }
      const want = isDirtFamily(below) ? "dirt" : "stone";
      return { kind: "fill", at, want };
    }
    rt.st.fy++;
    rt.st.fi = 0;
  }
  return undefined;
}

/** @param {any} rt */
function seekRamp(rt) {
  const list = cols(rt).filter((c) => c.ramp);
  rt.st.ri ??= 0;
  while (rt.st.ri < list.length) {
    const col = list[rt.st.ri++];
    const at = { x: col.x, y: col.digAbove, z: col.z };
    const id = blockId(rt, at);
    if (!id) continue;
    if (AIR.has(id) || GRAVITY.test(id)) return { kind: "patch", at };
  }
  return undefined;
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv */
function seekTorch(rt, inv) {
  if (rt.job.type === "terrace" || rt.job.type === "fill") return undefined;
  if ((rt.job.type === "flatten" || rt.job.type === "clear_site") && !sunken(rt)) return undefined;
  const spots = torchSpots(rt);
  rt.st.ti ??= 0;
  while (rt.st.ti < spots.length) {
    const i = rt.st.ti++;
    if (!torchAt(i, spots.length)) continue;
    if (!countId(inv, TORCH)) {
      if (!rt.st.torchOut) {
        rt.st.torchOut = true;
        emit(rt.e, "torches_out", {}, "I'm out of torches. Tap me holding torches to give me more.");
      }
      return undefined;
    }
    const at = spots[i];
    const id = blockId(rt, at);
    if (id && AIR.has(id)) return { kind: "torch", at };
  }
  return undefined;
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv */
function pathItems(rt) {
  const plan = /** @type {any[]} */ (rt.st.pathPlan ?? []);
  /** @type {any[]} */
  const items = [];
  for (let i = 0; i < plan.length; i += 8) {
    const cell = plan[i];
    if (!cell) continue;
    items.push({ id: `p:${i}`, lo: i, hi: Math.min(plan.length, i + 8), center: { x: cell.x, y: cell.y, z: cell.z }, kind: "path", open: true });
  }
  return items;
}

function seekPath(rt, inv) {
  if (!rt.st.pathPlan) rt.st.pathPlan = buildPathPlan(rt);
  const plan = /** @type {any[]} */ (rt.st.pathPlan);
  rt.st.pi ??= 0;
  if (rt.job.teamId) {
    const hit = claimWork(rt.job.teamId, rt.e.id, floorV(rt.e.location), pathItems(rt));
    if (!hit) return undefined;
    if (rt.st.pi >= hit.hi) {
      markDone(rt.job.teamId, hit.id);
      rt.st.pi = hit.hi;
      return seekPath(rt, inv);
    }
    if (rt.st.pi < hit.lo) rt.st.pi = hit.lo;
  }
  while (rt.st.pi < plan.length) {
    const cell = plan[rt.st.pi];
    if (cell.done) { rt.st.pi++; continue; }
    return { kind: "path", at: { x: cell.x, y: cell.y, z: cell.z }, cell };
  }
  return undefined;
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv @param {any} act */
function doPathCell(rt, inv, act) {
  const dim = rt.e.dimension;
  const cell = act.cell;
  const at = { x: cell.x, y: cell.y, z: cell.z };
  if (cell.skip) { cell.done = true; rt.st.pi++; return; }
  // clear grass and snow sitting on the cell
  const above = { x: at.x, y: at.y + 1, z: at.z };
  const aboveId = blockId(rt, above);
  if (isWildPlant(aboveId) || aboveId === "minecraft:snow_layer") dim.setBlockType(above, "minecraft:air");
  const id = blockId(rt, at);
  if (cell.build || isColumnBuild(id, false) || /_log$|_stem$|_wood$|_hyphae$/.test(id)) {
    if (!rt.st.saidSkip) {
      rt.st.saidSkip = true;
      emit(rt.e, "skipped", { block: id, at: fmt(at) }, `left ${blockName(id || "that block")} at ${fmt(at)}: a path doesn't go through a build or a tree.`);
    }
    rt.st.skipCols = (rt.st.skipCols ?? 0) + 1;
    cell.done = true;
    rt.st.pi++;
    return;
  }
  if (isLiquidId(id)) { noteLiquid(rt, at, id); cell.done = true; rt.st.pi++; return; }
  // one block of cut or fill so the cell meets its smoothed height
  const surface = topSolid(rt, at.x, at.z, at.y + 4, at.y - 4);
  if (surface > at.y && isTerrain(blockId(rt, { x: at.x, y: surface, z: at.z }))) {
    const cut = { x: at.x, y: surface, z: at.z };
    const preview = assess(rt, inv, cut);
    if (preview.res === "dig") {
      breakBlock(rt, inv, cut);
      rt.st.i = (rt.st.i ?? 0) + 1;
      return;
    }
  }
  const here = blockId(rt, at);
  if ((!here || AIR.has(here)) && surface < at.y) {
    const got = takePathBlock(rt, inv);
    if (!got) return need(rt, "path", "I need gravel, cobble or dirt for the path.");
    dim.setBlockType(at, got === "minecraft:dirt" ? "minecraft:dirt" : got);
    rt.st.i = (rt.st.i ?? 0) + 1;
    return;
  }
  const now = blockId(rt, at);
  if (pathLike(now)) {
    if (isDirtPath(now) || now === "minecraft:gravel" || now === "minecraft:cobblestone") { cell.done = true; rt.st.pi++; return; }
  }
  if (isDirtLike(now)) {
    const shovel = kit(inv).find((t) => t.info.kind === "shovel");
    if (!shovel) {
      const instead = takePathBlock(rt, inv, true);
      if (instead && instead !== "minecraft:dirt") {
        dim.setBlockType(at, instead);
        cell.done = true;
        rt.st.pi++;
        return;
      }
      return need(rt, "shovel", "I need a shovel to turn this into a path, or gravel or cobble to lay instead.");
    }
    dim.setBlockType(at, "minecraft:grass_path");
    wear(inv, shovel, rt.st.uses ??= {});
    setEnergy(rt.e, energy(rt.e) - DRAIN_PER_BLOCK);
    holdTool(rt.e, shovel.info.id);
    cell.done = true;
    rt.st.pi++;
    rt.st.i = (rt.st.i ?? 0) + 1;
    return;
  }
  // stone and the rest: replace with gravel, cobble, or dirt-then-path
  const mat = takePathBlock(rt, inv);
  if (!mat) return need(rt, "path", "I need gravel, cobble or dirt for the path.");
  if (now && !AIR.has(now) && isTerrain(now)) breakBlock(rt, inv, at);
  dim.setBlockType(at, mat);
  if (mat === "minecraft:dirt") return; // next tick shovels it
  cell.done = true;
  rt.st.pi++;
  rt.st.i = (rt.st.i ?? 0) + 1;
}

/** @param {string} id */
const isDirtLike = (id) => /grass_block|coarse_dirt|rooted_dirt|podzol|mycelium|^minecraft:dirt$/.test(id ?? "");
/** @param {string} id */
const pathLike = (id) => isDirtLike(id) || isDirtPath(id) || id === "minecraft:gravel" || id === "minecraft:cobblestone";

/** @param {any} rt */
function buildPathPlan(rt) {
  const geom = rt.job.geom;
  const line = routeCells(geom.points);
  /** @type {number[]} */
  const hy = line.map((c) => topSolid(rt, c.x, c.z, (c.y ?? geom.targetY) + 48, (c.y ?? geom.targetY) - 16));
  for (let i = 1; i < hy.length; i++) {
    if (hy[i] > hy[i - 1] + 1) hy[i] = hy[i - 1] + 1;
    else if (hy[i] < hy[i - 1] - 1) hy[i] = hy[i - 1] - 1;
  }
  const off = widthOffsets(geom.width ?? 3);
  /** @type {any[]} */
  const cells = [];
  const seen = new Set();
  for (let i = 0; i < line.length; i++) {
    const prev = line[Math.max(0, i - 1)];
    const cur = line[i];
    const dx = Math.sign(cur.x - prev.x), dz = Math.sign(cur.z - prev.z);
    const right = i === 0 && line.length > 1
      ? { x: -Math.sign(line[1].z - cur.z), z: Math.sign(line[1].x - cur.x) }
      : { x: -dz, z: dx };
    if (right.x === 0 && right.z === 0) { right.x = 0; right.z = 1; }
    for (let o = off.start; o <= off.end; o++) {
      const x = cur.x + right.x * o, z = cur.z + right.z * o;
      const k = `${x},${z}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const y = hy[i];
      const id = blockId(rt, { x, y, z });
      const build = columnBuildNear(rt, x, z, y);
      cells.push({ x, z, y, build: !!build, skip: false });
    }
  }
  return cells;
}

/** @param {any} rt @param {number} x @param {number} z @param {number} y */
function columnBuildNear(rt, x, z, y) {
  for (let yy = y; yy <= y + 8; yy++) {
    const id = blockId(rt, { x, y: yy, z });
    if (/_log$|_stem$|_wood$|_hyphae$/.test(id)) return id;
    if (isColumnBuild(id, false)) return id;
  }
  return "";
}

/** @param {any} rt @param {number} x @param {number} z @param {number} hi @param {number} lo */
function topSolid(rt, x, z, hi, lo) {
  for (let y = hi; y >= lo; y--) {
    const id = blockId(rt, { x, y, z });
    if (!id || AIR.has(id) || isWildPlant(id) || id === "minecraft:snow_layer") continue;
    if (isLiquidId(id)) return y;
    if (!passable(rt.e.dimension, { x, y, z })) return y;
  }
  return lo;
}

/** @param {any} rt */
function torchSpots(rt) {
  if (rt.st._torches) return /** @type {V3[]} */ (rt.st._torches);
  /** @type {V3[]} */
  const spots = [];
  if (rt.job.type === "path" && rt.st.pathPlan) {
    const seen = new Set();
    for (const c of rt.st.pathPlan) {
      const k = `${c.x},${c.z}`;
      if (seen.has(k)) continue;
      seen.add(k);
      spots.push({ x: c.x, y: c.y + 1, z: c.z });
    }
  } else {
    for (const c of cols(rt)) {
      if (c.ramp) continue;
      spots.push({ x: c.x, y: c.digAbove + 1, z: c.z });
    }
  }
  rt.st._torches = spots;
  return spots;
}

/** @param {any} rt */
function sunken(rt) {
  if (rt.st.sunken !== undefined) return rt.st.sunken;
  const g = rt.job.geom;
  const samples = [
    { x: g.min.x - 1, z: g.min.z }, { x: g.max.x + 1, z: g.max.z },
    { x: g.min.x, z: g.min.z - 1 }, { x: g.max.x, z: g.max.z + 1 },
  ];
  let sum = 0, n = 0;
  for (const s of samples) {
    const y = topSolid(rt, s.x, s.z, g.targetY + 16, g.targetY - 8);
    sum += y; n++;
  }
  rt.st.sunken = n > 0 && g.targetY < Math.round(sum / n) - 2;
  return rt.st.sunken;
}

/** A pool in this column: leave it, and do not fill the air under it. @param {any} rt @param {any} col */
function columnHasLiquid(rt, col) {
  const key = `${col.x},${col.z}`;
  const cache = (rt.st.liquids ??= {});
  if (key in cache) return cache[key];
  let found = false;
  for (let y = col.target - FILL_BELOW; y <= col.target + 2; y++) {
    const id = blockId(rt, { x: col.x, y, z: col.z });
    if (!isLiquidId(id)) continue;
    found = true;
    noteLiquid(rt, { x: col.x, y, z: col.z }, id);
  }
  cache[key] = found;
  return found;
}

/** @param {any} rt @param {V3} at @param {string} id */
function noteLiquid(rt, at, id) {
  if (!id.includes("lava") || rt.st.saidLava) return;
  rt.st.saidLava = true;
  emit(rt.e, "hazard", { kind: "lava", at: fmt(at) }, `hit lava at ${fmt(at)}. Leaving liquids in place.`);
}

/** @param {any} rt @param {V3} at */
function noteDeep(rt, at) {
  rt.st.deepHoles = (rt.st.deepHoles ?? 0) + 1;
  if (rt.st.saidDeep) return;
  rt.st.saidDeep = true;
  emit(rt.e, "deep_hole", { at: fmt(at) }, `left a hole deeper than ${FILL_BELOW} at ${fmt(at)}.`);
}

/** @param {any} rt @param {"fill"|"path"|"shovel"} kind @param {string} text */
function need(rt, kind, text) {
  const prop = kind === "fill" ? "fill" : kind === "shovel" ? "shovel" : "path";
  rt.e.setDynamicProperty("crew:earthWait", prop);
  rt.st.phase = kind === "fill" ? "need_fill" : "need_path";
  if (!rt.st.saidNeed) {
    rt.st.saidNeed = true;
    emit(rt.e, "need_fill", { kind, said: text }, text);
  }
}

// ---------- breaking, fill, standing ----------

/** @param {any} rt @param {V3} at */
function blockId(rt, at) {
  return rt.e.dimension.getBlock(at)?.typeId ?? "";
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv @param {V3} at */
function assess(rt, inv, at) {
  const id = blockId(rt, at);
  if (!id || AIR.has(id) || isLiquidId(id) || keepIntact(id)) return { res: "skip", ticks: 0 };
  const k = kit(inv);
  if (!k.length) return { res: "skip", ticks: 0 };
  const choice = chooseTool(k, id, toolPref(rt.e));
  if (choice.use === "skip" || choice.use === "wait") {
    if (choice.use === "skip") rememberSkip(rt.e, id, at, choice.need || "a better tool");
    if (!rt.st.saidTool) {
      rt.st.saidTool = true;
      emit(rt.e, "skipped", { block: id, at: fmt(at) }, `left ${blockName(id)} at ${fmt(at)}: it needs a better tool.`);
    }
    return { res: "skip", ticks: 0 };
  }
  const tool = choice.use === "tool" ? choice.tool : undefined;
  const ticks = ticksFor(tool, inv, testFast(), id);
  return { res: "dig", ticks, tool, toolId: tool?.info.id, id };
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv @param {V3} at */
function breakBlock(rt, inv, at) {
  const dim = rt.e.dimension;
  const block = dim.getBlock(at);
  if (!block) return;
  const id = block.typeId;
  if (AIR.has(id) || isLiquidId(id)) return;
  const a = assess(rt, inv, at);
  if (a.res !== "dig") return;
  setEnergy(rt.e, energy(rt.e) - DRAIN_PER_BLOCK);
  const item = a.tool ? inv.getItem(a.tool.slot) : undefined;
  const drops = world.getLootTableManager().generateLootFromBlock(block, item) ?? [];
  dim.setBlockType(at, "minecraft:air");
  if (rt.job.teamId) noteWork(rt.e, "blocks", 1);
  for (const drop of drops) {
    if (VALUABLE.test(drop.typeId) || !remember(rt, drop)) {
      const keep = rt.job.keep === "all" || VALUABLE.test(drop.typeId) || (rt.job.keep === "valuables" && VALUABLE.test(drop.typeId));
      if (!keep) continue;
      const left = stash(inv, drop);
      if (left) dim.spawnItem(left, rt.e.location);
    }
  }
  if (a.tool) {
    const w = wear(inv, a.tool, rt.st.uses ??= {});
    if (w === "broke") emit(rt.e, "tool_broke", { tool: a.tool.info.label }, `my ${a.tool.info.label} broke.`);
  }
}

/** @param {any} rt @param {ItemStack} drop */
function remember(rt, drop) {
  const place = placeFillAs(drop.typeId);
  if (!place || VALUABLE.test(drop.typeId)) return false;
  const sp = (rt.st.spare ??= {});
  const total = Object.values(sp).reduce((a, b) => a + /** @type {number} */ (b), 0);
  if (total >= SPARE_CAP) return false;
  const n = Math.min(drop.amount, SPARE_CAP - total);
  sp[place] = (sp[place] ?? 0) + n;
  if (rt.job.teamId) rememberSpoil(rt.job.teamId, place, n);
  return n === drop.amount;
}

const STONE_FILL = ["minecraft:cobblestone", "minecraft:stone", "minecraft:cobbled_deepslate", "minecraft:deepslate", "minecraft:tuff", "minecraft:andesite", "minecraft:diorite", "minecraft:granite", "minecraft:netherrack", "minecraft:blackstone"];

/** @param {any} rt @param {import("@minecraft/server").Container} inv @param {"dirt"|"stone"} want */
function takeFill(rt, inv, want) {
  const prefer = want === "dirt" ? ["minecraft:dirt", ...STONE_FILL] : [...STONE_FILL, "minecraft:dirt"];
  return takePrefer(rt, inv, prefer);
}

/** Gravel, then cobble, then dirt. `hard` skips dirt (no shovel to convert it). @param {any} rt @param {import("@minecraft/server").Container} inv @param {boolean} [hard] */
function takePathBlock(rt, inv, hard = false) {
  const prefer = hard ? ["minecraft:gravel", "minecraft:cobblestone"] : ["minecraft:gravel", "minecraft:cobblestone", "minecraft:dirt"];
  return takePrefer(rt, inv, prefer);
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv @param {string[]} prefer */
function takePrefer(rt, inv, prefer) {
  if (rt.job.teamId) {
    const shared = takeSpoil(rt.job.teamId, prefer);
    if (shared) return shared;
  }
  const sp = rt.st.spare ?? {};
  for (const id of prefer) {
    if (sp[id] > 0) {
      if (sp[id] === 1) delete sp[id];
      else sp[id]--;
      return id;
    }
  }
  for (const id of Object.keys(sp)) {
    if (!prefer.includes(id) && prefer.length) continue;
  }
  for (const id of [...prefer, ...Object.keys(sp)]) {
    if (!sp[id]) continue;
    if (sp[id] === 1) delete sp[id];
    else sp[id]--;
    return placeFillAs(id) ?? id;
  }
  const fromInv = takeInv(inv, prefer);
  if (fromInv) return fromInv;
  return takeChest(rt, prefer);
}

/** A block id this take may spend, and what to place. Gravel is a path material and not a fill block. @param {string} id @param {string[]} prefer */
function spendAs(id, prefer) {
  if (!id || id === TORCH) return undefined;
  const place = placeFillAs(id);
  if (prefer.includes(id)) return place ?? id;
  if (place && prefer.includes(place)) return place;
  return undefined;
}

/** @param {import("@minecraft/server").Container} inv @param {string[]} prefer */
function takeInv(inv, prefer) {
  for (let pass = 0; pass < 2; pass++) {
    for (let i = KIT_SLOTS; i < inv.size; i++) {
      const it = inv.getItem(i);
      const place = spendAs(it?.typeId ?? "", prefer);
      if (!place) continue;
      if (pass === 0 && !prefer.includes(place) && !prefer.includes(it.typeId)) continue;
      if (it.amount > 1) { it.amount--; inv.setItem(i, it); }
      else inv.setItem(i, undefined);
      return place;
    }
  }
  return undefined;
}

/** @param {any} rt @param {string[]} prefer */
function takeChest(rt, prefer) {
  const dep = rt.job.deposit;
  if (!dep) return undefined;
  const dim = world.getDimension(dep.dim ?? rt.e.dimension.id);
  const chest = dim.getBlock(dep)?.getComponent("minecraft:inventory")?.container;
  if (!chest) return undefined;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < chest.size; i++) {
      const it = chest.getItem(i);
      if (!it) continue;
      const place = spendAs(it.typeId, prefer);
      if (!place) continue;
      if (pass === 0 && !prefer.includes(place) && !prefer.includes(it.typeId)) continue;
      if (it.amount > 1) { it.amount--; chest.setItem(i, it); }
      else chest.setItem(i, undefined);
      return place;
    }
  }
  return undefined;
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv */
function fillReady(rt, inv) {
  return !!(rt.st.spare && Object.keys(rt.st.spare).length) || !!takeInvPeek(inv) || !!chestHasFill(rt);
}
/** @param {import("@minecraft/server").Container} inv */
function takeInvPeek(inv) {
  for (let i = KIT_SLOTS; i < inv.size; i++) if (isFillSource(inv.getItem(i)?.typeId ?? "")) return true;
  return false;
}
/** @param {any} rt */
function chestHasFill(rt) {
  const dep = rt.job.deposit;
  if (!dep) return false;
  try {
    const chest = world.getDimension(dep.dim ?? rt.e.dimension.id).getBlock(dep)?.getComponent("minecraft:inventory")?.container;
    if (!chest) return false;
    for (let i = 0; i < chest.size; i++) if (isFillSource(chest.getItem(i)?.typeId ?? "")) return true;
  } catch { /* not loaded */ }
  return false;
}
/** @param {any} rt @param {import("@minecraft/server").Container} inv */
function pathMaterial(rt, inv) {
  const prefer = ["minecraft:gravel", "minecraft:cobblestone", "minecraft:dirt"];
  if (rt.st.spare && prefer.some((id) => rt.st.spare[id] > 0)) return true;
  for (let i = KIT_SLOTS; i < inv.size; i++) if (prefer.includes(inv.getItem(i)?.typeId ?? "") || isFillSource(inv.getItem(i)?.typeId ?? "")) return true;
  return !!chestHasFill(rt);
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv */
function flushSpare(rt, inv) {
  const sp = rt.st.spare;
  if (!sp) return;
  if (rt.job.keep === "nothing") { rt.st.spare = {}; return; }
  for (const [id, n] of Object.entries(sp)) {
    let left = /** @type {number} */ (n);
    while (left > 0) {
      const stack = Math.min(64, left);
      const remain = stash(inv, new ItemStack(id, stack));
      left -= stack - (remain?.amount ?? 0);
      if (remain) break;
    }
  }
  rt.st.spare = {};
}

/** @param {import("@minecraft/server").Container} inv */
function carried(inv) {
  for (let i = KIT_SLOTS; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it && it.typeId !== TORCH) return true;
  }
  return false;
}

/** @param {import("@minecraft/server").Container} inv @param {string} id */
function countId(inv, id) {
  let n = 0;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === id) n += inv.getItem(i).amount;
  return n;
}

/** @param {any} rt @param {import("@minecraft/server").Container} inv @param {V3} at */
function placeOneTorch(rt, inv, at) {
  const dim = rt.e.dimension;
  const below = blockId(rt, { x: at.x, y: at.y - 1, z: at.z });
  if (!AIR.has(blockId(rt, at)) || !below || AIR.has(below) || passable(dim, { x: at.x, y: at.y - 1, z: at.z })) return;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it?.typeId !== TORCH) continue;
    try { dim.getBlock(at)?.setPermutation(BlockPermutation.resolve(TORCH, { torch_facing_direction: "top" })); }
    catch { dim.setBlockType(at, TORCH); }
    if (it.amount > 1) { it.amount--; inv.setItem(i, it); }
    else inv.setItem(i, undefined);
    rt.st.torches = (rt.st.torches ?? 0) + 1;
    return;
  }
}

/** @param {V3} cur @param {V3} c */
function inReach(cur, c) {
  return Math.hypot(c.x - cur.x, c.y - (cur.y + 1), c.z - cur.z) <= REACH;
}
/** @param {V3} cur @param {V3} cell */
function isMyFloor(cur, cell) {
  return cell.x === cur.x && cell.z === cur.z && cell.y === cur.y - 1;
}

/** @param {any} rt @param {V3} p */
function legalStand(rt, p) {
  const dim = rt.e.dimension;
  if (!passable(dim, p) || !passable(dim, { x: p.x, y: p.y + 1, z: p.z })) return false;
  const floor = { x: p.x, y: p.y - 1, z: p.z };
  if (passable(dim, floor)) return false;
  const id = blockId(rt, floor);
  if (!id || AIR.has(id) || isLiquidId(id)) return false;
  return !inPit(rt, p);
}

/** A trench or moat floor the worker could not climb out of. The bank and the ramp are fine. @param {any} rt @param {V3} p */
function inPit(rt, p) {
  const type = rt.job.type;
  if (type !== "trench" && type !== "moat") return false;
  const col = cols(rt).find((c) => c.x === p.x && c.z === p.z);
  if (!col) return false;
  if (col.ramp && p.y >= col.digAbove + 1) return false;
  return p.y <= rt.job.geom.top;
}

/** @param {any} rt @param {V3} cell @param {boolean} [leaveFloor] */
function findStand(rt, cell, leaveFloor = false) {
  const cur = floorV(rt.e.location);
  if (!leaveFloor && legalStand(rt, cur) && inReach(cur, cell)) return cur;
  /** @type {V3 | undefined} */
  let best;
  let bestD = Infinity;
  for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = -2; dy <= 4; dy++) {
    const p = { x: cell.x + dx, y: cell.y + dy, z: cell.z + dz };
    if (leaveFloor && p.x === cur.x && p.z === cur.z) continue;
    if (!legalStand(rt, p) || !inReach(p, cell)) continue;
    const d = Math.abs(dx) + Math.abs(dz) + Math.abs(p.y - cur.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

/** @param {any} rt */
function settledOk(rt) {
  if (rt.walk?.glide) return true;
  return legalStand(rt, floorV(rt.e.location));
}

/** @param {any} rt @param {V3} at @param {string} [toolId] */
function face(rt, at, toolId) {
  try { rt.e.teleport(rt.e.location, { facingLocation: { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 } }); } catch { /* cosmetic */ }
  holdTool(rt.e, toolId);
}
