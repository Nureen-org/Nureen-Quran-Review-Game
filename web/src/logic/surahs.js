// The surahs the child can recite, and which of them her battle list shows
// (Bayan, 9 December late evening: a list she can change with Manage surahs,
// covering school-aged children: al-Fatihah, juz 30, Ayat al-Kursi and the
// last two ayahs of al-Baqarah).
//
// An entry is a whole surah (its id is the surah's number) or a part of a
// longer one, recited like a short surah of its own (its id is "2:255" or
// "2:285-286"; `first` and `last` are its ayahs in the mushaf). The power,
// recharge and "new" rules key on the id, so each part is new on its first
// recital. world.surahs holds the ids she has ticked.

export const ENTRIES = [
  { id: 1, surah: 1 },
  { id: "2:255", surah: 2, first: 255, last: 255, name: "Ayat al-Kursi" },
  { id: "2:285-286", surah: 2, first: 285, last: 286, name: "End of al-Baqarah" },
  ...Array.from({ length: 37 }, (_, k) => ({ id: 78 + k, surah: 78 + k })),
];

// the groups in the Manage surahs list
export const GROUPS = [
  { key: "fatihah", ids: [1] },
  { key: "baqarah", ids: ["2:255", "2:285-286"] },
  { key: "juz30", ids: ENTRIES.filter((e) => e.surah >= 78).map((e) => e.id) },
];

// Ticked in a new world and in a save from before the list could be changed:
// the eleven surahs the game had until then.
export const DEFAULT_CHOSEN = [1, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114];

const BY_KEY = new Map(ENTRIES.map((e) => [String(e.id), e]));

/** The entry for an id (a number or its string), or undefined. */
export function entryOf(id) {
  return BY_KEY.get(String(id));
}

/** An id as stored: a whole surah's number as a number, a part as its string. */
export function idOf(key) {
  return entryOf(key)?.id;
}

/** A list of ticked ids is valid when it is an array of known ids, at least one, no repeats. */
export function validChosen(list) {
  return Array.isArray(list) && list.length > 0 && list.every((id) => entryOf(id) && typeof id === typeof entryOf(id).id) &&
    new Set(list.map(String)).size === list.length;
}

/** The ids she has ticked, in the order of the list (DEFAULT_CHOSEN when the save holds none). */
export function chosen(world) {
  const list = validChosen(world.surahs) ? world.surahs : DEFAULT_CHOSEN;
  const keys = new Set(list.map(String));
  return ENTRIES.filter((e) => keys.has(String(e.id))).map((e) => e.id);
}

/** The entries the battle list shows: only the ticked ones, in mushaf order. */
export function shownEntries(world) {
  return chosen(world).map(entryOf);
}

/**
 * Tick or untick one entry. The last ticked entry cannot be unticked.
 * Returns true when the list changed.
 */
export function setChosen(world, id, on) {
  const now = chosen(world);
  const has = now.some((x) => String(x) === String(id));
  if (!entryOf(id) || has === on) return false;
  if (!on && now.length <= 1) return false;
  const keys = new Set(now.map(String));
  if (on) keys.add(String(id));
  else keys.delete(String(id));
  world.surahs = ENTRIES.filter((e) => keys.has(String(e.id))).map((e) => e.id);
  return true;
}

/** Tick or untick a whole group; unticking leaves at least one entry ticked. Returns true when changed. */
export function setGroup(world, ids, on) {
  let changed = false;
  for (const id of ids) changed = setChosen(world, id, on) || changed;
  return changed;
}

/**
 * The ayahs of an entry from the text (data/quran_text.json): a whole surah's,
 * or only the part's, with their mushaf numbers.
 */
export function entryAyahs(quran, id) {
  const e = entryOf(id);
  const ayahs = quran.surahs[String(e.surah)]?.ayahs ?? [];
  return e.first ? ayahs.filter((a) => a.ayah >= e.first && a.ayah <= e.last) : ayahs;
}

/** What the list calls an entry: "112. Al-Ikhlas", "2:255 Ayat al-Kursi". */
export function entryLabel(quran, id) {
  const e = entryOf(id);
  return e.first ? `${e.id} ${e.name}` : `${e.id}. ${quran.surahs[String(e.surah)].name_simple}`;
}

/** The checker's fields for an entry: the surah, and for a part its first and last ayah. */
export function checkerFields(id) {
  const e = entryOf(id);
  return e.first ? { surah: e.surah, first: e.first, last: e.last } : { surah: e.surah };
}
