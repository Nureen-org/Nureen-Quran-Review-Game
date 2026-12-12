// Finding a place by name for prayer times, when the device cannot say where
// it is (Bayan, 11 December: "Could not find your place."). The list is
// public/cities.json, made from GeoNames (CC BY 4.0, CREDITS.md): every place
// of 50,000 people or more, biggest first, as
// [name, lat, lon, country code, population, other names "a|b", Arabic name].
// Nothing is sent anywhere: the list is searched in the page.

/** Lower case with the accents taken off, so "Utrécht" finds "Utrecht". */
export function fold(s) {
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ًͯ-ٰٟ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** The list made ready to search: each place with its names folded. */
export function prepare(data) {
  const countries = data.countries ?? {};
  const places = data.cities.map(([name, lat, lon, cc, pop, alts = "", ar = ""]) => ({
    name,
    lat,
    lon,
    country: countries[cc] ?? cc,
    pop,
    keys: [name, ...(alts ? alts.split("|") : []), ...(ar ? [ar] : [])].map(fold),
  }));
  const byCountry = new Map();
  for (const p of places) {
    const k = fold(p.country);
    if (!byCountry.has(k)) byCountry.set(k, []);
    byCountry.get(k).push(p);
  }
  return { places, byCountry };
}

/**
 * Up to `max` places for what she typed: names (or other names) starting with
 * it, biggest first; and when it starts a country's name, that country's
 * biggest places too. Each comes as { name, country, lat, lon, label }.
 */
export function search(list, typed, max = 8) {
  const q = fold(typed);
  if (!q) return [];
  const out = [];
  const seen = new Set();
  const add = (p) => {
    if (out.length >= max || seen.has(p)) return;
    seen.add(p);
    out.push(p);
  };
  for (const p of list.places) {
    if (out.length >= max) break;
    if (p.keys.some((k) => k.startsWith(q) || k.split(/[ \-]/).some((w) => w.startsWith(q) && q.length >= 3))) add(p);
  }
  if (out.length < max) {
    for (const [k, ps] of list.byCountry) {
      // "The Netherlands" is found by "netherlands" too: any word of the name, from three letters
      if (!k.startsWith(q) && !(q.length >= 3 && k.split(" ").some((w) => w.startsWith(q)))) continue;
      for (const p of ps) add(p);
    }
  }
  // names first, biggest first; a country's places after the names that matched
  return out.map((p) => ({ name: p.name, country: p.country, lat: p.lat, lon: p.lon, label: `${p.name}, ${p.country}` }));
}
