import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canPick, levelOf, localDay, openIfAllSpent, rechargeLeft, refreshPower, surahFinished,
  FULL, HALF, SPENT, PERFECT, RECHARGE_AFTER,
} from "../src/logic/power.js";
import { ayahLands, ayahRecited, canStillLand, newBattle, startSurah, surahPower, wordsChecked, won } from "../src/logic/battle.js";

const world = (recited = {}) => ({ recited, power: { day: "2026-12-09", seq: 0, surahs: {} } });

/** One whole surah in a battle, with `clean` of `words` right without a hint. */
function recite(b, w, surah, ayahs, words, clean, lands = () => true) {
  startSurah(b, w, surah, ayahs, words);
  wordsChecked(b, clean, words, clean);
  let res;
  for (let a = 1; a <= ayahs; a++) res = ayahRecited(b, w, lands(a));
  return res;
}

test("A: a surah recited at 90% goes full, then half, then spent and cannot be picked", () => {
  const w = world({ 108: 1, 112: 1 });
  assert.equal(levelOf(w, 108), FULL);
  assert.equal(surahPower(w, 108), 50);
  surahFinished(w, 108, 0.9);
  assert.equal(levelOf(w, 108), HALF);
  assert.equal(surahPower(w, 108), 100 / 3, "half power, but a small surah keeps a third (the limit of three)");
  assert.ok(canPick(w, 108));
  surahFinished(w, 108, 1);
  assert.equal(levelOf(w, 108), SPENT);
  assert.equal(surahPower(w, 108), 0);
  assert.ok(!canPick(w, 108));
  assert.equal(rechargeLeft(w, 108), RECHARGE_AFTER);
});

test("A: a recital under 90% takes no power, so the surah stays there to try again", () => {
  const w = world({ 108: 1 });
  for (let i = 0; i < 6; i++) assert.equal(surahFinished(w, 108, 0.89).drained, false);
  assert.equal(levelOf(w, 108), FULL);
  assert.equal(PERFECT, 0.9);
});

test("A: five recitals of other surahs recharge a spent surah to normal power", () => {
  const w = world({ 108: 2, 112: 1, 113: 1 });
  surahFinished(w, 108, 1);
  surahFinished(w, 108, 1);
  assert.equal(levelOf(w, 108), SPENT);
  // its own retries do not count
  surahFinished(w, 108, 0.5);
  assert.equal(rechargeLeft(w, 108), 5);
  // any surah counts, well recited or not
  for (const [i, [s, c]] of [[112, 0.3], [113, 1], [112, 0.95], [113, 0.4]].entries()) {
    surahFinished(w, s, c);
    assert.equal(levelOf(w, 108), SPENT, `after ${i + 1} others`);
  }
  assert.equal(rechargeLeft(w, 108), 1);
  const res = surahFinished(w, 112, 0.2);
  assert.ok(res.recharged.includes(108));
  assert.equal(levelOf(w, 108), FULL);
  assert.equal(surahPower(w, 108), 50);
});

test("A: a half surah also recharges after five others", () => {
  const w = world({ 108: 1, 112: 1 });
  surahFinished(w, 108, 1);
  for (let i = 0; i < 5; i++) surahFinished(w, 112, 0.5);
  assert.equal(levelOf(w, 108), FULL);
});

test("A: a new day puts every surah back at normal power, not double", () => {
  const w = world({ 108: 3, 112: 1 });
  surahFinished(w, 108, 1);
  surahFinished(w, 108, 1);
  surahFinished(w, 112, 1);
  assert.equal(refreshPower(w, "2026-12-09"), false);
  assert.equal(levelOf(w, 108), SPENT);
  assert.equal(refreshPower(w, "2026-12-10"), true);
  assert.equal(levelOf(w, 108), FULL);
  assert.equal(levelOf(w, 112), FULL);
  assert.equal(surahPower(w, 108), 50, "normal power, not double");
  // a surah never recited is still new, with double power
  assert.equal(surahPower(w, 114), 100);
});

test("A: when every recited surah is spent, the three spent longest ago open again", () => {
  const w = world({ 108: 1, 112: 1, 113: 1, 114: 1 });
  // spent in the order 113, 108, 114; al-Ikhlas at half power, not spent
  w.power.seq = 3;
  w.power.surahs = {
    113: { level: SPENT, others: 2, spentAt: 1 },
    108: { level: SPENT, others: 1, spentAt: 2 },
    114: { level: SPENT, others: 0, spentAt: 3 },
    112: { level: HALF, others: 0, spentAt: 0 },
  };
  assert.deepEqual(openIfAllSpent(w), [], "al-Ikhlas still has power");
  const res = surahFinished(w, 112, 1);
  // 112 is spent last: the first three open at full power, 112 stays spent
  assert.deepEqual(res.opened.sort(), [108, 113, 114]);
  for (const s of [108, 113, 114]) assert.equal(levelOf(w, s), FULL);
  assert.equal(levelOf(w, 112), SPENT);
  // a surah never recited does not stop the opening
  assert.equal(surahPower(w, 1), 100);
});

test("A: with two surahs known, both spent open again", () => {
  const w = world({ 108: 1, 112: 1 });
  for (const s of [108, 108, 112]) surahFinished(w, s, 1);
  assert.equal(levelOf(w, 108), SPENT);
  const res = surahFinished(w, 112, 1);
  assert.deepEqual(res.opened.sort(), [108, 112]);
  assert.ok(canPick(w, 108) && canPick(w, 112));
});

test("A: a new surah recited at 90% goes double, then normal, then half, then needs recharging", () => {
  const w = world({ 108: 1 }); // al-Kawthar known too, so a spent al-Ikhlas is not opened again at once
  assert.equal(surahPower(w, 112), 100);
  let res = recite(newBattle(), w, 112, 4, 15, 15);
  assert.ok(res.won && res.power.drained);
  assert.equal(levelOf(w, 112), FULL);
  assert.equal(surahPower(w, 112), 50, "normal power after the first good recital");
  res = recite(newBattle(), w, 112, 4, 15, 15);
  assert.ok(res.power.drained);
  assert.equal(levelOf(w, 112), HALF);
  assert.equal(surahPower(w, 112), 100 / 3);
  recite(newBattle(), w, 112, 4, 15, 15);
  assert.equal(levelOf(w, 112), SPENT);
  assert.ok(!canPick(w, 112));
});

test("A: a new surah recited under 90% is at normal power after, as before", () => {
  const w = world();
  const res = recite(newBattle(), w, 112, 4, 15, 10);
  assert.ok(!res.power.drained);
  assert.equal(surahPower(w, 112), 50);
  assert.equal(levelOf(w, 112), FULL);
});

test("A: hinted words count against the 90%", () => {
  const w = world({ 112: 1 });
  const b = newBattle();
  startSurah(b, w, 112, 4, 15);
  wordsChecked(b, 15, 15, 13); // all right, two of them opened with Hint
  for (let a = 0; a < 4; a++) ayahRecited(b, w);
  assert.equal(levelOf(w, 112), FULL);
});

test("A: two surahs below double power recited well win; with a poor one it takes a third", () => {
  const w = world({ 108: 1, 112: 1, 113: 1 });
  surahFinished(w, 108, 1);
  const b = newBattle();
  recite(b, w, 112, 4, 15, 15); // full: 50
  recite(b, w, 108, 3, 10, 10); // half, but recited well: half the darkness (Bayan, 11 December)
  assert.ok(won(b));
  assert.equal(levelOf(w, 108), SPENT);
  const w2 = world({ 108: 1, 112: 1, 113: 1 });
  surahFinished(w2, 108, 1);
  const b2 = newBattle();
  recite(b2, w2, 112, 4, 15, 15);
  recite(b2, w2, 108, 3, 10, 5); // half power and half the words: a third of the darkness
  assert.ok(!won(b2));
  assert.ok(Math.abs(b2.darkness - (50 - 100 / 3)) < 1e-6);
  recite(b2, w2, 113, 5, 23, 23);
  assert.ok(won(b2));
});

test("A: localDay gives the local date", () => {
  assert.equal(localDay(new Date(2026, 11, 9, 23, 59)), "2026-12-09");
  assert.equal(localDay(new Date(2027, 0, 1, 0, 0)), "2027-01-01");
});

test("A: a missing or broken power record means full power for all", () => {
  const w = { recited: { 108: 1 }, power: { day: 3 } };
  assert.equal(levelOf(w, 108), FULL);
  assert.ok(canPick({ recited: {} }, 1));
});

const ws = (pattern) => [...pattern].map((c) => ({ correct: c !== "x", hinted: c === "h" }));

test("B: an ayah with at least half its words right without a hint throws light", () => {
  assert.ok(ayahLands(ws("ok")));
  assert.ok(ayahLands(ws("ox")));
  assert.ok(ayahLands(ws("oxox")));
  assert.ok(ayahLands(ws("ooxox")));
  assert.ok(!ayahLands(ws("oxx")), "a third right");
  assert.ok(!ayahLands(ws("o".repeat(49) + "x".repeat(51))), "49% right");
  assert.ok(ayahLands(ws("o".repeat(50) + "x".repeat(50))), "50% right");
  // hinted words count as not right
  assert.ok(!ayahLands(ws("ohh")));
  assert.ok(!ayahLands(ws("oohhh")));
  assert.ok(ayahLands(ws("oohh")));
  assert.ok(!ayahLands([]));
});

test("B: an ayah can still land only while hints leave half its words", () => {
  assert.ok(canStillLand(4, 2));
  assert.ok(!canStillLand(4, 3));
  assert.ok(!canStillLand(3, 2));
  assert.ok(canStillLand(3, 1));
});

test("B: ayahs that do not land push nothing, so a weak new surah does not win alone", () => {
  const w = world();
  const b = newBattle();
  startSurah(b, w, 113, 5, 23);
  const pushes = [1, 2, 3, 4, 5].map((a) => ayahRecited(b, w, a !== 2 && a !== 4).push);
  assert.deepEqual(pushes.map((p) => p > 0), [true, false, true, false, true]);
  assert.ok(!won(b));
  assert.ok(Math.abs(b.darkness - 40) < 1e-6, String(b.darkness));
  // it is still finished, and a second surah ends the battle
  assert.equal(w.recited["113"], 1);
  recite(b, w, 112, 4, 15, 15);
  assert.ok(won(b));
});

test("B: landed ayahs are kept across a stop part way", () => {
  const w = world({ 112: 1 });
  const b = newBattle();
  startSurah(b, w, 112, 4, 15);
  ayahRecited(b, w, true);
  ayahRecited(b, w, false);
  // she stopped after ayah 2 and goes on from ayah 3
  ayahRecited(b, w, true);
  const res = ayahRecited(b, w, true);
  assert.ok(res.surahDone && !res.won);
  assert.deepEqual(b.run.landed, [1, 3, 4]);
  assert.ok(Math.abs(b.darkness - (100 - 37.5)) < 1e-6);
});
