import { test } from "node:test";
import assert from "node:assert/strict";
import { Coordinates, CalculationMethod, Madhab, PrayerTimes } from "adhan";
import { PRAYERS, MAKKAH, GRACE_MS, RECENT_MS, PRAYER_STEPS, TURN_MS, PRAYER_NAMES, SHURUQ, prayerTimes, lastPrayer, recentPrayer, placeFromZone, nextPrayer, nextMark, freeTime, prayerOver, prayerDue, countdown, cleanLocation, loadLocation, saveLocation, prayerSpots } from "../src/logic/prayer.js";
import { PRAYER } from "../src/copy.js";

const LONDON = { lat: 51.51, lon: -0.13 };
const DAY = new Date(2026, 11, 11, 12, 0, 0); // 11 December 2026, noon by the clock of the machine

// what adhan itself says for London that day: Muslim World League, Shafi
function adhanOwn(loc, date) {
  const p = CalculationMethod.MuslimWorldLeague();
  p.madhab = Madhab.Shafi;
  return new PrayerTimes(new Coordinates(loc.lat, loc.lon), date, p);
}

test("the five prayers match adhan's own output for a fixed day and place", () => {
  const ours = prayerTimes(LONDON, DAY), own = adhanOwn(LONDON, DAY);
  assert.deepEqual(Object.keys(ours), PRAYERS);
  for (const p of PRAYERS) assert.equal(ours[p].getTime(), own[p].getTime(), p);
  // and in order through the day
  const ms = PRAYERS.map((p) => ours[p].getTime());
  assert.deepEqual([...ms].sort((a, b) => a - b), ms);
});

test("Makkah has plausible times for the demo link (Fajr before sunrise, Isha in the evening)", () => {
  const t = prayerTimes(MAKKAH, DAY);
  const own = adhanOwn(MAKKAH, DAY);
  for (const p of PRAYERS) assert.equal(t[p].getTime(), own[p].getTime());
  assert.ok(t.fajr < own.sunrise && own.sunrise < t.dhuhr && t.dhuhr < t.asr && t.asr < t.maghrib && t.maghrib < t.isha);
});

test("the next prayer is the first one still to come", () => {
  const t = prayerTimes(LONDON, DAY);
  const before = (d, ms) => new Date(d.getTime() - ms);
  assert.equal(nextPrayer(LONDON, before(t.fajr, 1000)).name, "fajr");
  assert.equal(nextPrayer(LONDON, t.fajr).name, "dhuhr"); // at the moment itself it has begun, so the next is Dhuhr
  assert.equal(nextPrayer(LONDON, before(t.asr, 60000)).name, "asr");
  const next = nextPrayer(LONDON, before(t.asr, 60000));
  assert.equal(next.at.getTime(), t.asr.getTime());
  assert.equal(nextPrayer(LONDON, before(t.isha, 1)).name, "isha");
});

test("after Isha the next prayer is tomorrow's Fajr (the day rolls over)", () => {
  const t = prayerTimes(LONDON, DAY);
  const after = new Date(t.isha.getTime() + 60000);
  const next = nextPrayer(LONDON, after);
  const tomorrow = prayerTimes(LONDON, new Date(2026, 11, 12, 12, 0, 0));
  assert.equal(next.name, "fajr");
  assert.equal(next.at.getTime(), tomorrow.fajr.getTime());
  assert.ok(next.at > after);
  // late at night and after midnight, before Fajr, it is the same Fajr
  const night = new Date(2026, 11, 12, 1, 0, 0);
  assert.equal(nextPrayer(LONDON, night).at.getTime(), tomorrow.fajr.getTime());
});

test("a place where no prayer can be worked out gives no next prayer, not an error", () => {
  const june = new Date(2026, 5, 21, 12, 0, 0);
  const n = nextPrayer({ lat: 78, lon: 15 }, june);
  assert.ok(n === null || n.at > june);
});

test("the countdown reads as h:mm:ss, or m:ss under an hour", () => {
  assert.equal(countdown(((1 * 60 + 23) * 60 + 5) * 1000), "1:23:05");
  assert.equal(countdown(23 * 60 * 1000 + 5000), "23:05");
  assert.equal(countdown(9 * 1000), "0:09");
  assert.equal(countdown(10 * 3600 * 1000), "10:00:00");
  assert.equal(countdown(-5), "0:00");
  assert.equal(countdown(1), "0:01"); // never shows 0:00 while time is still left
});

test("a prayer begins only when its time falls between two looks while the game is open", () => {
  const t = prayerTimes(LONDON, DAY);
  const at = t.asr.getTime();
  assert.equal(prayerDue(LONDON, new Date(at - 1000), new Date(at + 500)).name, "asr");
  assert.equal(prayerDue(LONDON, new Date(at - 5000), new Date(at - 1)), null); // not yet
  assert.equal(prayerDue(LONDON, new Date(at + 1), new Date(at + 2000)), null); // already begun before this look
  // opened after the time: nothing runs for the one that passed while the game was closed
  assert.equal(prayerDue(LONDON, new Date(at + 20 * 60000), new Date(at + 20 * 60000 + 1000)), null);
  // a tab asleep across the time and waking long after does not pray at once
  assert.equal(prayerDue(LONDON, new Date(at - 1000), new Date(at + GRACE_MS + 1000)), null);
  assert.equal(prayerDue(LONDON, new Date(at - 1000), new Date(at + GRACE_MS - 1000)).name, "asr");
});

test("the place is kept to 2 decimals, in the browser's storage only", () => {
  assert.deepEqual(cleanLocation({ lat: 51.50735, lon: -0.127758, accuracy: 20 }), { lat: 51.51, lon: -0.13 });
  assert.equal(cleanLocation({ lat: 95, lon: 0 }), null);
  assert.equal(cleanLocation({ lat: "1", lon: 2 }), null);
  assert.equal(cleanLocation(null), null);
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(loadLocation(storage), null);
  saveLocation(storage, { lat: 21.422487, lon: 39.826206, altitude: 300 });
  assert.equal([...store.values()][0], '{"lat":21.42,"lon":39.83}');
  assert.deepEqual(loadLocation(storage), { lat: 21.42, lon: 39.83 });
  store.set([...store.keys()][0], "not json");
  assert.equal(loadLocation(storage), null);
});

test("the lanterns stand in neat rows on open ground near the centre", () => {
  const spots = prayerSpots([10, 10], 9, () => true, { perRow: 4, imam: false });
  assert.equal(spots.length, 9);
  // rows of 3, 3 and 3 (4, 4 and 1 would leave one alone at the back), one cell apart: the rows are whole lines, in step
  const rows = new Map();
  for (const [c, r] of spots) rows.set(r, [...(rows.get(r) ?? []), c]);
  const rs = [...rows.keys()].sort((a, b) => a - b);
  assert.deepEqual(rs, [rs[0], rs[0] + 1, rs[0] + 2]);
  assert.deepEqual(rs.map((r) => rows.get(r).length), [3, 3, 3]);
  for (const cs of rows.values()) assert.deepEqual([...cs].sort((a, b) => a - b), cs.map((_, i) => Math.min(...cs) + i));
  assert.equal(new Set(spots.map((s) => s.join())).size, 9);
});

// rows from the front (the bottom, largest row number) back: [row number, columns as stood, with dx]
function rowsFrontFirst(spots) {
  const rows = new Map();
  for (const s of spots) rows.set(s[1], [...(rows.get(s[1]) ?? []), s[0] + 0.5 + (s.dx ?? 0)]);
  return [...rows.entries()].sort((a, b) => b[0] - a[0]);
}
const mid = (xs) => (Math.min(...xs) + Math.max(...xs)) / 2;

test("the rows fill from the front: every row full but the back one (Bayan, 12 December 09:28)", () => {
  const count = (n) => rowsFrontFirst(prayerSpots([10, 10], n, () => true, { imam: false })).map(([, xs]) => xs.length);
  assert.deepEqual(count(11), [6, 5]);
  // never one alone at the back (Bayan, 12 December 23:03): 7 is 4 and 3, 13 is 5, 5 and 3, 19 is 5, 5, 5 and 4
  assert.deepEqual(count(7), [4, 3]);
  assert.deepEqual(count(13), [5, 5, 3]);
  assert.deepEqual(count(19), [5, 5, 5, 4]);
  assert.deepEqual(count(25), [5, 5, 5, 5, 5]);
  assert.deepEqual(count(14), [6, 6, 2]);
  assert.deepEqual(count(12), [6, 6]);
  assert.deepEqual(count(4), [4]);
  assert.deepEqual(count(2), [2]);
  assert.deepEqual(count(1), [1]);
});

test("the front row is the lowest on the screen, and the spots come front row first", () => {
  const spots = prayerSpots([10, 10], 11, () => true, { imam: false });
  const rows = Math.max(...spots.map((s) => s[1]));
  assert.ok(spots.slice(0, 6).every((s) => s[1] === rows));
  assert.ok(spots.slice(6).every((s) => s[1] === rows - 1));
});

test("a part row at the back stands centred behind the front row", () => {
  for (const n of [7, 8, 9, 10, 11, 13, 17]) {
    const rows = rowsFrontFirst(prayerSpots([10, 10], n, () => true, { imam: false }));
    const front = rows[0][1], back = rows.at(-1)[1];
    assert.equal(mid(back), mid(front), `n = ${n}`);
    // side by side, a cell apart
    const sorted = [...back].sort((a, b) => a - b);
    assert.ok(sorted.every((x, i) => i === 0 || x - sorted[i - 1] === 1), `n = ${n}`);
  }
});

// Bayan, 12 December 13:18: every Nureen in the rows, the front row full, the shortest row at the back, every row centred
function checkRows(spots, n, label) {
  assert.equal(spots.length, n, `${label}: a place for every lantern`);
  assert.equal(new Set(spots.map((s) => `${s[0] + (s.dx ?? 0)},${s[1]}`)).size, n, `${label}: no two on one spot`);
  const rows = rowsFrontFirst(spots).map(([, xs]) => xs);
  const len = rows[0].length;
  assert.ok(rows.slice(0, -1).every((xs) => xs.length === len), `${label}: every row full but the back one`);
  assert.ok(rows.at(-1).length <= len, `${label}: the shortest row at the back`);
  for (const xs of rows) assert.equal(mid(xs), mid(rows[0]), `${label}: every row centred on the front`);
}

test("every lantern has a place, for 1 to 30 lanterns: full rows in front, the shortest centred at the back", () => {
  for (let n = 1; n <= 30; n++) checkRows(prayerSpots([10, 10], n, () => true, { imam: false }), n, `n = ${n}`);
});

test("on a strip of ground four cells wide the rows fit the strip, still full in front and centred", () => {
  const strip = (c) => c >= 8 && c <= 11;
  for (const n of [5, 9, 11, 14]) {
    const spots = prayerSpots([10, 10], n, strip, { imam: false });
    checkRows(spots, n, `strip, n = ${n}`);
    assert.ok(spots.every(([c]) => strip(c)), `strip, n = ${n}: every spot on the strip`);
    // four long where that leaves more than one at the back; 5 and 9 stand in rows of 3 (3 and 2; 3, 3 and 3)
    assert.equal(rowsFrontFirst(spots)[0][1].length, n === 5 || n === 9 ? 3 : 4, `strip, n = ${n}`);
  }
});

test("never one alone at the back (Bayan, 12 December 23:03), with and without the imam, for 2 to 30", () => {
  for (const imam of [false, true]) {
    for (let n = 2; n <= 30; n++) {
      const spots = prayerSpots([10, 10], n, () => true, { imam });
      const rest = imam ? spots.slice(1) : spots;
      if (rest.length < 2) continue;
      const rows = rowsFrontFirst(rest).map(([, xs]) => xs.length);
      assert.ok(rows.length === 1 || rows.at(-1) > 1, `imam ${imam}, n = ${n}: rows ${rows}`);
      checkRows(rest, rest.length, `imam ${imam}, n = ${n}`);
    }
  }
  // on a strip four wide too, and with rows of at most 4, wherever a row of 2 to 4 avoids it
  // (13 cannot: 4, 4, 4 and 1; 3, 3, 3, 3 and 1; or six 2s and 1)
  const strip = (c) => c >= 8 && c <= 11;
  const avoidable = (m) => [2, 3, 4].some((len) => len >= m || m - (Math.ceil(m / len) - 1) * len > 1);
  for (let n = 2; n <= 30; n++) {
    if (!avoidable(n)) continue;
    for (const [free, opts] of [[strip, {}], [() => true, { perRow: 4 }]]) {
      const rows = rowsFrontFirst(prayerSpots([10, 10], n, free, { imam: false, ...opts })).map(([, xs]) => xs.length);
      assert.ok(rows.length === 1 || rows.at(-1) > 1, `n = ${n}: rows ${rows}`);
    }
  }
});

test("on crowded ground the nearest free cells leave nobody alone in the top row when another free cell avoids it", () => {
  const checker = (c, r) => (c + r) % 2 === 0;
  for (let n = 2; n <= 20; n++) {
    const crowd = prayerSpots([10, 10], n, checker, { imam: false });
    assert.equal(crowd.neat, false);
    assert.equal(crowd.length, n);
    assert.ok(crowd.every(([c, r]) => checker(c, r)));
    const top = Math.min(...crowd.map(([, r]) => r));
    const rows = new Set(crowd.map(([, r]) => r)).size;
    assert.ok(rows === 1 || crowd.filter(([, r]) => r === top).length > 1, `n = ${n}`);
  }
});

test("rows keep to free cells and go round what is in the way", () => {
  // a wall of blocked cells down column 10: the rows go to one side
  const free = (c) => c !== 10;
  const spots = prayerSpots([10, 10], 6, free, { imam: false });
  assert.equal(spots.length, 6);
  assert.ok(spots.every(([c]) => c !== 10));
  assert.ok(new Set(spots.map(([c]) => c < 10)).size === 1, "all on one side");
  // crowded ground (every other cell blocked): still gives each lantern a free cell
  const checker = (c, r) => (c + r) % 2 === 0;
  const crowd = prayerSpots([10, 10], 5, checker);
  assert.equal(crowd.length, 5);
  assert.ok(crowd.every(([c, r]) => checker(c, r)));
  assert.equal(prayerSpots([0, 0], 0, () => true).length, 0);
  assert.equal(prayerSpots([0, 0], 3, () => false).length, 0);
});

test("one turn of the prayer stands, bows, prostrates twice with a sit between, and ends sitting", () => {
  assert.deepEqual(PRAYER_STEPS.map((s) => s.name), ["stand", "ruku", "stand", "sujud", "sit", "sujud", "sit"]);
  assert.ok(PRAYER_STEPS.every((s) => s.squash > 0.5 && s.squash <= 1 && s.angle >= 0 && s.angle < 90));
  assert.ok(TURN_MS > 20000 && TURN_MS < 40000, `${TURN_MS}`);
});

test("opening the game: the last prayer counts if its time passed at most 30 minutes ago, never twice", () => {
  const t = prayerTimes(LONDON, DAY);
  const at = t.asr.getTime();
  assert.equal(RECENT_MS, 30 * 60000);
  assert.equal(lastPrayer(LONDON, new Date(at + 1000)).name, "asr");
  assert.equal(lastPrayer(LONDON, new Date(at - 1000)).name, "dhuhr");
  // opened 2 minutes after Asr: they pray now
  assert.equal(recentPrayer(LONDON, new Date(at + 2 * 60000)).name, "asr");
  // just inside and just past half an hour
  assert.equal(recentPrayer(LONDON, new Date(at + RECENT_MS - 1000)).name, "asr");
  assert.equal(recentPrayer(LONDON, new Date(at + RECENT_MS + 1000)), null);
  // a prayer already prayed (or put off) does not start again on a reload
  assert.equal(recentPrayer(LONDON, new Date(at + 60000), RECENT_MS, at), null);
  // after midnight the last prayer is yesterday's Isha
  const night = new Date(Date.UTC(2026, 11, 12, 0, 30));
  assert.equal(lastPrayer(LONDON, night).name, "isha");
});

test("a rough place from the time zone names the prayer when no place is known", () => {
  assert.deepEqual(placeFromZone(0), { lat: 30, lon: 0 });
  assert.deepEqual(placeFromZone(-60), { lat: 30, lon: 15 }); // Amsterdam in winter: UTC+1
  assert.deepEqual(placeFromZone(-180), { lat: 30, lon: 45 });
});

test("one Nureen leads as imam: alone, centred, one row in front of the full rows (Bayan, 12 December 21:54)", () => {
  for (const n of [2, 3, 7, 12, 19, 25]) {
    const spots = prayerSpots([10, 10], n, () => true);
    assert.equal(spots.length, n, `n = ${n}`);
    const [lead, ...rest] = spots;
    assert.ok(lead.imam, `n = ${n}: the first spot is the imam`);
    const front = Math.max(...rest.map(([, r]) => r));
    assert.equal(lead[1], front + 1, `n = ${n}: the imam stands one row in front of the front row`);
    assert.equal(rest.filter(([, r]) => r === lead[1]).length, 0, `n = ${n}: nobody stands beside the imam`);
    const frontRow = rest.filter(([, r]) => r === front).map(([c]) => c);
    const middle = (Math.min(...frontRow) + Math.max(...frontRow)) / 2;
    assert.equal(lead[0] + (lead.dx ?? 0), middle, `n = ${n}: the imam is centred on the rows`);
    checkRows(rest, n - 1, `n = ${n} behind the imam`);
  }
  assert.ok(!prayerSpots([10, 10], 1, () => true)[0].imam, "a single Nureen just prays");
});

// Bayan, 13 December 09:10, after Karim: no prayer is due between Shuruq and Dhuhr.
// Makkah, 13 December 2026; the times are adhan's own, so the test does not depend on the machine's time zone.
const DEC13 = new Date(2026, 11, 13, 12, 0, 0);
const label = (loc, now) => PRAYER.nowNamed(PRAYER_NAMES[lastPrayer(loc, now)?.name] ?? "");

test("between Fajr and Shuruq the countdown counts down to Shuruq, and the button still names Fajr", () => {
  const own = adhanOwn(MAKKAH, DEC13);
  const mid = new Date((own.fajr.getTime() + own.sunrise.getTime()) / 2);
  const m = nextMark(MAKKAH, mid);
  assert.equal(m.name, SHURUQ);
  assert.equal(m.at.getTime(), own.sunrise.getTime());
  assert.equal(label(MAKKAH, mid), "Pray Fajr now");
  assert.equal(freeTime(MAKKAH, mid), false);
  // Shuruq is not a prayer: the next prayer is still Dhuhr, and nothing is due at Shuruq itself
  assert.equal(nextPrayer(MAKKAH, mid).name, "dhuhr");
  const sr = own.sunrise.getTime();
  assert.equal(prayerDue(MAKKAH, new Date(sr - 1000), new Date(sr + 1000)), null);
  // just before Fajr the countdown is to Fajr; just after Shuruq it is to Dhuhr
  assert.equal(nextMark(MAKKAH, new Date(own.fajr.getTime() - 1000)).name, "fajr");
  assert.equal(nextMark(MAKKAH, new Date(sr + 1000)).name, "dhuhr");
});

test("between Shuruq and Dhuhr no prayer is named: the button says just Pray now; from Dhuhr it names Dhuhr", () => {
  const own = adhanOwn(MAKKAH, DEC13);
  for (const at of [own.sunrise.getTime(), own.sunrise.getTime() + 60000, (own.sunrise.getTime() + own.dhuhr.getTime()) / 2, own.dhuhr.getTime() - 1000]) {
    const now = new Date(at);
    assert.equal(lastPrayer(MAKKAH, now), null);
    assert.equal(label(MAKKAH, now), "Pray now");
    assert.equal(freeTime(MAKKAH, now), true);
    assert.equal(nextMark(MAKKAH, now).name, "dhuhr");
  }
  const after = new Date(own.dhuhr.getTime() + 1000);
  assert.equal(lastPrayer(MAKKAH, after).name, "dhuhr");
  assert.equal(label(MAKKAH, after), "Pray Dhuhr now");
  assert.equal(freeTime(MAKKAH, after), false);
  // before Fajr, after midnight, it is still Isha as before
  const night = new Date(own.fajr.getTime() - 2 * 3600000);
  assert.equal(label(MAKKAH, night), "Pray Isha now");
  assert.equal(freeTime(MAKKAH, night), false);
});

test("a Fajr never starts by itself once Shuruq has come", () => {
  // Amsterdam far enough north that a long grace would reach past Shuruq
  const AMS = { lat: 52.37, lon: 4.9 };
  for (const loc of [MAKKAH, AMS]) {
    const own = adhanOwn(loc, DEC13);
    const fajr = own.fajr.getTime(), sr = own.sunrise.getTime();
    // within the usual grace it still starts
    assert.equal(prayerDue(loc, new Date(fajr - 1000), new Date(fajr + 1000)).name, "fajr");
    // with a grace long enough to pass Shuruq, it stops at Shuruq
    const long = sr - fajr + 10 * 60000;
    assert.equal(prayerDue(loc, new Date(fajr - 1000), new Date(sr - 1000), long).name, "fajr");
    assert.equal(prayerDue(loc, new Date(fajr - 1000), new Date(sr), long), null);
    assert.equal(prayerDue(loc, new Date(fajr - 1000), new Date(sr + 60000), long), null);
    // on opening the game: Fajr counts only before Shuruq, however long the window
    assert.equal(recentPrayer(loc, new Date(sr - 60000), long).name, "fajr");
    assert.equal(recentPrayer(loc, new Date(sr + 60000), long), null);
    // a Fajr waiting for the town to be quiet is over at Shuruq; other prayers have no end here
    assert.equal(prayerOver(loc, { name: "fajr", at: own.fajr }, new Date(sr - 1)), false);
    assert.equal(prayerOver(loc, { name: "fajr", at: own.fajr }, new Date(sr)), true);
    assert.equal(prayerOver(loc, { name: "dhuhr", at: own.dhuhr }, new Date(own.dhuhr.getTime() + 3 * 3600000)), false);
    // a Fajr started by hand in the evening (the demo link) is not over: its Shuruq is tomorrow's
    const eve = new Date(own.isha.getTime() + 3600000);
    assert.equal(prayerOver(loc, { name: "fajr", at: eve }, new Date(eve.getTime() + 5000)), false);
  }
});
