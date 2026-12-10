import { test } from "node:test";
import assert from "node:assert/strict";
import { LEAVE, battleLeft, battleWon, catchAfterS, leaveLocked, leftCount, newLeave, validLeave } from "../src/logic/leave.js";
import { DARKNESS, battleDue, battleHappened, newBattleClock, tickClock } from "../src/logic/darkness.js";
import { load, newWorld, save, SAVE_KEY, SAVE_VERSION } from "../src/logic/world.js";

const S = 1000;
const MOST = DARKNESS.BATTLE_AT_MOST_S;

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

/** Whether the darkness takes a lantern after `s` seconds of play with no battle. */
function dueAfter(world, s) {
  const c = newBattleClock();
  battleHappened(c);
  tickClock(c, s * S);
  return battleDue(c, DARKNESS, catchAfterS(world, MOST));
}

test("the numbers are named: 4 minutes after leaving, locked on the third time", () => {
  assert.equal(LEAVE.CATCH_AFTER_LEAVE_S, 240);
  assert.equal(LEAVE.LOCK_AT, 3);
  assert.ok(LEAVE.CATCH_AFTER_LEAVE_S < MOST);
});

test("a new world has nothing left, so the 7 minutes hold", () => {
  const w = newWorld();
  assert.deepEqual(w.leave, { count: 0 });
  assert.equal(catchAfterS(w, MOST), 420);
  assert.equal(dueAfter(w, 239.9), false);
  assert.equal(dueAfter(w, 300), false);
  assert.equal(dueAfter(w, 420), true);
  assert.equal(leaveLocked(w), false);
});

test("after leaving a battle part way the catch comes at 4 minutes, not 7", () => {
  const w = newWorld();
  battleLeft(w);
  assert.equal(leftCount(w), 1);
  assert.equal(catchAfterS(w, MOST), 240);
  assert.equal(dueAfter(w, 239.9), false);
  assert.equal(dueAfter(w, 240), true);
  assert.equal(leaveLocked(w), false);
});

test("she may leave 2 more times, each with 4 minutes, and the 3rd forced battle is locked", () => {
  const w = newWorld();
  battleLeft(w); // the first leave: forced battle 1 after 4 minutes, leaving allowed
  assert.equal(leaveLocked(w), false);
  battleLeft(w); // left forced battle 1: forced battle 2 after 4 minutes, leaving allowed
  assert.equal(catchAfterS(w, MOST), 240);
  assert.equal(leaveLocked(w), false);
  battleLeft(w); // left forced battle 2: forced battle 3 after 4 minutes, no leaving
  assert.equal(catchAfterS(w, MOST), 240);
  assert.equal(dueAfter(w, 240), true);
  assert.equal(leaveLocked(w), true);
});

test("winning any battle puts everything back to the 7 minutes", () => {
  for (const n of [1, 2, 3, 5]) {
    const w = newWorld();
    for (let k = 0; k < n; k++) battleLeft(w);
    battleWon(w);
    assert.equal(leftCount(w), 0);
    assert.equal(catchAfterS(w, MOST), 420);
    assert.equal(dueAfter(w, 300), false);
    assert.equal(leaveLocked(w), false);
  }
});

test("the count is kept in the save, so a reload keeps the 4 minutes and the lock", () => {
  const s = memory();
  const w = newWorld();
  battleLeft(w);
  battleLeft(w);
  battleLeft(w);
  save(s, w);
  const back = load(s);
  assert.equal(back.version, SAVE_VERSION);
  assert.equal(SAVE_VERSION, 10);
  assert.deepEqual(back.leave, { count: 3 });
  assert.equal(leaveLocked(back), true);
  assert.equal(catchAfterS(back, MOST), 240);
});

test("a version 7 save loads as version 10 with nothing left, and keeps the town", () => {
  const s = memory();
  const w = newWorld();
  delete w.leave;
  w.version = 7;
  w.stars = 321;
  w.recited = { 112: 2 };
  w.today = { day: "2026-12-10", id: 108, uses: 1 };
  s.setItem(SAVE_KEY, JSON.stringify(w));
  const back = load(s);
  assert.equal(back.version, SAVE_VERSION);
  assert.deepEqual(back.leave, { count: 0 });
  assert.equal(back.stars, 321);
  assert.equal(back.items.length, w.items.length);
  assert.deepEqual(back.recited, { 112: 2 });
  assert.deepEqual(back.today, { day: "2026-12-10", id: 108, uses: 1 });
  assert.equal(catchAfterS(back, MOST), 420);
});

test("a broken count is repaired, the town kept", () => {
  for (const bad of [null, { count: -1 }, { count: 1.5 }, { count: "2" }, "x"]) {
    assert.equal(validLeave(bad), false);
    const s = memory();
    const w = { ...newWorld(), stars: 50, leave: bad };
    s.setItem(SAVE_KEY, JSON.stringify(w));
    const back = load(s);
    assert.deepEqual(back.leave, newLeave());
    assert.equal(back.stars, 50);
  }
  // a world handed to the rules with no record at all gets one
  const w = { recited: {} };
  assert.equal(leftCount(w), 0);
  battleLeft(w);
  assert.equal(leftCount(w), 1);
});
