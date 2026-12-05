// One entry point for every order, whoever gives it: the worker menu, a slash command, the
// server console, or (Phase 2) an LLM bridge. Orders are plain objects:
//   { worker: "Digby", job: "quarry", params: { from, to, facing, deposit, keep, clear_above } }
import { JOBS, roleRefusal, roleTakes, validate } from "./catalog.js";
import { fmt, getJSON, setJSON } from "./util.js";
import { getRegistry, resolvePlace } from "./store.js";
import { canCommand, findWorker, loadedWorkers, meta, roleOf } from "./workers.js";
import { isResting, keepUp, pausedJob, resumeJob, startJob, stopJob, statusText, tagTeam } from "./runner.js";
import { TEAM_MAX, addMember, cloneJob, ensureTeam, isShareable, jobLabel, markPaused, teamByWorker } from "./team.js";
import { SIEVE, linkSieve, pauseSieve, resumeSieve, sieveStatusLine } from "./sift.js";
import { FORGE, linkForge, smithStatusLine } from "./smith.js";
import { bedAt, bedClaimedBy, bedSafety, bedside, chestNear, getHome, setHome } from "./life.js";
import { getSeen, peopleOf, queueOrder, rosterOf } from "./settlement.js";

/** A loaded worker by its entity id. @param {string} id */
const loadedWorkersById = (id) => loadedWorkers().find((w) => w.id === id);
/** Is this id a worker the registry still knows (loaded or not)? @param {string} id */
const isKnownWorker = (id) => Object.values(getRegistry()).some((r) => r.id === id);
import { kit } from "./tools.js";
import { inGuard, prospectGeom } from "./plans.js";
import { branchLevels, buildEntrance, guardOf, homeEntrance, levelText, mineTitle } from "./prospect.js";
import { CLEAR_ABOVE_MAX, layersAbove } from "./blocks.js";
import { quarryGeom } from "./plans.js";
import { HOLD_AFTER_ORDER, isHomeChest, isSettlementChest, roundJob, supplyJob } from "./hauler.js";
import { earthLabel, earthWaiting, isEarth } from "./earthworks.js";
import { collectOrder, lanesFor, splitHarvest, writeSkipped } from "./loose.js";

/** @typedef {import("./store.js").Commander} Commander */

const newId = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/**
 * @param {Commander} by
 * @param {{worker?: string, job?: string, params?: Record<string, any>, internal?: boolean}} order  internal: from the add-on itself (and tests), may run hidden jobs
 * @returns {{ok: boolean, message: string}}
 */
export function dispatch(by, order) {
  const r = dispatchOne(by, order);
  // a Hauler called somewhere stays there a minute before its routine takes it back to the depot
  if (r.ok && ["come", "go_home", "drop_off"].includes(String(order.job))) {
    const e = findWorker(String(order.worker ?? ""));
    if (e && roleOf(e) === "Hauler") e.setDynamicProperty("crew:hold", HOLD_AFTER_ORDER);
  }
  return r;
}

/** @param {Commander} by @param {{worker?: string, job?: string, params?: Record<string, any>, internal?: boolean}} order @returns {{ok: boolean, message: string}} */
function dispatchOne(by, order) {
  const name = String(order.worker ?? "").trim();
  if (!name) return { ok: false, message: "Which worker? Give its name." };
  const e = findWorker(name);
  if (!e) {
    const known = getRegistry()[name.toLowerCase()];
    return { ok: false, message: known ? `${known.name} isn't loaded right now (too far from any player).` : `No worker called '${name}'. Try /crew:workers.` };
  }
  const m = meta(e);
  if (!canCommand(by, m)) return { ok: false, message: `${m.name} only takes orders from ${m.ownerName} and the players they allow.` };

  const v = validate(String(order.job ?? "").trim(), order.params ?? {});
  if (!v.ok) return { ok: false, message: v.error };
  // hidden jobs (the branch mine, kept for prospecting) only run from internal orders, never a player's
  if (JOBS[v.job].hidden && !order.internal) return { ok: false, message: v.job === "branch_mine" ? "Branch mines aren't offered any more: the Miner's prospecting (coming next) will dig them on its own." : `Unknown job '${v.job}'.` };
  // decision 32: each role takes only its own jobs
  if (!roleTakes(v.job, roleOf(e))) return { ok: false, message: roleRefusal(m.name, roleOf(e), v.job) };
  const p = v.params;
  const byRef = { id: by.id, name: by.name, console: !!by.console };
  // an order that gives it something to do wakes it, and at night it stays up to do it
  // (go_home isn't here on purpose: sent at night, the worker walks home and the routine puts it to bed)
  if (["come", "drop_off", "resume", "quarry", "branch_mine", "prospect", "forest", "field", "haul", "haul_now", "supply", "smith", "collect_skipped", "scout"].includes(v.job) || isEarth(v.job)) keepUp(e);
  const hauler = roleOf(e) === "Hauler";
  if (hauler && ["resume", "haul_now", "round", "supply"].includes(v.job)) e.setDynamicProperty("crew:hold", undefined);

  switch (v.job) {
    case "stop":
      e.setDynamicProperty("crew:autoResume", undefined); // a player's stop isn't picked back up in the morning
      pauseSieve(e);
      // a stopped Hauler starts no rounds by itself until Continue or Do a round now
      if (hauler) e.setDynamicProperty("crew:haulOff", true);
      if (roleOf(e) === "Smith") e.setDynamicProperty("crew:smithOff", true);
      const crew = teamByWorker(e.id);
      if (order.teamPause && crew && crew.members.length > 1) return pauseTeamJob(by, e);
      if (crew && crew.members.length > 1 && !crew.paused) e.setDynamicProperty("crew:teamLeave", 1);
      else if (crew) markPaused(crew.id, true);
      const info = stopJob(e, `stopped by ${by.name}.`);
      if (info && !info.last) return { ok: true, message: `${info.name} left the ${jobLabel(info.type)}; ${info.other} is still on it (${info.pct}%).` };
      return { ok: true, message: `${m.name} stopped.` };
    case "set_home": {
      const dim = e.dimension;
      const bed = bedAt(dim, p.bed);
      if (!bed) return { ok: false, message: `There's no bed at ${fmt(p.bed)}.` };
      const owner = bedClaimedBy(dim.id, bed);
      if (owner && owner !== e.id) {
        const other = loadedWorkersById(owner);
        if (other || isKnownWorker(owner)) return { ok: false, message: `That bed already belongs to ${other ? meta(other).name : "another worker"}.` };
      }
      const chest = p.chest ?? chestNear(dim, bed.head, 8);
      if (p.chest && !dim.getBlock(p.chest)?.getComponent("minecraft:inventory")) return { ok: false, message: `There's no chest or barrel at ${fmt(p.chest)}.` };
      setHome(e, { dim: dim.id, head: bed.head, foot: bed.foot, chest });
      const s = bedSafety(dim, { dim: dim.id, head: bed.head, foot: bed.foot });
      const chestWords = chest ? `The chest at ${fmt(chest)} is its home chest: it drops off there and restocks torches, food and tools from it each morning.` : "There's no chest or barrel within 8 blocks, so it has no home chest yet (place one and set its home again).";
      return { ok: true, message: `${m.name} now lives at the bed at ${fmt(bed.head)}. ${chestWords} ${s.safe ? "The bed is safe." : `The bed isn't safe: ${s.why}. It will sleep badly there.`}` };
    }
    case "clear_home":
      setHome(e, undefined);
      return { ok: true, message: `${m.name} no longer has a home. It will sleep wherever it is at night.` };
    case "status":
      return { ok: true, message: `${m.name} (${roleOf(e)}): ${statusText(e)}${sieveStatusLine(e)}${smithStatusLine(e)}` };
    case "smith": {
      const block = e.dimension.getBlock(p.at);
      if (block?.typeId !== FORGE) return { ok: false, message: `There's no forge at ${fmt(p.at)}. Place one, put fuel in a chest on top, and a chest underneath for what it makes.` };
      if ((p.action === "craft" || p.action === "repair") && !p.item) return { ok: false, message: `${m.name} needs to know what to ${p.action}.` };
      e.setDynamicProperty("crew:smithOff", undefined);
      linkForge(e, p.at);
      const doing = p.action === "craft" ? `make ${p.count ?? 1} ${p.tier ? p.tier + " " : ""}${p.item}` : p.action === "repair" ? `repair ${p.item}` : p.action === "smelt" ? `smelt ${p.count ?? 1} ${p.item || "ore"}` : "smelt ore and keep a couple of wooden tools for each worker";
      startJob(e, { type: "smith", id: newId(), by: byRef, at: p.at, action: p.action ?? "stock", item: p.item, tier: p.tier, count: p.count ?? 1 });
      return { ok: true, message: `${m.name} will ${doing} at the forge at ${fmt(p.at)}. Fuel goes in the chest on top. What it makes goes in the chest underneath.` };
    }
    case "sift": {
      const block = e.dimension.getBlock(p.at);
      if (block?.typeId !== SIEVE) return { ok: false, message: `There's no sieve at ${fmt(p.at)}. Place one, put a chest of gravel, sand, dirt, or soul sand on top, and a chest underneath.` };
      stopJob(e, undefined);
      linkSieve(e, p.at);
      return { ok: true, message: `${m.name} will keep sifting at ${fmt(p.at)} while it's on duty. Gravel, sand, dirt, and soul sand go in the chest on top; the finds come out in the chest underneath. It sleeps at night and picks this up in the morning. Redstone runs that sieve even while it sleeps.` };
    }
    case "come": {
      if (p.at !== undefined) {
        const spot = depositFor(by, p.at, e.dimension.id);
        if (typeof spot === "string") return { ok: false, message: spot };
        if (p.dimension && p.dimension !== e.dimension.id) spot.dim = p.dimension;
        if (spot.dim !== e.dimension.id) return { ok: false, message: `${p.label ?? spot.label} is in another dimension from ${m.name}.` };
        const label = p.label ?? (typeof p.at === "string" ? spot.label : `the spot at ${fmt(spot)}`);
        startJob(e, { type: "come", id: newId(), by: byRef, at: spot, label, beside: true });
        return { ok: true, message: `${m.name} is on the way to ${label}.` };
      }
      const target = p.to ?? (by.console ? undefined : by.name);
      if (!target) return { ok: false, message: "come needs 'to' (a player name) when sent from the console." };
      startJob(e, { type: "come", id: newId(), by: byRef, target: { name: target } });
      return { ok: true, message: `${m.name} is on the way to ${target}.` };
    }
    case "go_home": {
      const home = getHome(e);
      if (!home) return { ok: true, message: `${m.name} has no home, so it stays where it is.` };
      if (home.dim !== e.dimension.id) return { ok: false, message: `${m.name}'s home is in another dimension.` };
      const b = bedside(e.dimension, home);
      startJob(e, { type: "come", id: newId(), by: byRef, at: { ...b, dim: home.dim }, label: "home" });
      return { ok: true, message: `${m.name} is going home.` };
    }
    case "resume": {
      const live = getJSON(e, "crew:job", undefined);
      if (isEarth(live?.type) && earthWaiting(e)) {
        e.setDynamicProperty("crew:earthKick", true);
        return { ok: true, message: `${m.name} is going back to the ${earthLabel(live.type)}.` };
      }
      const paused = pausedJob(e);
      const siftLine = resumeSieve(e);
      if (hauler) {
        e.setDynamicProperty("crew:haulOff", undefined);
        if (!paused) return { ok: true, message: `${m.name} is back on its rounds.${siftLine ? ` ${siftLine}` : ""}` };
      }
      if (roleOf(e) === "Smith") {
        e.setDynamicProperty("crew:smithOff", undefined);
        if (!paused) return { ok: true, message: `${m.name} is back at the forge.` };
      }
      if (!paused && !siftLine) return { ok: false, message: `${m.name} has no stopped job to continue.` };
      if (paused) {
        resumeJob(e); // any role finishes what it already started (workers converted to Diggers keep their old digs)
        const pctBit = paused.pct == null ? "" : ` (${paused.pct}% done)`;
        return { ok: true, message: `${m.name} is going back to the ${paused.name}${pctBit}.${siftLine ? ` ${siftLine}` : ""}` };
      }
      if (isResting(e)) stopJob(e, undefined);
      return { ok: true, message: siftLine };
    }
    case "drop_off": {
      if (hauler && p.deposit === undefined) {
        // a Hauler drops off at the depot (sorted, like the end of a round), never a home chest
        const r = roundJob(e, "extra", []);
        if (!r.ok) return r;
        startJob(e, r.job);
        return { ok: true, message: `${m.name} is taking what it carries to the depot.` };
      }
      const home = getHome(e);
      const homeChest = home?.chest ? { ...home.chest, dim: home.dim, label: `its home chest at ${fmt(home.chest)}` } : undefined;
      const dep = p.deposit === undefined ? getJSON(e, "crew:lastDeposit", undefined) ?? homeChest : depositFor(by, p.deposit, e.dimension.id);
      if (!dep) return { ok: false, message: `Where to? ${m.name} hasn't dropped off anywhere yet, so give a place or chest.` };
      if (typeof dep === "string") return { ok: false, message: dep };
      if (dep.dim !== e.dimension.id) return { ok: false, message: `${dep.label} is in another dimension from ${m.name}.` };
      if (hauler && isHomeChest(dep)) return { ok: false, message: `That's a worker's home chest: Haulers leave home chests alone. Pick another chest, or Drop off with no chest to use the depot.` };
      if (!hauler) setJSON(e, "crew:lastDeposit", dep);
      startJob(e, { type: "drop_off", id: newId(), by: byRef, deposit: dep });
      return { ok: true, message: `${m.name} is taking what it carries to ${dep.label}.` };
    }
    case "quarry":
    case "branch_mine": {
      const inv = e.getComponent("minecraft:inventory")?.container;
      if (!inv || !kit(inv).length) return { ok: false, message: `${m.name} has no tools. Crouch and use it to add a pickaxe.` };
      const dep = depositFor(by, p.deposit, e.dimension.id);
      if (typeof dep === "string") return { ok: false, message: dep };
      if (dep.dim !== e.dimension.id) return { ok: false, message: `${dep.label} is in another dimension from ${m.name}.` };
      if (v.job === "quarry" && p.clear_above) {
        // measure what's over the box now, so the hills and trees on it come off first
        const g0 = p.geom;
        const h = layersAbove(e.dimension, g0.min, g0.max);
        if (h.unloaded) return { ok: false, message: `The area over the quarry isn't loaded right now, so ${m.name} can't measure what to clear above it. Go closer and try again.` };
        if (!h.open) return { ok: false, message: `There's more than ${CLEAR_ABOVE_MAX} blocks of ground over that quarry (is it underground?). Turn off "Clear above" or plan it at the surface.` };
        p.geom = quarryGeom(g0.anchor, g0.facing, g0.L, g0.W, g0.D, h.up);
      }
      setJSON(e, "crew:lastDeposit", dep);
      const job = { type: v.job, id: newId(), by: byRef, geom: p.geom, keep: p.keep, deposit: dep };
      startJob(e, job);
      setJSON(e, "crew:paused", undefined); // a new dig replaces any stopped one
      const g = p.geom;
      const what = v.job === "quarry"
        ? `${g.L}x${g.W} quarry, ${g.D} deep, from ${fmt(g.anchor)} heading ${g.facing}${g.up ? `, first clearing ${g.up} layer${g.up === 1 ? "" : "s"} above it` : ""}`
        : `branch mine from ${fmt(g.anchor)} heading ${g.facing} at Y ${g.ty}: ${g.L}-block trunk ${g.w ?? 2} wide, ${g.branchAt.length * 2} branches of ${g.B}`;
      return { ok: true, message: `${m.name} is on it: ${what}. Depositing at ${dep.label}.` };
    }
    case "prospect": {
      if (e.dimension.id !== "minecraft:overworld") {
        return { ok: false, message: `${m.name} only prospects in the overworld. Nether ores wait.` };
      }
      const inv = e.getComponent("minecraft:inventory")?.container;
      const picks = inv ? kit(inv).filter((t) => t.info.kind === "pickaxe") : [];
      if (!picks.length) return { ok: false, message: `${m.name} needs a pickaxe to prospect.` };
      const home = getHome(e);
      if (home && home.dim !== "minecraft:overworld") return { ok: false, message: `${m.name}'s home is not in the overworld, so it can't prospect from there.` };
      /** @type {{x:number,y:number,z:number}} */
      let anchor;
      if (p.where === "home") {
        if (!home) return { ok: false, message: `${m.name} has no home. Set a bed, or stake a mine start with the Survey Stake.` };
        anchor = homeEntrance(home, p.facing);
      } else {
        anchor = p.start;
      }
      const guard = guardOf(home);
      if (guard && inGuard(guard, anchor)) {
        return { ok: false, message: `That start is in the home. The bed and the ground within 8 blocks of it stay undug. Stake a spot outside that.` };
      }
      /** @type {{x:number,y:number,z:number}[]} */
      const supplies = [];
      if (home?.chest) supplies.push(home.chest);
      /** @type {any} */
      let deposit;
      if (p.deposit !== undefined) {
        const dep = depositFor(by, p.deposit, e.dimension.id);
        if (typeof dep === "string") return { ok: false, message: dep };
        if (dep.dim !== e.dimension.id) return { ok: false, message: `${dep.label} is in another dimension from ${m.name}.` };
        deposit = dep;
        if (!home?.chest || dep.x !== home.chest.x || dep.y !== home.chest.y || dep.z !== home.chest.z) supplies.push(dep);
      }
      const count = Number(e.getDynamicProperty("crew:mineCount") ?? 0) + 1;
      const mineName = mineTitle(m.name, count, p.quota_ore, p.name);
      const levels = branchLevels(anchor.y, p.quota_ore);
      if (!levels.length) return { ok: false, message: `${p.quota_ore ?? "That ore"} doesn't generate at or below this start, so ${m.name} has nowhere to branch.` };
      const geom = prospectGeom(anchor, p.facing, p.range, levels);
      const job = {
        type: "prospect", id: newId(), by: byRef, geom, keep: "all", where: p.where,
        guard, supplies, quotaOre: p.quota_ore, quota: p.quota, mineName, mineNumber: count,
        who: m.name, pickCap: Math.max(...picks.map((t) => t.info.tier)),
        deposit: deposit ?? { x: anchor.x, y: anchor.y, z: anchor.z, dim: e.dimension.id, label: "the mine chest" },
      };
      const look = buildEntrance(e.dimension, e, job, home, false);
      if (!look.ok) return { ok: false, message: look.message };
      e.setDynamicProperty("crew:mineCount", count);
      startJob(e, job);
      setJSON(e, "crew:paused", undefined);
      const quota = p.quota_ore ? ` It stops after ${p.quota} ${p.quota_ore}, or sooner if the claim is mined out.` : "";
      return { ok: true, message: `${m.name} is prospecting from ${fmt(anchor)} heading ${p.facing}, within ${p.range} blocks. One shaft, branch levels ${levelText(geom.levels)}. ${mineName}. The home stays undug.${quota}` };
    }
    case "forest":
    case "field": {
      const inv = e.getComponent("minecraft:inventory")?.container;
      const kind = v.job === "forest" ? "axe" : "hoe";
      if (!inv || !kit(inv).some((t) => t.info.kind === kind)) return { ok: false, message: `${m.name} needs ${v.job === "forest" ? "an axe" : "a hoe"}.` };
      const dep = depositFor(by, p.deposit, e.dimension.id);
      if (typeof dep === "string") return { ok: false, message: dep };
      if (dep.dim !== e.dimension.id) return { ok: false, message: `${dep.label} is in another dimension from ${m.name}.` };
      setJSON(e, "crew:lastDeposit", dep);
      startJob(e, { type: v.job, id: newId(), by: byRef, box: p.box, keep: p.keep, deposit: dep });
      setJSON(e, "crew:paused", undefined);
      const b = p.box;
      const w = b.max.x - b.min.x + 1, l = b.max.z - b.min.z + 1;
      const name = v.job === "forest" ? "forest" : "field";
      return { ok: true, message: `${m.name} is on it: a ${w} by ${l} ${name} from ${fmt(b.min)}. Depositing at ${dep.label}.` };
    }
    case "flatten":
    case "fill":
    case "clear_site":
    case "trench":
    case "moat":
    case "terrace":
    case "path": {
      const inv = e.getComponent("minecraft:inventory")?.container;
      if (!inv || !kit(inv).length) return { ok: false, message: `${m.name} has no tools. Give it a shovel (and a pickaxe if it will cut stone).` };
      const needsDeposit = v.job !== "path";
      /** @type {any} */
      let dep;
      if (p.deposit !== undefined) {
        const got = depositFor(by, p.deposit, e.dimension.id);
        if (typeof got === "string") return { ok: false, message: got };
        if (got.dim !== e.dimension.id) return { ok: false, message: `${got.label} is in another dimension from ${m.name}.` };
        dep = got;
      } else if (needsDeposit) {
        return { ok: false, message: `Where should ${m.name} drop things off? Mark a chest with the Survey Stake, or name one.` };
      }
      if (v.job === "flatten" || v.job === "clear_site" || v.job === "terrace") {
        const g = p.geom;
        const h = layersAbove(e.dimension, { x: g.min.x, y: g.targetY, z: g.min.z }, { x: g.max.x, y: g.targetY, z: g.max.z });
        if (h.unloaded) return { ok: false, message: `The ground over that area isn't loaded right now, so ${m.name} can't see how high it is. Go closer and try again.` };
        if (!h.open) return { ok: false, message: `That area looks underground (more than ${CLEAR_ABOVE_MAX} blocks of ground over it). Plan it at the surface.` };
      }
      if (dep) setJSON(e, "crew:lastDeposit", dep);
      e.setDynamicProperty("crew:earthWait", undefined);
      e.setDynamicProperty("crew:earthKick", undefined);
      const job = { type: v.job, id: newId(), by: byRef, geom: p.geom, keep: p.keep, deposit: dep };
      startJob(e, job);
      setJSON(e, "crew:paused", undefined);
      const g = p.geom;
      const where = dep ? ` Depositing at ${dep.label}.` : "";
      const what = v.job === "path" ? `a path ${g.length} blocks long and ${g.width} wide` : v.job === "trench" ? `a trench ${g.length} by ${g.width}, ${g.depth} deep` : v.job === "moat" ? `a dry moat ${g.length} by ${g.width}, channel ${g.channel} wide and ${g.depth} deep` : v.job === "terrace" ? `a terrace ${g.length} by ${g.width}, stepping down by ${g.step}` : `a ${g.length} by ${g.width} ${earthLabel(v.job)} at Y ${g.targetY}`;
      return { ok: true, message: `${m.name} is on it: ${what}.${where}` };
    }
    case "haul": {
      const from = depositFor(by, p.from, e.dimension.id);
      if (typeof from === "string") return { ok: false, message: from };
      const to = depositFor(by, p.to, e.dimension.id);
      if (typeof to === "string") return { ok: false, message: to };
      for (const sp of [from, to]) {
        if (sp.dim !== e.dimension.id) return { ok: false, message: `${sp.label} is in another dimension from ${m.name}.` };
        if (isHomeChest(sp)) return { ok: false, message: `${sp.label} is a worker's home chest: Haulers leave home chests alone.` };
        if (!isSettlementChest(e, sp)) return { ok: false, message: `${sp.label} isn't one of your settlement's chests. A Hauler only moves things between its settlement's chests: its storage chests, named places, drop-offs, pickup points and depot.` };
      }
      if (from.x === to.x && from.y === to.y && from.z === to.z) return { ok: false, message: "From and to are the same chest." };
      const items = p.items === undefined ? undefined : String(p.items).split(",").map((s) => s.trim().toLowerCase()).filter((s) => s).map((s) => (s.includes(":") ? s : `minecraft:${s.replace(/ /g, "_")}`));
      if (items && !items.length) return { ok: false, message: "'items' lists no item ids." };
      startJob(e, { type: "haul", id: newId(), by: byRef, from, to, items });
      return { ok: true, message: `${m.name} is moving ${items ? items.map((i) => i.replace("minecraft:", "").replace(/_/g, " ")).join(", ") : "everything"} from ${from.label} to ${to.label}.` };
    }
    case "haul_now":
    case "round": {
      e.setDynamicProperty("crew:haulOff", undefined);
      const r = roundJob(e, v.job === "round" ? p.slot : "now");
      if (!r.ok) return r;
      if (!r.job.route.length) return { ok: false, message: `${m.name} has no chests to collect from: its settlement's Diggers and Miners haven't dropped off anywhere yet, and it has no pickup points (tap a chest with the Survey Stake while it's linked).` };
      stopJob(e, undefined, true); // a round in progress isn't kept to pick up later: this one replaces it
      setJSON(e, "crew:paused", undefined);
      startJob(e, r.job);
      return { ok: true, message: r.message };
    }
    case "supply": {
      e.setDynamicProperty("crew:haulOff", undefined);
      const r = supplyJob(e, "now", byRef);
      if (!r.ok) return r;
      startJob(e, r.job);
      return { ok: true, message: r.message };
    }
    case "collect_skipped": {
      const log = collectOrder(e);
      const which = String(p.job ?? "last").toLowerCase();
      if (which !== "last" && String(log.job ?? "") !== String(p.job)) {
        return { ok: false, message: log.job ? `${m.name} only has leftovers from job ${log.job}.` : `${m.name} has no leftovers to collect.` };
      }
      const unreachable = log.blocks.filter((b) => b.unreachable);
      const open = log.blocks.filter((b) => !b.unreachable);
      if (!open.length && !unreachable.length) return { ok: false, message: `${m.name} has no blocks waiting. A block is logged when a job leaves it because no tool could harvest it.` };
      if (!open.length) return { ok: false, message: `${m.name} has no blocks left to try. The ones it could not reach are marked unreachable.` };
      const split = splitHarvest(e, open);
      const remain = [...split.later, ...split.ready, ...unreachable];
      if (split.gone.length) writeSkipped(e, remain, log.role, log.job);
      if (!split.ready.length) {
        if (split.later.length && split.later.every((b) => b.roleNo)) return { ok: false, message: `${m.name} is a ${roleOf(e)} and can't harvest those blocks.` };
        const need = split.later[0]?.need || "a better tool";
        return { ok: false, message: `${m.name} still can't harvest those blocks. They need ${need}.` };
      }
      const blocks = split.ready.map((b, i) => ({ ...b, index: i }));
      startJob(e, { type: "collect_skipped", id: newId(), by: byRef, blocks, keep: "all", sourceJob: log.job });
      const left = split.later.length ? ` ${split.later.length} still need a better tool, or another role, and stay on the list.` : "";
      return { ok: true, message: `${m.name} is going back for ${blocks.length} block${blocks.length === 1 ? "" : "s"}. It will carry them.${left}` };
    }
    case "scout": {
      const lanes = lanesFor(p.box);
      startJob(e, { type: "scout", id: newId(), by: byRef, box: p.box, report: p.report ?? "both", lanes });
      const size = `${p.box.max.x - p.box.min.x + 1} by ${p.box.max.z - p.box.min.z + 1}`;
      const what = p.report === "structures" ? "structures" : p.report === "ores" ? "exposed ores" : "structures and exposed ores";
      return { ok: true, message: `${m.name} will walk the ${size} box and report ${what}. It won't dig.` };
    }
    case "join": {
      const leadName = String(p.lead ?? "").trim();
      if (!leadName) return { ok: false, message: `Which job should ${m.name} join? Name the lead, or link your Survey Stake to them.` };
      if (leadName.toLowerCase() === m.name.toLowerCase()) return { ok: false, message: `${m.name} can't join their own job.` };
      const lead = findWorker(leadName);
      if (!lead) return { ok: false, message: `No worker called '${leadName}'.` };
      const lm = meta(lead);
      if (!canCommand(by, lm)) return { ok: false, message: `${lm.name} only takes orders from ${lm.ownerName} and the players they allow.` };
      let live = getJSON(lead, "crew:job", undefined);
      const paused = getJSON(lead, "crew:paused", undefined);
      if ((!live || live.type === "rest" || !isShareable(live.type)) && isShareable(paused?.job?.type)) {
        resumeJob(lead);
        live = getJSON(lead, "crew:job", undefined);
      }
      if (!live || !isShareable(live.type)) return { ok: false, message: `${lm.name} isn't on a job a helper can join.` };
      if (!roleTakes(live.type, roleOf(e))) return { ok: false, message: roleRefusal(m.name, roleOf(e), live.type) };
      if (live.type === "collect_skipped" && !splitHarvest(e, live.blocks ?? []).ready.length) return { ok: false, message: `${m.name} can't harvest those leftovers.` };
      const busy = getJSON(e, "crew:job", undefined);
      if (busy && busy.type !== "rest" && busy.teamId !== live.teamId) return { ok: false, message: `${m.name} is busy. Stop that job before they join ${lm.name}.` };
      const existing = live.teamId ? teamByWorker(lead.id) : undefined;
      if (existing && existing.members.length >= TEAM_MAX && !existing.members.some((/** @type {{id:string}} */ mem) => mem.id === e.id)) {
        return { ok: false, message: "This job already has two workers." };
      }
      if (existing?.members.some((/** @type {{id:string}} */ mem) => mem.id === e.id)) return { ok: true, message: `${m.name} is already helping ${lm.name}.` };
      const st = getJSON(lead, "crew:state", {});
      const t = ensureTeam(lead, live, st);
      const tagged = tagTeam(lead, t.id) ?? live;
      const id = newId();
      if (!addMember(t, e, id)) return { ok: false, message: "This job already has two workers." };
      startJob(e, cloneJob(tagged, id, t.id));
      return { ok: true, message: `${m.name} is helping ${lm.name} with the ${jobLabel(live.type)}.` };
    }
    case "leave": {
      const crew = teamByWorker(e.id);
      if (!crew) return { ok: true, message: `${m.name} isn't on a team.` };
      if (crew.members.length > 1) e.setDynamicProperty("crew:teamLeave", 1);
      else markPaused(crew.id, true);
      const info = stopJob(e, `${m.name} left the team.`);
      if (info && !info.last) return { ok: true, message: `${info.name} left the ${jobLabel(info.type)}; ${info.other} is still on it (${info.pct}%).` };
      return { ok: true, message: `${m.name} left the ${jobLabel(crew.type)}.` };
    }
    default:
      return { ok: false, message: `${v.job} isn't wired up yet.` };
  }
}

/**
 * Pauses every member of a pair and keeps the team together.
 * @param {Commander} by
 * @param {import("@minecraft/server").Entity} e
 */
export function pauseTeamJob(by, e) {
  const t = teamByWorker(e.id);
  if (!t || t.members.length < 2) return { ok: false, message: `${meta(e).name} isn't sharing a job.` };
  markPaused(t.id, true);
  /** @type {string[]} */
  const names = [];
  for (const mem of t.members) {
    const ent = loadedWorkers().find((w) => w.id === mem.id);
    names.push(mem.name);
    if (!ent) continue;
    const job = getJSON(ent, "crew:job", undefined);
    if (job?.teamId === t.id) stopJob(ent, `paused by ${by.name}.`);
  }
  return { ok: true, message: `Paused the ${jobLabel(t.type)} for ${names.join(" and ")}.` };
}

/** What players see for each settlement order (job names, plus the bell). */
export const SETTLEMENT_ORDERS = /** @type {const} */ ([["stop", "Stop"], ["resume", "Continue"], ["drop_off", "Drop off"], ["go_home", "Go home"], ["come_bell", "Come to the bell"]]);

/**
 * A settlement order: the same typed order sent to every worker in the settlement, or to one role.
 * Loaded workers get it now; the others when their area loads. Only people in the settlement (and
 * operators) can give one.
 * @param {Commander} by @param {import("./settlement.js").Settlement} s
 * @param {string} what  a job from SETTLEMENT_ORDERS ("come_bell" = come to the settlement's bell)
 * @param {string} [role]  "all" (default) or a role name
 */
export function orderSettlement(by, s, what, role = "all") {
  if (!(by.console || by.isOp || peopleOf(s).some((pp) => pp.id === by.id))) return { ok: false, message: `Only people in ${s.name} can give its workers orders.` };
  const label = SETTLEMENT_ORDERS.find(([j]) => j === what)?.[1];
  if (!label) return { ok: false, message: `'${what}' isn't an order for everyone.` };
  let job = what;
  /** @type {Record<string, any>} */
  let params = {};
  if (what === "come_bell") {
    if (!s.bell) return { ok: false, message: `${s.name}'s bell isn't up. Place it and crouch-tap it first.` };
    job = "come";
    params = { at: [s.bell.x, s.bell.y, s.bell.z], label: `${s.name}'s bell`, dimension: s.bell.dim };
  }
  const loaded = new Map(loadedWorkers().map((w) => [w.id, w]));
  const seen = getSeen();
  let sent = 0, queued = 0;
  /** @type {string[]} */
  const failed = [];
  for (const r of rosterOf(s)) {
    const w = loaded.get(r.id);
    const workerRole = w ? roleOf(w) : seen[r.id]?.role;
    if (role !== "all" && workerRole !== role) continue;
    const order = { worker: r.name, job, params, teamPause: what === "stop" };
    if (!w) {
      queueOrder(r.id, by, order);
      queued++;
    } else if (what === "come_bell" && s.bell && w.dimension.id !== s.bell.dim) {
      failed.push(`${r.name} is in another dimension`);
    } else {
      const res = dispatch(by, order);
      if (res.ok) sent++;
      else failed.push(res.message);
    }
  }
  const who = role === "all" ? "" : ` (${role}s)`;
  if (!sent && !queued && !failed.length) return { ok: false, message: `${s.name} has no ${role === "all" ? "workers" : `${role}s`} to tell.` };
  let msg = `${label}${who}: sent to ${sent} worker${sent === 1 ? "" : "s"}.`;
  if (queued) msg += ` ${queued} far away will do it when their area loads.`;
  if (failed.length) msg += ` ${failed.length} couldn't: ${failed.slice(0, 3).join("; ")}${failed.length > 3 ? "; ..." : ""}`;
  return { ok: sent + queued > 0, message: msg };
}

/**
 * A deposit spot from a place name or chest coordinates; a string is an error message.
 * @param {Commander} by @param {any} d @param {string} dim
 * @returns {{x:number,y:number,z:number,dim:string,label:string} | string}
 */
function depositFor(by, d, dim) {
  if (typeof d === "string") {
    const place = resolvePlace(by, d);
    if (!place) return `No place called '${d}' that you can use. Save one with /crew:setplace.`;
    return { x: place.x, y: place.y, z: place.z, dim: place.dim, label: place.name };
  }
  return { ...d, dim, label: `the chest at ${fmt(d)}` };
}
