// Quran Foundation's word transliteration uses scholarly letters (ā, ḥ, ʿ).
// For children each one is swapped for plain letters by this table, one letter
// at a time, with no other rules.
const TABLE = { "ā": "aa", "ī": "ee", "ū": "oo", "ḥ": "h", "ṣ": "s", "ḍ": "d", "ṭ": "t", "ẓ": "z", "ʿ": "'", "ʾ": "'" };

export function simple(text) {
  return [...(text || "")].map((ch) => TABLE[ch] ?? ch).join("");
}
