// Worker character (specs/character.md): rank per role, personality, nearby talk, a 14-day
// journal, and the villager-style day (midday break, evening gathering, head home before dusk).
// Movement stays in runner.js. This file decides and remembers.
//
// Smith (role index 6, unmerged feat/smith) is a row in WORK and BREAK_SPOT only. When ROLE_LIST
// includes "Smith", noteWork(e, "smelted", n) from the forge raises that score, and the station
// break already applies. Until then roleOf never returns Smith, so this branch does not pretend
// a Smith is in the world.
import { system, world } from "@minecraft/server";
import { canSee } from "./blocks.js";
import { bedside, DUSK, GATHER_FROM, GATHER_TO, getHome, HEAD_HOME, MIDDAY_FROM, MIDDAY_TO } from "./life.js";
import { settlementOf } from "./settlement.js";
import { HAUL_SLOTS, KIT_SLOTS, ROLE_LIST } from "./tools.js";
import { dist, getJSON, setJSON } from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {{x:number,y:number,z:number}} V3 */

export const RANKS = ["Novice", "Apprentice", "Journeyman", "Expert", "Master"];
/** Score within the current role. Retunable, like the sieve odds. Master is many days of work. */
export const RANK_AT = [0, 500, 2000, 8000, 20000];
/** Speed bonus per rank above Novice. Apprentice is 5% faster, Master 20%. */
export const SPEED_PER_RANK = 0.05;
/** Extra Hauler cargo stacks per rank above Novice. Novice stays at HAUL_SLOTS (18). */
export const CARGO_PER_RANK = 2;
/** Kit 5 + cargo + 5 supply slots still fit in the 36-slot inventory. Master cargo is 26. */
export const CARGO_MAX = 26;
/** Master tools take damage half as often (on top of Unbreaking). Not x-ray. */
export const MASTER_WEAR = 2;
/** How far a Miner follows exposed ore along open air. Master adds ORE_SIGHT_BONUS. Still needs canSee. */
export const ORE_SIGHT = 16;
export const ORE_SIGHT_BONUS = 8;
export const JOURNAL_DAYS = 14;
/** Chat and the glance reach players standing this close. A few blocks. */
export const TALK_RANGE = 6;
export const GLANCE_RANGE = 5;
export const GLANCE_TICKS = 8;
export const GLANCE_COOL = 200;
/** Unsolicited flavor, about three minutes. A find or lava can speak sooner, still not every block. */
export const TALK_GAP = 3600;
export const TALK_REACT = 200;
export const TALK_GATHER = 400;
export const GREET_GAP = 6000;
/**
 * Walk budget for "can they get there in time". The scripted step is about 7 ticks on the flat
 * (runner.js MOVE_TICKS.normal); 8 leaves a little for corners.
 */
export const TICKS_PER_BLOCK = 8;
/** Ticks of mingling the gathering tries to keep after the walk. */
export const GATHER_MINGLE = 200;
/** Farther than this from the gathering spot, they skip it and keep working until the head-home hour. */
export const GATHER_REACH = 64;
/** A round trip home fits in the midday break when the bed is this close. Farther: they eat on site. */
export const MIDDAY_HOME_REACH = 24;
/** Idle stroll is pulled back inside this distance of the bedside. */
export const STROLL_RADIUS = 8;

/**
 * What raises each role's own score. A worker who changes role keeps the old score and starts
 * the new one at whatever it already was (often zero).
 * Smith counts items smelted, crafted, or repaired as one "smelted" total until the forge splits it.
 */
export const WORK = {
  Miner: ["blocks", "finds"],
  Digger: ["blocks"],
  Woodcutter: ["logs"],
  Farmer: ["crops"],
  Hauler: ["delivered"],
  Sifter: ["sifted"],
  Smith: ["smelted"],
};

/**
 * Where the midday break happens.
 * site: walk home only when the bed is close, otherwise eat where they work.
 * station: Sifter and Smith stay at the sieve or forge. A powered sieve keeps running.
 * rounds: the Hauler does not pause. Its three rounds stay as they are.
 */
export const BREAK_SPOT = {
  Miner: "site",
  Digger: "site",
  Woodcutter: "site",
  Farmer: "site",
  Hauler: "rounds",
  Sifter: "station",
  Smith: "station",
};

/** @param {string} role */
export const breakSpot = (role) => BREAK_SPOT[role] ?? "site";

const FAVOURITES = {
  Miner: ["diamond", "iron", "gold", "copper", "lapis", "redstone", "emerald", "coal"],
  Digger: ["clay", "gravel", "sand", "dirt", "mud", "granite"],
  Woodcutter: ["oak", "spruce", "birch", "jungle", "acacia", "cherry"],
  Farmer: ["wheat", "carrots", "potatoes", "beetroot", "pumpkin", "melon"],
  Hauler: ["cobblestone", "iron", "wood", "food", "torches", "gravel"],
  Sifter: ["flint", "iron nuggets", "coal", "gold nuggets", "seeds"],
  Smith: ["iron tools", "copper", "gold", "shields", "shears"],
};
const QUIRKS = [
  "hums while working",
  "names every tool",
  "counts steps out loud",
  "saves the last bite of food",
  "talks to the chest",
  "straightens the hat before starting",
  "stacks things by colour",
  "watches the sky at noon",
];

// Same keys as sift.js. Duplicated so this file does not import sift.js (that file imports the runner).
const SIEVE_LINK = "crew:sieveLink";
const SIEVE_PAUSED = "crew:sievePaused";
/** @type {((e: Entity) => boolean) | null} */
let sievePause = null;
/** @type {((e: Entity) => string) | null} */
let sieveResume = null;
/** sift.js registers the real pause so a linked sieve is remembered. @param {{pause: (e: Entity) => boolean, resume: (e: Entity) => string}} h */
export function bindSieve(h) {
  sievePause = h.pause;
  sieveResume = h.resume;
}

/** @param {string} s */
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** @param {string} seed @param {string[]} list @param {number} salt */
function pick(seed, list, salt) {
  return list[hash(`${seed}:${salt}`) % list.length];
}

/** Role string stored on the worker. Matches roleOf for every name on ROLE_LIST, including a future Smith. */
export function roleName(e) {
  const r = e.getDynamicProperty("crew:role");
  return typeof r === "string" && ROLE_LIST.includes(r) ? r : "Miner";
}

/** @param {Entity} e @returns {Record<string, number>} */
function scores(e) {
  const c = getJSON(e, "crew:career", undefined);
  return c && typeof c.scores === "object" && c.scores ? { ...c.scores } : {};
}
/** @param {Entity} e @param {Record<string, number>} next */
function writeScores(e, next) {
  setJSON(e, "crew:career", { scores: next });
  syncBadge(e);
}

/** @param {number} score */
export function rankIndexFromScore(score) {
  let i = 0;
  for (let k = 0; k < RANK_AT.length; k++) if (score >= RANK_AT[k]) i = k;
  return i;
}
/** @param {number} index */
export const rankNameAt = (index) => RANKS[Math.max(0, Math.min(RANKS.length - 1, index))];

/** Score for one role. Missing career (an old save) is 0, which is Novice. @param {Entity} e @param {string} [role] */
export function scoreOf(e, role = roleName(e)) {
  const n = scores(e)[role];
  return typeof n === "number" && n > 0 ? n : 0;
}
/** Rank index for the worker's current role. @param {Entity} e */
export function rankIndex(e) {
  return rankIndexFromScore(scoreOf(e));
}
/** @param {Entity} e @param {string} [role] */
export function rankName(e, role = roleName(e)) {
  return rankNameAt(rankIndexFromScore(scoreOf(e, role)));
}

/** Keeps the client badge (crew:rank, 0 Novice through 4 Master) in step with the score. @param {Entity} e */
export function syncBadge(e) {
  try {
    const want = rankIndex(e);
    if (e.getProperty("crew:rank") !== want) e.setProperty("crew:rank", want);
  } catch {
    /* entity gone */
  }
}

/**
 * Adds to one role's score when that role counts this kind of work.
 * @param {Entity} e @param {string} role @param {string} kind @param {number} [n]
 * @returns {number} the new score, or the old one when this role ignores the kind
 */
export function addScore(e, role, kind, n = 1) {
  const kinds = WORK[/** @type {keyof typeof WORK} */ (role)];
  if (!kinds || !kinds.includes(kind) || n <= 0) return scoreOf(e, role);
  const all = scores(e);
  const next = (all[role] ?? 0) + n;
  all[role] = next;
  writeScores(e, all);
  return next;
}

/**
 * Counts work for the worker's current role, and keeps today's journal tally.
 * @param {Entity} e @param {string} kind @param {number} [n]
 */
export function noteWork(e, kind, n = 1) {
  addScore(e, roleName(e), kind, n);
  if (n <= 0) return;
  const cur = ensureToday(e);
  cur.counts[kind] = (cur.counts[kind] ?? 0) + n;
  setJSON(e, "crew:today", cur);
}

/** A notable line for today's journal ("a lava scare"), once each. @param {Entity} e @param {string} text */
export function noteEvent(e, text) {
  const cur = ensureToday(e);
  if (cur.notes.includes(text)) return;
  cur.notes.push(text);
  if (cur.notes.length > 4) cur.notes.shift();
  setJSON(e, "crew:today", cur);
}

/** @param {Entity} e @param {string} rank */
export function setRank(e, rank) {
  const i = RANKS.indexOf(rank);
  const name = String(e.getDynamicProperty("crew:name") ?? "This worker");
  if (i < 0) return { ok: false, message: `Dev mode: unknown rank "${rank}".` };
  const role = roleName(e);
  const all = scores(e);
  all[role] = RANK_AT[i];
  writeScores(e, all);
  return { ok: true, message: `Dev mode: ${name} is now ${rank} ${role}. The badge updates when you look.` };
}

/** Three sample days so a playtest can open the journal without waiting a fortnight. @param {Entity} e */
export function sampleJournal(e) {
  const day = world.getDay();
  const rows = [
    { day: Math.max(0, day - 2), counts: { blocks: 40 }, notes: ["a lava scare"] },
    { day: Math.max(0, day - 1), counts: { blocks: 12, finds: 1 }, notes: [] },
    { day, counts: { blocks: 3 }, notes: [] },
  ];
  setJSON(e, "crew:journal", []);
  for (const row of rows) archive(e, { day: row.day, counts: row.counts, notes: row.notes });
  const name = String(e.getDynamicProperty("crew:name") ?? "This worker");
  return { ok: true, message: `Dev mode: ${name} has a sample journal. Open the worker's menu to read it.` };
}

/** @param {Entity} e @returns {number} 1 at Novice, 1.2 at Master */
export function speedFactor(e) {
  return 1 + SPEED_PER_RANK * rankIndex(e);
}
/** Extra Unbreaking-style stride. Master is 2, everyone else 1. @param {Entity} e */
export function wearStride(e) {
  return rankIndex(e) >= RANKS.length - 1 ? MASTER_WEAR : 1;
}
/** Hauler cargo stacks at this rank. Novice is 18. Never past CARGO_MAX. @param {Entity} e */
export function cargoLimit(e) {
  return Math.min(CARGO_MAX, HAUL_SLOTS + CARGO_PER_RANK * rankIndex(e));
}
/** First supply slot. Novice is 23, the same as SUPPLY_FIRST. @param {Entity} e */
export function supplyFrom(e) {
  return KIT_SLOTS + cargoLimit(e);
}
/**
 * How many stacks this worker may carry. A Hauler's cap grows with rank and stays inside the
 * inventory. A tool worker stays at 31 (36 slots minus the 5 kit slots) at every rank.
 * @param {Entity} e
 */
export function carryCap(e) {
  if (roleName(e) === "Hauler") return cargoLimit(e);
  return 31;
}
/** Air-flood distance for exposed ore. Master Miners see a bit farther. Buried ore is unchanged. @param {Entity} e */
export function oreSightReach(e) {
  return ORE_SIGHT + (rankIndex(e) >= RANKS.length - 1 && roleName(e) === "Miner" ? ORE_SIGHT_BONUS : 0);
}
/**
 * True when ore at `block` is close enough for this worker and nothing solid is in the way.
 * A block behind stone is false at every rank.
 * @param {import("@minecraft/server").Dimension} dim @param {V3} from @param {V3} block @param {Entity} e
 */
export function canNoticeOre(dim, from, block, e) {
  const reach = oreSightReach(e);
  const far = Math.max(Math.abs(from.x - block.x), Math.abs(from.y - block.y), Math.abs(from.z - block.z));
  if (far > reach) return false;
  return canSee(dim, from, block);
}

/**
 * Personality from a seed (the entity id, plus a reroll salt). The same seed and role always
 * give the same favourite, quirk, and lines. The name is not part of the seed.
 * @param {string} seed @param {string} role
 */
export function personalityFor(seed, role) {
  const list = FAVOURITES[/** @type {keyof typeof FAVOURITES} */ (role)] ?? FAVOURITES.Miner;
  const favourite = pick(seed, list, 1);
  const quirk = pick(seed, QUIRKS, 2);
  const lines = {
    greet: `Hello. ${favourite} is my favourite.`,
    find: `${favourite}! That's a good one.`,
    lava: "Lava. I'll leave it and go around.",
    gather: `Before dark, then. Anyone seen any ${favourite}?`,
    rest: "A short rest.",
  };
  return { favourite, quirk, lines };
}
/** @param {Entity} e */
export function traitSeed(e) {
  const salt = Number(e.getDynamicProperty("crew:traitSalt") ?? 0);
  return `${e.id}:${salt}`;
}
/** @param {Entity} e */
export function personality(e) {
  return personalityFor(traitSeed(e), roleName(e));
}
/** New favourite and quirk. The id stays, so a rename still does not roll this. @param {Entity} e */
export function rerollTraits(e) {
  const n = Number(e.getDynamicProperty("crew:traitSalt") ?? 0) + 1;
  e.setDynamicProperty("crew:traitSalt", n);
  return personality(e);
}

// ---------- journal ----------
/**
 * @typedef {{day: number, counts: Record<string, number>, notes: string[]}} Today
 * @typedef {{day: number, text: string}} JournalLine
 */

/** @param {Entity} e @returns {Today} */
function ensureToday(e) {
  const day = world.getDay();
  const cur = getJSON(e, "crew:today", undefined);
  if (!cur || typeof cur.day !== "number") {
    const fresh = { day, counts: {}, notes: [] };
    setJSON(e, "crew:today", fresh);
    return fresh;
  }
  if (cur.day !== day) {
    archive(e, cur);
    const fresh = { day, counts: {}, notes: [] };
    setJSON(e, "crew:today", fresh);
    return fresh;
  }
  cur.counts ??= {};
  cur.notes ??= [];
  return cur;
}

/** @param {string} role @param {Today} rec */
function dayLine(role, rec) {
  const c = rec.counts ?? {};
  /** @type {string[]} */
  const bits = [];
  if (c.blocks) bits.push(`dug ${c.blocks} block${c.blocks === 1 ? "" : "s"}`);
  if (c.finds) bits.push(`${c.finds} find${c.finds === 1 ? "" : "s"}`);
  if (c.logs) bits.push(`cut ${c.logs} log${c.logs === 1 ? "" : "s"}`);
  if (c.crops) bits.push(`harvested ${c.crops} crop${c.crops === 1 ? "" : "s"}`);
  if (c.delivered) bits.push(`delivered ${c.delivered} stack${c.delivered === 1 ? "" : "s"}`);
  if (c.sifted) bits.push(`sifted ${c.sifted} piece${c.sifted === 1 ? "" : "s"}`);
  if (c.smelted) bits.push(`finished ${c.smelted} piece${c.smelted === 1 ? "" : "s"}`);
  if (!bits.length && role) bits.push("a quiet day");
  const notes = (rec.notes ?? []).slice(0, 3);
  const work = bits.join(", ") || "a quiet day";
  return `Day ${rec.day}: ${work}${notes.length ? `, ${notes.join(", ")}` : ""}`;
}

/** @param {Entity} e @param {Today} rec */
function archive(e, rec) {
  const counts = rec.counts ?? {};
  const any = Object.values(counts).some((n) => n > 0) || (rec.notes ?? []).length > 0;
  if (!any) return;
  const text = dayLine(roleName(e), rec);
  /** @type {JournalLine[]} */
  const log = getJSON(e, "crew:journal", []);
  log.push({ day: rec.day, text });
  const trimmed = log.filter((row) => rec.day - row.day < JOURNAL_DAYS).slice(-JOURNAL_DAYS);
  setJSON(e, "crew:journal", trimmed);
}

/** Saved lines plus today, newest last, at most JOURNAL_DAYS. @param {Entity} e @returns {JournalLine[]} */
export function journalLines(e) {
  const today = ensureToday(e);
  /** @type {JournalLine[]} */
  const log = getJSON(e, "crew:journal", []);
  const curCounts = today.counts ?? {};
  const hasToday = Object.values(curCounts).some((n) => n > 0) || (today.notes ?? []).length > 0;
  const rows = hasToday ? [...log, { day: today.day, text: dayLine(roleName(e), today) }] : [...log];
  return rows.filter((row) => world.getDay() - row.day < JOURNAL_DAYS).slice(-JOURNAL_DAYS);
}

/**
 * Menu-only recap of journal lines from days after the owner last opened this worker.
 * The first open (no saved day) is not a recap. This does not send chat.
 * @param {Entity} e
 */
export function awayText(e) {
  const shown = e.getDynamicProperty("crew:shownDay");
  if (typeof shown !== "number") return "";
  const lines = journalLines(e).filter((row) => row.day > shown);
  if (!lines.length) return "";
  return `While you were away: ${lines.map((row) => row.text).join(" ")}`;
}
/** Remember that the owner opened the menu today. @param {Entity} e */
export function markSeen(e) {
  e.setDynamicProperty("crew:shownDay", world.getDay());
}

/** Rank, personality, the away recap, and the journal, for the worker menu. Marks the menu opened. @param {Entity} e */
export function profileText(e) {
  const rank = rankName(e);
  const role = roleName(e);
  const p = personality(e);
  const away = awayText(e);
  markSeen(e);
  const journal = journalLines(e);
  const log = journal.length ? journal.map((row) => row.text).join("\n") : "No days in the journal yet.";
  return [
    `${rank} ${role}. ${p.quirk}. Favourite: ${p.favourite}.`,
    away,
    "Journal:",
    log,
  ].filter((line) => line).join("\n");
}

// ---------- talk (nearby players only; emit still reaches the owner anywhere) ----------
/** @param {Entity} e @param {number} range @returns {Player[]} */
function playersWithin(e, range) {
  /** @type {Player[]} */
  const out = [];
  let list = [];
  try {
    list = world.getAllPlayers();
  } catch {
    return out;
  }
  for (const p of list) {
    if (!p?.isValid || p.dimension?.id !== e.dimension.id || !p.location) continue;
    if (dist(p.location, e.location) <= range) out.push(p);
  }
  return out;
}

/**
 * One flavor line to players within TALK_RANGE. Returns the player ids who heard it.
 * Nobody in range means the cooldown is not used.
 * @param {Entity} e @param {"flavor"|"find"|"lava"|"gather"} kind @param {string} text
 */
export function sayNear(e, kind, text) {
  const now = system.currentTick;
  const gap = kind === "gather" ? TALK_GATHER : kind === "find" || kind === "lava" ? TALK_REACT : TALK_GAP;
  const last = Number(e.getDynamicProperty("crew:talkAt") ?? -1e9);
  if (now - last < gap) return [];
  const heard = playersWithin(e, TALK_RANGE);
  if (!heard.length) return [];
  e.setDynamicProperty("crew:talkAt", now);
  const name = String(e.getDynamicProperty("crew:name") ?? "Worker");
  const line = `§b${name}§r: ${text}`;
  for (const p of heard) {
    try {
      p.sendMessage(line);
    } catch {
      /* player gone */
    }
  }
  return heard.map((p) => p.id);
}

/** Greeting when the owner walks into range. Once per approach, then GREET_GAP ticks. @param {Entity} e */
export function greetNearby(e) {
  const near = playersWithin(e, TALK_RANGE);
  /** @type {string[]} */
  const prev = getJSON(e, "crew:near", []);
  const nowIds = near.map((p) => p.id);
  setJSON(e, "crew:near", nowIds);
  const ownerId = String(e.getDynamicProperty("crew:ownerId") ?? "");
  const ownerName = String(e.getDynamicProperty("crew:ownerName") ?? "");
  /** @type {Record<string, number>} */
  const greeted = getJSON(e, "crew:greet", {});
  const now = system.currentTick;
  const line = personality(e).lines.greet;
  const name = String(e.getDynamicProperty("crew:name") ?? "Worker");
  for (const p of near) {
    const isOwner = (ownerId && p.id === ownerId) || (ownerName && p.name === ownerName);
    if (!isOwner || prev.includes(p.id)) continue;
    if (now - (greeted[p.id] ?? -1e9) < GREET_GAP) continue;
    greeted[p.id] = now;
    try {
      p.sendMessage(`§b${name}§r: ${line}`);
    } catch {
      /* player gone */
    }
  }
  setJSON(e, "crew:greet", greeted);
}

/** Find or lava flavor, rate-limited, nearby only. The event chat is still emit(). @param {Entity} e @param {"find"|"lava"} kind */
export function react(e, kind) {
  const line = personality(e).lines[kind];
  return sayNear(e, kind, line);
}

/** A line to nearby players while gathered, as if talking to another worker. @param {Entity} e */
export function mingle(e) {
  let who = "";
  try {
    const others = e.dimension.getEntities({ type: "crew:worker" }).filter((w) => w.isValid && w.id !== e.id && dist(w.location, e.location) <= 8);
    who = String(others[0]?.getDynamicProperty?.("crew:name") ?? "");
  } catch {
    /* no dimension */
  }
  const line = personality(e).lines.gather;
  return sayNear(e, "gather", who ? `${who}, ${line}` : line);
}

// ---------- the day ----------
/** @param {Entity} e @param {{dim: string, head: V3, foot: V3}} home */
function homePoint(e, home) {
  try {
    return bedside(e.dimension, home);
  } catch {
    return { x: home.foot.x, y: home.foot.y, z: home.foot.z };
  }
}

/**
 * Bell of the owner's settlement, or the bedside when there is no bell.
 * @param {Entity} e @returns {{x:number,y:number,z:number,label:string} | undefined}
 */
export function gatherPoint(e) {
  const ownerId = String(e.getDynamicProperty("crew:ownerId") ?? "");
  if (ownerId) {
    const s = settlementOf({ id: ownerId, name: String(e.getDynamicProperty("crew:ownerName") ?? "") });
    if (s?.bell && s.bell.dim === e.dimension.id) {
      return { x: s.bell.x + 1.5, y: s.bell.y, z: s.bell.z + 0.5, label: "the bell" };
    }
  }
  const home = getHome(e);
  if (!home || home.dim !== e.dimension.id) return undefined;
  const at = homePoint(e, home);
  return { x: at.x + 0.5, y: at.y, z: at.z + 0.5, label: "home" };
}

/**
 * The walk to the gathering, a short mingle, and the walk from there to bed all fit before dusk.
 * @param {Entity} e @param {{x:number,y:number,z:number}} at
 */
export function inTimeForGather(e, at) {
  const walk = dist(e.location, at);
  if (walk > GATHER_REACH) return false;
  const now = world.getTimeOfDay();
  if (now + walk * TICKS_PER_BLOCK + GATHER_MINGLE > GATHER_TO) return false;
  const home = getHome(e);
  if (home && home.dim === e.dimension.id) {
    const back = dist(at, homePoint(e, home));
    if (back * TICKS_PER_BLOCK > DUSK - HEAD_HOME) return false;
  }
  return true;
}

const HAUL_TYPES = new Set(["round", "haul", "tidy", "supply", "follow"]);
const PLAYER_TYPES = new Set(["come", "drop_off"]);
const SOCIAL_TYPES = new Set(["break", "gather", "stroll", "rest"]);

/**
 * What the routine should start, or none. The runner performs it.
 * A Hauler is always none here: rounds, supply, and follow are not paused for the break.
 * come and drop_off finish. A worker too far from the bell skips the gathering.
 * @param {Entity} e @param {any} job
 * @returns {{action: "none"} | {action: "break", spot: string, at?: V3} | {action: "gather", at: V3, label: string} | {action: "home"} | {action: "stroll", at: V3}}
 */
export function planDay(e, job) {
  const type = job?.type;
  if (SOCIAL_TYPES.has(type) || PLAYER_TYPES.has(type) || HAUL_TYPES.has(type)) return { action: "none" };
  const role = roleName(e);
  if (role === "Hauler" || breakSpot(role) === "rounds") return { action: "none" };
  const t = world.getTimeOfDay();
  if (t >= MIDDAY_FROM && t < MIDDAY_TO) {
    // Ordered during this break: let it run. Tomorrow's noon still pauses it.
    if (job && job.beganDay === world.getDay() && job.began >= MIDDAY_FROM && job.began < MIDDAY_TO) return { action: "none" };
    const spot = breakSpot(role);
    if (spot === "station") return { action: "break", spot: "station" };
    const home = getHome(e);
    const at = home && home.dim === e.dimension.id ? homePoint(e, home) : undefined;
    const far = !at || dist(e.location, at) > MIDDAY_HOME_REACH;
    return far ? { action: "break", spot: "site" } : { action: "break", spot: "home", at };
  }
  if (t >= GATHER_FROM && t < GATHER_TO) {
    const at = gatherPoint(e);
    if (!at || !inTimeForGather(e, at)) return { action: "none" };
    return { action: "gather", at, label: at.label };
  }
  if (t >= HEAD_HOME && t < DUSK) {
    const home = getHome(e);
    if (!home || home.dim !== e.dimension.id) return { action: "none" };
    return { action: "home" };
  }
  if (!type && t < HEAD_HOME) {
    const home = getHome(e);
    if (!home || home.dim !== e.dimension.id) return { action: "none" };
    const at = homePoint(e, home);
    if (dist(e.location, at) > STROLL_RADIUS) return { action: "stroll", at };
  }
  return { action: "none" };
}

/** Pauses a linked sieve for the station break. False when there isn't one. @param {Entity} e */
export function pauseStation(e) {
  if (sievePause) return sievePause(e);
  const link = getJSON(e, SIEVE_LINK, undefined);
  if (!link) return false;
  setJSON(e, SIEVE_LINK, undefined);
  setJSON(e, SIEVE_PAUSED, link);
  return true;
}
/** Links the sieve again after the break. @param {Entity} e */
export function resumeStation(e) {
  if (sieveResume) return !!sieveResume(e);
  const paused = getJSON(e, SIEVE_PAUSED, undefined);
  if (!paused) return false;
  setJSON(e, SIEVE_PAUSED, undefined);
  setJSON(e, SIEVE_LINK, paused);
  return true;
}

/**
 * Glance: a player within GLANCE_RANGE pauses the worker for a few ticks.
 * crew:glancing is 1 while that pause lasts, so a test can see it.
 * @param {Entity} e @returns {{hold: boolean, face?: V3}}
 */
export function glanceState(e) {
  const left = Number(e.getDynamicProperty("crew:glanceFor") ?? 0);
  if (left > 0) {
    e.setDynamicProperty("crew:glanceFor", left - 1);
    e.setDynamicProperty("crew:glancing", 1);
    const face = getJSON(e, "crew:glanceFace", undefined);
    return { hold: true, face };
  }
  if (e.getDynamicProperty("crew:glancing")) e.setDynamicProperty("crew:glancing", undefined);
  const now = system.currentTick;
  const cool = Number(e.getDynamicProperty("crew:glanceCool") ?? -1e9);
  if (now - cool < GLANCE_COOL) return { hold: false };
  const p = playersWithin(e, GLANCE_RANGE)[0];
  if (!p) return { hold: false };
  e.setDynamicProperty("crew:glanceFor", GLANCE_TICKS);
  e.setDynamicProperty("crew:glanceCool", now);
  e.setDynamicProperty("crew:glancing", 1);
  setJSON(e, "crew:glanceFace", { x: p.location.x, y: p.location.y, z: p.location.z });
  return { hold: true, face: p.location };
}
