// Two workers of the same role share one already-staked job.
// The job loops stay where they are. This file only forms the team, claims the
// next free piece of work, and remembers that claim across a reload.
import { world } from "@minecraft/server";
import { AIR, passable } from "./blocks.js";
import { DIRS, rightOf, stepAt } from "./plans.js";
import { getRegistry } from "./store.js";
import { canCommand, loadedWorkers, meta, roleOf } from "./workers.js";
import { floorV, getJSON, setJSON } from "./util.js";

/** @typedef {{x:number,y:number,z:number}} V3 */

/** Lead plus one helper. Brian, 2026-11-29. */
export const TEAM_MAX = 2;
/** Cells in one quarry strip, field run, path segment, or trunk run. */
export const CLAIM_RUN = 8;
/** Centre to centre, ignoring Y. Leftover items ignore this. */
export const SEPARATION = 3;
/** About 5 seconds. A stuck walker releases the claim and takes another. */
export const STUCK_TICKS = 100;
/** Shared ticking area margin around the plan. */
export const AREA_MARGIN = 8;
/** Team spoil, so two Diggers can use what they just cut. Four stacks. */
export const SPOIL_CAP = 64 * 4;

const KEY = "crew:teams";
const AREAS = "crew:teamAreas";

/** Jobs a second worker of the same role may join. */
export const SHAREABLE = new Set([
  "quarry", "flatten", "fill", "clear_site", "trench", "moat", "terrace", "path",
  "forest", "field", "prospect", "collect_skipped", "scout",
]);

/** @param {string | undefined} type */
export const isShareable = (type) => !!type && SHAREABLE.has(type);

const horiz = (a, b) => Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.z ?? 0) - (b?.z ?? 0));
const cellKey = (c) => `${c.x},${c.y},${c.z}`;
const newId = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** In-memory only. A saved cell list would blow the dynamic-property cap. The team record keeps a single clash bit. */
/** @type {Map<string, Map<string, string>>} */
const dugBy = new Map();

/**
 * Notes which worker broke this cell. A second worker on the same cell sets the team's clash bit.
 * @param {string} teamId @param {string} workerId @param {V3} c
 * @returns {boolean} true when the other worker already broke it
 */
export function noteDug(teamId, workerId, c) {
  const t = getTeam(teamId);
  let m = dugBy.get(teamId);
  if (!m) dugBy.set(teamId, (m = new Map()));
  const k = cellKey(c);
  const prev = m.get(k);
  if (prev && prev !== workerId) {
    if (t) { t.clash = true; saveOne(t); }
    return true;
  }
  if (!prev) m.set(k, workerId);
  return false;
}

/** How many plan indices this team has already passed. @param {string} teamId */
export function passedCount(teamId) {
  const t = getTeam(teamId);
  let n = 0;
  for (const [a, b] of t?.passed ?? []) n += Math.max(0, b - a);
  return n;
}

/** @param {string} teamId */
export function teamClashed(teamId) {
  return !!getTeam(teamId)?.clash;
}

// ---------- persistence ----------

/** One in-memory copy so two workers saving in the same tick cannot resurrect each other's claims. */
/** @type {Record<string, any> | null} */
let mem = null;

/** @returns {Record<string, any>} */
function readAll() {
  if (mem) return mem;
  const raw = getJSON(world, KEY, {});
  if (raw && raw.split && Array.isArray(raw.ids)) {
    /** @type {Record<string, any>} */
    const map = {};
    for (const id of raw.ids) {
      const one = getJSON(world, `crew:team:${id}`, undefined);
      if (one) map[id] = one;
    }
    mem = map;
    return mem;
  }
  mem = raw && typeof raw === "object" && !raw.split ? raw : {};
  return mem;
}

/** @param {Record<string, any>} map */
function writeAll(map) {
  mem = map;
  const ids = Object.keys(map);
  const blob = JSON.stringify(map);
  if (blob.length < 24000) {
    setJSON(world, KEY, map);
    for (const id of ids) setJSON(world, `crew:team:${id}`, undefined);
    return;
  }
  for (const id of ids) setJSON(world, `crew:team:${id}`, map[id]);
  // Drop split keys that no longer belong.
  const prev = getJSON(world, KEY, {});
  const oldIds = prev?.split && Array.isArray(prev.ids) ? prev.ids : [];
  for (const id of oldIds) if (!map[id]) setJSON(world, `crew:team:${id}`, undefined);
  setJSON(world, KEY, { split: true, ids });
}

/** @param {string} id */
export function getTeam(id) {
  return id ? readAll()[id] : undefined;
}

/** @param {any} t */
function saveOne(t) {
  const map = readAll();
  map[t.id] = t;
  writeAll(map);
}

/** @param {string} id */
function dropTeam(id) {
  const map = readAll();
  delete map[id];
  writeAll(map);
  setJSON(world, `crew:team:${id}`, undefined);
}

/** @param {string} workerId */
export function teamByWorker(workerId) {
  if (!workerId) return undefined;
  for (const t of Object.values(readAll())) {
    if (t.members?.some((/** @type {{id:string}} */ m) => m.id === workerId)) return t;
  }
  return undefined;
}

/** @param {string} teamId @param {string} workerId */
export function isLead(teamId, workerId) {
  const t = getTeam(teamId);
  if (!t) return false;
  if (t.members.length <= 1) return true;
  const row = t.members.find((/** @type {{id:string}} */ m) => m.id === workerId);
  return !!row?.lead;
}

/** @param {any} t @param {string} workerId */
function otherClaims(t, workerId) {
  return Object.entries(t.claims ?? {}).filter(([id]) => id !== workerId).map(([, c]) => c);
}

// ---------- forming ----------

/**
 * @param {import("@minecraft/server").Entity} lead
 * @param {any} job
 * @param {any} [st]
 */
export function ensureTeam(lead, job, st) {
  if (job.teamId && getTeam(job.teamId)) {
    const t = getTeam(job.teamId);
    if (!t.members.some((/** @type {{id:string}} */ m) => m.id === lead.id)) {
      t.members.unshift({ id: lead.id, name: meta(lead).name, lead: t.members.every((/** @type {{lead?:boolean}} */ m) => !m.lead), jobId: job.id });
      saveOne(t);
    }
    return t;
  }
  const id = newId();
  /** @type {any} */
  const t = {
    id,
    type: job.type,
    members: [{ id: lead.id, name: meta(lead).name, lead: true, jobId: job.id }],
    claims: {},
    done: {},
    passed: st?.i > 0 ? [[0, st.i]] : [],
    loose: [],
    veins: {},
    spoil: {},
    quotaGot: st?.quotaGot ?? 0,
    quota: job.quota ?? null,
    quotaOre: job.quotaOre ?? null,
    pct: 0,
    pctMark: 0,
    paused: false,
    closed: false,
    clash: false,
    entranceReady: !!st?.entranceDone,
    deposit: job.deposit,
    history: [],
    by: job.by,
  };
  saveOne(t);
  return t;
}

/**
 * @param {any} t
 * @param {import("@minecraft/server").Entity} e
 * @param {string} jobId
 * @returns {any | undefined}
 */
export function addMember(t, e, jobId) {
  if (!t) return undefined;
  if (t.members.some((/** @type {{id:string}} */ m) => m.id === e.id)) return t;
  if (t.members.length >= TEAM_MAX) return undefined;
  t.members.push({ id: e.id, name: meta(e).name, lead: false, jobId });
  saveOne(t);
  return t;
}

/** @param {any} src @param {string} id @param {string} teamId */
export function cloneJob(src, id, teamId) {
  return {
    type: src.type,
    id,
    by: src.by,
    teamId,
    geom: src.geom,
    box: src.box,
    keep: src.keep ?? "all",
    deposit: src.deposit,
    mineName: src.mineName,
    mineNumber: src.mineNumber,
    quota: src.quota,
    quotaOre: src.quotaOre,
    guard: src.guard,
    supplies: src.supplies,
    where: src.where,
    who: src.who,
    pickCap: src.pickCap,
    safe: src.safe,
    signAt: src.signAt,
    decorative: src.decorative,
    blocks: src.blocks,
    lanes: src.lanes,
    report: src.report,
    role: src.role,
    sourceJob: src.sourceJob,
  };
}

/**
 * Takes one worker off the team. The claim is released. The last member is
 * left in place so the caller can pause the job instead of deleting it.
 * @param {string} workerId
 */
export function leaveMember(workerId) {
  const t = teamByWorker(workerId);
  if (!t) return undefined;
  const me = t.members.find((/** @type {{id:string}} */ m) => m.id === workerId);
  delete t.claims[workerId];
  t.members = t.members.filter((/** @type {{id:string}} */ m) => m.id !== workerId);
  if (me?.lead && t.members[0]) t.members[0].lead = true;
  const names = t.members.map((/** @type {{name:string}} */ m) => m.name);
  const info = { teamId: t.id, type: t.type, name: me?.name ?? "They", other: names.join(" and "), pct: t.pct ?? t.pctMark ?? 0, last: t.members.length === 0 };
  if (info.last) {
    t.paused = true;
    saveOne(t);
  } else saveOne(t);
  return info;
}

/** A dismissed worker is gone. The partner keeps the job. A team with nobody left is dropped. @param {string} workerId */
export function onDismiss(workerId) {
  const info = leaveMember(workerId);
  if (info?.last) dropTeam(info.teamId);
  return info;
}

/** @param {string} teamId */
export function markPaused(teamId, paused) {
  const t = getTeam(teamId);
  if (!t) return;
  t.paused = !!paused;
  saveOne(t);
}

/** @param {string} workerId @param {any} st */
export function releasePlot(workerId, st) {
  const t = teamByWorker(workerId);
  if (!t) return;
  const claim = t.claims?.[workerId];
  if (claim) {
    const rest = (st?.queue ?? []).slice(st?.qi ?? 0);
    if (rest.length) {
      t.loose ??= [];
      t.loose.push({ id: `${claim.id}:left`, center: claim.center, actions: rest, kind: "partial", open: true });
    } else t.done[claim.id] = true;
    delete t.claims[workerId];
  }
  saveOne(t);
}

// ---------- claims ----------

/**
 * @param {[number, number][] | undefined} ranges
 * @param {number} i
 */
function covers(ranges, i) {
  return (ranges ?? []).some(([a, b]) => i >= a && i < b);
}

/**
 * @param {[number, number][] | undefined} ranges
 * @param {number} lo
 * @param {number} hi
 */
function addRange(ranges, lo, hi) {
  const all = [...(ranges ?? []), [lo, hi]].sort((a, b) => a[0] - b[0]);
  /** @type {[number, number][]} */
  const out = [];
  for (const r of all) {
    const last = out[out.length - 1];
    if (!last || r[0] > last[1]) out.push([r[0], r[1]]);
    else last[1] = Math.max(last[1], r[1]);
  }
  return out;
}

/** @param {string} teamId @param {number} i */
export function passIndex(teamId, i) {
  const t = getTeam(teamId);
  if (!t || !Number.isFinite(i)) return;
  if (covers(t.passed, i)) return;
  t.passed = addRange(t.passed, i, i + 1);
  saveOne(t);
}

/**
 * Nearest free item, at least SEPARATION from a teammate's claim when one exists.
 * An item the caller already holds is returned as-is.
 * @param {string} teamId
 * @param {string} workerId
 * @param {V3} pos
 * @param {any[]} items
 * @param {(item: any) => number} [prefer]
 */
export function claimWork(teamId, workerId, pos, items, prefer = () => 0) {
  const t = getTeam(teamId);
  if (!t || t.closed) return undefined;
  t.claims ??= {};
  t.done ??= {};
  const held = t.claims[workerId];
  if (held && !t.done[held.id]) {
    const still = items.find((it) => it.id === held.id);
    if (still) return { ...held, item: still };
    // The strip is gone (already dug, or it was a stair). Drop it.
    t.done[held.id] = true;
    delete t.claims[workerId];
    saveOne(t);
  }
  const taken = new Set(Object.values(t.claims).map((/** @type {{id:string}} */ c) => c.id));
  const pool = items.filter((it) => it.open !== false && !t.done[it.id] && !taken.has(it.id));
  if (!pool.length) return undefined;
  const ranked = [...pool].sort((a, b) => prefer(a) - prefer(b) || horiz(a.center, pos) - horiz(b.center, pos));
  const best = prefer(ranked[0]);
  const tier = ranked.filter((it) => prefer(it) === best);
  const others = otherClaims(t, workerId).map((/** @type {{center:V3}} */ c) => c.center).filter(Boolean);
  const separated = tier.find((it) => others.every((c) => horiz(it.center, c) >= SEPARATION));
  const pick = separated ?? tier[0];
  const claim = {
    id: pick.id, center: pick.center, kind: pick.kind, side: pick.side, level: pick.level,
    lo: pick.lo, hi: pick.hi, hold: !!held?.hold && held.id === pick.id,
  };
  t.claims[workerId] = claim;
  t.history ??= [];
  t.history.push({ workerId, name: t.members.find((/** @type {{id:string}} */ m) => m.id === workerId)?.name, id: pick.id, kind: pick.kind, side: pick.side });
  if (t.history.length > 80) t.history.shift();
  saveOne(t);
  return { ...claim, item: pick };
}

/** @param {string} teamId @param {string} itemId */
export function markDone(teamId, itemId) {
  const t = getTeam(teamId);
  if (!t || !itemId) return;
  t.done[itemId] = true;
  for (const [id, c] of Object.entries(t.claims ?? {})) {
    if (c.id === itemId) delete t.claims[id];
  }
  saveOne(t);
}

/** @param {string} teamId @param {string} workerId */
export function currentClaim(teamId, workerId) {
  return getTeam(teamId)?.claims?.[workerId];
}

/** @param {string} teamId @param {string} workerId */
export function holdClaim(teamId, workerId, hold) {
  const t = getTeam(teamId);
  const c = t?.claims?.[workerId];
  if (!c) return;
  c.hold = !!hold;
  saveOne(t);
}

/** @param {string} teamId @param {string} exceptId */
export function otherHolds(teamId, exceptId) {
  const t = getTeam(teamId);
  if (!t) return false;
  return Object.keys(t.claims ?? {}).some((id) => id !== exceptId);
}

/** Another member still has this team's job loaded. @param {string} teamId @param {string} exceptId */
export function partnerLive(teamId, exceptId) {
  const t = getTeam(teamId);
  if (!t) return false;
  for (const m of t.members ?? []) {
    if (m.id === exceptId) continue;
    const e = loadedWorkers().find((w) => w.id === m.id);
    const job = e && getJSON(e, "crew:job", undefined);
    if (job?.teamId === teamId) return true;
  }
  return false;
}

/**
 * True once. The caller emits job_done and stops the team.
 * @param {string} teamId
 */
export function tryClose(teamId) {
  const t = getTeam(teamId);
  if (!t || t.closed) return false;
  t.closed = true;
  saveOne(t);
  return true;
}

/** @param {string} teamId */
export function isClosed(teamId) {
  return !!getTeam(teamId)?.closed;
}

/** @param {any} job @param {import("@minecraft/server").Dimension} dim @param {string} teamId */
export function rememberPct(job, dim, teamId) {
  const t = getTeam(teamId);
  if (!t || !job) return 0;
  const pct = job.type === "quarry" ? quarryPct(job, dim) : (t.pct ?? 0);
  t.pct = pct;
  saveOne(t);
  return pct;
}

/** Shared progress. Returns the 10% mark to emit, or undefined if this step is not a new mark. @param {string} teamId @param {number} pct */
export function progressMark(teamId, pct) {
  const t = getTeam(teamId);
  if (!t) return undefined;
  t.pct = pct;
  if (pct >= (t.pctMark ?? 0) + 10) {
    t.pctMark = pct - (pct % 10);
    saveOne(t);
    return t.pctMark;
  }
  saveOne(t);
  return undefined;
}

/** @param {any} job @param {import("@minecraft/server").Dimension} dim */
export function quarryPct(job, dim) {
  const total = job.geom?.total || 1;
  let done = 0;
  for (let i = 0; i < job.geom.total; i++) {
    const s = stepAt(job, i);
    if (!s.mine?.length) { done++; continue; }
    const id = dim.getBlock(s.mine[0])?.typeId ?? "minecraft:air";
    if (!id || id === "minecraft:air" || AIR.has(id) || passable(dim, s.mine[0])) done++;
  }
  return Math.floor((100 * done) / total);
}

// ---------- quarry strips ----------

/** @param {any} job @param {import("@minecraft/server").Dimension} dim @param {any} t @param {number} i */
function quarryNeeded(job, dim, t, i) {
  if (covers(t.passed, i)) return false;
  const s = stepAt(job, i);
  if (s.keep) return true;
  if (!s.mine?.length) return false;
  const id = dim.getBlock(s.mine[0])?.typeId ?? "minecraft:air";
  if (!id || AIR.has(id) || passable(dim, s.mine[0])) return false;
  return true;
}

/** Top incomplete layer only, in runs of CLAIM_RUN. @param {any} job @param {import("@minecraft/server").Dimension} dim */
export function quarryItems(job, dim) {
  const t = getTeam(job.teamId) ?? { passed: [] };
  const g = job.geom;
  const pre = g.pre ?? 0;
  const per = g.size.x * g.size.z;
  const total = g.total;
  /** @type {{lo:number, hi:number} | undefined} */
  let band;
  const bandNeeded = (lo, hi) => {
    for (let i = lo; i < hi && i < total; i++) if (quarryNeeded(job, dim, t, i)) return true;
    return false;
  };
  if (pre > 0) {
    for (let layer = 0; layer * per < pre; layer++) {
      const lo = layer * per;
      const hi = Math.min(pre, lo + per);
      if (bandNeeded(lo, hi)) { band = { lo, hi }; break; }
    }
  }
  if (!band) {
    for (let layer = 0; layer < g.D; layer++) {
      const lo = pre + layer * per;
      const hi = Math.min(total, lo + per);
      if (bandNeeded(lo, hi)) { band = { lo, hi }; break; }
    }
  }
  if (!band) return [];
  /** @type {any[]} */
  const items = [];
  for (let a = band.lo; a < band.hi; a += CLAIM_RUN) {
    const b = Math.min(band.hi, a + CLAIM_RUN);
    let sx = 0, sy = 0, sz = 0, n = 0, any = false;
    for (let i = a; i < b; i++) {
      if (!quarryNeeded(job, dim, t, i)) continue;
      any = true;
      const s = stepAt(job, i);
      const c = s.mine?.[0] ?? s.keep;
      if (c) { sx += c.x; sy += c.y; sz += c.z; n++; }
    }
    if (!any || !n) continue;
    items.push({ id: `q:${a}`, lo: a, hi: b, center: { x: sx / n, y: sy / n, z: sz / n }, kind: "strip", open: true });
  }
  return items;
}

/**
 * @param {any} rt
 * @returns {{action:"run", index:number} | {action:"wait"} | {action:"finish"}}
 */
export function quarryCursor(rt) {
  const t = getTeam(rt.job.teamId);
  if (!t) return { action: "finish" };
  if (t.closed) return { action: "finish" };
  for (let guard = 0; guard < 32; guard++) {
    const items = quarryItems(rt.job, rt.e.dimension);
    if (!items.length && !otherHolds(rt.job.teamId, rt.e.id)) return { action: "finish" };
    const hit = claimWork(rt.job.teamId, rt.e.id, floorV(rt.e.location), items);
    if (!hit) return otherHolds(rt.job.teamId, rt.e.id) ? { action: "wait" } : { action: "finish" };
    const live = getTeam(rt.job.teamId);
    for (let i = hit.lo; i < hit.hi; i++) {
      if (quarryNeeded(rt.job, rt.e.dimension, live, i)) return { action: "run", index: i };
    }
    markDone(rt.job.teamId, hit.id);
  }
  return otherHolds(rt.job.teamId, rt.e.id) ? { action: "wait" } : { action: "finish" };
}

// ---------- prospect ----------

/** @type {Map<string, any[]>} */
const prospectShape = new Map();

/** @param {any} job */
function prospectShapeOf(job) {
  const key = `${job.teamId}:${job.geom?.total}:${job.geom?.facing}:${job.geom?.anchor?.x}`;
  const hit = prospectShape.get(key);
  if (hit) return hit;
  /** @type {any[]} */
  const items = [];
  /** @type {number[]} */
  let shaft = [];
  const flushShaft = () => {
    for (let a = 0; a < shaft.length; a += CLAIM_RUN) {
      const slice = shaft.slice(a, a + CLAIM_RUN);
      const s = stepAt(job, slice[0]);
      const c = s.stand || s.treadAt || job.geom.anchor;
      items.push({ id: `shaft:${slice[0]}`, indices: slice, lo: slice[0], hi: slice[slice.length - 1] + 1, kind: "shaft", center: c });
    }
    shaft = [];
  };
  /** @type {Map<string, number[]>} */
  const trunks = new Map();
  /** @type {Map<string, {indices:number[], center:V3, side:string, level:number, j:number}>} */
  const branches = new Map();
  const g = job.geom;
  for (let i = 0; i < (g?.total ?? 0); i++) {
    const info = classifyProspect(job, i);
    if (info.kind === "shaft") { shaft.push(i); continue; }
    flushShaft();
    if (info.kind === "trunk") {
      const k = String(info.level);
      const arr = trunks.get(k) ?? [];
      arr.push(i);
      trunks.set(k, arr);
    } else if (info.kind === "branch") {
      const k = `${info.level}:${info.side}:${info.j}`;
      const row = branches.get(k) ?? { indices: [], center: info.center, side: info.side, level: info.level, j: info.j, bg: info.bg };
      row.indices.push(i);
      branches.set(k, row);
    }
  }
  flushShaft();
  for (const [level, indices] of trunks) {
    const ordered = [...indices].sort((a, b) => a - b);
    for (let a = 0; a < ordered.length; a += CLAIM_RUN) {
      const slice = ordered.slice(a, a + CLAIM_RUN);
      const s = stepAt(job, slice[0]);
      items.push({
        id: `trunk:${level}:${slice[0]}`, indices: slice, lo: Math.min(...slice), hi: Math.max(...slice) + 1,
        kind: "trunk", level: Number(level), center: s.mine?.[0] ?? s.stand ?? g.anchor,
      });
    }
  }
  for (const [id, row] of branches) {
    items.push({
      id: `br:${id}`, indices: row.indices, lo: Math.min(...row.indices), hi: Math.max(...row.indices) + 1,
      kind: "branch", side: row.side, level: row.level, j: row.j, bg: row.bg, center: row.center,
    });
  }
  prospectShape.set(key, items);
  if (prospectShape.size > 8) prospectShape.delete(prospectShape.keys().next().value);
  return items;
}

/** @param {any} job @param {number} i */
function classifyProspect(job, i) {
  const s = stepAt(job, i);
  if (s.treadAt) return { kind: "shaft", center: s.stand || s.treadAt };
  if (!s.mine?.length) return { kind: "skip" };
  const c = s.mine[0];
  for (const part of job.geom?.parts ?? []) {
    if (part.kind !== "branch" || !part.branch) continue;
    const bg = part.branch;
    const d = DIRS[bg.facing] ?? DIRS.east;
    const r = rightOf(d);
    const dx = c.x - bg.O.x, dz = c.z - bg.O.z;
    const f = dx * d.x + dz * d.z;
    const side = dx * r.x + dz * r.z;
    const j = Math.round(f - bg.n);
    const w = bg.w ?? 2;
    if (Math.abs(c.y - bg.ty) > 3) continue;
    if (j >= 0 && j < bg.L && side >= -0.1 && side < w - 0.1) return { kind: "trunk", level: part.y, j, center: c, bg };
    if (j >= -1 && side < -0.1) return { kind: "branch", side: "left", level: part.y, j: snapBranch(bg, j), center: c, bg };
    if (j >= -1 && side >= w - 0.1) return { kind: "branch", side: "right", level: part.y, j: snapBranch(bg, j), center: c, bg };
  }
  return { kind: "shaft", center: c };
}

/** @param {any} bg @param {number} j */
function snapBranch(bg, j) {
  const at = bg.branchAt ?? [];
  if (!at.length) return j;
  let best = at[0], bd = Math.abs(j - at[0]);
  for (const n of at) if (Math.abs(j - n) < bd) { best = n; bd = Math.abs(j - n); }
  return best;
}

/** Trunk dug through the junction and two blocks past it. @param {import("@minecraft/server").Dimension} dim @param {any} bg @param {number} j */
function trunkOpen(dim, bg, j) {
  if (!bg) return false;
  const d = DIRS[bg.facing] ?? DIRS.east;
  const r = rightOf(d);
  const w = bg.w ?? 2;
  for (const jx of [j, j + 1, j + 2]) {
    if (jx < 0 || jx >= bg.L) continue;
    for (let s = 0; s < w; s++) {
      const p = { x: bg.O.x + d.x * (bg.n + jx) + r.x * s, y: bg.ty, z: bg.O.z + d.z * (bg.n + jx) + r.z * s };
      const id = dim.getBlock(p)?.typeId ?? "minecraft:air";
      if (id && !AIR.has(id) && !passable(dim, p)) return false;
    }
  }
  return true;
}

/** @param {any} t @param {any} job */
function helperOnShaft(t, job) {
  const a = job.geom?.anchor;
  if (!a) return false;
  for (const m of t.members ?? []) {
    if (m.lead) continue;
    const e = loadedWorkers().find((w) => w.id === m.id);
    if (!e) continue;
    const p = floorV(e.location);
    if (Math.max(Math.abs(p.x - a.x), Math.abs(p.z - a.z)) <= 1) return true;
  }
  return false;
}

/** @param {any} rt */
export function prospectCursor(rt) {
  const t = getTeam(rt.job.teamId);
  if (!t) return { action: "finish" };
  if (t.closed) return { action: "finish" };
  if ((rt.st?.teamQuota || t.quotaHit) && !(rt.st?.q?.length)) return { action: "finish" };
  const lead = isLead(rt.job.teamId, rt.e.id);
  const helperOnly = t.members.length > 1 && !lead;
  const onShaft = helperOnShaft(t, rt.job);
  const shape = prospectShapeOf(rt.job);
  const claims = t.claims ?? {};
  /** @type {any[]} */
  const items = [];
  for (const it of shape) {
    const undone = (it.indices ?? []).filter((/** @type {number} */ i) => !covers(t.passed, i));
    if (!undone.length) continue;
    let open = true;
    if (it.kind === "shaft") {
      open = !onShaft && !Object.values(claims).some((/** @type {any} */ c) => c.kind === "shaft" && c.id !== claims[rt.e.id]?.id);
      if (helperOnly) open = false;
    } else if (it.kind === "trunk") {
      const held = Object.values(claims).some((/** @type {any} */ c) => c.kind === "trunk" && c.level === it.level && c.id !== claims[rt.e.id]?.id);
      open = !held;
      if (helperOnly) open = false;
    } else if (it.kind === "branch") {
      open = trunkOpen(rt.e.dimension, it.bg, it.j);
    }
    items.push({ ...it, open });
  }
  const prefer = (/** @type {any} */ it) => {
    if (lead) {
      if (it.kind === "shaft") return 0;
      if (it.kind === "trunk") return 1;
      if (it.side === "left") return 2;
      return 3;
    }
    if (it.side === "right") return 0;
    if (it.side === "left") return 1;
    return 5;
  };
  for (let guard = 0; guard < 16; guard++) {
    const hit = claimWork(rt.job.teamId, rt.e.id, floorV(rt.e.location), items, prefer);
    if (!hit) {
      const pending = items.some((it) => !t.done[it.id]);
      if (pending || otherHolds(rt.job.teamId, rt.e.id)) return { action: "wait" };
      return { action: "finish" };
    }
    const live = getTeam(rt.job.teamId);
    const idx = (hit.item.indices ?? []).find((/** @type {number} */ i) => !covers(live.passed, i));
    if (idx === undefined) { markDone(rt.job.teamId, hit.id); continue; }
    return { action: "run", index: idx };
  }
  return { action: "wait" };
}

/** @param {string} teamId @param {any} deposit */
export function markEntrance(teamId, deposit) {
  const t = getTeam(teamId);
  if (!t) return;
  t.entranceReady = true;
  if (deposit) t.deposit = deposit;
  saveOne(t);
}

/** @param {string} teamId */
export function entranceReady(teamId) {
  return !!getTeam(teamId)?.entranceReady;
}

/** @param {any} rt */
export function syncDeposit(rt) {
  const dep = getTeam(rt.job?.teamId)?.deposit;
  if (dep) rt.job.deposit = dep;
}

/** @param {any} job */
export function besideEntrance(job) {
  const a = job.geom.anchor;
  const d = DIRS[job.geom.facing] ?? DIRS.east;
  const r = rightOf(d);
  return { x: a.x - d.x * 2 + r.x * 2, y: a.y, z: a.z - d.z * 2 + r.z * 2 };
}

/** @param {string} teamId */
export function addQuota(teamId) {
  const t = getTeam(teamId);
  if (!t) return { got: 0, hit: false };
  t.quotaGot = (t.quotaGot ?? 0) + 1;
  if (t.quota && t.quotaGot >= t.quota) t.quotaHit = true;
  saveOne(t);
  return { got: t.quotaGot, hit: !!t.quotaHit };
}

/** @param {string} teamId */
export function quotaState(teamId) {
  const t = getTeam(teamId);
  return { got: t?.quotaGot ?? 0, hit: !!t?.quotaHit, ore: t?.quotaOre, quota: t?.quota };
}

/**
 * Claims every connected ore cell (cap 32) for this worker.
 * Returns false when another worker already owns this cell.
 * @param {string} teamId
 * @param {string} workerId
 * @param {V3} origin
 * @param {import("@minecraft/server").Dimension} dim
 * @param {any} job
 */
export function claimVein(teamId, workerId, origin, dim, job) {
  const t = getTeam(teamId);
  if (!t) return true;
  t.veins ??= {};
  const k0 = cellKey(origin);
  if (t.veins[k0] && t.veins[k0] !== workerId) return false;
  const seen = new Set([k0]);
  /** @type {V3[]} */
  const q = [origin];
  let n = 0;
  const ORE = /_ore$|ancient_debris/;
  while (q.length && n < 32) {
    const c = /** @type {V3} */ (q.pop());
    const id = dim.getBlock(c)?.typeId ?? "";
    if (!ORE.test(id)) continue;
    if (supportsTeammate(t, workerId, c)) continue;
    t.veins[cellKey(c)] = workerId;
    n++;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const npos = { x: c.x + dx, y: c.y + dy, z: c.z + dz };
      const nk = cellKey(npos);
      if (seen.has(nk)) continue;
      seen.add(nk);
      q.push(npos);
    }
  }
  saveOne(t);
  return t.veins[k0] === workerId;
}

/** @param {string} teamId @param {V3} c @param {string} workerId */
export function veinOwner(teamId, c, workerId) {
  const owner = getTeam(teamId)?.veins?.[cellKey(c)];
  if (!owner || owner === workerId) return undefined;
  return owner;
}

/** @param {any} t @param {string} workerId @param {V3} c */
function supportsTeammate(t, workerId, c) {
  for (const m of t.members ?? []) {
    if (m.id === workerId) continue;
    const e = loadedWorkers().find((w) => w.id === m.id);
    if (!e) continue;
    const p = floorV(e.location);
    if (c.x === p.x && c.z === p.z && c.y >= p.y - 1 && c.y <= p.y + 1) return true;
  }
  return false;
}

// ---------- plots ----------

/** @param {string} teamId @param {string} workerId */
export function heldActions(teamId, workerId) {
  const t = getTeam(teamId);
  const claim = t?.claims?.[workerId];
  if (!claim || t.done[claim.id]) return undefined;
  return claim.actions;
}

/** @param {string} teamId @param {string} workerId @param {V3} pos */
export function takeLoose(teamId, workerId, pos) {
  const t = getTeam(teamId);
  if (!t?.loose?.length) return undefined;
  const items = t.loose.map((/** @type {any} */ it) => ({ ...it, open: true }));
  const hit = claimWork(teamId, workerId, pos, items);
  if (!hit) return undefined;
  t.loose = t.loose.filter((/** @type {any} */ it) => it.id !== hit.id);
  const claim = t.claims[workerId];
  if (claim) claim.actions = hit.item.actions;
  saveOne(t);
  return hit.item.actions;
}

/** @param {string} teamId @param {string} workerId @param {any[]} actions */
export function rememberActions(teamId, workerId, actions) {
  const t = getTeam(teamId);
  const c = t?.claims?.[workerId];
  if (!c) return;
  c.actions = actions;
  saveOne(t);
}

/** @param {string} teamId @param {number} ticks */
export function sharedWatch(teamId, ticks) {
  const t = getTeam(teamId);
  if (!t) return ticks;
  if (typeof t.watch !== "number" || t.watch <= 0) t.watch = ticks;
  else t.watch = Math.max(0, t.watch - 1);
  saveOne(t);
  return Math.max(1, t.watch);
}

/** @param {string} teamId */
export function clearWatch(teamId) {
  const t = getTeam(teamId);
  if (!t) return;
  t.watch = 0;
  saveOne(t);
}

// ---------- spoil ----------

/** @param {string} teamId @param {string} id @param {number} n */
export function rememberSpoil(teamId, id, n) {
  const t = getTeam(teamId);
  if (!t || n <= 0) return;
  t.spoil ??= {};
  const total = Object.values(t.spoil).reduce((a, b) => a + /** @type {number} */ (b), 0);
  const add = Math.min(n, Math.max(0, SPOIL_CAP - total));
  if (add <= 0) return;
  t.spoil[id] = (t.spoil[id] ?? 0) + add;
  saveOne(t);
}

/** @param {string} teamId @param {string[]} prefer @returns {string | undefined} */
export function takeSpoil(teamId, prefer) {
  const t = getTeam(teamId);
  if (!t?.spoil) return undefined;
  const ids = [...prefer, ...Object.keys(t.spoil)];
  for (const id of ids) {
    if ((t.spoil[id] ?? 0) > 0) {
      t.spoil[id]--;
      if (t.spoil[id] <= 0) delete t.spoil[id];
      saveOne(t);
      return id;
    }
  }
  return undefined;
}

// ---------- ticking area ----------

/** @param {any} job */
export function areaBox(job) {
  const m = AREA_MARGIN;
  const g = job.geom;
  if (g?.min && g?.max) {
    return { x1: g.min.x - m, y1: Math.max(-64, g.min.y - m), z1: g.min.z - m, x2: g.max.x + m, y2: g.max.y + m, z2: g.max.z + m };
  }
  if (job.box?.min && job.box?.max) {
    const a = job.box.min, b = job.box.max;
    return { x1: a.x - m, y1: Math.max(-64, a.y - 2), z1: a.z - m, x2: b.x + m, y2: b.y + m, z2: b.z + m };
  }
  const a = g?.anchor ?? { x: 0, y: 64, z: 0 };
  const r = (g?.range ?? 16) + m;
  return { x1: a.x - r, y1: Math.max(-64, (g?.ty ?? a.y) - m), z1: a.z - r, x2: a.x + r, y2: a.y + m, z2: a.z + r };
}

/** @param {string} teamId */
export const teamAreaName = (teamId) => `crew_team_${teamId}`;

/** @param {string} name */
function rememberArea(name) {
  const names = getJSON(world, AREAS, []);
  if (!names.includes(name)) {
    names.push(name);
    setJSON(world, AREAS, names);
  }
}

/** @param {import("@minecraft/server").Dimension} dim @param {string} teamId */
export function removeTeamArea(dim, teamId) {
  const name = teamAreaName(teamId);
  try { dim.runCommand(`tickingarea remove ${name}`); } catch { /* already gone */ }
  const t = getTeam(teamId);
  for (const m of t?.members ?? []) {
    if (m.jobId) {
      try { dim.runCommand(`tickingarea remove crew_${m.jobId}`); } catch { /* already gone */ }
    }
  }
}

/**
 * Drop teams whose members are all gone, and remove a stale crew_team_* name.
 * @param {import("@minecraft/server").Dimension} dim
 */
export function scrub(dim) {
  const map = readAll();
  const known = new Set(Object.values(getRegistry()).map((/** @type {{id?:string}} */ r) => r.id));
  for (const e of loadedWorkers()) known.add(e.id);
  let changed = false;
  for (const id of Object.keys(map)) {
    const t = map[id];
    t.members = (t.members ?? []).filter((/** @type {{id:string}} */ m) => known.has(m.id));
    if (!t.members.length) {
      try { dim.runCommand(`tickingarea remove ${teamAreaName(id)}`); } catch { /* already gone */ }
      delete map[id];
      changed = true;
    }
  }
  if (changed) writeAll(map);
  const live = new Set(Object.keys(readAll()).map(teamAreaName));
  const names = getJSON(world, AREAS, []);
  /** @type {string[]} */
  const keep = [];
  for (const name of names) {
    if (live.has(name)) keep.push(name);
    else {
      try { dim.runCommand(`tickingarea remove ${name}`); } catch { /* already gone */ }
    }
  }
  if (keep.length !== names.length) setJSON(world, AREAS, keep);
}

/**
 * One shared box, or a per-worker circle if the box is refused.
 * @param {any} rt
 * @returns {boolean} true when this call handled the area
 */
export function keepTeamLoaded(rt) {
  const id = rt.job?.teamId;
  if (!id) return false;
  if (--rt.areaIn > 0) return true;
  rt.areaIn = 40;
  const dim = rt.e.dimension;
  const name = teamAreaName(id);
  const t = getTeam(id);
  if (t?.areaOk) return true;
  const box = areaBox(rt.job);
  let placed = false;
  try {
    const r = dim.runCommand(`tickingarea add ${box.x1} ${box.y1} ${box.z1} ${box.x2} ${box.y2} ${box.z2} ${name}`);
    placed = !!(r && r.successCount > 0);
  } catch {
    placed = false;
  }
  if (placed) {
    if (t) { t.areaOk = true; t.areaName = name; saveOne(t); }
    rememberArea(name);
    rt.job.tickingArea = true;
    rt.area = floorV(rt.e.location);
    return true;
  }
  // Fallback: a following circle whose name cannot clash with the other member.
  const at = floorV(rt.e.location);
  if (rt.area && Math.hypot(rt.area.x - at.x, rt.area.y - at.y, rt.area.z - at.z) < 24) return true;
  try {
    if (rt.area || rt.job.tickingArea) dim.runCommand(`tickingarea remove crew_${rt.job.id}`);
  } catch { /* not there */ }
  try {
    const r = dim.runCommand(`tickingarea add circle ${at.x} ${at.y} ${at.z} 2 crew_${rt.job.id} true`);
    if (r.successCount > 0) {
      rt.job.tickingArea = true;
      rt.area = at;
      if (t?.members) {
        const row = t.members.find((/** @type {{id:string}} */ m) => m.id === rt.e.id);
        if (row) row.jobId = rt.job.id;
        saveOne(t);
      }
    }
  } catch { /* limit hit; the job still runs while a player is near */ }
  return true;
}

// ---------- status ----------

/** @param {string} type */
export function jobLabel(type) {
  return ({
    quarry: "quarry", prospect: "mine", forest: "forest", field: "field",
    flatten: "flatten", fill: "fill", clear_site: "build site", trench: "trench",
    moat: "moat", terrace: "terrace", path: "path",
    collect_skipped: "leftover blocks", scout: "scout",
  })[type] ?? type;
}

/** @param {string} facing @param {string | undefined} side */
export function sideWord(facing, side) {
  if (side !== "left" && side !== "right") return undefined;
  const d = DIRS[facing] ?? DIRS.east;
  const r = rightOf(d);
  const v = side === "right" ? r : { x: -r.x, z: -r.z };
  if (v.x > 0) return "east";
  if (v.x < 0) return "west";
  if (v.z > 0) return "south";
  return "north";
}

/**
 * @param {import("@minecraft/server").Entity} e
 * @param {any} job
 * @param {any} st
 */
export function statusLine(e, job, st) {
  const t = job?.teamId ? getTeam(job.teamId) : undefined;
  if (!t || t.members.length < 2) return undefined;
  const names = t.members.map((/** @type {{name:string}} */ m) => m.name);
  const other = names.filter((n) => n !== meta(e).name).join(" and ") || names.join(" and ");
  const pct = t.pct ?? t.pctMark ?? 0;
  const claim = t.claims?.[e.id];
  const phase = st?.phase;
  let doing = "working";
  if (phase === "to_deposit" || phase === "wait_deposit" || phase === "dump") doing = "dropping off";
  else if (phase === "wait_tool" || phase === "fetch_tool" || phase === "fetch_smith" || st?.needTool) doing = "fetching a tool";
  else if (phase === "travel_in" || phase === "return") doing = "walking in";
  else if (phase === "entrance") doing = "building the entrance";
  else if (claim?.kind === "branch") doing = `cutting the ${sideWord(job.geom?.facing, claim.side) ?? claim.side} side`;
  else if (st?.q?.some((/** @type {any} */ c) => c.v)) doing = "following a vein";
  else doing = "cutting";
  const title = job.type === "quarry" ? "Quarry" : job.type === "prospect" ? "Prospect" : job.type === "forest" ? "Forest" : job.type === "field" ? "Field"
    : jobLabel(job.type).replace(/^./, (c) => c.toUpperCase());
  const quota = job.type === "prospect" && t.quota ? `, quota ${t.quotaGot ?? 0}/${t.quota} ${t.quotaOre}` : "";
  const paused = t.paused ? " paused" : "";
  if (job.type === "forest" || job.type === "field") return `${title}${paused} · ${names.join(" and ")}, ${doing === "cutting" ? "cutting" : doing}`;
  return `${title} ${pct}%${paused} with ${other}, ${doing}${quota}`;
}

/** Short roster line. @param {any} job @param {any} st */
export function shortLine(job, st) {
  const t = job?.teamId ? getTeam(job.teamId) : undefined;
  if (!t) return undefined;
  const names = t.members.map((/** @type {{name:string}} */ m) => m.name).join(" and ");
  const pct = t.pct ?? 0;
  const title = job.type === "quarry" ? "Quarry" : job.type === "prospect" ? "Prospect" : job.type === "forest" ? "Forest" : job.type === "field" ? "Field" : jobLabel(job.type);
  if (t.paused && st?.phase !== "working") return `${title} ${job.type === "forest" || job.type === "field" ? "" : pct + "% "}paused · ${names}`.replace("  ", " ");
  if (job.type === "forest" || job.type === "field") return `${title} · ${names}`;
  return `${title} ${pct}% · ${names}`;
}

/** @param {any} job */
export function eventFields(job) {
  if (!job?.teamId) return {};
  const t = getTeam(job.teamId);
  if (!t) return { team: job.teamId };
  return { team: t.id, members: t.members.map((/** @type {{name:string}} */ m) => m.name) };
}

/**
 * Shareable jobs this idle worker could join. The caller checks the role.
 * @param {any} by
 * @param {import("@minecraft/server").Entity} helper
 * @returns {{name:string, type:string}[]}
 */
export function joinable(by, helper) {
  /** @type {{name:string, type:string}[]} */
  const out = [];
  const seen = new Set();
  for (const w of loadedWorkers()) {
    if (w.id === helper.id) continue;
    if (!canCommand(by, meta(w))) continue;
    const live = getJSON(w, "crew:job", undefined);
    const paused = getJSON(w, "crew:paused", undefined)?.job;
    const job = (live && live.type !== "rest" && isShareable(live.type)) ? live : (isShareable(paused?.type) ? paused : undefined);
    if (!job) continue;
    const t = job.teamId ? getTeam(job.teamId) : undefined;
    const n = t ? t.members.length : 1;
    if (n >= TEAM_MAX) continue;
    const lead = t?.members?.find((/** @type {{lead?:boolean}} */ m) => m.lead) ?? t?.members?.[0];
    if (t && lead && lead.id !== w.id) continue;
    const name = meta(w).name;
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ name, type: job.type });
  }
  return out;
}

/**
 * Idle workers of the lead's role that this player can command.
 * @param {any} by
 * @param {import("@minecraft/server").Entity} lead
 */
export function helperChoices(by, lead) {
  const role = roleOf(lead);
  const t = teamByWorker(lead.id);
  /** @type {{id:string, name:string}[]} */
  const out = [];
  for (const w of loadedWorkers()) {
    if (w.id === lead.id) continue;
    if (roleOf(w) !== role) continue;
    if (!canCommand(by, meta(w))) continue;
    const job = getJSON(w, "crew:job", undefined);
    if (job && job.type !== "rest") continue;
    if (t?.members.some((/** @type {{id:string}} */ m) => m.id === w.id)) continue;
    out.push({ id: w.id, name: meta(w).name });
  }
  return out;
}
