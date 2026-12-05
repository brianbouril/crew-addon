// The worker menu: crouch and use a worker. Players who can give it orders see the orders;
// the owner (or an operator) also sees name, role, tools and who can give orders.
// Everyone else sees status only.
import { CommandPermissionLevel, world } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { KEEP, PLOT_MAX, QUOTA_ORES, roleRefusal, roleTakes } from "./catalog.js";
import { isEarth } from "./earthworks.js";
import { SETTLEMENT_ORDERS, dispatch, orderSettlement, pauseTeamJob } from "./orders.js";
import { depthLabel, getPlan, giveStake, hasStake, planOrder, planText, updatePlan } from "./marker.js";
import { countItem, isResting, isWorking, pausedJob, statusText, stopJob, wakeUp } from "./runner.js";
import { canUsePlace, getPlaces } from "./store.js";
import { KIT_SLOTS, TOOL_ROLES, addToKit, kit, setToolPref, stash, toolInfo, toolPref } from "./tools.js";
import { CHEST, acceptCargo, depotText, forgetHanded, isCarried, keyOf, pickupSpots, removePickup, takeChests } from "./hauler.js";
import { TORCH } from "./blocks.js";
import { TORCH_EVERY } from "./plans.js";
import { fmt, getJSON, setJSON, tell } from "./util.js";
import { bedNear, bedSafety, energy, energyWord, getHome, sameBed } from "./life.js";
import { canCommand, canManage, dismissWorker, loadedWorkers, meta, renameWorker, roleOf, setRole, updateTag } from "./workers.js";
import { forgetMissing, itemName, ledger, whereIs } from "./settlement.js";
import { addMember, bellRefusal, bellTap, foundSettlement, getCap, getSeen, makeFounder, moveBell, packBell, queueOrder, removeMember, renameSettlement, rosterLine, rosterOf, setCap, settlementOf } from "./settlement.js";
import { show } from "./forms.js";
import { openGuide } from "./guide.js";
import { SIEVE, linkedSieve, pausedSieve, sieveStatusLine } from "./sift.js";
import { FORGE, smithStatusLine } from "./smith.js";
import { DEFAULTS, MAX_SIDE, MAX_TRUNK_WIDTH } from "./catalog.js";
import { cargoLimit, profileText, rerollTraits } from "./character.js";
import { helperChoices, isShareable, joinable, onDismiss, teamByWorker } from "./team.js";

/**
 * @typedef {import("@minecraft/server").Player} Player
 * @typedef {import("@minecraft/server").Entity} Entity
 * @typedef {import("./store.js").Commander} Commander
 */

/** @param {Player} p @returns {Commander} */
export const whoIs = (p) => ({ id: p.id, name: p.name, isOp: p.commandPermissionLevel >= CommandPermissionLevel.GameDirectors });

const KEEP_LABELS = ["Everything it digs", "Valuables only (ores, gems, raw metals)", "Nothing (just dig)"]; // same order as KEEP

/**
 * Builds and shows an action form whose buttons each run a function.
 * @param {Player} p @param {string} title @param {string} body @param {[string, () => any][]} buttons
 */
async function menu(p, title, body, buttons) {
  const f = new ActionFormData().title(title).body(body);
  for (const [label] of buttons) f.button(label);
  const r = await show(p, f);
  if (r?.selection !== undefined) await buttons[r.selection]?.[1]();
}

/** What each role does, shown after its name in the menu. @type {Record<string, string>} */
const ROLE_JOBS = {
  Digger: " (quarries and earthworks)",
  Miner: " (prospects for ore)",
  Woodcutter: " (keeps a forest)",
  Farmer: " (keeps a field)",
  Hauler: " (carries what the settlement's diggers drop off to the depot, three rounds a day)",
  Sifter: " (sifts gravel, sand, dirt and soul sand)",
  Smith: " (smelts ore and makes tools, weapons, and armor)",
};

/** @param {Player} p @param {Entity} e */
export async function openMenu(p, e) {
  if (!e.isValid) return;
  const by = whoIs(p);
  const m = meta(e);
  const can = canCommand(by, m), manage = canManage(by, m);
  const hauler = roleOf(e) === "Hauler";
  const body = `${profileText(e)}\n${roleOf(e)}${ROLE_JOBS[roleOf(e)] ?? ""}. Owner: ${m.ownerName}.\n${statusText(e)}${sieveStatusLine(e)}${smithStatusLine(e)}${carriedLine(e)}${hauler ? `\n${depotText(e)}` : ""}`;
  if (!can) return menu(p, m.name, `${body}\n\nOnly ${m.ownerName} and the players they allow can give ${m.name} orders.`, [["How workers work", () => openGuide(p)], ["Close", () => {}]]);
  /** @type {[string, () => any][]} */
  const b = [];
  // asleep (or heading to bed): opening the menu doesn't wake it; Wake up does, and so does an order
  const resting = isResting(e);
  if (resting) b.push(["Wake up", () => tell(p, wakeUp(e) ? `${m.name} is getting up.` : `${m.name} is already up.`)]);
  const paused = pausedJob(e);
  const jobType = String(getJSON(e, "crew:job", undefined)?.type ?? "");
  const digging = /quarry|branch_mine|prospect|round/.test(jobType) || isEarth(jobType);
  if (paused && !digging) {
    b.push([`Continue the ${paused.name}${paused.pct == null ? "" : ` (${paused.pct}% done)`}`, () => say(p, dispatch(by, { worker: m.name, job: "resume", params: {} }))]);
  } else if (pausedSieve(e) && !linkedSieve(e)) {
    b.push(["Continue sifting", () => say(p, dispatch(by, { worker: m.name, job: "resume", params: {} }))]);
  } else if (hauler && e.getDynamicProperty("crew:haulOff") && !isWorking(e)) {
    b.push(["Continue its rounds", () => say(p, dispatch(by, { worker: m.name, job: "resume", params: {} }))]);
  }
  if (hauler) {
    if (jobType === "follow") b.push(["Stop following", () => say(p, dispatch(by, { worker: m.name, job: "follow", params: { end: true } }))]);
    else b.push(["Follow me", () => say(p, dispatch(by, { worker: m.name, job: "follow", params: {} }))]);
    b.push(["Do a round now", () => say(p, dispatch(by, { worker: m.name, job: "haul_now", params: {} }))]);
    b.push(["Deliver supplies now", () => say(p, dispatch(by, { worker: m.name, job: "supply", params: {} }))]);
    b.push(["Pickup points", () => pickupMenu(p, by, e)]);
    if (heldChests(p)) b.push([`Give it the chests in my hand (${heldChests(p)})`, () => giveHeldChests(p, e)]);
    if (!hasStake(p)) b.push(["Get a Survey Stake", () => tell(p, giveStake(p))]);
  }
  // decision 32: each role offers only its own jobs. The Miner's (prospecting) come in v0.6.
  if (roleOf(e) === "Digger") {
    b.push(["Quarry", () => digForm(p, by, e, "quarry")]);
    b.push(["Earthworks", () => earthMenu(p, by, e)]);
    if (!hasStake(p)) b.push(["Get a Survey Stake", () => tell(p, giveStake(p))]);
  }
  if (roleOf(e) === "Miner") {
    b.push(["Prospect", () => prospectForm(p, by, e)]);
    if (!hasStake(p)) b.push(["Get a Survey Stake", () => tell(p, giveStake(p))]);
  }
  if (roleOf(e) === "Woodcutter") b.push(["Forest", () => digForm(p, by, e, "forest")]);
  if (roleOf(e) === "Farmer") b.push(["Field", () => digForm(p, by, e, "field")]);
  if ((roleOf(e) === "Woodcutter" || roleOf(e) === "Farmer") && !hasStake(p)) b.push(["Get a Survey Stake", () => tell(p, giveStake(p))]);
  if (roleOf(e) === "Sifter") b.push(["Sift the sieve I'm looking at", () => siftLooking(p, by, e)]);
  if (roleOf(e) === "Smith") b.push(["Work the forge I'm looking at", () => smithLooking(p, by, e)]);
  b.push(["Come here", () => say(p, dispatch(by, { worker: m.name, job: "come", params: {} }))]);
  const crew = teamByWorker(e.id);
  const shareLive = isShareable(String(getJSON(e, "crew:job", undefined)?.type ?? "")) || isShareable(String(getJSON(e, "crew:paused", undefined)?.job?.type ?? ""));
  if (shareLive && (!crew || crew.members.length < 2)) b.push(["Add a helper", () => addHelperMenu(p, by, e)]);
  if (!getJSON(e, "crew:job", undefined) && joinable(by, e).some((j) => roleTakes(j.type, roleOf(e)))) b.push(["Join a job", () => joinJobMenu(p, by, e)]);
  if (crew && crew.members.length >= 2) b.push(["Pause this job", () => say(p, pauseTeamJob(by, e))]);
  if ((isWorking(e) || linkedSieve(e)) && !resting) b.push(["Stop", () => stopMenu(p, by, e)]);
  const n = carried(e).reduce((a, x) => a + x.item.amount, 0);
  if (n > 0) {
    b.push([`Take what it carries (${n})`, () => takeCarried(p, e)]);
    b.push([hauler ? "Drop off at the depot" : "Drop off at a chest", () => (hauler ? say(p, dispatch(by, { worker: m.name, job: "drop_off", params: {} })) : dropOff(p, by, e))]);
  }
  b.push([getHome(e) ? "Home" : "Home: set one", () => homeMenu(p, by, e)]);
  if (!hauler) b.push(["Tools", () => toolsMenu(p, by, e)]);
  if (manage) {
    b.push(["Reroll personality", () => {
      const next = rerollTraits(e);
      tell(p, `${m.name} now likes ${next.favourite}, and ${next.quirk}.`);
      return openMenu(p, e);
    }]);
    // a Hauler's role comes from its build (a bundle and leather boots), not a tool
    if (!hauler) b.push([`Role: ${roleOf(e)}`, () => roleForm(p, e)]);
    b.push(["Name", () => nameForm(p, e)]);
    b.push(["Who can give orders", () => crewMenu(p, e)]);
    b.push(["Dismiss", () => dismissForm(p, e)]);
  }
  b.push(["How workers work", () => openGuide(p)]);
  b.push(["Close", () => {}]);
  await menu(p, m.name, body, b);
}

/** @param {Player} p @param {{ok: boolean, message: string}} r */
const say = (p, r) => tell(p, r.ok ? r.message : `§c${r.message}`);

/** Links this Sifter to the sieve the player is looking at. @param {Player} p @param {Commander} by @param {Entity} e */
function siftLooking(p, by, e) {
  const m = meta(e);
  const hit = p.getBlockFromViewDirection?.({ maxDistance: 6 });
  const block = hit?.block;
  if (block?.typeId !== SIEVE) {
    tell(p, `Look at a sieve, then try again. You can also type /crew:sift ${m.name}.`);
    return;
  }
  say(p, dispatch(by, { worker: m.name, job: "sift", params: { at: block.location } }));
}

/** Opens the forge order for the Smith, aimed at the forge the player is looking at. @param {Player} p @param {Commander} by @param {Entity} e */
function smithLooking(p, by, e) {
  const m = meta(e);
  const hit = p.getBlockFromViewDirection?.({ maxDistance: 6 });
  const block = hit?.block;
  if (block?.typeId !== FORGE) {
    tell(p, `Look at a forge, then try again. You can also type /crew:smith ${m.name}.`);
    return;
  }
  const actions = ["stock", "craft", "repair", "smelt"];
  const actionLabels = ["Keep tools stocked and smelt ore", "Make something", "Repair something", "Smelt ore"];
  const items = ["pickaxe", "shovel", "axe", "hoe", "sword", "helmet", "chestplate", "leggings", "boots", "horse"];
  const tiers = ["wooden", "stone", "copper", "iron", "golden", "diamond", "netherite", "leather"];
  const f = new ModalFormData().title(`${m.name}: forge`)
    .dropdown("Order", actionLabels)
    .dropdown("Item (for make or repair)", items)
    .dropdown("Material", tiers, { defaultValueIndex: 3 })
    .textField("How many", "1", { defaultValue: "1" })
    .submitButton("Start");
  show(p, f).then((r) => {
    if (!r?.formValues) return;
    const action = actions[Number(r.formValues[0])] ?? "stock";
    const item = items[Number(r.formValues[1])] ?? "pickaxe";
    const tier = tiers[Number(r.formValues[2])] ?? "iron";
    const count = Math.max(1, Math.min(64, Math.round(Number(r.formValues[3])) || 1));
    say(p, dispatch(by, { worker: m.name, job: "smith", params: { at: block.location, action, item: action === "stock" ? undefined : item, tier, count } }));
  });
}

/**
 * Home: set it to the bed the player is standing by (the nearest chest within 8 becomes the home
 * chest), or clear it. Shows where it is and whether the bed is safe.
 * @param {Player} p @param {Commander} by @param {Entity} e
 */
async function homeMenu(p, by, e) {
  const m = meta(e);
  const home = getHome(e);
  const near = bedNear(p.dimension, p.location, 3);
  let body = `${m.name} works by day and sleeps at night. With a home it walks back at dusk, drops off what it dug in its home chest, sleeps in its bed, and in the morning takes torches, food and tools from the chest and picks its job back up. Without one it sleeps wherever it is, and doesn't rest as well.`;
  if (home) {
    const s = bedSafety(e.dimension, home);
    body += `\n\nHome: the bed at ${fmt(home.head)}${home.chest ? `, home chest at ${fmt(home.chest)}` : ", no home chest"}. ${s.safe ? "The bed is safe." : `The bed isn't safe: ${s.why}.`}`;
  }
  body += `\n\nEnergy: ${Math.round(energy(e))}% (${energyWord(energy(e))}).`;
  /** @type {[string, () => any][]} */
  const b = [];
  if (near) b.push([home && sameBed(home, near) ? "This bed is already its home" : "Make the bed next to me its home", () => say(p, dispatch(by, { worker: m.name, job: "set_home", params: { bed: near.head } }))]);
  else body += "\n\nTo set its home, stand next to a bed and open this menu again. Or, from any distance: tap the worker with your Survey Stake to link it, then tap the bed with the stake.";
  if (home) b.push(["Forget its home", () => say(p, dispatch(by, { worker: m.name, job: "clear_home", params: {} }))]);
  b.push(["Back", () => openMenu(p, e)]);
  await menu(p, `${m.name}: home`, body, b);
}

/** What the worker carries: everything but its tool kit and supplies (torches, food). @param {Entity} e */
function carried(e) {
  const inv = /** @type {import("@minecraft/server").Container} */ (e.getComponent("minecraft:inventory")?.container);
  /** @type {{slot: number, item: import("@minecraft/server").ItemStack}[]} */
  const out = [];
  if (!inv) return out;
  for (let i = 0; i < inv.size; i++) {
    const item = inv.getItem(i);
    if (!isCarried(e, i, item)) continue;
    out.push({ slot: i, item });
  }
  return out;
}

/** What it carries, by item, most first: "Carrying: 64 cobblestone, 12 raw iron, ...". @param {Entity} e */
function carriedLine(e) {
  /** @type {Record<string, number>} */
  const n = {};
  for (const { item } of carried(e)) n[item.typeId] = (n[item.typeId] ?? 0) + item.amount;
  const list = Object.entries(n).sort((a, b) => b[1] - a[1]);
  if (!list.length) return "\nCarrying: nothing.";
  const words = list.slice(0, 6).map(([id, k]) => `${k} ${id.replace("minecraft:", "").replace(/_/g, " ")}`);
  return `\nCarrying: ${words.join(", ")}${list.length > 6 ? `, and ${list.length - 6} more kinds` : ""}.`;
}

/** Hands everything the worker carries to the player (what doesn't fit drops at their feet). @param {Player} p @param {Entity} e */
function takeCarried(p, e) {
  if (!e.isValid) return;
  const inv = /** @type {import("@minecraft/server").Container} */ (e.getComponent("minecraft:inventory")?.container);
  const pinv = /** @type {import("@minecraft/server").Container} */ (p.getComponent("minecraft:inventory")?.container);
  let n = 0, dropped = 0;
  for (const { slot, item } of carried(e)) {
    forgetHanded(e, item.typeId, item.amount);
    inv.setItem(slot, undefined);
    n += item.amount;
    const left = pinv.addItem(item);
    if (left) {
      dropped += left.amount;
      p.dimension.spawnItem(left, p.location);
    }
  }
  tell(p, `Took ${n} items from ${meta(e).name}.${dropped ? ` ${dropped} didn't fit and are at your feet.` : ""}`);
}

/** Drop-off: its last chest if it has one, otherwise pick one. @param {Player} p @param {Commander} by @param {Entity} e */
async function dropOff(p, by, e) {
  const m = meta(e);
  const last = e.getDynamicProperty("crew:lastDeposit") ?? getHome(e)?.chest; // with no last chest, the home chest
  const deps = depositChoices(p, by, e.dimension.id);
  if (!last && !deps.length) return menu(p, m.name, "Where should it drop things off? Use the Survey Stake on a chest or barrel, or save one with /crew:setplace \"name\".", [["OK", () => {}]]);
  if (last && !deps.length) return say(p, dispatch(by, { worker: m.name, job: "drop_off", params: {} }));
  const labels = [...(last ? [e.getDynamicProperty("crew:lastDeposit") ? "Where it dropped off last" : "Its home chest"] : []), ...deps.map((d) => d.label)];
  const f = new ModalFormData().title(`${m.name}: drop off`).dropdown("Take everything it carries to", labels).submitButton("Go");
  const r = await show(p, f);
  if (!r?.formValues) return;
  const i = Number(r.formValues[0]) - (last ? 1 : 0);
  say(p, dispatch(by, { worker: m.name, job: "drop_off", params: i < 0 ? {} : { deposit: deps[i].value } }));
}

/** @param {Player} p @param {Commander} by @param {Entity} e */
/** @param {Player} p @param {Commander} by @param {Entity} e */
function addHelperMenu(p, by, e) {
  const m = meta(e);
  const list = helperChoices(by, e);
  if (!list.length) return tell(p, `No idle ${roleOf(e)} to add. A helper has to be free, the same role, and someone you can command.`);
  /** @type {[string, () => any][]} */
  const buttons = list.map((h) => [h.name, () => say(p, dispatch(by, { worker: h.name, job: "join", params: { lead: m.name } }))]);
  buttons.push(["Cancel", () => {}]);
  return menu(p, `Add a helper to ${m.name}`, "Pick one worker. A job can have two.", buttons);
}

/** @param {Player} p @param {Commander} by @param {Entity} e */
function joinJobMenu(p, by, e) {
  const m = meta(e);
  const list = joinable(by, e).filter((j) => roleTakes(j.type, roleOf(e)));
  if (!list.length) return tell(p, `${m.name} has no shared job to join.`);
  /** @type {[string, () => any][]} */
  const buttons = list.map((j) => [`${j.name}'s ${j.type}`, () => say(p, dispatch(by, { worker: m.name, job: "join", params: { lead: j.name } }))]);
  buttons.push(["Cancel", () => {}]);
  return menu(p, `${m.name}: join a job`, "Pick the worker who is already on it.", buttons);
}

function stopMenu(p, by, e) {
  const m = meta(e);
  return menu(p, `Stop ${m.name}?`, "It saves its progress either way.", [
    ["Stop here", () => say(p, dispatch(by, { worker: m.name, job: "stop", params: {} }))],
    ["Stop and drop off what it carries", () => {
      if (e.getDynamicProperty("crew:lastDeposit") || getHome(e)?.chest) return say(p, dispatch(by, { worker: m.name, job: "drop_off", params: {} }));
      say(p, dispatch(by, { worker: m.name, job: "stop", params: {} }));
      return dropOff(p, by, e);
    }],
    ["Cancel", () => {}],
  ]);
}

/**
 * Hands the stack in the player's hand to a Hauler's cargo. Chests stay on the depot-supply tap.
 * @param {Player} p @param {Entity} e
 */
export function giveHeldCargo(p, e) {
  if (!e.isValid) return false;
  const m = meta(e);
  if (!canCommand(whoIs(p), m)) { tell(p, `§cOnly ${m.ownerName} and the players they allow can give ${m.name} things.`); return false; }
  if (roleOf(e) !== "Hauler") { tell(p, `§c${m.name} isn't a Hauler.`); return false; }
  const pinv = /** @type {import("@minecraft/server").Container} */ (p.getComponent("minecraft:inventory")?.container);
  const slot = p.selectedSlotIndex ?? 0;
  const cur = pinv?.getItem(slot);
  if (!cur || cur.typeId === CHEST) { tell(p, "§cHold what you want them to carry."); return false; }
  const left = acceptCargo(e, cur);
  pinv.setItem(slot, left);
  const took = cur.amount - (left?.amount ?? 0);
  if (!took) { tell(p, `§c${m.name} can't carry any more (${cargoLimit(e)} stacks).`); return false; }
  tell(p, `${m.name} took ${took}.`);
  return true;
}

/**
 * Hands the torches in the player's hand to the worker; it places them as it digs.
 * @param {Player} p @param {Entity} e
 */
export function giveHeldTorches(p, e) {
  if (!e.isValid) return;
  const m = meta(e);
  if (!canCommand(whoIs(p), m)) { tell(p, `§cOnly ${m.ownerName} and the players they allow can give ${m.name} things.`); return; }
  const pinv = /** @type {import("@minecraft/server").Container} */ (p.getComponent("minecraft:inventory")?.container);
  const winv = /** @type {import("@minecraft/server").Container} */ (e.getComponent("minecraft:inventory")?.container);
  const cur = pinv?.getItem(p.selectedSlotIndex);
  if (!cur || cur.typeId !== TORCH || !winv) return;
  const left = stash(winv, cur);
  pinv.setItem(p.selectedSlotIndex, left);
  const took = cur.amount - (left?.amount ?? 0);
  if (!took) { tell(p, `§c${m.name} has no room for torches.`); return; }
  tell(p, `${m.name} took ${took} torches (${countItem(winv, TORCH)} now). It places one every ${TORCH_EVERY} blocks of tunnel (closer in wide trunks), so nothing can spawn there.`);
}

/** Deposit choices: the chest marked with the stake, then saved places. @param {Player} p @param {Commander} by @param {string} dim */
function depositChoices(p, by, dim) {
  /** @type {{label: string, value: any}[]} */
  const out = [];
  const d = p.getDynamicProperty("crew:deposit");
  if (d && typeof d === "object") out.push({ label: `Chest you marked at ${fmt(/** @type {any} */ (d))}`, value: [d.x, d.y, d.z] });
  for (const pl of getPlaces()) if (pl.dim === dim && canUsePlace(by, pl)) out.push({ label: `${pl.name}${pl.shared ? " (shared)" : ""}`, value: pl.name });
  return out;
}

const ORE_LABEL = ["Coal", "Copper", "Iron", "Gold", "Redstone", "Lapis", "Emerald", "Diamond"];

/** Start a Miner on a prospect: around its home, or the confirmed stake plan. @param {Player} p @param {Commander} by @param {Entity} e */
export async function prospectForm(p, by, e) {
  const m = meta(e);
  const plan = getPlan(p);
  const staked = plan?.mode === "prospect" && plan.confirmed && plan.dim === e.dimension.id;
  const f = new ModalFormData().title(`${m.name}: prospect`)
    .dropdown("Where", ["Around its home (the bed stays protected)", staked ? `The mine I staked at ${fmt(plan.anchor)}` : "A staked start (plan one with the Survey Stake first)"])
    .dropdown("Quota", ["No quota: any valuables", ...ORE_LABEL])
    .textField("How many of that ore (blank if no quota)", "10", { defaultValue: "" })
    .textField("Mine name (blank for an automatic name)", "Digby's Diamond Mine No. 1", { defaultValue: "" })
    .submitButton("Start");
  const r = await show(p, f);
  if (!r?.formValues) return;
  const whereIdx = Number(r.formValues[0]);
  const oreIdx = Number(r.formValues[1]);
  const quota = Math.round(Number(r.formValues[2]));
  const name = String(r.formValues[3] ?? "").trim();
  const stake = whereIdx === 1;
  if (stake && !staked) {
    tell(p, "Plan a mine with the Survey Stake first: link this Miner, tap the ground where it should start, then confirm.");
    return;
  }
  /** @type {Record<string, any>} */
  const params = stake
    ? { where: "stake", start: plan?.anchor, facing: plan?.facing }
    : { where: "home" };
  if (oreIdx > 0) {
    if (!Number.isFinite(quota) || quota < 1) {
      tell(p, "Enter how many of that ore to stop after, or pick No quota.");
      return;
    }
    params.quota_ore = QUOTA_ORES[oreIdx - 1];
    params.quota = quota;
  }
  if (name) params.name = name;
  else if (stake && plan?.mineName) params.name = plan.mineName;
  say(p, dispatch(by, { worker: m.name, job: "prospect", params }));
}

const EARTH_WORD = { flatten: "flatten", fill: "fill holes", clear_site: "clear a build site", trench: "trench", moat: "moat", terrace: "terrace", path: "lay a path" };

/** Kind picker for the Digger's earthworks jobs. @param {Player} p @param {Commander} by @param {Entity} e */
async function earthMenu(p, by, e) {
  const m = meta(e);
  const f = new ActionFormData().title(`${m.name}: earthworks`)
    .body("Use the Survey Stake to mark the ground first (Level this ground, Dig a trench or moat, or Lay a path), then start it here.")
    .button("Flatten").button("Fill holes").button("Clear a build site").button("Terrace a hillside").button("Trench").button("Moat").button("Lay a path").button("Cancel");
  const r = await show(p, f);
  const modes = ["flatten", "fill", "clear_site", "terrace", "trench", "moat", "path"];
  if (r?.selection === undefined || r.selection > 6) return;
  return digForm(p, by, e, modes[r.selection]);
}

/** @param {Player} p @param {Commander} by @param {Entity} e @param {"quarry"|"branch"|"forest"|"field"|"flatten"|"fill"|"clear_site"|"trench"|"moat"|"terrace"|"path"} mode @param {string} [helperName] */
export async function digForm(p, by, e, mode, helperName) {
  if (isEarth(mode)) return earthStart(p, by, e, mode, helperName);
  const m = meta(e);
  const plan = getPlan(p);
  const label = mode === "quarry" ? "quarry" : mode === "forest" ? "forest" : mode === "field" ? "field" : "branch mine";
  if (!plan || plan.mode !== mode || !plan.confirmed) {
    if (plan && plan.mode === mode) {
      // planned but not confirmed: confirm it right here instead of sending them back to the stake
      return menu(p, `${m.name}: ${label}`, `${planText(plan)}\n\nThis plan isn't confirmed yet. Did you check its outline?`,
        [["Confirm it and go on", () => { updatePlan(p, { confirmed: true }); return digForm(p, by, e, mode); }], ["Not yet", () => {}]]);
    }
    const why = `No ${label} planned yet. With a Survey Stake, tap the ground block where it should start while facing the way it should go, pick ${mode === "forest" ? "Plan a forest" : mode === "field" ? "Plan a field" : mode === "quarry" ? "Plan a quarry" : "Branch mine"}, check the outline, then tap with the stake again and pick Confirm.`;
    /** @type {[string, () => any][]} */
    const buttons = hasStake(p) ? [["OK", () => {}]] : [["Give me a Survey Stake", () => tell(p, giveStake(p))], ["OK", () => {}]];
    return menu(p, `${m.name}: ${label}`, why, buttons);
  }
  if (plan.dim !== e.dimension.id) return menu(p, m.name, `Your plan is in another dimension from ${m.name}.`, [["OK", () => {}]]);
  const deps = depositChoices(p, by, e.dimension.id);
  const home = getHome(e);
  if (home?.chest && home.dim === e.dimension.id) deps.unshift({ label: `Its home chest at ${fmt(home.chest)}`, value: [home.chest.x, home.chest.y, home.chest.z] });
  if (!deps.length) return menu(p, m.name, "Where should it drop things off? Give it a home (Home in its menu), use the Survey Stake on a chest or barrel, or save one with /crew:setplace \"name\".", [["OK", () => {}]]);

  const f = new ModalFormData().title(`${m.name}: ${label} at ${fmt(plan.anchor)} heading ${plan.facing}`);
  if (mode === "quarry") {
    f.slider("Length (forward)", 2, MAX_SIDE, { defaultValue: plan.length, valueStep: 1 })
      .slider("Width (to the right)", 2, MAX_SIDE, { defaultValue: plan.width, valueStep: 1 })
      .slider(depthLabel(plan.anchor.y), 1, MAX_SIDE, { defaultValue: plan.depth, valueStep: 1 })
      .toggle("Clear above first (hills, trees: nothing left floating)", { defaultValue: plan.clearAbove ?? true });
  } else if (mode === "forest" || mode === "field") {
    f.slider("Length (forward)", 1, PLOT_MAX, { defaultValue: plan.length, valueStep: 1 })
      .slider("Width (to the right)", 1, PLOT_MAX, { defaultValue: plan.width, valueStep: 1 });
  } else {
    f.slider("Trunk length", 1, MAX_SIDE, { defaultValue: plan.trunk, valueStep: 1 })
      .slider("Trunk width (extra lanes to the right)", 1, MAX_TRUNK_WIDTH, { defaultValue: plan.trunkWidth ?? DEFAULTS.width, valueStep: 1 })
      .slider("Branch length (each side)", 0, MAX_SIDE, { defaultValue: plan.branch, valueStep: 1 })
      .slider("Solid blocks between branches", 1, 16, { defaultValue: plan.spacing, valueStep: 1 })
      .textField(`Tunnel floor Y (start is ${plan.anchor.y + 1})`, "-54", { defaultValue: String(plan.targetY) });
  }
  f.dropdown("Drop off at", deps.map((d) => d.label))
    .dropdown("Bring back", KEEP_LABELS, { defaultValueIndex: 0 })
    .submitButton("Start");
  const r = await show(p, f);
  if (!r?.formValues) return;
  const v = r.formValues;
  if (mode === "quarry") updatePlan(p, { length: Number(v[0]), width: Number(v[1]), depth: Number(v[2]), clearAbove: !!v[3], confirmed: true });
  else if (mode === "forest" || mode === "field") updatePlan(p, { length: Number(v[0]), width: Number(v[1]), confirmed: true });
  else {
    const ty = Math.round(Number(v[4]));
    updatePlan(p, { trunk: Number(v[0]), trunkWidth: Number(v[1]), branch: Number(v[2]), spacing: Number(v[3]), targetY: Number.isFinite(ty) ? ty : plan.targetY, confirmed: true });
  }
  const tail = v.slice(mode === "quarry" ? 4 : mode === "forest" || mode === "field" ? 2 : 5);
  const now = /** @type {import("./marker.js").Plan} */ (getPlan(p));
  const o = planOrder(now);
  const res = dispatch(by, { worker: m.name, job: o.job, params: { ...o.params, deposit: deps[Number(tail[0])].value, keep: KEEP[Number(tail[1])] } });
  say(p, res);
  if (res.ok && helperName) say(p, dispatch(by, { worker: helperName, job: "join", params: { lead: m.name } }));
  if (res.ok) tell(p, `Plan: ${planText(now)}`);
}

/** Start a confirmed earthworks plan. A path may skip the deposit chest. @param {Player} p @param {Commander} by @param {Entity} e @param {string} mode @param {string} [helperName] */
async function earthStart(p, by, e, mode, helperName) {
  const m = meta(e);
  if (roleOf(e) !== "Digger") return tell(p, roleRefusal(m.name, roleOf(e), mode));
  const word = EARTH_WORD[/** @type {keyof typeof EARTH_WORD} */ (mode)] ?? mode;
  const plan = getPlan(p);
  if (!plan || plan.mode !== mode || !plan.confirmed) {
    const how = mode === "path" ? "Lay a path" : mode === "trench" || mode === "moat" ? "Dig a trench or moat" : "Level this ground";
    return menu(p, `${m.name}: ${word}`, `No ${word} planned yet. With a Survey Stake, tap the ground, pick ${how}, set the size, check the outline, and confirm.`, hasStake(p) ? [["OK", () => {}]] : [["Give me a Survey Stake", () => tell(p, giveStake(p))], ["OK", () => {}]]);
  }
  if (mode === "path" && (plan.points ?? []).length < 2) return tell(p, "A path needs two points. A one-point plan can't be confirmed.");
  if (plan.dim !== e.dimension.id) return menu(p, m.name, `Your plan is in another dimension from ${m.name}.`, [["OK", () => {}]]);
  const deps = depositChoices(p, by, e.dimension.id);
  if (mode !== "path" && !deps.length) return menu(p, m.name, "Where should it drop things off? Use the Survey Stake on a chest or barrel, or save one with /crew:setplace \"name\".", [["OK", () => {}]]);
  const f = new ModalFormData().title(`${m.name}: ${word}`);
  if (mode === "path") f.dropdown("Drop off at", ["No chest (grass and dirt only)", ...deps.map((d) => d.label)]);
  else f.dropdown("Drop off at", deps.map((d) => d.label));
  f.dropdown("Bring back", KEEP_LABELS, { defaultValueIndex: 0 }).submitButton("Start");
  const r = await show(p, f);
  if (!r?.formValues) return;
  const o = planOrder(/** @type {import("./marker.js").Plan} */ (plan));
  /** @type {Record<string, any>} */
  const params = { ...o.params, keep: KEEP[Number(r.formValues[1])] };
  if (mode === "path") {
    const i = Number(r.formValues[0]);
    if (i > 0) params.deposit = deps[i - 1].value;
  } else params.deposit = deps[Number(r.formValues[0])].value;
  const res = dispatch(by, { worker: m.name, job: o.job, params });
  say(p, res);
  if (res.ok && helperName) say(p, dispatch(by, { worker: helperName, job: "join", params: { lead: m.name } }));
}

/**
 * Hands the tool in the player's hand to the worker's kit (plain tap, or the Tools menu).
 * Only the owner, allowed players and operators can. Returns true if the tool moved.
 * @param {Player} p @param {Entity} e
 */
export function giveHeldTool(p, e) {
  if (!e.isValid) return false;
  const m = meta(e);
  if (!canCommand(whoIs(p), m)) { tell(p, `§cOnly ${m.ownerName} and the players they allow can give ${m.name} tools.`); return false; }
  if (roleOf(e) === "Hauler") { tell(p, `§c${m.name} is a Hauler: it carries, it doesn't dig, so it has no use for tools.`); return false; }
  const pinv = /** @type {import("@minecraft/server").Container} */ (p.getComponent("minecraft:inventory")?.container);
  const winv = /** @type {import("@minecraft/server").Container} */ (e.getComponent("minecraft:inventory")?.container);
  const cur = pinv?.getItem(p.selectedSlotIndex);
  const info = toolInfo(cur);
  if (!cur || !info || !winv) { tell(p, "§cHold the tool you want to give."); return false; }
  const r = addToKit(winv, cur);
  if (!r.ok) { tell(p, `§c${m.name}'s kit is full (${KIT_SLOTS} tools). Crouch and tap to take one back first.`); return false; }
  pinv.setItem(p.selectedSlotIndex, undefined);
  if (r.spill) e.dimension.spawnItem(r.spill, e.location);
  updateTag(e);
  tell(p, `${m.name} took the ${info.label}. Tools: ${kit(winv).map((t) => t.info.label).join(", ")}.`);
  return true;
}

/** @param {Player} p @param {Commander} by @param {Entity} e */
async function toolsMenu(p, by, e) {
  const m = meta(e);
  const manage = canManage(by, m);
  const winv = /** @type {import("@minecraft/server").Container} */ (e.getComponent("minecraft:inventory")?.container);
  const k = kit(winv);
  const pinv = /** @type {import("@minecraft/server").Container} */ (p.getComponent("minecraft:inventory")?.container);
  const held = pinv.getItem(p.selectedSlotIndex);
  const pref = toolPref(e);
  const lines = (k.length ? k.map((t) => `- ${t.info.label}: ${t.left}/${t.max} uses left`).join("\n") : "No tools. Add one so it can work.") +
    `\n\n${pref === "fastest" ? "§eUses the fastest tool§r: its best tool that can do the job, so it digs quicker but wears good tools out." : "§eSaves its best tools§r: the weakest tool that can do the job, so the good ones last for ore."}`;
  /** @type {[string, () => any][]} */
  const b = [];
  if (toolInfo(held) && k.length < KIT_SLOTS) {
    b.push([`Add the ${toolInfo(held)?.label} in my hand`, () => giveHeldTool(p, e)]);
  }
  b.push([pref === "fastest" ? "Switch to: save my best tools" : "Switch to: use the fastest tool", () => {
    setToolPref(e, pref === "fastest" ? "save" : "fastest");
    tell(p, pref === "fastest" ? `${m.name} will save its best tools for the blocks that need them.` : `${m.name} will use its fastest tool for everything.`);
    return toolsMenu(p, by, e);
  }]);
  if (manage) {
    for (const t of k) {
      b.push([`Take back the ${t.info.label} (${t.left}/${t.max})`, () => {
        const item = winv.getItem(t.slot);
        if (!item || !toolInfo(item)) return;
        winv.setItem(t.slot, undefined);
        const left = pinv.addItem(item);
        if (left) p.dimension.spawnItem(left, p.location);
        updateTag(e);
        tell(p, `Took the ${t.info.label} back from ${m.name}.`);
      }]);
    }
  }
  b.push(["Back", () => openMenu(p, e)]);
  const how = toolInfo(held) ? "" : "\n\nTo add a tool, hold it and open this menu again.";
  await menu(p, `${m.name}: tools`, `Tool kit (up to ${KIT_SLOTS}). For each block it uses the right kind of tool at the lowest tier that can harvest it, and switches when one breaks.\n${lines}${how}`, b);
}

/** Chests in the player's hand. @param {Player} p */
function heldChests(p) {
  const it = p.getComponent("minecraft:inventory")?.container?.getItem(p.selectedSlotIndex);
  return it?.typeId === CHEST ? it.amount : 0;
}

/**
 * Hands the chests in the player's hand to a Hauler: it sets them up in the depot as it needs them.
 * @param {Player} p @param {Entity} e
 */
export function giveHeldChests(p, e) {
  if (!e.isValid) return;
  const m = meta(e);
  if (!canCommand(whoIs(p), m)) return tell(p, `§cOnly people ${m.name} takes orders from can give it chests.`);
  const pinv = /** @type {import("@minecraft/server").Container} */ (p.getComponent("minecraft:inventory")?.container);
  const held = pinv?.getItem(p.selectedSlotIndex);
  if (held?.typeId !== CHEST) return tell(p, "§cHold the chests you want to give.");
  const left = takeChests(e, held);
  pinv.setItem(p.selectedSlotIndex, left);
  const n = held.amount - (left?.amount ?? 0);
  tell(p, n ? `${m.name} took ${n} chest${n === 1 ? "" : "s"} for the depot.` : `${m.name} has no room for more chests.`);
}

/** A Hauler's pickup points: where it collects on its rounds, and taking stake points off. @param {Player} p @param {Commander} by @param {Entity} e */
async function pickupMenu(p, by, e) {
  const m = meta(e);
  const spots = pickupSpots(e);
  const own = getJSON(e, "crew:pickups", []);
  const body = (spots.length ? `On each round ${m.name} collects from:\n${spots.map((s) => `- ${s.label} (${fmt(s)})`).join("\n")}` : `${m.name} has nowhere to collect from yet.`) +
    "\n\nIt collects from its settlement's Diggers' and Miners' drop-off chests by itself. To add another chest, link it with the Survey Stake (tap it), then tap the chest and pick Hauler pickup. It never takes from home chests.";
  /** @type {[string, () => any][]} */
  const b = [];
  for (const s of spots) if (own.some((/** @type {any} */ x) => keyOf(x) === keyOf(s))) b.push([`Stop collecting at ${fmt(s)}`, () => say(p, removePickup(e, s))]);
  b.push(["Back", () => openMenu(p, e)]);
  await menu(p, `${m.name}: pickup points`, body, b);
}

/** @param {Player} p @param {Entity} e */
async function roleForm(p, e) {
  const m = meta(e);
  // Hauler stays off this list: its role comes from the bundle and boots, not the menu.
  const menuRoles = [...TOOL_ROLES, "Sifter", "Smith"];
  if (isWorking(e)) return menu(p, m.name, `Stop ${m.name} before changing its role.`, [["OK", () => {}]]);
  const f = new ModalFormData().title(`${m.name}: role`)
    .dropdown("Role: Digger digs quarries; Miner prospects for ore; Woodcutter keeps a forest; Farmer keeps a field; Sifter runs a sieve; Smith works a forge", menuRoles, { defaultValueIndex: Math.max(0, menuRoles.indexOf(roleOf(e))) })
    .submitButton("Save");
  const r = await show(p, f);
  if (!r?.formValues) return;
  const role = menuRoles[Number(r.formValues[0])];
  setRole(e, role);
  const note = role === "Digger" ? " It digs quarries." : role === "Miner" ? " It prospects for ore." : role === "Sifter" ? " It sifts at a sieve." : role === "Smith" ? " It works a forge." : role === "Woodcutter" ? " It keeps a forest." : role === "Farmer" ? " It keeps a field." : "";
  tell(p, `${m.name} is now a ${role}.${note}`);
}

/** @param {Player} p @param {Entity} e */
async function nameForm(p, e) {
  const m = meta(e);
  const f = new ModalFormData().title(`Rename ${m.name}`).textField("Name", m.name, { defaultValue: m.name }).submitButton("Save");
  const r = await show(p, f);
  const name = String(r?.formValues?.[0] ?? "").trim();
  if (!name || name === m.name) return;
  tell(p, `Renamed to ${renameWorker(e, name)}.`);
}

/** @param {Player} p @param {Entity} e */
async function crewMenu(p, e) {
  const m = meta(e);
  /** @type {[string, () => any][]} */
  const b = [["Allow a player", async () => {
    const others = world.getAllPlayers().filter((pl) => pl.id !== m.ownerId && !m.crew.some((c) => c.id === pl.id || c.name === pl.name));
    if (!others.length) return menu(p, m.name, "Nobody else who isn't already allowed is online. You can also use /crew:allow later.", [["OK", () => crewMenu(p, e)]]);
    const f = new ModalFormData().title(`Who else can give ${m.name} orders?`).dropdown("Player", others.map((pl) => pl.name)).submitButton("Allow");
    const r = await show(p, f);
    if (!r?.formValues) return;
    const pl = others[Number(r.formValues[0])];
    const crew = meta(e).crew;
    crew.push({ id: pl.id, name: pl.name });
    setJSON(e, "crew:crew", crew);
    tell(p, `${pl.name} can now give ${m.name} orders.`);
    tell(pl, `${p.name} let you give orders to ${m.name}.`);
  }]];
  for (const c of m.crew) {
    b.push([`Remove ${c.name}`, () => {
      setJSON(e, "crew:crew", meta(e).crew.filter((x) => !(x.id === c.id && x.name === c.name)));
      tell(p, `${c.name} can no longer give ${m.name} orders.`);
    }]);
  }
  b.push(["Back", () => openMenu(p, e)]);
  const list = m.crew.length ? m.crew.map((c) => c.name).join(", ") : "nobody else yet";
  await menu(p, `${m.name}: who can give orders`, `Owner: ${m.ownerName}.\nAlso allowed: ${list}.\nServer operators can always give orders.`, b);
}

/** @param {Player} p @param {Entity} e */
async function dismissForm(p, e) {
  const m = meta(e);
  await menu(p, `Dismiss ${m.name}?`, `${m.name} stops work and drops its tools, everything it carries, and its barrel and pumpkin.`, [
    ["Dismiss", () => {
      onDismiss(e.id);
      stopJob(e, undefined);
      dismissWorker(e);
      tell(p, `${m.name} dismissed.`);
    }],
    ["Cancel", () => {}],
  ]);
}

// ---------- the settlement (crouch-tap its bell) ----------
/**
 * Crouch-tapping a bell: found a settlement at your own bell, move or re-hang yours, or open the
 * settlement menu. Other bells just say whose they are.
 * @param {Player} p @param {import("@minecraft/server").Block} block
 */
export async function bellMenu(p, block) {
  const t = bellTap(p, block);
  if (t.kind === "menu" && t.s) return settlementMenu(p, t.s.id);
  if (t.kind === "rehang") return tell(p, moveBell(p, block).message);
  if (t.kind === "move" && t.s) {
    const from = t.s.bell;
    return menu(p, "Move your settlement here?", `${t.s.name}'s bell is at ${from ? fmt(from) : "?"}. Ring it from this bell instead? The old bell becomes an ordinary bell; workers, members and name stay the same.`, [
      ["Move it here", () => say(p, moveBell(p, block))],
      ["Cancel", () => {}],
    ]);
  }
  if (t.kind !== "found") return tell(p, bellRefusal(t));
  const f = new ModalFormData().title("Found a settlement here?")
    .textField("Every worker you build belongs to your settlement, and you can see them all from this bell. Name it:", `${p.name}'s Settlement`, { defaultValue: `${p.name}'s Settlement` })
    .submitButton("Found it");
  const r = await show(p, f);
  if (!r?.formValues) return;
  say(p, foundSettlement(p, block, String(r.formValues[0] ?? "")));
}

/** @param {Player} p @param {string} id  the settlement's id (re-read each time, so the menu is current) */
async function settlementMenu(p, id) {
  const s = settlementOf({ id: p.id, name: p.name });
  if (!s || s.id !== id) return tell(p, "You're no longer part of that settlement.");
  const by = whoIs(p);
  const roster = rosterOf(s);
  const members = s.members.length ? s.members.map((m) => m.name).join(", ") : "none yet";
  const body = `Founder: ${s.ownerName}. Members: ${members}.\nWorkers: ${roster.length} of ${getCap() * (s.members.length + 1)} (${getCap()} for each person in it).${s.bell ? "" : "\n§eThe bell isn't up: place a bell and crouch-tap it.§r"}`;
  /** @type {[string, () => any][]} */
  const b = [[`Workers (${roster.length})`, () => rosterMenu(p, s.id)]];
  b.push(["Storage", () => storageMenu(p, s.id)]);
  b.push(["Give orders to everyone", () => everyoneMenu(p, s.id)]);
  b.push(["Members", () => membersMenu(p, s.id)]);
  b.push(["Name", () => settlementNameForm(p, s.id)]);
  if (s.bell) b.push(["Move the bell", () => moveBellForm(p, s.id)]);
  b.push(["Leave the settlement", () => leaveForm(p, s.id)]);
  if (by.isOp) b.push([`Worker limit: ${getCap()} each`, () => capForm(p, s.id)]);
  b.push(["How workers work", () => openGuide(p)]);
  b.push(["Close", () => {}]);
  await menu(p, s.name, body, b);
}

/** @param {number} n */
const count = (n) => n.toLocaleString("en-US");
/** "as of 20 min ago" for chests that weren't loaded at the last read. @param {number | undefined} ts */
function age(ts) {
  if (!ts) return "never read";
  const m = Math.round((Date.now() - ts) / 60000);
  return m < 1 ? "just now" : `as of ${m} min ago`;
}

/**
 * What the settlement has: totals per item across its storage chests, most first. Tap an item to
 * see which chests hold it.
 * @param {Player} p @param {string} id
 */
async function storageMenu(p, id) {
  const s = settlementOf({ id: p.id, name: p.name });
  if (!s || s.id !== id) return;
  const { totals, chests } = ledger(s);
  const counted = chests.filter((c) => c.items && !c.dup);
  const stale = counted.filter((c) => c.ts && Date.now() - c.ts > 60000).length;
  const body = (totals.length
    ? `Everything in ${s.name}'s storage chests (${counted.length}):`
    : "Nothing in storage yet. Storage chests are your workers' home chests and drop-offs, your named places, and chests you add by tapping them with the Survey Stake.")
    + (stale ? `\n§7${stale} chest${stale === 1 ? " is" : "s are"} far away: their counts are from when they were last loaded.§r` : "");
  /** @type {[string, () => any][]} */
  const more = totals.length > 40 ? `\n§7Showing the 40 biggest of ${totals.length} kinds of item.§r` : "";
  const b = totals.slice(0, 40).map((t) => /** @type {[string, () => any]} */ ([`${itemName(t.id)}: ${count(t.n)}`, () => itemMenu(p, s.id, t.id)]));
  b.push([`Storage chests (${chests.length})`, () => chestsMenu(p, s.id)]);
  b.push(["Back", () => settlementMenu(p, s.id)]);
  await menu(p, `${s.name}: storage`, body + more, b);
}

/** @param {Player} p @param {string} id @param {string} item */
async function itemMenu(p, id, item) {
  const s = settlementOf({ id: p.id, name: p.name });
  if (!s || s.id !== id) return;
  const where = whereIs(s, item).map((w) => `${w.label}: ${count(w.n)} (${age(w.ts)})`).join("\n");
  await menu(p, itemName(item), where || "None left.", [["Back", () => storageMenu(p, id)]]);
}

/** @param {Player} p @param {string} id */
async function chestsMenu(p, id) {
  const s = settlementOf({ id: p.id, name: p.name });
  if (!s || s.id !== id) return;
  const lines = ledger(s).chests.map((c) => {
    const n = c.items ? Object.values(c.items).reduce((a, x) => a + x, 0) : 0;
    const state = c.dup ? "other half of a double chest" : c.gone ? "§cno chest there any more§r" : `${count(n)} items, ${age(c.ts)}`;
    return `${c.label} (${c.x} ${c.y} ${c.z}): ${state}`;
  });
  await menu(p, `${s.name}: storage chests`, `${lines.join("\n") || "None yet."}\n\nTo add a chest or barrel, tap it with the Survey Stake and pick Add to settlement storage.`, [["Back", () => storageMenu(p, id)]]);
}

/** Settlement orders: pick the order, then who gets it (everyone or one role). @param {Player} p @param {string} id */
async function everyoneMenu(p, id) {
  const s = settlementOf({ id: p.id, name: p.name });
  if (!s || s.id !== id) return;
  /** @type {[string, () => any][]} */
  const b = SETTLEMENT_ORDERS.map(([job, label]) => /** @type {[string, () => any]} */ ([label, () => whoMenu(p, id, job, label)]));
  b.push(["Back", () => settlementMenu(p, id)]);
  await menu(p, `${s.name}: orders to everyone`, "Far-away workers do it as soon as their area is loaded again. Digging orders are still given one worker at a time.", b);
}

/** @param {Player} p @param {string} id @param {string} job @param {string} label */
async function whoMenu(p, id, job, label) {
  const s = settlementOf({ id: p.id, name: p.name });
  if (!s || s.id !== id) return;
  const loaded = new Map(loadedWorkers().map((e) => [e.id, e]));
  const seen = getSeen();
  const roles = [...new Set(rosterOf(s).map((r) => { const e = loaded.get(r.id); return e ? roleOf(e) : seen[r.id]?.role; }).filter((x) => !!x))].sort();
  /** @type {[string, () => any][]} */
  const b = [["Everyone", () => say(p, orderSettlement(whoIs(p), s, job, "all"))]];
  for (const r of roles) b.push([`All ${r}s`, () => say(p, orderSettlement(whoIs(p), s, job, /** @type {string} */ (r)))]);
  b.push(["Back", () => everyoneMenu(p, id)]);
  await menu(p, `${label}: who?`, "", b);
}

/** One button per worker: name and role, then what it's doing and where. @param {Player} p @param {string} id */
async function rosterMenu(p, id) {
  const s = settlementOf({ id: p.id, name: p.name });
  if (!s || s.id !== id) return;
  const loaded = loadedWorkers();
  const loadedIds = new Set(loaded.map((e) => e.id));
  const roster = rosterOf(s);
  const now = Date.now();
  /** @type {[string, () => any][]} */
  const b = roster.map((r) => {
    const l = rosterLine(r, { viewer: p, loadedIds, now });
    return /** @type {[string, () => any]} */ ([`${l.title}\n§8${l.line}`, () => {
      const e = loaded.find((x) => x.id === r.id);
      return e ? openMenu(p, e) : farMenu(p, s.id, r);
    }]);
  });
  b.push(["Back", () => settlementMenu(p, s.id)]);
  await menu(p, `${s.name}: workers`, roster.length ? "Tap a worker for its menu." : "No workers yet. Build one: tools in a barrel, a carved pumpkin on top.", b);
}

/**
 * A worker that isn't loaded: what it was last doing, and orders that wait until its area loads.
 * @param {Player} p @param {string} id @param {{id: string, name: string, ownerId: string, ownerName: string}} r
 */
async function farMenu(p, id, r) {
  const by = whoIs(p);
  const seen = getSeen()[r.id];
  const can = canCommand(by, { name: r.name, ownerId: r.ownerId, ownerName: r.ownerName, crew: [] });
  const body = `${r.name} isn't loaded (nobody is near it).${seen ? ` Last seen at ${fmt(seen)}: ${seen.status}.` : ""}${can ? "\nOrders wait until its area is loaded again." : ""}`;
  /** @type {[string, () => any][]} */
  const b = [];
  if (can) {
    // only orders that make sense without seeing where it is (no Come here, no new dig)
    for (const [label, job] of [["Stop", "stop"], ["Continue its dig", "resume"], ["Drop off", "drop_off"]]) {
      b.push([label, () => say(p, queueOrder(r.id, by, { worker: r.name, job, params: {} }))]);
    }
  }
  const s = settlementOf({ id: p.id, name: p.name });
  if (s && s.id === id) {
    b.push(["Forget this worker", () => menu(p, `Forget ${r.name}?`, `Only if it's gone for good (killed, or lost in the void). It comes off the list and stops counting toward the worker limit. If it's only far away, it comes back on the list next time its area loads, so nothing is lost.`, [
      ["Forget it", () => say(p, forgetMissing(by, s, r.id))],
      ["Cancel", () => farMenu(p, id, r)],
    ])]);
  }
  b.push(["Back", () => rosterMenu(p, id)]);
  await menu(p, r.name, body, b);
}

/** @param {Player} p @param {string} id */
async function membersMenu(p, id) {
  const s = settlementOf({ id: p.id, name: p.name });
  if (!s || s.id !== id) return;
  const by = whoIs(p);
  /** @type {[string, () => any][]} */
  const b = [["Add a member", async () => {
    const others = world.getAllPlayers().filter((pl) => !settlementOf({ id: pl.id, name: pl.name }));
    if (!others.length) return menu(p, s.name, "Everyone online already belongs to a settlement.", [["OK", () => membersMenu(p, id)]]);
    const f = new ModalFormData().title(`Add a member to ${s.name}`)
      .dropdown("Members' workers join the settlement, and members can give orders to all its workers.", others.map((pl) => pl.name))
      .submitButton("Add");
    const r = await show(p, f);
    if (!r?.formValues) return;
    const pl = others[Number(r.formValues[0])];
    say(p, addMember(by, s, { id: pl.id, name: pl.name }));
  }]];
  for (const m of s.members) if (m.id !== p.id) b.push([`Remove ${m.name}`, () => say(p, removeMember(by, s, m.id))]);
  if (p.id === s.ownerId) for (const m of s.members) b.push([`Make ${m.name} the founder`, () => say(p, makeFounder(by, s, m.id))]);
  b.push(["Back", () => settlementMenu(p, id)]);
  await menu(p, `${s.name}: members`, `Founder: ${s.ownerName}. Members: ${s.members.length ? s.members.map((m) => m.name).join(", ") : "none yet"}.\nEveryone in the settlement runs it together: their workers belong to it, and they can give orders to every worker, add and remove members, rename it and move its bell. Only the founder can hand the founder role to someone else, and the founder can't be removed.`, b);
}

/** @param {Player} p @param {string} id */
async function leaveForm(p, id) {
  const s = settlementOf({ id: p.id, name: p.name });
  if (!s || s.id !== id) return;
  const body = p.id === s.ownerId && s.members.length ? "You're the founder: make someone else the founder first (Members)." : p.id === s.ownerId ? "Nobody else is in it, so the settlement ends and its bell becomes an ordinary bell. Your workers are kept." : "The workers stay with the settlement. You can found your own afterwards.";
  await menu(p, `Leave ${s.name}?`, body, [
    ["Leave", () => say(p, removeMember(whoIs(p), s, p.id))],
    ["Cancel", () => settlementMenu(p, id)],
  ]);
}

/** @param {Player} p @param {string} id */
async function settlementNameForm(p, id) {
  const s = settlementOf({ id: p.id, name: p.name });
  if (!s || s.id !== id) return;
  const r = await show(p, new ModalFormData().title("Name").textField("Settlement name", s.name, { defaultValue: s.name }).submitButton("Save"));
  if (r?.formValues) say(p, renameSettlement(whoIs(p), s, String(r.formValues[0] ?? "")));
}

/** @param {Player} p @param {string} id */
async function moveBellForm(p, id) {
  const s = settlementOf({ id: p.id, name: p.name });
  if (!s || s.id !== id) return;
  await menu(p, "Move the bell", "The bell goes into your inventory. Your workers, members and name are kept, but the settlement menu isn't available until you place the bell and crouch-tap it.", [
    ["Take the bell down", () => say(p, packBell(p))],
    ["Cancel", () => settlementMenu(p, id)],
  ]);
}

/** Operators: the per-player worker limit. @param {Player} p @param {string} id */
async function capForm(p, id) {
  const cap = getCap();
  const r = await show(p, new ModalFormData().title("Worker limit")
    .slider("Workers for each person in a settlement, and for a player on their own (keeps the server running smoothly)", 1, Math.max(24, cap), { defaultValue: cap, valueStep: 1 })
    .submitButton("Save"));
  if (r?.formValues && Number(r.formValues[0]) !== cap) say(p, setCap(whoIs(p), Number(r.formValues[0])));
  else settlementMenu(p, id);
}
