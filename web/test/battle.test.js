import { test } from "node:test";
import assert from "node:assert/strict";
import { ayahPush, ayahRecited, isNew, newBattle, reward, startSurah, surahPower, surahStars, wordsChecked, won, MIN_SURAH_STARS } from "../src/logic/battle.js";
import { ITEMS } from "../src/logic/catalogue.js";

const world = () => ({ recited: {} });

/** Recite every ayah of a surah; returns the darkness after each one. */
function reciteAll(b, w, surah, count, words = 20) {
  startSurah(b, w, surah, count, words);
  const after = [];
  for (let i = 0; i < count; i++) after.push({ ...ayahRecited(b, w), darkness: b.darkness });
  return after;
}

test("the buildings cost Bayan's prices from the game doc of 10 December, cheapest first", () => {
  assert.equal(ITEMS.tent.price, 30);
  assert.equal(ITEMS.castle_square.price, 50);
  assert.equal(ITEMS.castle_round.price, 60);
  assert.equal(ITEMS.house3.price, 80);
  assert.equal(ITEMS.house2.price, 90);
  assert.equal(ITEMS.house1.price, 100);
});

test("a new surah has double power, a surah recited before normal power", () => {
  const w = world();
  assert.equal(surahPower(w, 112), 100);
  w.recited["112"] = 1;
  assert.equal(surahPower(w, 112), 50);
});

test("a new surah wins only on its last ayah, and the meter follows every ayah", () => {
  const w = world();
  const b = newBattle(w);
  const steps = reciteAll(b, w, 1, 7, 29);
  for (const s of steps.slice(0, 6)) {
    assert.ok(!s.won && s.darkness > 0, "no win before the last ayah");
  }
  // the darkness falls by a seventh each ayah
  steps.slice(0, 6).forEach((s, i) => assert.ok(Math.abs(s.darkness - (100 - (100 * (i + 1)) / 7)) < 1e-6));
  assert.ok(steps[6].won && steps[6].surahDone);
  assert.equal(b.darkness, 0);
  // al-Fatiha, 29 words, new and with no mistakes: 17 stars doubled
  assert.equal(reward(b), 34);
  assert.equal(w.recited["1"], 1);
});

test("a surah finished before pushes half way; the next surah ends exactly on its own last ayah", () => {
  const w = world();
  w.recited["112"] = 1;
  const b = newBattle(w);
  const first = reciteAll(b, w, 112, 4, 15);
  assert.equal(b.darkness, 50);
  assert.ok(first.every((s) => !s.won));
  assert.ok(first[3].surahDone);
  // al-Falaq is new (full power) but only 50 is left: it is spread over all five ayahs
  startSurah(b, w, 113, 5, 23);
  assert.equal(ayahPush(b), 10);
  for (let i = 0; i < 4; i++) assert.ok(!ayahRecited(b, w).won);
  assert.ok(b.darkness > 0);
  assert.ok(ayahRecited(b, w).won);
  assert.deepEqual(b.newSurahs, [113]);
  // al-Ikhlas recited before (15 words: 9) and al-Falaq new (23 words: 14, doubled)
  assert.equal(reward(b), 9 + 28);
});

test("a child who has finished all eleven surahs can still win with two", () => {
  const w = world();
  for (const s of [1, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114]) w.recited[String(s)] = 1;
  const b = newBattle(w);
  reciteAll(b, w, 108, 3, 10);
  assert.ok(!won(b));
  const steps = reciteAll(b, w, 109, 6, 26);
  assert.ok(steps.slice(0, 5).every((s) => !s.won));
  assert.ok(won(b));
  // al-Kawthar's 10 words give 6 stars, al-Kafirun's 26 give 16
  assert.equal(reward(b), 6 + 16);
});

test("a surah left part way is not recited and its push stays (the darkness never grows back)", () => {
  const w = world();
  const b = newBattle(w);
  startSurah(b, w, 114, 6);
  ayahRecited(b, w);
  ayahRecited(b, w);
  const left = b.darkness;
  assert.ok(left < 100);
  startSurah(b, w, 112, 4);
  assert.equal(b.darkness, left);
  assert.ok(isNew(w, 114));
  assert.equal(w.recited["114"], undefined);
});

test("only the first full recital counts as new", () => {
  const w = world();
  const b = newBattle(w);
  w.recited["111"] = 1;
  reciteAll(b, w, 111, 5);
  reciteAll(b, w, 114, 6);
  assert.deepEqual(b.newSurahs, [114]);
  assert.ok(!isNew(w, 114));
  assert.ok(won(b));
  // nothing more happens after the surah is done
  assert.deepEqual(ayahRecited(b, w), { push: 0, surahDone: false, won: false, power: null });
});

test("H: stars follow the length of the surah, double for a new one, fewer for mistakes", () => {
  assert.equal(surahStars({ words: 29, fresh: false, correct: 29, checked: 29 }), 17);
  assert.equal(surahStars({ words: 29, fresh: true, correct: 29, checked: 29 }), 34);
  assert.equal(surahStars({ words: 4, fresh: false, correct: 4, checked: 4 }), MIN_SURAH_STARS);
  // every word wrong still earns half: she recited the surah
  assert.equal(surahStars({ words: 29, fresh: false, correct: 0, checked: 29 }), 9);
  const some = surahStars({ words: 29, fresh: false, correct: 25, checked: 29 });
  assert.ok(some < 17 && some > 9, String(some));
});

test("H: a surah's mistakes come off its stars; whether it is new is fixed when it is picked", () => {
  const w = world();
  const b = newBattle(w);
  startSurah(b, w, 112, 4, 15);
  wordsChecked(b, 12, 15);
  for (let i = 0; i < 4; i++) ayahRecited(b, w);
  assert.equal(b.mistakes, 3);
  assert.deepEqual(b.earned, [{ surah: 112, fresh: true, daily: false, stars: surahStars({ words: 15, fresh: true, correct: 12, checked: 15 }) }]);
  assert.ok(reward(b) < 18 && b.earned[0].fresh);
});

test("J: a new surah throws two balls of light an ayah, one recited before throws one", async () => {
  const { ballsPerAyah } = await import("../src/logic/battle.js");
  assert.equal(ballsPerAyah(true), 2);
  assert.equal(ballsPerAyah(false), 1);
});
