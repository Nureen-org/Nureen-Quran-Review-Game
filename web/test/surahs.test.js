import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_CHOSEN, ENTRIES, GROUPS, checkerFields, chosen, entryAyahs, entryLabel, setChosen, setGroup, shownEntries, validChosen,
} from "../src/logic/surahs.js";
import { SAVE_KEY, load, newWorld, save } from "../src/logic/world.js";
import { canPick, levelOf, openIfAllSpent, surahFinished, HALF, SPENT } from "../src/logic/power.js";
import { isNew, newBattle, startSurah, surahPower, NEW_POWER } from "../src/logic/battle.js";

const quran = JSON.parse(readFileSync(new URL("../../data/quran_text.json", import.meta.url), "utf8"));

function memory() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

test("the list has al-Fatihah, Ayat al-Kursi, the end of al-Baqarah and all 37 surahs of juz 30", () => {
  assert.equal(ENTRIES.length, 40);
  assert.deepEqual(ENTRIES.slice(0, 3).map((e) => e.id), [1, "2:255", "2:285-286"]);
  assert.deepEqual(ENTRIES.slice(3).map((e) => e.id), Array.from({ length: 37 }, (_, k) => 78 + k));
  assert.deepEqual(GROUPS.flatMap((g) => g.ids), ENTRIES.map((e) => e.id));
});

test("every entry has its text, and the parts of al-Baqarah carry their mushaf numbers", () => {
  for (const e of ENTRIES) assert.ok(entryAyahs(quran, e.id).length > 0, String(e.id));
  assert.deepEqual(entryAyahs(quran, "2:255").map((a) => a.ayah), [255]);
  assert.deepEqual(entryAyahs(quran, "2:285-286").map((a) => a.ayah), [285, 286]);
  assert.equal(entryAyahs(quran, 78).length, 40);
  assert.equal(entryLabel(quran, "2:255"), "2:255 Ayat al-Kursi");
  assert.equal(entryLabel(quran, 112), "112. Al-Ikhlas");
  assert.deepEqual(checkerFields("2:285-286"), { surah: 2, first: 285, last: 286 });
  assert.deepEqual(checkerFields(112), { surah: 112 });
});

test("the battle list shows only the ticked entries, in mushaf order", () => {
  const w = newWorld();
  assert.deepEqual(chosen(w), DEFAULT_CHOSEN);
  assert.ok(setChosen(w, "2:255", true));
  assert.ok(setChosen(w, 78, true));
  assert.ok(setChosen(w, 108, false));
  assert.deepEqual(shownEntries(w).map((e) => e.id), [1, "2:255", 78, 105, 106, 107, 109, 110, 111, 112, 113, 114]);
  assert.equal(setChosen(w, "2:255", true), false); // already ticked
  assert.equal(setChosen(w, "9:1", true), false); // not in the game
});

test("at least one entry stays ticked", () => {
  const w = newWorld();
  setGroup(w, GROUPS[2].ids, false);
  assert.deepEqual(chosen(w), [1]);
  assert.equal(setChosen(w, 1, false), false);
  assert.deepEqual(chosen(w), [1]);
  setGroup(w, ENTRIES.map((e) => e.id), false);
  assert.equal(chosen(w).length, 1);
  assert.ok(!validChosen([]));
  assert.ok(!validChosen(["112"])); // a whole surah is kept as a number
  assert.ok(!validChosen([112, 112]));
});

test("a version 5 save loads with the eleven surahs ticked and the new entries not; the choice is saved", () => {
  const s = memory();
  const w = newWorld();
  delete w.surahs;
  w.version = 5;
  w.recited = { 112: 2 };
  w.power = { day: "2026-12-09", seq: 1, surahs: { 112: { level: "half", others: 0, spentAt: 0 } } };
  s.setItem(SAVE_KEY, JSON.stringify(w));
  const back = load(s);
  assert.equal(back.version, 10);
  assert.deepEqual(back.surahs, DEFAULT_CHOSEN);
  assert.deepEqual(back.power.surahs, w.power.surahs);
  setChosen(back, "2:285-286", true);
  save(s, back);
  assert.deepEqual(load(s).surahs, [1, "2:285-286", ...DEFAULT_CHOSEN.slice(1)]);
  // a broken list is replaced, the town kept
  s.setItem(SAVE_KEY, JSON.stringify({ ...back, surahs: ["nonsense"], stars: 33 }));
  const fixed = load(s);
  assert.deepEqual(fixed.surahs, DEFAULT_CHOSEN);
  assert.equal(fixed.stars, 33);
});

test("a new entry has double power on its first recital, and its power rules are its own", () => {
  const w = newWorld();
  w.power.day = "2026-12-09";
  assert.ok(isNew(w, "2:255") && surahPower(w, "2:255") === NEW_POWER);
  const b = newBattle();
  startSurah(b, w, "2:255", 1, 50);
  assert.equal(b.run.share, 100);
  w.recited["2:255"] = 1;
  surahFinished(w, "2:255", 1);
  assert.equal(levelOf(w, "2:255"), HALF);
  assert.ok(isNew(w, "2:285-286")); // the other part of al-Baqarah is still new
  surahFinished(w, "2:255", 1);
  assert.equal(levelOf(w, "2:255"), SPENT);
  assert.ok(!canPick(w, "2:255"));
});

test("an unticked surah does not keep the ticked ones shut when they are all spent", () => {
  const w = newWorld();
  w.surahs = ["2:255", 112];
  w.recited = { "2:255": 2, 112: 2, 108: 1 };
  w.power = { day: "2026-12-09", seq: 2, surahs: { "2:255": { level: SPENT, others: 0, spentAt: 1 }, 112: { level: SPENT, others: 0, spentAt: 2 } } };
  assert.deepEqual(openIfAllSpent(w), ["2:255", 112]);
  assert.ok(canPick(w, "2:255") && canPick(w, 112));
});
