// What the read-aloud voice may say (Bayan, game doc 10 December: a read
// aloud option for children who cannot read; tapping a text reads it out).
// The browser's voice reads only the game's own English words, never the
// Quran: any Arabic letters are taken out first.

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]+/g;

/** The text to speak, with Arabic script and extra spaces taken out; "" when nothing is left to say. */
export function speakable(text) {
  return String(text ?? "")
    .replace(ARABIC, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The English voice to use from a list of speechSynthesis voices: British first, then any English, else none (the browser's default). */
export function pickVoice(voices) {
  const en = (voices ?? []).filter((v) => /^en\b/i.test(v.lang ?? ""));
  return en.find((v) => /^en[-_]GB/i.test(v.lang)) ?? en[0] ?? null;
}
