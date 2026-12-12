// Prayer times in the page: the question about the place (asked once), the
// countdown to the next prayer in the shop bar, and at prayer time the call to
// prayer, the Nureens' rows (scenes/prayer.js) and the panel that asks the
// child to pray along. Karim's idea, Bayan 11 December. The times are worked
// out on the device (logic/prayer.js); the place is rounded to 2 decimals,
// kept in this browser's storage only and never sent anywhere.
//
// ?prayer=now starts the prayer 5 seconds after the page loads, with a short
// call to prayer, and counts down to Makkah's times when no place is known
// (for the demo video). window.__noPrayer switches all of this off, for the
// browser tests of other parts.

import { PRAYER } from "./copy.js";
import { GRACE_MS, MAKKAH, PRAYER_ARABIC, PRAYER_NAMES, countdown, lastPrayer, loadLocation, nextPrayer, placeFromZone, prayerDue, recentPrayer, saveLocation } from "./logic/prayer.js";

const ASKED_KEY = "lantern-game-location-asked";
// the time (ms) of the last prayer the Nureens prayed or put off, so a reload does not start it again
const DONE_KEY = "lantern-game-prayer-done";
const DEMO_ADHAN_MS = 20000;
const DEMO_DELAY_MS = 5000;
const PENDING_MS = 15 * 60 * 1000; // a prayer that had to wait for a battle still begins within this long

export function initPrayer({ bus, state, sound, city, toast, judge = false }) {
  const $ = (id) => document.getElementById(id);
  const demo = new URLSearchParams(window.location.search).get("prayer") === "now";
  if (window.__noPrayer && !demo) return null;
  const store = window.localStorage;
  const canLocate = typeof navigator !== "undefined" && Boolean(navigator.geolocation);
  let loc = loadLocation(store);
  if (!loc && demo) loc = MAKKAH; // the demo counts down to Makkah's times; nothing is saved
  let last = new Date();
  let pending = null; // { name, at }: a prayer whose time has come and that is waiting for the town to be quiet
  let shown = "";

  // ---- the slot in the bar ----
  const slot = $("prayer-slot");
  // with the stars and the sound button in the shop's top row on a wide screen; in the column of buttons
  // at the right on a middle one, where that row is full; beside Start battle on an upright phone
  const PHONE = window.matchMedia("(max-width: 700px)");
  const MIDDLE = window.matchMedia("(min-width: 701px) and (max-width: 1100px)");
  function placeSlot() {
    const home = $("hud-town");
    if (PHONE.matches) $("btn-battle").before(slot);
    else if (MIDDLE.matches) document.querySelector(".bar-buttons").prepend(slot);
    else if (slot.parentElement !== home) home.prepend(slot);
  }
  PHONE.addEventListener?.("change", placeSlot);
  MIDDLE.addEventListener?.("change", placeSlot);
  placeSlot();

  // Pray now on the judge link (Bayan, 11 December): it starts the prayer at
  // once; while they pray the same button reads Finished praying, on every link.
  const prayBtn = $("prayer-pray");
  function praying() {
    return Boolean(city()?.prayer?.on);
  }
  function renderButton() {
    const on = praying();
    prayBtn.hidden = !(on || judge);
    prayBtn.textContent = on ? PRAYER.finished : PRAYER.now;
    prayBtn.classList.toggle("on", on);
  }
  prayBtn.onclick = () => {
    sound.unlock();
    if (praying()) return finish();
    if (!judge) return;
    // the prayer of this time of day: the last one whose time has come
    const p = lastPrayer(loc ?? placeFromZone(new Date().getTimezoneOffset()), new Date());
    if (quiet()) begin(p?.name ?? "dhuhr", new Date(), true);
    renderButton();
  };
  /** Finished praying: the panel goes, the call to prayer stops, and the Nureens stand up and walk off. */
  function finish() {
    const scene = city();
    if (scene?.prayer?.on) scene.prayer.end();
    renderButton();
  }

  function render() {
    const next = loc ? nextPrayer(loc, new Date()) : null;
    renderButton();
    slot.hidden = !(next || (!loc && canLocate) || !prayBtn.hidden);
    $("prayer-clock").hidden = !next;
    $("prayer-find").hidden = Boolean(loc) || !canLocate;
    $("prayer-find").textContent = PRAYER.find;
    if (!next) return;
    const text = `${PRAYER_NAMES[next.name]} ${countdown(next.at.getTime() - Date.now())}`;
    if (text === shown) return;
    shown = text;
    $("prayer-name").textContent = PRAYER_NAMES[next.name];
    $("prayer-left").textContent = countdown(next.at.getTime() - Date.now());
    $("prayer-clock").title = PRAYER.clock(PRAYER_NAMES[next.name]);
  }

  // the call to prayer can start with no tap only if its audio was started inside one
  document.addEventListener("pointerdown", () => loc && sound.primeAdhan());

  // ---- the place ----
  function locate() {
    if (!canLocate) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        loc = saveLocation(store, { lat: pos.coords.latitude, lon: pos.coords.longitude });
        shown = "";
        render();
      },
      () => {
        toast(PRAYER.noPlace);
        render();
      },
      { timeout: 20000, maximumAge: 60 * 60 * 1000 },
    );
  }
  $("prayer-find").onclick = () => {
    sound.unlock();
    locate();
  };
  $("prayer-ask-title").textContent = PRAYER.ask.title;
  $("prayer-ask-text").textContent = PRAYER.ask.text;
  $("prayer-ask-yes").textContent = PRAYER.ask.yes;
  $("prayer-ask-no").textContent = PRAYER.ask.no;
  $("prayer-ask-yes").onclick = () => {
    $("prayer-ask").hidden = true;
    sound.unlock();
    locate();
  };
  $("prayer-ask-no").onclick = () => ($("prayer-ask").hidden = true);
  // asked once, in the town, after the tutorial; never over a battle or the prayer itself
  function maybeAsk() {
    if (loc || !canLocate || window.__noPrayerAsk || store.getItem(ASKED_KEY)) return;
    if (!$("tutorial").hidden || !state.world.tutorialDone || state.mode !== "city" || !$("prayer-panel").hidden) return;
    store.setItem(ASKED_KEY, "1");
    $("prayer-ask").hidden = false;
  }

  // ---- at prayer time ----
  const panel = $("prayer-panel");
  function showPanel(name) {
    const key = name; // "fajr", "dhuhr", "asr", "maghrib" or "isha"
    $("prayer-title").replaceChildren(PRAYER.panel.title(PRAYER_NAMES[key] ?? key));
    const ar = document.createElement("span");
    ar.className = "ar";
    ar.lang = "ar";
    ar.textContent = PRAYER_ARABIC[key] ?? "";
    $("prayer-title").append(ar);
    $("prayer-text").textContent = PRAYER.panel.text;
    $("prayer-along").textContent = PRAYER.panel.along;
    $("prayer-later").textContent = PRAYER.panel.later;
    $("prayer-ask").hidden = true;
    panel.hidden = false;
  }
  $("prayer-along").onclick = () => (panel.hidden = true);
  $("prayer-later").onclick = () => (panel.hidden = true);
  bus.on("prayer-start", (name) => {
    showPanel(name);
    render();
  });
  bus.on("prayer-end", () => {
    panel.hidden = true;
    sound.stopAdhan();
    render();
  });

  function begin(name, at = new Date(), short = false) {
    const scene = city();
    if (!scene?.prayer || !scene.prayer.start(name, { adhanMs: 1 })) return false;
    store.setItem(DONE_KEY, String(at.getTime()));
    // Pray now on the judge link plays the short call, as ?prayer=now does, so the rows begin soon
    const played = sound.adhan({ maxMs: demo || short ? DEMO_ADHAN_MS : 0, onEnd: () => scene.prayer.adhanEnded() });
    if (!played) scene.prayer.adhanEnded();
    return true;
  }
  // the town is quiet: in the town, no battle or capture, the tutorial closed
  function quiet() {
    const scene = city();
    return Boolean(scene?.prayer) && state.mode === "city" && !scene.captive && !scene.warning && !scene.praying && $("tutorial").hidden && !document.hidden;
  }

  function tick() {
    const now = new Date();
    if (loc) {
      const due = prayerDue(loc, last, now);
      if (due) pending = due;
    }
    last = now;
    if (pending && now.getTime() - pending.at.getTime() > PENDING_MS) pending = null;
    if (pending && quiet() && begin(pending.name, pending.at)) pending = null;
    render();
    maybeAsk();
  }
  // a prayer time that passed at most half an hour before the game opened: they pray for it now
  if (loc && !demo) {
    const recent = recentPrayer(loc, new Date(), undefined, Number(store.getItem(DONE_KEY)) || null);
    if (recent) pending = recent;
  }
  setInterval(tick, 1000);
  render();

  if (demo) {
    setTimeout(() => {
      const next = loc && nextPrayer(loc, new Date());
      pending = { name: next?.name ?? "asr", at: new Date() };
    }, DEMO_DELAY_MS);
  }

  // for the browser test
  return {
    loc: () => loc,
    pending: () => pending,
    clock: () => ($("prayer-clock").hidden ? "" : `${$("prayer-name").textContent} ${$("prayer-left").textContent}`),
    /** Make a prayer begin as soon as the town is quiet. */
    trigger: (name = "asr") => (pending = { name, at: new Date() }),
    finish,
    button: () => (prayBtn.hidden ? "" : prayBtn.textContent),
    GRACE_MS,
  };
}
