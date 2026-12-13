// Where each lantern lives (Karim and Bayan, 13 December 15:47: "a maximum
// number of Nureens in a house and this depends on the house size"). Every
// building has room for a few lanterns (room in catalogue.js); each lantern
// has one of them as her home and only ever goes in there, so no house holds
// more than its room. When the town has more lanterns than room, the last
// ones have no home: they stay out and walk about the town, and the game tells
// the child a house is needed.
//
// Homes are worked out from the town as it is, never saved, so an old save
// with many lanterns and few houses simply gives the extra ones no home.

import { ITEMS } from "./catalogue.js";

/** How many lanterns can live in a thing of this kind: 0 for anything that is not a house. */
export function roomOf(kind) {
  return ITEMS[kind]?.room ?? 0;
}

/** All the room the town's houses have. */
export function townRoom(items) {
  return items.reduce((n, it) => n + roomOf(it.kind), 0);
}

/** How many of `count` lanterns have no home in a town with these items. */
export function homelessCount(items, count) {
  return Math.max(0, count - townRoom(items));
}

/**
 * A home for each of `count` lanterns: a house id, or null for one with no
 * room left. `previous` is the list this gave before (or nothing): a lantern
 * keeps her home while it still stands and has room, so building or digging
 * one house never moves the others. Then the lanterns without a home, first
 * in the list first, fill the free places, in the order the houses were built.
 */
export function assignHomes(items, count, previous = []) {
  const houses = items.filter((it) => roomOf(it.kind) > 0).sort((a, b) => a.id - b.id);
  const free = new Map(houses.map((it) => [it.id, roomOf(it.kind)]));
  const homes = new Array(count).fill(null);
  for (let i = 0; i < count; i++) {
    const h = previous[i];
    if (h != null && free.get(h) > 0) {
      homes[i] = h;
      free.set(h, free.get(h) - 1);
    }
  }
  for (let i = 0; i < count; i++) {
    if (homes[i] != null) continue;
    const house = houses.find((it) => free.get(it.id) > 0);
    if (!house) break;
    homes[i] = house.id;
    free.set(house.id, free.get(house.id) - 1);
  }
  return homes;
}
