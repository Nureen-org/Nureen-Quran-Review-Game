// Bayan, 11 December, "Limits": a battle needs at most 3 small surahs, and any one
// surah longer than 10 lines (more than 10 ayahs here) wins it alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BIG_AYAHS, SMALL_LIMIT, ayahRecited, isBig, newBattle, startSurah, won } from "../src/logic/battle.js";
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
