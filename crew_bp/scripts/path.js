// A* pathfinder for the worker's trips (to the deposit, back to work, to a player).
// The Script API has no pathfinding call, so this searches blocks directly. It runs a fixed
// number of expansions per tick, so a long search never stalls the server.
// The worker is villager-sized (under two blocks tall), so it needs two blocks of air on top of
// something solid; it can step up 1 and drop up to 3.
import { canSee, footCost, passable } from "./blocks.js";
import { floorV } from "./util.js";

/** @typedef {{x:number,y:number,z:number}} V3 */
const DIR4 = [{ x: 1, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }];
const DIAG4 = [{ x: 1, z: 1 }, { x: 1, z: -1 }, { x: -1, z: 1 }, { x: -1, z: -1 }];
const DIAG_COST = Math.SQRT2; // a diagonal is about 1.414 times the cell, not a shortcut on price
const MAX_NODES = 40000;
/** How far a smoothed shortcut may reach. Longer trips stay in a few straight pieces. */
const SMOOTH_REACH = 48;
const key = (/** @type {V3} */ p) => `${p.x},${p.y},${p.z}`;

/**
 * @param {import("@minecraft/server").Dimension} dim
 * @param {V3} from  worker location
 * @param {V3} goal  block position
 * @param {number} reach  arrive when within this distance (block centers)
 * @param {boolean} [beside]  the goal is a block to stand next to (a chest), not on top of
 * @param {number} [maxNodes]  give up after this many (short repositioning walks use a small limit)
 * @param {boolean} [direct]  aim at the goal. Dig stands use this. Trips do not.
 */
export function newSearch(dim, from, goal, reach, beside = false, maxNodes = MAX_NODES, direct = false) {
  const start = floorV(from);
  const s = {
    dim, start, goal, reach, beside, maxNodes, direct,
    /** @type {Map<string, boolean>} */ pass: new Map(),
    /** @type {Map<string, number>} */ g: new Map([[key(start), 0]]),
    /** @type {Map<string, number>} */ closed: new Map(),
    /** @type {Map<string, V3>} */ came: new Map(),
    /** @type {[number, number, V3][]} */ heap: [],
    seq: 0, expanded: 0,
    /** @type {V3[] | undefined} */ path: undefined,
  };
  push(s.heap, [h(start, goal, direct), s.seq++, start]);
  return s;
}

/**
 * A light guide toward the goal. Dirt paths cost 0, so this stays small: a real cheap road still
 * beats a short cut across grass. Octile distance, not Manhattan, so diagonals aren't punished.
 * @param {V3} a @param {V3} b
 */
function h(a, b, direct) {
  const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y), dz = Math.abs(a.z - b.z);
  // A known dig stand is a few blocks away, often across a drop. Aim straight at it,
  // the way pathing did before villager costs. A trip keeps the small guide so a dirt
  // path still beats a short cut across grass.
  if (direct) return 1.2 * Math.max(dx + dz, dy);
  const diag = Math.min(dx, dz), straight = Math.max(dx, dz) - diag;
  return 0.35 * (straight + diag * DIAG_COST + dy);
}
/**
 * Close enough to the goal. With `beside` (a chest or a spot to put one), the goal's own column
 * doesn't count: not on top of it, and not standing in the block a chest is about to fill.
 * @param {V3} a @param {V3} b @param {number} reach @param {boolean} [beside]
 */
export const near = (a, b, reach, beside = false) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= reach && !(beside && a.x === b.x && a.z === b.z);

/**
 * Arrived: close enough, and for a chest (`beside`) able to see it from there, so a wall between
 * (a chest against the inside of a house wall, the worker outside) doesn't count.
 * @param {import("@minecraft/server").Dimension} dim @param {V3} a @param {V3} b @param {number} reach @param {boolean} [beside]
 */
export const atGoal = (dim, a, b, reach, beside = false) => near(a, b, reach, beside) && (!beside || canSee(dim, a, b));

/** @param {ReturnType<typeof newSearch>} s @param {V3} p */
function free(s, p) {
  const k = key(p);
  let v = s.pass.get(k);
  if (v === undefined) {
    v = passable(s.dim, p);
    s.pass.set(k, v);
  }
  return v;
}

/** Body and head are open. @param {ReturnType<typeof newSearch>} s @param {V3} p */
const bodyFree = (s, p) => free(s, p) && free(s, { x: p.x, y: p.y + 1, z: p.z });
/** Something solid to stand on (not air, not a crop the body can pass through). @param {ReturnType<typeof newSearch>} s @param {V3} p */
const hasFloor = (s, p) => !free(s, { x: p.x, y: p.y - 1, z: p.z });

/** @param {ReturnType<typeof newSearch>} s @param {V3} c */
function* neighbors(s, c) {
  for (const d of DIR4) {
    const n = { x: c.x + d.x, y: c.y, z: c.z + d.z };
    if (free(s, n) && free(s, { x: n.x, y: n.y + 1, z: n.z })) {
      // walk, or walk off an edge and drop up to 3 (the column above is open, so the head fits)
      let y = n.y;
      for (let drop = 0; drop <= 3; drop++, y--) {
        const m = { x: n.x, y, z: n.z };
        if (!free(s, m)) break;
        if (!free(s, { x: n.x, y: y - 1, z: n.z })) {
          // one block down stays cheap; two or three cost the same as a jump, so a way around wins
          const extra = drop >= 2 ? 20 : drop === 1 ? 0.5 : 0;
          yield { p: m, cost: footCost(s.dim, m) + extra };
          break;
        }
      }
    } else if (!free(s, n)) {
      // step up one onto the block ahead: room for the body there, and headroom to rise here
      const u = { x: n.x, y: n.y + 1, z: n.z };
      if (free(s, u) && free(s, { x: u.x, y: u.y + 1, z: u.z }) && free(s, { x: c.x, y: c.y + 2, z: c.z })) yield { p: u, cost: 20 + footCost(s.dim, u) };
    }
  }
  // Dig stands stay on the old cardinal steps. A diagonal glide clips the hole being cut.
  // Trips may cut a clear corner: both side cells stay open.
  if (s.direct) return;
  for (const d of DIAG4) {
    const n = { x: c.x + d.x, y: c.y, z: c.z + d.z };
    if (!bodyFree(s, n) || !hasFloor(s, n)) continue;
    const sideA = { x: c.x, y: c.y, z: n.z };
    const sideB = { x: n.x, y: c.y, z: c.z };
    if (!bodyFree(s, sideA) || !bodyFree(s, sideB)) continue;
    yield { p: n, cost: footCost(s.dim, n) * DIAG_COST };
  }
}

/**
 * A straight glide from block a to block b stays on a floor, with 2 blocks of air, the whole way.
 * Samples about every 0.2 blocks (the same spacing as canSee). Doors and gates count as passable.
 * @param {import("@minecraft/server").Dimension} dim @param {V3} a @param {V3} b
 */
export function lineWalkable(dim, a, b) {
  const from = { x: a.x + 0.5, y: a.y, z: a.z + 0.5 };
  const to = { x: b.x + 0.5, y: b.y, z: b.z + 0.5 };
  const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const steps = Math.max(1, Math.ceil(len / 0.2));
  for (let s = 0; s <= steps; s++) {
    const f = s / steps;
    const x = from.x + (to.x - from.x) * f;
    const y = from.y + (to.y - from.y) * f;
    const z = from.z + (to.z - from.z) * f;
    const feet = { x: Math.floor(x), y: Math.floor(y + 0.01), z: Math.floor(z) };
    if (!passable(dim, feet) || !passable(dim, { x: feet.x, y: feet.y + 1, z: feet.z })) return false;
    if (passable(dim, { x: feet.x, y: feet.y - 1, z: feet.z })) return false;
  }
  return true;
}

/**
 * The straight line stays on ground no more expensive than the cells it would skip. A clear
 * shortcut across grass, a bed, or a workstation would throw away the road the search just chose.
 * @param {import("@minecraft/server").Dimension} dim @param {V3} a @param {V3} b @param {number} maxCost
 */
function lineAffordable(dim, a, b, maxCost) {
  const from = { x: a.x + 0.5, y: a.y, z: a.z + 0.5 };
  const to = { x: b.x + 0.5, y: b.y, z: b.z + 0.5 };
  const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const steps = Math.max(1, Math.ceil(len / 0.2));
  for (let s = 0; s <= steps; s++) {
    const f = s / steps;
    const feet = {
      x: Math.floor(from.x + (to.x - from.x) * f),
      y: Math.floor(from.y + (to.y - from.y) * f + 0.01),
      z: Math.floor(from.z + (to.z - from.z) * f),
    };
    if (footCost(dim, feet) > maxCost + 1e-6) return false;
  }
  return true;
}

/**
 * Drop waypoints where a straight line between two points is clear the whole way, so a trip
 * across an open yard isn't a staircase of right angles. The line also has to stay as cheap as
 * the cells it replaces, so a road is not straightened across a field. The start block is not in `path`.
 * @param {import("@minecraft/server").Dimension} dim @param {V3} start @param {V3[]} path
 */
export function smoothPath(dim, start, path) {
  if (!path || path.length <= 1) return path ? path.slice() : [];
  /** @type {V3[]} */
  const out = [];
  let anchor = start;
  let i = 0;
  while (i < path.length) {
    let best = i;
    for (let j = path.length - 1; j > i; j--) {
      const p = path[j];
      const dist = Math.hypot(p.x - anchor.x, p.y - anchor.y, p.z - anchor.z);
      if (dist > SMOOTH_REACH) continue;
      if (!lineWalkable(dim, anchor, p)) continue;
      let maxCost = 0;
      for (let k = i; k <= j; k++) maxCost = Math.max(maxCost, footCost(dim, path[k]));
      if (lineAffordable(dim, anchor, p, maxCost)) {
        best = j;
        break;
      }
    }
    out.push(path[best]);
    anchor = path[best];
    i = best + 1;
  }
  return out;
}

/**
 * Runs up to `budget` expansions. "found" leaves the path (excluding the start) in s.path.
 * @param {ReturnType<typeof newSearch>} s @param {number} budget
 * @returns {"searching" | "found" | "failed"}
 */
export function advance(s, budget) {
  const goalC = { x: s.goal.x, y: s.goal.y, z: s.goal.z };
  for (let n = 0; n < budget; n++) {
    const top = pop(s.heap);
    if (!top) return "failed";
    const c = top[2];
    const kc = key(c);
    const gc = /** @type {number} */ (s.g.get(kc));
    // Diagonal steps leave stale heap entries. Expanding those again used up a short
    // dig-stand search before it reached the goal.
    if ((s.closed.get(kc) ?? Infinity) <= gc) continue;
    s.closed.set(kc, gc);
    if (atGoal(s.dim, c, goalC, s.reach, s.beside)) {
      /** @type {V3[]} */
      const path = [];
      let p = c;
      while (key(p) !== key(s.start)) {
        path.push(p);
        p = /** @type {V3} */ (s.came.get(key(p)));
      }
      s.path = path.reverse();
      return "found";
    }
    if (++s.expanded > s.maxNodes) return "failed";
    for (const { p, cost } of neighbors(s, c)) {
      const kp = key(p);
      const ng = gc + cost;
      const old = s.g.get(kp);
      if (old !== undefined && old <= ng) continue;
      s.g.set(kp, ng);
      s.came.set(kp, c);
      push(s.heap, [ng + h(p, goalC, s.direct), s.seq++, p]);
    }
  }
  return "searching";
}

// ---- binary heap ordered by [f, seq] ----
/** @param {[number, number, V3][]} a @param {number} i @param {number} j */
const less = (a, i, j) => a[i][0] < a[j][0] || (a[i][0] === a[j][0] && a[i][1] < a[j][1]);
/** @param {[number, number, V3][]} a @param {[number, number, V3]} x */
function push(a, x) {
  a.push(x);
  let i = a.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!less(a, i, p)) break;
    [a[i], a[p]] = [a[p], a[i]];
    i = p;
  }
}
/** @param {[number, number, V3][]} a */
function pop(a) {
  if (!a.length) return undefined;
  const top = a[0];
  const last = /** @type {[number, number, V3]} */ (a.pop());
  if (a.length) {
    a[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < a.length && less(a, l, m)) m = l;
      if (r < a.length && less(a, r, m)) m = r;
      if (m === i) break;
      [a[i], a[m]] = [a[m], a[i]];
      i = m;
    }
  }
  return top;
}
