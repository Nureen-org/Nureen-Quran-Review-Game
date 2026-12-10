import { test } from "node:test";
import assert from "node:assert/strict";
import {
  daySeed, isToday, needScore, pickOfDay, recordRecital, refreshToday, todayLeft, LONG_AGO, TODAY_STARS, TODAY_USES,
} from "../src/logic/today.js";
import { ayahRecited, newBattle, reward, startSurah, surahStars, wordsChecked } from "../src/logic/battle.js";
import { levelOf, FULL, HALF, SPENT } from "../src/logic/power.js";
import { load, newWorld, save, SAVE_KEY, SAVE_VERSION } from "../src/logic/world.js";
import { DEFAULT_CHOSEN } from "../src/logic/surahs.js";

const DAY = "2026-12-10";

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

/** A world with these entries ticked, recited this often, and these scores. */
function world(surahs, recited = {}, stats = {}) {
  return { recited, stats, surahs, today: null, power: { day: DAY, seq: 0, surahs: {} } };
}

/** One whole surah in a battle, with `clean` of `words` right without a hint. */
function recite(b, w, surah, ayahs, words, clean) {
  startSurah(b, w, surah, ayahs, words);
  wordsChecked(b, clean, words, clean);
  let res;
  for (let a = 1; a <= ayahs; a++) res = ayahRecited(b, w, true);
  return res;
}

test("B: with no history the pick is a ticked entry, from the date, the same all day", () => {
  const w = world([108, 112, 113, 114]);
  const pick = pickOfDay(w, DAY);
  assert.ok([108, 112, 113, 114].includes(pick));
  assert.equal(pickOfDay(w, DAY), pick);
  assert.equal(pick, [108, 112, 113, 114][daySeed(DAY) % 4]);
  // over a month every ticked entry comes up, and nothing else
  const seen = new Set();
  for (let d = 1; d <= 30; d++) seen.add(pickOfDay(w, `2026-11-${String(d).padStart(2, "0")}`));
  assert.deepEqual([...seen].sort(), [108, 112, 113, 114]);
});

test("B: a ticked entry never recited is picked before ones she recites well", () => {
  const w = world([108, 112, 113], { 108: 6, 112: 4 }, {
    108: { c: 6, best: 1, sum: 5.7, last: DAY }, 112: { c: 4, best: 1, sum: 3.8, last: "2026-12-09" },
  });
  assert.equal(pickOfDay(w, DAY), 113);
});

test("B: among entries she has recited, the one she skips and the one she does poorly on come first", () => {
  // all recited; 113 often and well, 112 rarely and long ago, 108 often but poorly
  const stats = {
    113: { c: 8, best: 1, sum: 7.6, last: DAY },
    112: { c: 1, best: 0.9, sum: 0.9, last: "2026-11-20" },
    108: { c: 8, best: 0.5, sum: 2.4, last: DAY },
  };
  const w = world([108, 112, 113], { 113: 8, 112: 1, 108: 8 }, stats);
  const score = (id) => needScore(w, id, DAY);
  assert.ok(score(112) > score(113), "skipped beats well known");
  assert.ok(score(108) > score(113), "poor beats well known");
  assert.equal(pickOfDay(w, DAY), score(112) > score(108) ? 112 : 108);
  // the poorer, the higher: 108 at a best of 0.2 overtakes 112
  w.stats[108] = { c: 8, best: 0.2, sum: 1, last: DAY };
  assert.equal(pickOfDay(w, DAY), 108);
  // the longer ago, the higher, up to LONG_AGO days
  const at = (last) => needScore({ ...w, stats: { ...stats, 112: { ...stats[112], last } } }, 112, DAY);
  assert.ok(at("2026-12-09") < at("2026-12-01"));
  assert.equal(at("2026-11-01"), at("2026-10-01"));
  assert.equal(LONG_AGO, 14);
});

test("B: only ticked entries are picked, even when an unticked one needs practice more", () => {
  const w = world([112, 113], { 112: 3, 113: 3, 108: 1 }, {
    112: { c: 3, best: 1, sum: 3, last: DAY }, 113: { c: 3, best: 1, sum: 3, last: DAY }, 108: { c: 1, best: 0, sum: 0, last: "2026-01-01" },
  });
  assert.ok([112, 113].includes(pickOfDay(w, DAY)));
  for (let d = 1; d <= 20; d++) assert.notEqual(pickOfDay(w, `2026-12-${String(d).padStart(2, "0")}`), 108);
});

test("B: ties are broken by the date, so the same scores give a choice that changes day to day", () => {
  const w = world([112, 113, 114], { 112: 2, 113: 2, 114: 2 });
  const picks = new Set();
  for (let d = 1; d <= 20; d++) picks.add(pickOfDay(w, `2026-12-${String(d).padStart(2, "0")}`));
  assert.ok(picks.size > 1);
});

test("B: the day's pick is kept: a reload the same day keeps it after her history changes, a new day picks again", () => {
  const s = memory();
  const w = newWorld();
  w.power.day = DAY;
  refreshToday(w, DAY);
  const first = w.today.id;
  assert.deepEqual(w.today, { day: DAY, id: first, uses: 0 });
  // she recites the pick well; it would no longer be picked, but today stays
  const b = newBattle();
  recite(b, w, first, 3, 12, 12);
  save(s, w);
  const back = load(s);
  assert.equal(refreshToday(back, DAY), false);
  assert.equal(back.today.id, first);
  assert.equal(back.today.uses, 1);
  assert.equal(refreshToday(back, "2026-12-11"), true);
  assert.equal(back.today.uses, 0);
  assert.equal(back.today.day, "2026-12-11");
});

test("B: a pick she unticks is picked again, keeping the day's uses; a new pick starts at full power", () => {
  const w = world([112, 113], { 112: 1, 113: 1 });
  w.today = { day: DAY, id: 112, uses: 4 };
  w.surahs = [113];
  w.power.surahs[113] = { level: SPENT, others: 0, spentAt: 1 };
  assert.equal(refreshToday(w, DAY), true);
  assert.deepEqual(w.today, { day: DAY, id: 113, uses: 4 });
  assert.equal(levelOf(w, 113), FULL);
});

test("B: the surah of the day gives three times the stars; when it is also new, three times, not six", () => {
  assert.equal(TODAY_STARS, 3);
  const plain = surahStars({ words: 29, fresh: false, correct: 29, checked: 29 });
  assert.equal(surahStars({ words: 29, fresh: false, daily: true, correct: 29, checked: 29 }), plain * 3);
  assert.equal(surahStars({ words: 29, fresh: true, daily: true, correct: 29, checked: 29 }), plain * 3);
  // through a battle: al-Ikhlas (15 words: 9 stars) recited before, as the surah of the day
  const w = world([112, 113], { 112: 1 });
  w.today = { day: DAY, id: 112, uses: 0 };
  const b = newBattle();
  recite(b, w, 112, 4, 15, 15);
  assert.deepEqual(b.earned, [{ surah: 112, fresh: false, daily: true, stars: 27 }]);
  assert.equal(reward(b), 27);
});

test("A: a new surah (first recital) gives double stars as well as double power", () => {
  const w = world([112, 113], {});
  const b = newBattle();
  const run = startSurah(b, w, 113, 5, 23);
  assert.equal(run.power, 100);
  wordsChecked(b, 23, 23, 23);
  for (let a = 1; a <= 5; a++) ayahRecited(b, w, true);
  assert.deepEqual(b.earned, [{ surah: 113, fresh: true, daily: false, stars: 28 }]);
  assert.equal(surahStars({ words: 23, fresh: false, correct: 23, checked: 23 }), 14);
});

test("B: ten uses in a day without losing power, then the usual rules", () => {
  const w = world([112, 113], { 112: 1 });
  w.today = { day: DAY, id: 112, uses: 0 };
  for (let i = 1; i <= TODAY_USES; i++) {
    assert.ok(isToday(w, 112));
    const b = newBattle();
    const res = recite(b, w, 112, 4, 15, 15);
    assert.equal(res.power.drained, false);
    assert.equal(levelOf(w, 112), FULL);
    assert.equal(b.earned[0].stars, 27);
    assert.equal(todayLeft(w), TODAY_USES - i);
  }
  assert.ok(!isToday(w, 112));
  const b = newBattle();
  recite(b, w, 112, 4, 15, 15);
  assert.equal(b.earned[0].stars, 9);
  assert.equal(b.earned[0].daily, false);
  assert.equal(levelOf(w, 112), HALF);
  assert.equal(w.today.uses, TODAY_USES);
});

test("B: a recital of the surah of the day still moves the others nearer to recharging", () => {
  const w = world([112, 113], { 112: 1, 113: 2 });
  w.power.surahs[113] = { level: SPENT, others: 4, spentAt: 1 };
  w.today = { day: DAY, id: 112, uses: 0 };
  recite(newBattle(), w, 112, 4, 15, 15);
  assert.equal(levelOf(w, 113), FULL);
});

test("B: the bonus is fixed at the pick: a pick from yesterday gives nothing today", () => {
  const w = world([112], { 112: 1 });
  w.today = { day: "2026-12-09", id: 112, uses: 0 };
  assert.ok(!isToday(w, 112));
  const b = newBattle();
  recite(b, w, 112, 4, 15, 15);
  assert.equal(b.earned[0].stars, 9);
});

test("B: each finished recital is scored with its share of words right without a hint and the day", () => {
  const w = world([112], {});
  recite(newBattle(), w, 112, 4, 15, 9);
  recite(newBattle(), w, 112, 4, 15, 15);
  assert.equal(w.stats[112].c, 2);
  assert.equal(w.stats[112].best, 1);
  assert.ok(Math.abs(w.stats[112].sum - 1.6) < 1e-9);
  assert.equal(w.stats[112].last, DAY);
  recordRecital(w, "2:255", 0.5, DAY);
  assert.equal(w.stats["2:255"].c, 1);
});

test("B: a version 6 save loads as version 10 with no pick and no scores, and keeps her recitals and power", () => {
  const s = memory();
  const w = newWorld();
  delete w.today;
  delete w.stats;
  w.version = 6;
  w.recited = { 112: 3 };
  w.surahs = [112, 113];
  w.power = { day: DAY, seq: 1, surahs: { 112: { level: "half", others: 0, spentAt: 0 } } };
  s.setItem(SAVE_KEY, JSON.stringify(w));
  const back = load(s);
  assert.equal(back.version, SAVE_VERSION);
  assert.equal(SAVE_VERSION, 10);
  assert.equal(back.today, null);
  assert.deepEqual(back.stats, {});
  assert.deepEqual(back.recited, { 112: 3 });
  assert.deepEqual(back.surahs, [112, 113]);
  assert.deepEqual(back.power.surahs, w.power.surahs);
  // with no scores kept, 112 counts as unknown, and 113 (never recited) comes first
  assert.equal(pickOfDay(back, DAY), 113);
  // a broken pick or scores are replaced, the town kept
  s.setItem(SAVE_KEY, JSON.stringify({ ...back, today: { day: DAY, id: 999, uses: 0 }, stats: { 112: { c: "x" } } }));
  const fixed = load(s);
  assert.equal(fixed.today, null);
  assert.deepEqual(fixed.stats, {});
  assert.deepEqual(fixed.recited, { 112: 3 });
  // a new world starts with the eleven ticked and nothing picked
  assert.deepEqual(newWorld().surahs, DEFAULT_CHOSEN);
  assert.equal(newWorld().today, null);
});
