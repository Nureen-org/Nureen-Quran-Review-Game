import { test } from "node:test";
import assert from "node:assert/strict";
import { speakable, pickVoice } from "../src/logic/speech.js";

test("the read-aloud voice never says Arabic: Quran words and Arabic names are taken out", () => {
  assert.equal(speakable("Tap to pick a surah."), "Tap to pick a surah.");
  assert.equal(speakable("112. Al-Ikhlas الإخلاص"), "112. Al-Ikhlas");
  assert.equal(speakable("قُلْ هُوَ اللَّهُ أَحَدٌ"), "");
  assert.equal(speakable("  Well   done\n now "), "Well done now");
  assert.equal(speakable(null), "");
  // presentation forms and the ayah-end sign are Arabic too
  assert.equal(speakable("ﷺ ۝ end"), "end");
});

test("an English voice is chosen, British first", () => {
  const voices = [{ lang: "ar-SA", name: "a" }, { lang: "en-US", name: "u" }, { lang: "en-GB", name: "g" }];
  assert.equal(pickVoice(voices).name, "g");
  assert.equal(pickVoice(voices.slice(0, 2)).name, "u");
  assert.equal(pickVoice([{ lang: "ar-SA" }]), null);
  assert.equal(pickVoice(undefined), null);
});
