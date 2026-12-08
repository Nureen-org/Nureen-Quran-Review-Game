import { test } from "node:test";
import assert from "node:assert/strict";
import { ayahPush, ayahRecited, isNew, newBattle, reward, startSurah, surahPower, won, WIN_STARS, NEW_SURAH_BONUS } from "../src/logic/battle.js";
import { ITEMS } from "../src/logic/catalogue.js";

const world = () => ({ recited: {} });

/** Recite every ayah of a surah; returns the darkness after each one. */
function reciteAll(b, w, surah, count) {
  startSurah(b, w, surah, count);
  const after = [];
  for (let i = 0; i < count; i++) after.push({ ...ayahRecited(b, w), darkness: b.darkness });
  return after;
}

test("both towers cost 90 stars", () => {
  assert.equal(ITEMS.castle_round.price, 90);
  assert.equal(ITEMS.castle_square.price, 90);
});

test("a new surah has full power, a surah finished before has half", () => {
  const w = world();
  assert.equal(surahPower(w, 112), 100);
  w.recited["112"] = 1;
  assert.equal(surahPower(w, 112), 50);
});

test("a new surah wins only on its last ayah, and the meter follows every ayah", () => {
  const w = world();
  const b = newBattle(w);
  const steps = reciteAll(b, w, 1, 7);
  for (const s of steps.slice(0, 6)) {
    assert.ok(!s.won && s.darkness > 0, "no win before the last ayah");
  }
  // the darkness falls by a seventh each ayah
  steps.slice(0, 6).forEach((s, i) => assert.ok(Math.abs(s.darkness - (100 - (100 * (i + 1)) / 7)) < 1e-6));
  assert.ok(steps[6].won && steps[6].surahDone);
  assert.equal(b.darkness, 0);
  assert.equal(reward(b), WIN_STARS + NEW_SURAH_BONUS);
  assert.equal(w.recited["1"], 1);
});

test("a surah finished before pushes half way; the next surah ends exactly on its own last ayah", () => {
  const w = world();
  w.recited["112"] = 1;
  const b = newBattle(w);
  const first = reciteAll(b, w, 112, 4);
  assert.equal(b.darkness, 50);
  assert.ok(first.every((s) => !s.won));
  assert.ok(first[3].surahDone);
  // al-Falaq is new (full power) but only 50 is left: it is spread over all five ayahs
  startSurah(b, w, 113, 5);
  assert.equal(ayahPush(b), 10);
  for (let i = 0; i < 4; i++) assert.ok(!ayahRecited(b, w).won);
  assert.ok(b.darkness > 0);
  assert.ok(ayahRecited(b, w).won);
  assert.deepEqual(b.newSurahs, [113]);
  assert.equal(reward(b), WIN_STARS + NEW_SURAH_BONUS);
});

test("a child who has finished all eleven surahs can still win with two", () => {
  const w = world();
  for (const s of [1, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114]) w.recited[String(s)] = 1;
  const b = newBattle(w);
  reciteAll(b, w, 108, 3);
  assert.ok(!won(b));
  const steps = reciteAll(b, w, 109, 6);
  assert.ok(steps.slice(0, 5).every((s) => !s.won));
  assert.ok(won(b));
  assert.equal(reward(b), WIN_STARS);
});

test("a surah left part way is not recited and its push is taken back", () => {
  const w = world();
  const b = newBattle(w);
  startSurah(b, w, 114, 6);
  ayahRecited(b, w);
  ayahRecited(b, w);
  assert.ok(b.darkness < 100);
  startSurah(b, w, 112, 4);
  assert.equal(b.darkness, 100);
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
  assert.deepEqual(ayahRecited(b, w), { push: 0, surahDone: false, won: false });
});
