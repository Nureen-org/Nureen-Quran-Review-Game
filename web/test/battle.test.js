import { test } from "node:test";
import assert from "node:assert/strict";
import { ayahPush, finishSurah, hit, isNew, newBattle, reward, surahPower, won, WIN_STARS, NEW_SURAH_BONUS } from "../src/logic/battle.js";

const world = () => ({ recited: {} });

test("a new surah has full power, a surah recited before has half", () => {
  const w = world();
  assert.equal(surahPower(w, 112), 100);
  w.recited["112"] = 1;
  assert.equal(surahPower(w, 112), 50);
  assert.equal(ayahPush(w, 112, 4), 12.5);
  assert.equal(ayahPush(w, 113, 5), 20);
});

test("reciting a whole new surah wins the battle", () => {
  const w = world();
  const b = newBattle(w);
  for (let i = 0; i < 7; i++) hit(b, ayahPush(w, 1, 7));
  assert.ok(won(b));
  finishSurah(w, b, 1);
  assert.equal(reward(b), WIN_STARS + NEW_SURAH_BONUS);
  assert.equal(w.recited["1"], 1);
});

test("a surah recited before pushes only half way; two of them win", () => {
  const w = world();
  w.recited["112"] = 1;
  w.recited["108"] = 2;
  const b = newBattle(w);
  for (let i = 0; i < 4; i++) hit(b, ayahPush(w, 112, 4));
  assert.equal(b.darkness, 50);
  assert.ok(!won(b));
  finishSurah(w, b, 112);
  for (let i = 0; i < 3; i++) hit(b, ayahPush(w, 108, 3));
  assert.ok(won(b));
  assert.equal(reward(b), WIN_STARS);
  assert.equal(w.recited["112"], 2);
});

test("a child who has recited all eleven surahs can still win", () => {
  const w = world();
  for (const s of [1, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114]) w.recited[String(s)] = 1;
  const b = newBattle(w);
  for (let i = 0; i < 2; i++) for (let a = 0; a < 3; a++) hit(b, ayahPush(w, 108, 3));
  assert.ok(won(b));
});

test("darkness never goes below zero and thirds add up", () => {
  const w = world();
  const b = newBattle(w);
  for (let i = 0; i < 3; i++) hit(b, ayahPush(w, 108, 3));
  assert.equal(b.darkness, 0);
  assert.equal(hit(b, 10), 0);
});

test("only the first full recital counts as new", () => {
  const w = world();
  const b = newBattle(w);
  assert.ok(isNew(w, 114));
  finishSurah(w, b, 114);
  finishSurah(w, b, 114);
  assert.deepEqual(b.newSurahs, [114]);
  assert.ok(!isNew(w, 114));
});
