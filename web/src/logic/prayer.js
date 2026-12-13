// Prayer times, worked out on the device with adhan-js (MIT, Batoul Apps): no
// network service, and the place never leaves the browser. Pure functions, so
// the times, the next prayer and the moment a prayer begins are tested without a page.
//
// Karim's idea, Bayan 11 December: "can we get an automatic location and do the
// prayer times? ... at the prayer there is an athan and the lanterns go into
// rows to pray. We can have a count-down timer to the next prayer on the
// dashboard". They pray until the child presses Finished praying (Bayan, 11 December evening).

import { Coordinates, CalculationMethod, Madhab, HighLatitudeRule, PrayerTimes } from "adhan";

/** The five prayers of the day, in order (sunrise is not one of them). */
export const PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"];
export const PRAYER_NAMES = { fajr: "Fajr", dhuhr: "Dhuhr", asr: "Asr", maghrib: "Maghrib", isha: "Isha" };
export const PRAYER_ARABIC = { fajr: "الفجر", dhuhr: "الظهر", asr: "العصر", maghrib: "المغرب", isha: "العشاء" };
/**
 * Shuruq (sunrise) ends the time of Fajr, and no prayer is due between it and
 * Dhuhr (Bayan, 13 December 09:10, after Karim). The countdown counts down to
 * it after Fajr, but it has no call to prayer, no notice and no rows.
 */
export const SHURUQ = "sunrise";
export const SHURUQ_NAME = "Shuruq";
export const SHURUQ_ARABIC = "الشروق";
/** The name a prayer is started under between Shuruq and Dhuhr, when the child presses Pray now: a voluntary prayer, no prayer named. */
export const VOLUNTARY = "voluntary";

/** Makkah, for the demo link ?prayer=now when there is no location. */
export const MAKKAH = { lat: 21.42, lon: 39.83 };

/** A prayer is only started if its time passed this long ago at most (a tab asleep for an hour does not pray at once on waking). */
export const GRACE_MS = 2 * 60 * 1000;
/**
 * The Nureens pray until the child presses Finished praying (Bayan, 11
 * December evening). A prayer time that passed while the game was closed starts
 * the prayer when it opens only if it passed at most this long ago.
 */
export const RECENT_MS = 30 * 60 * 1000;

export const LOCATION_KEY = "lantern-game-location";

/** A coordinate rounded to 2 decimals (about a kilometre): all that is kept. */
export const round2 = (x) => Math.round(x * 100) / 100;

/** The times of the day's five prayers at a place, as Dates (an invalid one, far north in summer, is left out). */
export function prayerTimes(loc, date) {
  const t = dayTimes(loc, date);
  const out = {};
  for (const p of PRAYERS) if (t[p]) out[p] = t[p];
  return out;
}

/** The day's five prayers and Shuruq between Fajr and Dhuhr, in the order of the day; an invalid time is left out. */
function dayTimes(loc, date) {
  const coords = new Coordinates(loc.lat, loc.lon);
  const params = CalculationMethod.MuslimWorldLeague();
  params.madhab = Madhab.Shafi;
  params.highLatitudeRule = HighLatitudeRule.recommended(coords);
  const t = new PrayerTimes(coords, date, params);
  const out = {};
  for (const p of ["fajr", SHURUQ, "dhuhr", "asr", "maghrib", "isha"]) if (t[p] instanceof Date && !Number.isNaN(t[p].getTime())) out[p] = t[p];
  return out;
}

/**
 * What the countdown in the bar counts down to: the next prayer, or Shuruq
 * when it comes first (between Fajr and Shuruq). { name, at }; null in the far north.
 */
export function nextMark(loc, now) {
  for (let day = 0; day <= 2; day++) {
    const times = dayTimes(loc, new Date(now.getTime() + day * 86400000));
    for (const [name, at] of Object.entries(times)) if (at.getTime() > now.getTime()) return { name, at };
  }
  return null;
}

/**
 * Whether the time of a prayer { name, at } has ended by `now`: only Fajr's has
 * an end here, at the first Shuruq after `at` (so a Fajr started by hand in the
 * evening, for the demo link, ends at tomorrow's Shuruq).
 */
export function prayerOver(loc, p, now) {
  if (p?.name !== "fajr") return false;
  const atMs = p.at.getTime();
  let sunrise = null;
  for (let day = -1; day <= 1; day++) {
    const sr = dayTimes(loc, new Date(atMs + day * 86400000))[SHURUQ]?.getTime();
    if (sr !== undefined && sr > atMs && (sunrise === null || sr < sunrise)) sunrise = sr;
  }
  return sunrise !== null && now.getTime() >= sunrise;
}

/**
 * The next prayer after `now`: { name, at } (at is a Date). After Isha it is
 * tomorrow's Fajr. Null when no prayer can be worked out (the far north).
 */
export function nextPrayer(loc, now) {
  for (let day = 0; day <= 2; day++) {
    const times = prayerTimes(loc, new Date(now.getTime() + day * 86400000));
    for (const name of PRAYERS) if (times[name] && times[name].getTime() > now.getTime()) return { name, at: times[name] };
  }
  return null;
}

/** The prayer whose time came between `last` (exclusive) and `now` (inclusive), if it is no more than GRACE_MS old; else null. */
export function prayerDue(loc, last, now, grace = GRACE_MS) {
  const lastMs = last.getTime(), nowMs = now.getTime();
  for (let day = -1; day <= 0; day++) {
    const times = prayerTimes(loc, new Date(nowMs + day * 86400000));
    for (const name of PRAYERS) {
      const at = times[name]?.getTime();
      // a Fajr is not started once Shuruq has come, however short the wait (Bayan, 13 December 09:10, after Karim)
      if (at !== undefined && at > lastMs && at <= nowMs && nowMs - at <= grace && !prayerOver(loc, { name, at: times[name] }, now)) return { name, at: times[name] };
    }
  }
  return null;
}

/**
 * The prayer of this time of day: the one whose time came last, at or before
 * `now`: { name, at }. Null between Shuruq and Dhuhr, when no prayer is due
 * (Bayan, 13 December 09:10, after Karim), and in the far north.
 */
export function lastPrayer(loc, now) {
  const nowMs = now.getTime();
  let best = null;
  for (let day = -1; day <= 0; day++) {
    const times = dayTimes(loc, new Date(nowMs + day * 86400000));
    for (const [name, at] of Object.entries(times)) {
      if (at.getTime() <= nowMs && (!best || at.getTime() > best.at.getTime())) best = { name, at };
    }
  }
  return best?.name === SHURUQ ? null : best;
}

/** Between Shuruq and Dhuhr: no prayer is due, and Pray now names none. */
export function freeTime(loc, now) {
  const m = nextMark(loc, now);
  return m?.name === "dhuhr" && lastPrayer(loc, now) === null;
}

/**
 * On opening the game: the prayer whose time passed at most `within` ago, so
 * the Nureens pray for it now; null when it is longer ago (or none is known).
 * `done` is the time (ms) of a prayer already prayed or put off, never started twice.
 */
export function recentPrayer(loc, now, within = RECENT_MS, done = null) {
  const p = lastPrayer(loc, now);
  if (!p || now.getTime() - p.at.getTime() > within || p.at.getTime() === done) return null;
  return p;
}

/**
 * A rough place from the clock's time zone, only to name the prayer for Pray
 * now on the judge link when no place is known: a time zone's middle is about
 * 15 degrees of longitude for each hour from Greenwich.
 */
export function placeFromZone(offsetMin) {
  return { lat: 30, lon: Math.max(-180, Math.min(180, -offsetMin / 4)) + 0 };
}

/** "1:23:05" for the time left (hours, then two-digit minutes and seconds); under an hour "23:05". */
export function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const two = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

/** A saved or newly found place, kept to 2 decimals; null when it is not a real place. */
export function cleanLocation(v) {
  if (!v || typeof v.lat !== "number" || typeof v.lon !== "number") return null;
  if (!(Math.abs(v.lat) <= 90) || !(Math.abs(v.lon) <= 180)) return null;
  return { lat: round2(v.lat), lon: round2(v.lon) };
}

export function loadLocation(storage) {
  try {
    return cleanLocation(JSON.parse(storage.getItem(LOCATION_KEY)));
  } catch {
    return null;
  }
}

/** The place stays in this browser's storage only, rounded; nothing is sent anywhere. */
export function saveLocation(storage, loc) {
  const clean = cleanLocation(loc);
  if (clean) storage.setItem(LOCATION_KEY, JSON.stringify(clean));
  return clean;
}

/**
 * The row lengths to try, best first, for `m` Nureens in rows of at most
 * `perRow`. The longest row comes first, as before, unless it would leave one
 * Nureen alone in the back row: "The back row should never be with just one,
 * better to have 5 in the back" (Bayan, 12 December 23:03). Then the length
 * whose back row is the fullest share of a row comes first (the longer one on
 * a tie). Any length that leaves one alone at the back comes last of all, so
 * on narrow ground a shorter row that avoids it is tried before it.
 */
export function rowLengths(m, perRow = 6) {
  if (m <= 1) return [1];
  const back = (len) => m - (Math.ceil(m / len) - 1) * len;
  const lone = (len) => back(len) === 1 && len < m;
  const lens = [];
  for (let len = Math.min(m, perRow); len >= 2; len--) lens.push(len);
  const ok = lens.filter((len) => !lone(len));
  const bad = lens.filter(lone);
  if (lone(lens[0])) ok.sort((a, b) => back(b) / b - back(a) / a || b - a);
  return [...ok, ...bad];
}

/**
 * Where the lanterns stand to pray: `n` spots in neat rows, the rows facing the
 * same way, on open ground as near `centre` as there is. `free(c, r)` says whether
 * a cell can be stood on. A block of rows of up to `perRow` cells is looked for
 * first (rows one cell apart, the cells next to each other); when the ground is
 * too crowded for one, the nearest free cells are taken and put into rows by
 * their row (the array's `neat` is then false). Returns [[col, row], ...] in the order the lanterns should take them
 * (front row first, left to right), at most n of them.
 *
 * The rows fill as people line up for prayer (Bayan, 12 December 09:28: "fill
 * more naturally like front first then the 2nd row, and so on"): every row is
 * full but the back one, which stands centred behind the front. The lanterns
 * face the viewer, so the front row is the lowest on the screen (the largest
 * row number) and the back row the highest. When the back row's middle falls
 * between two cells, its spots carry `dx` = 0.5: they stand half a cell to the
 * right of their cell, so the row is centred exactly.
 */
export function prayerSpots(centre, n, free, { perRow = 6, reach = 14, imam = true } = {}) {
  if (n <= 0) return [];
  // one Nureen leads as imam, alone in front of the rows and centred on them
  // (Bayan, 12 December 21:54); the rest fill the rows behind her
  const lead = imam && n >= 2 ? 1 : 0;
  const m = n - lead;
  const [cc, cr] = centre;
  const cells = [];
  for (let dc = -reach; dc <= reach; dc++) for (let dr = -reach; dr <= reach; dr++) if (free(cc + dc, cr + dr)) cells.push([cc + dc, cr + dr]);
  const freeSet = new Set(cells.map(([c, r]) => `${c},${r}`));
  for (const len of rowLengths(m, perRow)) {
    // full rows of `len`, and what is left over in a shorter row at the back
    const rows = Math.ceil(m / len);
    const back = m - (rows - 1) * len;
    // the imam's cell: in the row in front of the front row, under the middle
    const mid = (len - 1) / 2;
    let best = null;
    for (const [c, r] of cells) {
      let ok = !lead || freeSet.has(`${c + Math.floor(mid)},${r + rows}`);
      for (let dr = 0; dr < rows && ok; dr++) for (let dc = 0; dc < len && ok; dc++) ok = freeSet.has(`${c + dc},${r + dr}`);
      if (!ok) continue;
      // the block's middle as near the centre as possible
      const d = (c + mid - cc) ** 2 + (r + (rows - 1 + lead) / 2 - cr) ** 2;
      if (!best || d < best.d) best = { c, r, d };
    }
    if (best) {
      const out = [];
      if (lead) {
        const spot = [best.c + Math.floor(mid), best.r + rows];
        if (mid % 1) spot.dx = 0.5;
        spot.imam = true;
        out.push(spot);
      }
      // front row first (the bottom one), then each row behind it
      for (let dr = rows - 1; dr >= 1; dr--) for (let dc = 0; dc < len; dc++) out.push([best.c + dc, best.r + dr]);
      const skip = (len - back) / 2;
      for (let k = 0; k < back; k++) {
        const spot = [best.c + Math.floor(skip) + k, best.r];
        if (skip % 1) spot.dx = 0.5;
        out.push(spot);
      }
      out.neat = true;
      return out;
    }
  }
  // crowded ground: the nearest free cells, then rows of them by row number and left to right
  const byNear = cells.sort((a, b) => (a[0] - cc) ** 2 + (a[1] - cr) ** 2 - ((b[0] - cc) ** 2 + (b[1] - cr) ** 2));
  const near = byNear.slice(0, n);
  // never one alone at the back (Bayan, 12 December 23:03): if the top row has a single
  // Nureen, she takes the next nearest free cell in a row that already has others
  const spare = byNear.slice(n);
  for (let tries = 0; tries < n; tries++) {
    const top = Math.min(...near.map(([, r]) => r));
    const alone = near.filter(([, r]) => r === top);
    if (alone.length !== 1 || near.every(([, r]) => r === top)) break;
    const rowsUsed = new Set(near.filter(([, r]) => r !== top).map(([, r]) => r));
    const k = spare.findIndex(([, r]) => rowsUsed.has(r));
    if (k < 0) break;
    near[near.indexOf(alone[0])] = spare.splice(k, 1)[0];
  }
  const scattered = near.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  scattered.neat = false;
  return scattered;
}

/**
 * The prayer spaces in the order a prayer tries them (Bayan, 13 December 10:46:
 * with several prayer sites "the Nureens would go each time to a different
 * one"): `areas` are [{ key, cells }] in the town's order (key a "col,row"
 * cell, cells a Set of them). The one after the area that holds `last` (the key
 * of the one used last time) comes first, round to the start. If no area holds
 * it any more, the first area after it in the town's order comes first.
 */
export function rugTurn(areas, last) {
  if (!areas.length) return [];
  let i = last ? areas.findIndex((a) => a.cells.has(last)) : -1;
  if (i >= 0) i = (i + 1) % areas.length;
  else if (last) {
    const [lc, lr] = last.split(",").map(Number);
    i = areas.findIndex((a) => {
      const [c, r] = a.key.split(",").map(Number);
      return r > lr || (r === lr && c > lc);
    });
    if (i < 0) i = 0;
  } else i = 0;
  return [...areas.slice(i), ...areas.slice(0, i)];
}

/**
 * One turn of the prayer, as steps a lantern moves through (angle in degrees,
 * the lean towards the way she faces; squash is her height as a share of
 * standing; drop is how far she sinks, in her own heights; ms is how long the
 * move to the step takes and `hold` how long she stays there): standing, bowing
 * (ruku), standing, prostrating (sujud), sitting, prostrating, sitting, then
 * standing again. Calm: slow moves, long holds.
 */
export const PRAYER_STEPS = [
  { name: "stand", angle: 0, squash: 1, drop: 0, ms: 1400, hold: 2600 },
  { name: "ruku", angle: 34, squash: 0.94, drop: 0.02, ms: 1800, hold: 2200 },
  { name: "stand", angle: 0, squash: 1, drop: 0, ms: 1500, hold: 1200 },
  { name: "sujud", angle: 58, squash: 0.74, drop: 0.1, ms: 2000, hold: 3000 },
  { name: "sit", angle: 0, squash: 0.8, drop: 0.02, ms: 1800, hold: 2400 },
  { name: "sujud", angle: 58, squash: 0.74, drop: 0.1, ms: 1800, hold: 3000 },
  { name: "sit", angle: 0, squash: 0.8, drop: 0.02, ms: 1800, hold: 2600 },
];
/** How long one turn takes, in ms. */
export const TURN_MS = PRAYER_STEPS.reduce((t, s) => t + s.ms + s.hold, 0);
