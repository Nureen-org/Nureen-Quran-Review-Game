// Battle rules. A battle lasts whole surahs: the darkness falls a little with
// each ayah recited and is gone only when the last ayah of a surah that has
// enough power left is recited. A surah recited before has normal power, so
// two of them beat the darkness; a new surah has double power and beats it on
// its own (Bayan, 9 December). A surah recited well loses a step of power each
// time: double, normal, half, then it needs recharging (power.js). An ayah throws light only when at
// least HIT_SHARE of its words were right without a hint (Bayan, 9 December
// evening), so a weak recital may leave the darkness standing.
// Limit (Bayan, 11 December, "Limits"): a battle never needs more than 3 small
// surahs, and any one surah longer than 10 lines beats the darkness alone,
// "otherwise it is frustrating". The game holds ayahs and words but no mushaf
// lines, so "more than 10 lines" is more than BIG_AYAHS (10) ayahs.
// Bayan, 11 December: "I read a second and third surah and it hardly gave any
// health away. ... most of the time 2 surahs are enough and only if they
// perform poorly it goes to 3." The floor above was on a surah's power, but
// what it took was that power times the share of its ayahs that landed, and
// never more than was left, so a weak recital took a sliver and the darkness
// shrank by smaller and smaller steps. Now a finished surah takes at least
// GOOD_TAKE (half the bar) when at least GOOD_SHARE of its words were right
// without a hint, and at least POOR_TAKE (a third) otherwise, whatever landed;
// a big one takes all that is left. Two good surahs or three of any kind win.

import { HALF, SPENT, levelOf, surahFinished } from "./power.js";
import { TODAY_STARS, isToday, recordRecital, useToday } from "./today.js";

export const DARKNESS_FULL = 100;
export const NEW_POWER = 100; // a surah not recited before can push the darkness all the way
export const OLD_POWER = 50; // a surah recited before pushes it half way
export const HALF_POWER = 25; // a surah after one good recital at normal power
export const HIT_SHARE = 0.5; // share of an ayah's words right without a hint for its light to count
// Stars for a surah recited without a mistake: this many for each word, at
// least MIN_SURAH_STARS, twice as many for a new surah.
export const STARS_PER_WORD = 0.6;
export const MIN_SURAH_STARS = 5;
export const BIG_AYAHS = 10; // a surah with more ayahs than this counts as longer than 10 lines
export const SMALL_LIMIT = 3; // most small surahs a battle can need
export const MIN_SMALL_POWER = DARKNESS_FULL / SMALL_LIMIT;
export const GOOD_SHARE = 0.7; // share of a surah's words right without a hint for a good recital
export const GOOD_TAKE = DARKNESS_FULL / 2; // the least a good recital of a finished surah takes
export const POOR_TAKE = DARKNESS_FULL / SMALL_LIMIT; // the least any finished surah takes
const EPS = 1e-6;

/** Whether a surah of this many ayahs is longer than 10 lines. */
export function isBig(ayahCount) {
  return ayahCount > BIG_AYAHS;
}

export function isNew(world, surah) {
  return !world.recited[String(surah)];
}

/**
 * Power of the whole surah: double if new, normal if recited in an earlier
 * battle, half after a good recital at normal power, nothing when spent (it cannot be picked then).
 * A big surah (see isBig) has all the power at any level, and a small one never
 * less than a third, so a battle takes at most SMALL_LIMIT small surahs.
 */
export function surahPower(world, surah, ayahCount = 0) {
  const level = levelOf(world, surah);
  if (level === SPENT) return 0;
  if (isBig(ayahCount)) return NEW_POWER;
  const own = isNew(world, surah) ? NEW_POWER : level === HALF ? HALF_POWER : OLD_POWER;
  return Math.max(own, MIN_SMALL_POWER);
}

/**
 * Whether an ayah's light counts: at least HIT_SHARE of its words right and
 * not opened with Hint. `words` is [{ correct, hinted }] for the ayah.
 */
export function ayahLands(words) {
  if (!words.length) return false;
  const clean = words.filter((w) => w.correct && !w.hinted).length;
  return clean >= HIT_SHARE * words.length;
}

/** Whether an ayah could still land with this many of its words opened with Hint. */
export function canStillLand(count, hinted) {
  return count > 0 && count - hinted >= HIT_SHARE * count;
}

/** Balls of light each ayah throws: two for a new surah, one for one recited before. */
export function ballsPerAyah(fresh) {
  return fresh ? 2 : 1;
}

export function newBattle() {
  return { darkness: DARKNESS_FULL, newSurahs: [], mistakes: 0, hints: 0, earned: [], run: null };
}

/**
 * Start reciting a surah. Its share of the darkness is spread evenly over its
 * ayahs, and never more than the darkness left, so the darkness can only reach
 * zero on the last ayah. Picking another surah part way through keeps the
 * light of the ayahs that landed (Bayan, 11 December: the darkness never grows
 * back during a battle); the surah left is not counted as recited. Whether
 * the surah is new is fixed here, at the pick, so its power and its stars do
 * not change half way.
 */
export function startSurah(battle, world, surah, ayahCount, words = 0) {
  const fresh = isNew(world, surah);
  const daily = isToday(world, surah);
  const power = surahPower(world, surah, ayahCount);
  const share = Math.min(power, battle.darkness);
  battle.run = {
    surah, ayahCount, words, fresh, daily, power, index: 0, from: battle.darkness, share,
    ends: share >= battle.darkness - EPS, done: false, correct: 0, clean: 0, checked: 0, landed: [],
  };
  return battle.run;
}

/** How far each ayah of the current surah pushes the darkness. */
export function ayahPush(battle) {
  return battle.run ? battle.run.share / battle.run.ayahCount : 0;
}

/** Whether the words of the current surah so far make a good recital (see GOOD_SHARE). */
export function goodRecital(run) {
  return run.checked > 0 && run.clean / run.checked >= GOOD_SHARE - EPS;
}

/**
 * Where the darkness stands when a surah is finished: the light of its ayahs
 * that landed, but never less than GOOD_TAKE for a good recital or POOR_TAKE
 * for any other, and all that is left for a big surah.
 */
export function finalDarkness(run) {
  const all = run.landed.length >= run.ayahCount;
  const landed = run.ends && all ? run.from : run.from - darknessAfter(run);
  const least = isBig(run.ayahCount) ? run.from : goodRecital(run) ? GOOD_TAKE : POOR_TAKE;
  const left = run.from - Math.max(landed, least);
  return left <= EPS ? 0 : left;
}

/** Where the darkness stands with the ayahs that have landed so far (and `extra` more). */
export function darknessAfter(run, extra = 0) {
  return run.from - (run.share * (run.landed.length + extra)) / run.ayahCount;
}

/**
 * The current ayah is recited; `lands` says whether its light counts (see
 * ayahLands). Returns { push, surahDone, won, power }. Finishing a surah
 * marks it recited, books its stars and tires it if it was recited well.
 */
export function ayahRecited(battle, world, lands = true) {
  const run = battle.run;
  if (!run || run.done) return { push: 0, surahDone: false, won: false, power: null };
  run.index += 1;
  if (lands) run.landed.push(run.index);
  const before = battle.darkness;
  const surahDone = run.index >= run.ayahCount;
  let power = null;
  if (surahDone) {
    battle.darkness = finalDarkness(run);
    run.done = true;
    finishSurah(world, battle, run.surah);
    const share = run.checked > 0 ? run.clean / run.checked : 0;
    if (run.daily) useToday(world);
    power = surahFinished(world, run.surah, share, run.fresh, run.daily);
    recordRecital(world, run.surah, share, world.power?.day ?? "");
    battle.earned.push({ surah: run.surah, fresh: run.fresh, daily: !!run.daily, stars: surahStars(run) });
  } else {
    // on the way, the darkness never reaches zero
    battle.darkness = Math.max(EPS * 10, darknessAfter(run));
  }
  return { push: before - battle.darkness, surahDone, won: won(battle), power };
}

/**
 * Count the checker's verdict on some words of the current surah: `clean`
 * of the `correct` ones were not opened with Hint (all of them if not given).
 */
export function wordsChecked(battle, correct, checked, clean = correct) {
  if (!battle.run) return;
  battle.run.correct += correct;
  battle.run.clean += clean;
  battle.run.checked += checked;
  battle.mistakes += checked - correct;
}

// Bayan, 10 December: in the mode for filming (?worlds=open, her
// "acceleration mode") a surah earns DEMO_STAR_TIMES as many stars. The page
// turns it on with setDemoStars; normal play never does.
export const DEMO_STAR_TIMES = 20;
let demoStars = false;
export function setDemoStars(on) {
  demoStars = Boolean(on);
}

/**
 * Stars for a surah: by its length, double when new, three times for the
 * surah of the day, and fewer for mistakes, down to half for a recitation with
 * every word wrong; 20 times that in the mode for filming.
 */
export function surahStars({ words, fresh, daily = false, correct, checked }, demo = demoStars) {
  const base = Math.max(MIN_SURAH_STARS, Math.round(words * STARS_PER_WORD)) * (daily ? TODAY_STARS : fresh ? 2 : 1);
  const right = checked > 0 ? correct / checked : 1;
  return Math.max(1, Math.round(base * (0.5 + 0.5 * right))) * (demo ? DEMO_STAR_TIMES : 1);
}

export function won(battle) {
  return battle.darkness <= 0;
}

/** Mark a surah recited in full. */
export function finishSurah(world, battle, surah) {
  const key = String(surah);
  if (!world.recited[key] && !battle.newSurahs.includes(surah)) battle.newSurahs.push(surah);
  world.recited[key] = (world.recited[key] || 0) + 1;
}

/** Stars for the whole battle: every surah finished in it. */
export function reward(battle) {
  return battle.earned.reduce((n, e) => n + e.stars, 0);
}
