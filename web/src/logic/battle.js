// Battle rules. A battle lasts whole surahs: the darkness falls a little with
// each ayah the checker passes and is gone only when the last ayah of a surah
// that has enough power left is recited.

export const DARKNESS_FULL = 100;
export const FULL_POWER = 100; // a surah not recited before can push the darkness all the way
export const WIN_STARS = 25;
export const NEW_SURAH_BONUS = 10;
const EPS = 1e-6;

export function isNew(world, surah) {
  return !world.recited[String(surah)];
}

/** Power of the whole surah: full if new, half if finished in an earlier battle. */
export function surahPower(world, surah) {
  return isNew(world, surah) ? FULL_POWER : FULL_POWER / 2;
}

export function newBattle(world, surahNames) {
  return { darkness: DARKNESS_FULL, newSurahs: [], mistakes: 0, hints: 0, surahNames, run: null };
}

/**
 * Start reciting a surah. Its share of the darkness is spread evenly over its
 * ayahs, and never more than the darkness left, so the darkness can only reach
 * zero on the last ayah. Picking another surah part way through puts the
 * darkness back where this surah started.
 */
export function startSurah(battle, world, surah, ayahCount) {
  if (battle.run && !battle.run.done) battle.darkness = battle.run.from;
  const share = Math.min(surahPower(world, surah), battle.darkness);
  battle.run = { surah, ayahCount, index: 0, from: battle.darkness, share, ends: share >= battle.darkness - EPS, done: false };
  return battle.run;
}

/** How far each ayah of the current surah pushes the darkness. */
export function ayahPush(battle) {
  return battle.run ? battle.run.share / battle.run.ayahCount : 0;
}

/**
 * The checker passed the current ayah. Returns { push, surahDone, won }.
 * Finishing a surah marks it recited (for half power next time).
 */
export function ayahRecited(battle, world) {
  const run = battle.run;
  if (!run || run.done) return { push: 0, surahDone: false, won: false };
  run.index += 1;
  const before = battle.darkness;
  const surahDone = run.index >= run.ayahCount;
  if (surahDone) {
    battle.darkness = run.ends ? 0 : Math.max(0, run.from - run.share);
    run.done = true;
    finishSurah(world, battle, run.surah);
  } else {
    // on the way, the darkness never reaches zero
    battle.darkness = Math.max(EPS * 10, run.from - (run.share * run.index) / run.ayahCount);
  }
  return { push: before - battle.darkness, surahDone, won: won(battle) };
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

export function reward(battle) {
  return WIN_STARS + NEW_SURAH_BONUS * battle.newSurahs.length;
}
