// A long surah in one go (Bayan, 10 December: "can't you do this
// automatically since there is no hear me function?"). The checker takes at
// most three minutes a recording, so an-Naba and the other long juz 30 surahs
// used to stop by themselves. Now the microphone keeps running and the
// recording is sent in pieces: once a piece is SOFT_S long, it is cut the next
// time the follow-along hears her reach the end of an ayah; at HARD_S it is cut
// wherever she is. The piece counts the ayahs she finished in it; the next
// piece is checked from the ayah after, and starts a little before she began
// that ayah (MARGIN_S before the last follow-along that had not heard it), so
// no word is cut in half and each word is counted once. Pure, with no browser
// in it: the page hands in the recorder and the checker.

export const HANDOVER = {
  SOFT_S: 140,
  HARD_S: 170, // a piece and its overlap stay under the checker's 180 seconds
  MARGIN_S: 1.5,
  KEEP_S: 12, // audio kept behind for the follow-along's window
};

/**
 * The last ayah she has said all of, when the follow-along has heard up to
 * word `reached`: the ayah of that word if it is the ayah's last word, else
 * the ayah before. `words` is [{ ayah, i }] for the whole surah in order.
 */
export function lastWholeAyah(words, reached) {
  if (reached < 0 || !words.length) return 0;
  const w = words[Math.min(reached, words.length - 1)];
  const next = words[w.i + 1];
  return !next || next.ayah !== w.ayah ? w.ayah : w.ayah - 1;
}

/** Index of the first word of an ayah (its place in the entry). */
export function firstWordOf(words, ayah) {
  return words.find((w) => w.ayah >= ayah)?.i ?? words.length;
}

/**
 * Whether to cut the piece now. `piece` is { start, from }: where it starts in
 * the recording, in seconds, and the ayah it is checked from. `ticks` are the
 * follow-along's answers, { at, reached }: the second the window ended and the
 * furthest word heard by then. Gives null (record on), { stop: true } (no ayah
 * to hand over: stop the old way) or { upTo, cutAt, nextStart, nextFrom }.
 */
export function planHandover(words, piece, ticks, now, h = HANDOVER) {
  const len = now - piece.start;
  if (len < h.SOFT_S) return null;
  const force = len >= h.HARD_S;
  const mine = ticks.filter((t) => t.at > piece.start);
  const last = mine.at(-1);
  const total = words.at(-1)?.ayah ?? 0;
  const upTo = last ? lastWholeAyah(words, last.reached) : piece.from - 1;
  // nothing finished in this piece, or the surah is all said: Stop checks it as before
  if (upTo < piece.from || upTo >= total) return force ? { stop: true } : null;
  // before HARD_S, wait for the pause at the end of an ayah
  if (!force && words[last.reached]?.ayah !== upTo) return null;
  // The next piece starts at the first answer that heard her as far as she was
  // before the next ayah. A follow-along stuck there for a long while (she
  // went on but it did not hear) then gives a long overlap, so nothing she
  // said is lost; such a piece reaches HARD_S and stops the old way.
  const first = firstWordOf(words, upTo + 1);
  const before = mine.filter((t) => t.reached < first).at(-1);
  const since = before ? mine.find((t) => t.reached === before.reached) : null;
  const nextStart = Math.max(piece.start, (since ? since.at : piece.start) - h.MARGIN_S);
  return { upTo, cutAt: now, nextStart, nextFrom: upTo + 1 };
}

/**
 * One recording sent in pieces. `recorder` gives { seconds, cut(fromS, toS),
 * forget(beforeS) }; `check(audio, from)` sends a piece; `apply(result, from,
 * upTo)` counts it, called in order, one piece after another, even when the
 * checker answers out of order. `onFail(error)` is called once if a piece
 * cannot be checked; nothing after it is counted.
 */
export class Relay {
  constructor({ recorder, words, from, check, apply, onFail = () => {}, h = HANDOVER }) {
    Object.assign(this, { recorder, words, check, apply, onFail, h });
    this.piece = { start: 0, from };
    this.ticks = [];
    this.chain = Promise.resolve();
    this.failed = null;
    this.handed = 0;
    this.wrong = 0; // words not right in the pieces counted so far
    this.weak = []; // ayahs that threw no light in them
  }

  /** The follow-along heard up to word `reached` in the window ending at `at` seconds. */
  heard(at, reached) {
    const was = this.ticks.at(-1)?.reached ?? -1;
    this.ticks.push({ at, reached: Math.max(was, reached) });
  }

  /** Hands a piece over when it is time. Returns "cut", "stop" or null. */
  step() {
    if (this.failed) return null;
    const plan = planHandover(this.words, this.piece, this.ticks, this.recorder.seconds, this.h);
    if (!plan) return null;
    if (plan.stop) return "stop";
    const audio = this.recorder.cut(this.piece.start, plan.cutAt);
    const from = this.piece.from;
    this.piece = { start: plan.nextStart, from: plan.nextFrom };
    this.ticks = this.ticks.filter((t) => t.at > plan.nextStart);
    this.recorder.forget(Math.min(plan.nextStart, this.recorder.seconds - this.h.KEEP_S));
    this.handed += 1;
    const sent = this.check(audio, from);
    sent.catch(() => {}); // handled in the chain, in turn
    this.chain = this.chain
      .then(() => sent)
      .then((result) => {
        if (!this.failed) this.apply(result, from, plan.upTo);
      })
      .catch((e) => this.fail(e));
    return "cut";
  }

  /** Stops counting; the page says why. Only the first failure counts. */
  fail(e) {
    if (this.failed) return;
    this.failed = e ?? new Error("failed");
    this.onFail(this.failed);
  }

  /** Waits for every piece handed over; the piece still open, or null after a failure. */
  async finish() {
    await this.chain;
    return this.failed ? null : this.piece;
  }
}
