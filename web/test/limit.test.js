// Bayan, 11 December, "Limits": a battle needs at most 3 small surahs, and any one
// surah longer than 10 lines (more than 10 ayahs here) wins it alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BIG_AYAHS, GOOD_SHARE, GOOD_TAKE, POOR_TAKE, SMALL_LIMIT, ayahRecited, isBig, newBattle, startSurah, wordsChecked, won } from "../src/logic/battle.js";
import { ENTRIES, entryAyahs } from "../src/logic/surahs.js";
import { HALF, SPENT } from "../src/logic/power.js";

const quran = JSON.parse(readFileSync(new URL("../../data/quran_text.json", import.meta.url), "utf8"));
const offered = ENTRIES.map((e) => ({ id: e.id, ayahs: entryAyahs(quran, e.id).length })).filter((e) => e.ayahs > 0);
const LEVELS = ["new", "old", "half"];

/** A world where the surah is in the given state. */
function worldFor(ids, levels) {
  const w = { recited: {}, power: { day: "", seq: 0, surahs: {} } };
  ids.forEach((id, i) => {
    if (levels[i] === "new") return;
    w.recited[String(id)] = 1;
    if (levels[i] === "half") w.power.surahs[String(id)] = { level: HALF, others: 0, spentAt: 0 };
  });
  return w;
}

/** Recite whole surahs in turn, each with every ayah landing; how many it took to win (Infinity when never). */
function surahsToWin(ids, levels) {
  const w = worldFor(ids, levels);
  const b = newBattle(w);
  let n = 0;
  for (const id of ids) {
    const count = entryAyahs(quran, id).length;
    startSurah(b, w, id, count, 20);
    n++;
    for (let i = 0; i < count; i++) ayahRecited(b, w);
    if (won(b)) return n;
  }
  return Infinity;
}

test("the game offers short and long surahs, and counts a long one by its ayahs", () => {
  assert.ok(offered.some((e) => isBig(e.ayahs)) && offered.some((e) => !isBig(e.ayahs)));
  assert.equal(BIG_AYAHS, 10);
  assert.ok(!isBig(10) && isBig(11));
});

test("the three shortest surahs, at any power, finish a battle", () => {
  const shortest = [...offered].sort((a, b) => a.ayahs - b.ayahs).slice(0, SMALL_LIMIT).map((e) => e.id);
  for (const levels of LEVELS.flatMap((a) => LEVELS.flatMap((b) => LEVELS.map((c) => [a, b, c])))) {
    assert.ok(surahsToWin(shortest, levels) <= 3, `${shortest} at ${levels}`);
  }
  for (const levels of LEVELS.flatMap((a) => LEVELS.flatMap((b) => LEVELS.map((c) => [a, b, c])))) {
    assert.ok(surahsToWin([103, 108, 112], levels) <= 3, `103 108 112 at ${levels}`);
  }
});

test("each surah longer than 10 lines finishes a battle alone, new, recited before or at half power", () => {
  const big = offered.filter((e) => isBig(e.ayahs));
  assert.ok(big.length >= 10);
  for (const e of big) for (const level of LEVELS) assert.equal(surahsToWin([e.id], [level]), 1, `${e.id} ${level}`);
});

test("no battle needs more than 3 surahs, over every order of the surahs the game offers", () => {
  const ids = offered.map((e) => e.id);
  let battles = 0;
  for (const level of LEVELS)
    for (const a of ids)
      for (const b of ids) {
        if (b === a) continue;
        for (const c of ids) {
          if (c === a || c === b) continue;
          assert.ok(surahsToWin([a, b, c], [level, level, level]) <= SMALL_LIMIT, `${a} ${b} ${c} ${level}`);
          battles++;
        }
      }
  assert.ok(battles > 100000);
});

test("mixed power levels stay inside the limit too (computed from the share each surah pushes)", () => {
  const shares = [];
  for (const e of offered) for (const level of LEVELS) {
    const w = worldFor([e.id], [level]);
    const b = newBattle(w);
    startSurah(b, w, e.id, e.ayahs, 20);
    shares.push({ big: isBig(e.ayahs), share: b.run.share });
  }
  const smallMin = Math.min(...shares.filter((s) => !s.big).map((s) => s.share));
  assert.ok(smallMin * SMALL_LIMIT >= 100 - 1e-9, `smallest small push ${smallMin}`);
  assert.ok(shares.filter((s) => s.big).every((s) => s.share === 100));
  // two short ones and anything: the third finishes it
  assert.ok(2 * smallMin + smallMin >= 100 - 1e-9);
});

test("a spent surah still cannot be picked, so the limit holds for the ones that can", () => {
  const w = worldFor([108], ["half"]);
  w.power.surahs["108"].level = SPENT;
  const b = newBattle(w);
  startSurah(b, w, 108, 3, 10);
  assert.equal(b.run.share, 0);
});

// Bayan, 11 December: "I read a second and third surah and it hardly gave any
// health away. ... most of the time 2 surahs are enough and only if they
// perform poorly it goes to 3." The push of a surah was its power times the
// share of its ayahs that landed, taken from what was left, so a weak recital
// took only a sliver and the darkness shrank by smaller and smaller steps.

/** Recite a whole surah with `clean` of its words right and `lands(a)` for each ayah. */
function reciteWith(b, w, id, clean, lands = () => true) {
  const count = entryAyahs(quran, id).length;
  startSurah(b, w, id, count, 20);
  wordsChecked(b, Math.round(clean * 20), 20);
  let res;
  for (let a = 1; a <= count; a++) res = ayahRecited(b, w, lands(a));
  return res;
}

const smallIds = offered.filter((e) => !isBig(e.ayahs)).map((e) => e.id);

test("two small surahs recited well always finish a battle, even when some ayahs do not land", () => {
  for (const level of LEVELS)
    for (const a of smallIds)
      for (const c of smallIds) {
        if (a === c) continue;
        const w = worldFor([a, c], [level, level]);
        const b = newBattle();
        const first = reciteWith(b, w, a, GOOD_SHARE, (k) => k % 2 === 0);
        assert.ok(first.surahDone && b.darkness <= 100 - GOOD_TAKE + 1e-9, `${a} at ${level}: ${b.darkness}`);
        reciteWith(b, w, c, 0.9, () => false);
        assert.ok(won(b), `${a} ${c} at ${level}: ${b.darkness}`);
      }
});

test("three small surahs recited poorly always finish a battle, even with no ayah landing", () => {
  for (const level of LEVELS)
    for (const ids of [[103, 108, 112], [1, 114, 113], [110, 106, 105]]) {
      const w = worldFor(ids, [level, level, level]);
      const b = newBattle();
      const bars = [];
      for (const id of ids) {
        reciteWith(b, w, id, 0.2, () => false);
        bars.push(b.darkness);
      }
      assert.ok(won(b), `${ids} at ${level}: ${bars}`);
      // the bar drops by at least a third after each surah
      assert.ok(bars[0] <= 100 - POOR_TAKE + 1e-9 && bars[1] <= bars[0] - POOR_TAKE + 1e-9, String(bars));
    }
});

test("a good and a poor surah leave little, and any third surah finishes it", () => {
  const w = worldFor([108, 112, 103], ["old", "old", "half"]);
  const b = newBattle();
  reciteWith(b, w, 108, 0.95, (k) => k !== 2);
  reciteWith(b, w, 112, 0.3, () => false);
  assert.ok(!won(b) && b.darkness <= 100 - GOOD_TAKE - POOR_TAKE + 1e-9, String(b.darkness));
  reciteWith(b, w, 103, 0.1, () => false);
  assert.ok(won(b));
});

test("a surah longer than 10 ayahs finishes a battle alone even with weak ayahs", () => {
  for (const e of offered.filter((x) => isBig(x.ayahs))) {
    const w = worldFor([e.id], ["half"]);
    const b = newBattle();
    reciteWith(b, w, e.id, 0.3, (k) => k % 3 === 0);
    assert.ok(won(b), `${e.id}: ${b.darkness}`);
  }
});

test("a well recited new surah with every ayah landing still wins alone", () => {
  const w = worldFor([108], ["new"]);
  const b = newBattle();
  reciteWith(b, w, 108, 1);
  assert.ok(won(b));
});

test("picking another surah part way keeps the light that landed: the darkness never grows back in a battle", () => {
  const w = worldFor([114, 112], ["old", "old"]);
  const b = newBattle();
  startSurah(b, w, 114, 6, 20);
  ayahRecited(b, w, true);
  ayahRecited(b, w, true);
  const left = b.darkness;
  assert.ok(left < 100);
  startSurah(b, w, 112, 4, 15);
  assert.equal(b.darkness, left);
  // the surah left part way is not counted as recited again
  assert.equal(w.recited["114"], 1);
  // and the surah picked next still pushes from there
  wordsChecked(b, 15, 15);
  for (let a = 1; a <= 4; a++) ayahRecited(b, w, true);
  assert.ok(b.darkness <= left - GOOD_TAKE + 1e-9, String(b.darkness));
});
