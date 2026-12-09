// Battle rules. A battle lasts whole surahs: the darkness falls a little with
// each ayah recited and is gone only when the last ayah of a surah that has
// enough power left is recited. A surah recited before has normal power, so
// two of them beat the darkness; a new surah has double power and beats it on
// its own (Bayan, 9 December).

export const DARKNESS_FULL = 100;
export const NEW_POWER = 100; // a surah not recited before can push the darkness all the way
export const OLD_POWER = 50; // a surah recited before pushes it half way
// Stars for a surah recited without a mistake: this many for each word, at
// least MIN_SURAH_STARS, twice as many for a new surah.
export const STARS_PER_WORD = 0.6;
export const MIN_SURAH_STARS = 5;
const EPS = 1e-6;

export function isNew(world, surah) {
  return !world.recited[String(surah)];
}

/** Power of the whole surah: double if new, normal if recited in an earlier battle. */
export function surahPower(world, surah) {
  return isNew(world, surah) ? NEW_POWER : OLD_POWER;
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
 * zero on the last ayah. Picking another surah part way through puts the
 * darkness back where this surah started. Whether the surah is new is fixed
 * here, at the pick, so its power and its stars do not change half way.
 */
export function startSurah(battle, world, surah, ayahCount, words = 0) {
  if (battle.run && !battle.run.done) battle.darkness = battle.run.from;
  const fresh = isNew(world, surah);
  const share = Math.min(fresh ? NEW_POWER : OLD_POWER, battle.darkness);
  battle.run = {
    surah, ayahCount, words, fresh, index: 0, from: battle.darkness, share,
    ends: share >= battle.darkness - EPS, done: false, correct: 0, checked: 0,
  };
  return battle.run;
}

/** How far each ayah of the current surah pushes the darkness. */
export function ayahPush(battle) {
  return battle.run ? battle.run.share / battle.run.ayahCount : 0;
}

/**
 * The current ayah is recited. Returns { push, surahDone, won }.
 * Finishing a surah marks it recited and books its stars.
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
    battle.earned.push({ surah: run.surah, fresh: run.fresh, stars: surahStars(run) });
  } else {
    // on the way, the darkness never reaches zero
    battle.darkness = Math.max(EPS * 10, run.from - (run.share * run.index) / run.ayahCount);
  }
  return { push: before - battle.darkness, surahDone, won: won(battle) };
}

/** Count the checker's verdict on some words of the current surah. */
export function wordsChecked(battle, correct, checked) {
  if (!battle.run) return;
  battle.run.correct += correct;
  battle.run.checked += checked;
  battle.mistakes += checked - correct;
}

/**
 * Stars for a surah: by its length, double when new, and fewer for mistakes,
 * down to half for a recitation with every word wrong.
 */
export function surahStars({ words, fresh, correct, checked }) {
  const base = Math.max(MIN_SURAH_STARS, Math.round(words * STARS_PER_WORD)) * (fresh ? 2 : 1);
  const right = checked > 0 ? correct / checked : 1;
  return Math.max(1, Math.round(base * (0.5 + 0.5 * right)));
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
