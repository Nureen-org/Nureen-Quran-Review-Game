import { test } from "node:test";
import assert from "node:assert/strict";
import { HANDOVER, Relay, firstWordOf, lastWholeAyah, planHandover } from "../src/logic/handover.js";
import { dropBefore, sliceChunks } from "../src/logic/wav.js";

/** Words in reading order for ayahs of these lengths: [{ ayah, i }]. */
function surah(lengths) {
  const words = [];
  lengths.forEach((n, k) => {
    for (let j = 0; j < n; j++) words.push({ ayah: k + 1, i: words.length });
  });
  return words;
}

/** A recorder with a clock the test moves; it notes every piece cut and what was let go. */
class FakeRecorder {
  constructor() {
    this.seconds = 0;
    this.cuts = [];
    this.forgot = 0;
  }
  cut(fromS, toS) {
    this.cuts.push([fromS, toS]);
    return { fromS, toS };
  }
  forget(beforeS) {
    this.forgot = Math.max(this.forgot, beforeS);
  }
}

const H = { SOFT_S: 10, HARD_S: 14, MARGIN_S: 1, KEEP_S: 3 };

test("the last ayah said in full, from the furthest word heard", () => {
  const w = surah([3, 2, 4]); // words 0-2 ayah 1, 3-4 ayah 2, 5-8 ayah 3
  assert.equal(lastWholeAyah(w, -1), 0);
  assert.equal(lastWholeAyah(w, 0), 0);
  assert.equal(lastWholeAyah(w, 2), 1);
  assert.equal(lastWholeAyah(w, 3), 1);
  assert.equal(lastWholeAyah(w, 4), 2);
  assert.equal(lastWholeAyah(w, 8), 3);
  assert.equal(firstWordOf(w, 3), 5);
  assert.equal(firstWordOf(w, 4), 9);
});

test("the numbers keep a piece and its overlap under the checker's 180 seconds", () => {
  assert.ok(HANDOVER.SOFT_S < HANDOVER.HARD_S);
  assert.ok(HANDOVER.HARD_S + 5 <= 180);
  assert.ok(HANDOVER.MARGIN_S > 0 && HANDOVER.MARGIN_S < 3);
});

test("no cut before SOFT_S; after it, a cut at the pause after an ayah", () => {
  const w = surah([3, 2, 4, 3]);
  const piece = { start: 0, from: 1 };
  const ticks = [{ at: 4, reached: 1 }, { at: 7, reached: 3 }, { at: 9.5, reached: 4 }];
  assert.equal(planHandover(w, piece, ticks, 9.9, H), null);
  // at 10.5 s the last answer says she has said the last word of ayah 2
  const plan = planHandover(w, piece, ticks, 10.5, H);
  assert.deepEqual(plan, { upTo: 2, cutAt: 10.5, nextStart: 8.5, nextFrom: 3 });
});

test("in the middle of an ayah it waits, and at HARD_S cuts before the ayah she is in", () => {
  const w = surah([3, 2, 4, 3]);
  const piece = { start: 0, from: 1 };
  // ayah 2 ends at word 4; by 9 s she is two words into ayah 3
  const ticks = [{ at: 3, reached: 2 }, { at: 6, reached: 4 }, { at: 9, reached: 6 }];
  assert.equal(planHandover(w, piece, ticks, 12, H), null);
  const plan = planHandover(w, piece, ticks, 14, H);
  // the next piece starts MARGIN_S before the last answer that had not heard ayah 3
  assert.deepEqual(plan, { upTo: 2, cutAt: 14, nextStart: 5, nextFrom: 3 });
});

test("at HARD_S with no ayah finished, or the surah all said, it stops the old way", () => {
  const w = surah([20, 2]);
  assert.deepEqual(planHandover(w, { start: 0, from: 1 }, [{ at: 9, reached: 10 }], 14, H), { stop: true });
  assert.deepEqual(planHandover(w, { start: 0, from: 1 }, [], 14, H), { stop: true });
  // the last ayah said: no hand-over, Stop checks it as before
  assert.equal(planHandover(w, { start: 0, from: 1 }, [{ at: 11, reached: 21 }], 12, H), null);
  assert.deepEqual(planHandover(w, { start: 0, from: 1 }, [{ at: 11, reached: 21 }], 14, H), { stop: true });
  // the answers before the piece began do not count for it
  assert.deepEqual(planHandover(w, { start: 20, from: 2 }, [{ at: 19, reached: 19 }], 34, H), { stop: true });
});

test("a hand-over cuts the piece, starts the next one, lets old audio go and counts the piece", async () => {
  const words = surah([3, 2, 4, 3]);
  const rec = new FakeRecorder();
  const applied = [];
  const sent = [];
  const relay = new Relay({
    recorder: rec, words, from: 1, h: H,
    check: async (audio, from) => (sent.push([audio, from]), { from }),
    apply: (result, from, upTo) => applied.push([result.from, from, upTo]),
  });
  rec.seconds = 4;
  relay.heard(4, 1);
  assert.equal(relay.step(), null);
  rec.seconds = 9.5;
  relay.heard(9.5, 4);
  assert.equal(relay.step(), null); // under SOFT_S
  rec.seconds = 10.2;
  assert.equal(relay.step(), "cut");
  assert.deepEqual(rec.cuts, [[0, 10.2]]);
  assert.deepEqual(relay.piece, { start: 8.5, from: 3 });
  assert.ok(Math.abs(rec.forgot - 7.2) < 1e-9); // the follow-along's window is kept
  assert.equal(relay.handed, 1);
  // she goes on with no press: the next piece is open, and Stop sends it from ayah 3
  const piece = await relay.finish();
  assert.deepEqual(piece, { start: 8.5, from: 3 });
  assert.deepEqual(applied, [[1, 1, 2]]);
  assert.deepEqual(sent.map((x) => x[1]), [1]);
});

test("pieces are counted in order even when the checker answers out of order", async () => {
  const words = surah([2, 2, 2, 2, 2, 2]);
  const rec = new FakeRecorder();
  const order = [];
  const waits = [];
  const relay = new Relay({
    recorder: rec, words, from: 1, h: H,
    check: (audio, from) => new Promise((res) => waits.push(() => res({ from }))),
    apply: (r, from, upTo) => order.push([from, upTo]),
  });
  rec.seconds = 10;
  relay.heard(10, 1); // ayah 1 said
  assert.equal(relay.step(), "cut");
  rec.seconds = 19;
  relay.heard(19, 3); // ayah 2 said
  rec.seconds = 20;
  assert.equal(relay.step(), "cut");
  assert.deepEqual(rec.cuts.map((c) => c[0] < c[1]), [true, true]);
  waits[1](); // the second piece's answer comes first
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(order, []);
  waits[0]();
  const piece = await relay.finish();
  assert.deepEqual(order, [[1, 1], [2, 2]]);
  assert.equal(piece.from, 3);
});

test("a piece the checker cannot take stops the counting once; nothing after it counts", async () => {
  const words = surah([2, 2, 2, 2, 2, 2]);
  const rec = new FakeRecorder();
  const order = [];
  let fails = 0;
  let n = 0;
  const relay = new Relay({
    recorder: rec, words, from: 1, h: H,
    check: async (audio, from) => {
      n += 1;
      if (n === 1) throw new Error("checker said 503");
      return { from };
    },
    apply: (r, from, upTo) => order.push([from, upTo]),
    onFail: () => (fails += 1),
  });
  rec.seconds = 10;
  relay.heard(10, 1);
  relay.step();
  rec.seconds = 19;
  relay.heard(19, 3);
  rec.seconds = 20;
  relay.step();
  assert.equal(await relay.finish(), null);
  assert.equal(fails, 1);
  assert.deepEqual(order, []);
  // no more hand-overs once it has failed
  rec.seconds = 40;
  relay.heard(40, 9);
  assert.equal(relay.step(), null);
});

test("a long surah in one go: each piece under the limit, every ayah counted once, no word left out of the audio", async () => {
  // an-Naba's shape: 40 ayahs of 3 to 7 words; a child says a word in 0.7 s
  // and pauses 1.2 s after each ayah; the follow-along answers every 2.5 s
  // with what it heard up to 1.5 s before
  const lengths = Array.from({ length: 40 }, (_, k) => 3 + ((k * 7) % 5));
  const words = surah(lengths);
  const said = []; // the second each word starts and ends
  let t = 1;
  for (const w of words) {
    said.push([t, t + 0.7]);
    t += 0.7;
    if (!words[w.i + 1] || words[w.i + 1].ayah !== w.ayah) t += 1.2;
  }
  const end = t + 1;
  const rec = new FakeRecorder();
  const counted = [];
  const pieces = [];
  const relay = new Relay({
    recorder: rec, words, from: 1,
    check: async (audio, from) => ({ audio, from }),
    apply: (r, from, upTo) => {
      pieces.push({ ...r.audio, from, upTo });
      for (let a = from; a <= upTo; a++) counted.push(a);
    },
  });
  for (let s = 2.5; s < end; s += 2.5) {
    rec.seconds = s;
    const heardBy = s - 1.5;
    const reached = said.filter(([, e]) => e <= heardBy).length - 1;
    relay.heard(s, reached);
    assert.notEqual(relay.step(), "stop");
  }
  const last = await relay.finish();
  rec.seconds = end;
  pieces.push({ fromS: last.start, toS: end, from: last.from, upTo: 40 });
  for (let a = last.from; a <= 40; a++) counted.push(a);
  assert.ok(relay.handed >= 1, `handed ${relay.handed}`);
  assert.deepEqual(counted, Array.from({ length: 40 }, (_, k) => k + 1));
  for (const p of pieces) {
    assert.ok(p.toS - p.fromS <= 180, `piece ${p.fromS}-${p.toS}`);
    // every word of the piece's ayahs is wholly inside its audio
    const ws = words.filter((w) => w.ayah >= p.from && w.ayah <= p.upTo);
    assert.ok(said[ws[0].i][0] >= p.fromS, `ayah ${p.from} starts at ${said[ws[0].i][0]}, the piece at ${p.fromS}`);
    assert.ok(said[ws.at(-1).i][1] <= p.toS, `ayah ${p.upTo} ends at ${said[ws.at(-1).i][1]}, the piece at ${p.toS}`);
  }
});

test("a follow-along stuck on an ayah's end loses nothing: the next piece reaches back to when it got stuck", async () => {
  // ayahs of 4 words; the follow-along hears up to the end of ayah 5 (word 19)
  // by 30 s, then answers nothing new while she recites on to ayah 30
  const words = surah(Array.from({ length: 30 }, () => 4));
  const rec = new FakeRecorder();
  const pieces = [];
  const relay = new Relay({
    recorder: rec, words, from: 1,
    check: async (audio, from) => ({ audio, from }),
    apply: (r, from, upTo) => pieces.push({ ...r.audio, from, upTo }),
  });
  let stop = false;
  for (let s = 2.5; s <= 400 && !stop; s += 2.5) {
    rec.seconds = s;
    relay.heard(s, Math.min(19, Math.floor(s / 1.5)));
    const r = relay.step();
    if (r === "stop") stop = true;
  }
  await relay.finish();
  assert.ok(stop, "the stuck piece stops the old way at HARD_S");
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].upTo, 5);
  // the open piece reaches back to when the follow-along got stuck, so the audio from then on is checked from ayah 6
  assert.ok(relay.piece.start <= 30, `next piece starts at ${relay.piece.start}`);
  assert.equal(relay.piece.from, 6);
  // and Stop sends it under the checker's limit
  assert.ok(rec.seconds - relay.piece.start <= HANDOVER.HARD_S + 5, `${rec.seconds - relay.piece.start} s`);
});

test("slicing the recording by time, across chunks and after old chunks are let go", () => {
  const chunks = [Float32Array.from([0, 1, 2]), Float32Array.from([3, 4]), Float32Array.from([5, 6, 7, 8])];
  assert.deepEqual([...sliceChunks(chunks, 0, 2, 6)], [2, 3, 4, 5]);
  assert.deepEqual([...sliceChunks(chunks, 0, 0)], [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual([...sliceChunks(chunks, 0, 7, 99)], [7, 8]);
  const kept = [...chunks];
  const offset = dropBefore(kept, 0, 4);
  assert.equal(offset, 3); // only whole chunks that end before sample 4 go
  assert.equal(kept.length, 2);
  assert.deepEqual([...sliceChunks(kept, offset, 2, 6)], [3, 4, 5]); // what was let go is left out
  assert.deepEqual([...sliceChunks(kept, offset, 4, 7)], [4, 5, 6]);
});
