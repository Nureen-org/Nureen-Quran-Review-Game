// The surah of the day (Bayan, 10 December): each day one ticked entry from
// Manage surahs, one she tends to skip or does poorly on, gives three times
// the stars and can be recited up to TODAY_USES times that day without losing
// power. After that it follows the usual rules for the rest of the day.
//
// world.today = { day, id, uses }: the day's pick is kept in the save, so a
// reload the same day keeps it even though her history has changed since.
// world.stats = { "112": { c, best, sum, last } }: for each entry, how many
// recitals were scored, the best and the sum of their shares of words right
// without a hint, and the local day of the last one.

import { chosen, idOf } from "./surahs.js";

export const TODAY_USES = 10;
export const TODAY_STARS = 3;
// days since the last recital count up to this many
export const LONG_AGO = 14;
// what a score or a date nobody kept counts as (a save from before version 7)
const UNKNOWN = 0.5;

/** A stats record that is missing or broken becomes an empty one. */
export function validStats(s) {
  return (
    !!s && typeof s === "object" && !Array.isArray(s) &&
    Object.values(s).every((e) => e && Number.isInteger(e.c) && e.c >= 0 && Number.isFinite(e.best) && Number.isFinite(e.sum) && typeof e.last === "string")
  );
}

/** A day's pick is valid when it names a known entry with a count of uses. */
export function validToday(t) {
  return t === null || (!!t && typeof t === "object" && typeof t.day === "string" && idOf(t.id) !== undefined &&
    String(idOf(t.id)) === String(t.id) && Number.isInteger(t.uses) && t.uses >= 0);
}

/** Note a finished recital: `clean` (0 to 1) of its words right without a hint, on local day `day`. */
export function recordRecital(world, id, clean, day) {
  if (!validStats(world.stats)) world.stats = {};
  const key = String(id);
  const s = world.stats[key] ?? { c: 0, best: 0, sum: 0, last: "" };
  s.c += 1;
  s.best = Math.max(s.best, clean);
  s.sum += clean;
  s.last = day;
  world.stats[key] = s;
}

function daysBetween(a, b) {
  const t = (d) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((t(b) - t(a)) / 86400000);
}

/**
 * How much an entry needs practice on `day`, from 0 to 2. How rarely she
 * recites it is the mean of 1 / (1 + recitals) and the days since the last
 * (up to LONG_AGO, as a share of it). How poorly is 1 less the mean of her
 * best and her average share of words right without a hint. The score is the
 * two added. A score or date nobody kept counts as
 * UNKNOWN; a surah never recited is as rare as can be.
 */
export function needScore(world, id, day) {
  const key = String(id);
  const n = world.recited?.[key] || 0;
  const s = validStats(world.stats) ? world.stats[key] : undefined;
  const rare = 1 / (1 + n);
  const since = n === 0 ? 1 : s?.last ? Math.min(LONG_AGO, Math.max(0, daysBetween(s.last, day))) / LONG_AGO : UNKNOWN;
  const poor = s?.c ? 1 - (s.best + s.sum / s.c) / 2 : UNKNOWN;
  return (rare + since) / 2 + poor;
}

/** A whole number from the date, the same for the same day. */
export function daySeed(day) {
  let h = 2166136261;
  for (const ch of day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/**
 * The day's pick among her ticked entries: with no history, one not yet
 * recited by the date's seed; otherwise the one most in need of practice,
 * ties broken by the date's seed.
 */
export function pickOfDay(world, day) {
  const ids = chosen(world);
  const seed = daySeed(day);
  const fresh = ids.filter((id) => !world.recited?.[String(id)]);
  if (fresh.length === ids.length) return ids[seed % ids.length];
  const scored = ids.map((id) => ({ id, score: needScore(world, id, day) }));
  const top = Math.max(...scored.map((e) => e.score));
  const ties = scored.filter((e) => e.score >= top - 1e-9).map((e) => e.id);
  return ties[seed % ties.length];
}

/**
 * Bring the day's pick up to date for `day`: a new day picks again with no
 * uses; a pick she has since unticked is picked again, keeping the day's uses.
 * A new pick starts at full power. Returns true when it changed.
 */
export function refreshToday(world, day) {
  const t = validToday(world.today) ? world.today : null;
  const shown = chosen(world).map(String);
  if (t && t.day === day && shown.includes(String(t.id))) return false;
  const id = pickOfDay(world, day);
  world.today = { day, id, uses: t && t.day === day ? t.uses : 0 };
  if (world.power?.surahs) delete world.power.surahs[String(id)];
  return true;
}

/** Whether `id` is today's surah of the day with uses left (`day` defaults to the power record's day). */
export function isToday(world, id, day = world.power?.day) {
  const t = world.today;
  return validToday(t) && !!t && t.day === day && String(t.id) === String(id) && t.uses < TODAY_USES;
}

/** How many more times today's surah of the day gives its bonus. */
export function todayLeft(world) {
  return validToday(world.today) && world.today ? Math.max(0, TODAY_USES - world.today.uses) : 0;
}

/** Count one finished recital of the surah of the day. */
export function useToday(world) {
  if (validToday(world.today) && world.today) world.today.uses += 1;
}
