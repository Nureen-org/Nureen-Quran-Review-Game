// How much power each surah has left (Bayan, 9 December evening; order fixed
// 9 December 23:20). A surah recited well (at least PERFECT of its words right
// without a hint) loses power each time: a new surah goes from double to
// normal, a normal one to half, a half one to spent (it needs recharging), and
// a spent surah cannot be picked until it recharges. It recharges
// after RECHARGE_AFTER recitals of other surahs, or on a new day, back to
// normal power (never double). A recital under PERFECT takes nothing away, so
// a surah with mistakes stays there to try again. When every surah she has
// recited is spent, the OPEN_WHEN_ALL_SPENT spent longest ago open up again.
//
// world.power = { day, seq, surahs: { "108": { level, others, spentAt } } }
// A surah with no entry has full power. `day` is the local date the levels
// were last reset on; `seq` counts uses, so the oldest spent surah is known.

import { chosen, idOf } from "./surahs.js";

export const PERFECT = 0.9;
export const RECHARGE_AFTER = 5;
export const OPEN_WHEN_ALL_SPENT = 3;
export const FULL = "full";
export const HALF = "half";
export const SPENT = "spent";

export function newPower(day = "") {
  return { day, seq: 0, surahs: {} };
}

/** A power record that is missing or broken becomes full power for every surah. */
export function validPower(p) {
  return (
    p && typeof p === "object" && typeof p.day === "string" && Number.isInteger(p.seq) &&
    p.surahs && typeof p.surahs === "object" &&
    Object.values(p.surahs).every((s) => s && [FULL, HALF, SPENT].includes(s.level) && Number.isInteger(s.others))
  );
}

function power(world) {
  if (!validPower(world.power)) world.power = newPower();
  return world.power;
}

/** full, half or spent. A surah never recited has full power (and double, as new: see battle.js). */
export function levelOf(world, surah) {
  return power(world).surahs[String(surah)]?.level ?? FULL;
}

export function canPick(world, surah) {
  return levelOf(world, surah) !== SPENT;
}

/** How many more recitals of other surahs a surah below full power needs before it is back to full power. */
export function rechargeLeft(world, surah) {
  const s = power(world).surahs[String(surah)];
  return s ? Math.max(0, RECHARGE_AFTER - s.others) : 0;
}

/**
 * A surah was recited to its end with `clean` (0 to 1) of its words right
 * without a hint; `fresh` says it was new (double power) at the pick. Every
 * other surah below full power moves one recital nearer to it; this one loses
 * a step of power if the recital was good enough: a new one only its double
 * power, so it is at normal power after. `keep` (the surah of the day with
 * uses left, today.js) takes no power at all. Returns { drained, recharged, opened }
 * (surah numbers).
 */
export function surahFinished(world, surah, clean, fresh = false, keep = false) {
  const p = power(world);
  const key = String(surah);
  const recharged = [];
  for (const [k, s] of Object.entries(p.surahs)) {
    if (k === key) continue;
    s.others += 1;
    if (s.others >= RECHARGE_AFTER) {
      delete p.surahs[k];
      recharged.push(idOf(k) ?? Number(k));
    }
  }
  let drained = false;
  if (keep) {
    // the surah of the day keeps its power while it has uses left
  } else if (clean >= PERFECT && fresh) {
    // double to normal: being recited is what takes the double away (battle.js)
    drained = true;
  } else if (clean >= PERFECT) {
    drained = true;
    p.seq += 1;
    const was = p.surahs[key]?.level ?? FULL;
    p.surahs[key] = was === FULL ? { level: HALF, others: 0, spentAt: 0 } : { level: SPENT, others: 0, spentAt: p.seq };
  }
  return { drained, recharged, opened: openIfAllSpent(world) };
}

/**
 * When every surah she has recited and ticked is spent, the ones spent longest ago (up to
 * OPEN_WHEN_ALL_SPENT) are back at full power. Returns the surahs opened.
 */
export function openIfAllSpent(world) {
  const p = power(world);
  // only the surahs her list shows count: one she has unticked cannot be
  // picked, so it must not keep the ticked ones shut
  const shown = new Set(chosen(world).map(String));
  const known = Object.keys(world.recited ?? {}).filter((k) => world.recited[k] > 0 && shown.has(k));
  if (!known.length || !known.every((k) => p.surahs[k]?.level === SPENT)) return [];
  const oldest = known.sort((a, b) => p.surahs[a].spentAt - p.surahs[b].spentAt).slice(0, OPEN_WHEN_ALL_SPENT);
  for (const k of oldest) delete p.surahs[k];
  return oldest.map((k) => idOf(k) ?? Number(k));
}

/**
 * Bring the levels up to date for `today` (a local date, YYYY-MM-DD): on a new
 * day every surah is back at full power. Returns true when the day changed.
 */
export function refreshPower(world, today) {
  const p = power(world);
  let changed = false;
  if (p.day !== today) {
    p.day = today;
    p.surahs = {};
    changed = true;
  }
  openIfAllSpent(world);
  return changed;
}

/** Today's local date as YYYY-MM-DD. */
export function localDay(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
