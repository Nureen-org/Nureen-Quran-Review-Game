// Battle rules: how far each correct ayah pushes the darkness back, and the reward.

export const DARKNESS_FULL = 100;
export const FULL_POWER = 100; // a surah not recited before can push the darkness all the way
export const WIN_STARS = 25;
export const NEW_SURAH_BONUS = 10;

export function isNew(world, surah) {
  return !world.recited[String(surah)];
}

/** Power of the whole surah: full if new, half if recited before. */
export function surahPower(world, surah) {
  return isNew(world, surah) ? FULL_POWER : FULL_POWER / 2;
}

/** How far one correct ayah pushes the darkness. */
export function ayahPush(world, surah, ayahCount) {
  return surahPower(world, surah) / ayahCount;
}

export function newBattle(world, surahNames) {
  return { darkness: DARKNESS_FULL, newSurahs: [], mistakes: 0, hints: 0, surahNames };
}

/** A correct ayah. Returns the push dealt. */
export function hit(battle, push) {
  const dealt = Math.min(battle.darkness, push);
  battle.darkness -= dealt;
  // thirds and sevenths leave a crumb behind; a crumb counts as gone
  if (battle.darkness < 0.01) battle.darkness = 0;
  return dealt;
}

export function won(battle) {
  return battle.darkness <= 0;
}

/** Mark a surah recited in full. Call before its power is used again. */
export function finishSurah(world, battle, surah) {
  const key = String(surah);
  if (!world.recited[key] && !battle.newSurahs.includes(surah)) battle.newSurahs.push(surah);
  world.recited[key] = (world.recited[key] || 0) + 1;
}

export function reward(battle) {
  return WIN_STARS + NEW_SURAH_BONUS * battle.newSurahs.length;
}
