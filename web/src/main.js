// Starts the game and runs the page's controls: build bar, stars, battle panel, tutorial.
import Phaser from "phaser";
import "./style.css";
import quran from "../../data/quran_text.json";
import { CityScene } from "./scenes/CityScene.js";
import { BattleScene } from "./scenes/BattleScene.js";
import { bus, state, persist, saveOnly, layout, RES, DEMO } from "./state.js";
import { ITEMS, TABS as TAB_ORDER, itemsInTab, worldOf } from "./logic/catalogue.js";
import { place, placeProblem, removeAt, moveItem, itemAt } from "./logic/grid.js";
import { spaceRugs, spaceFull, spaceTipFor, markSpaceTip } from "./logic/space.js";
import { openRect, isOpen, isFull, outerFull, growAny } from "./logic/land.js";
import { WORLDS, worldAt, newWorldsOpen, EDGES } from "./logic/worlds.js";
import { battleWorld, ownShore } from "./logic/bridge.js";
import { newHistory, remember, undo } from "./logic/undo.js";
import { stepSound } from "./logic/sounds.js";
import { blockedCells, doorOf } from "./logic/wander.js";
import { ayahLands, ayahRecited, ballsPerAyah, canStillLand, isNew, newBattle, reward, startSurah, wordsChecked } from "./logic/battle.js";
import { canPick, levelOf, localDay, rechargeLeft, refreshPower, HALF, SPENT } from "./logic/power.js";
import { isToday, refreshToday, todayLeft } from "./logic/today.js";
import { simple } from "./logic/translit.js";
import { GROUPS, checkerFields, chosen, entryAyahs, entryLabel, entryOf, setChosen, setGroup, shownEntries } from "./logic/surahs.js";
import { scatterNewLand } from "./logic/scatter.js";
import { DARKNESS } from "./logic/darkness.js";
import { bornLanterns, lanternProgress } from "./logic/lanterns.js";
import { homelessCount } from "./logic/homes.js";
import { speakable, pickVoice } from "./logic/speech.js";
import { LEAVE, battleLeft, battleWon, leaveLocked } from "./logic/leave.js";
import { Minimap } from "./minimap.js";
import { initPrayer } from "./prayerUi.js";
import { Sound } from "./audio.js";
import { Recorder, follow, checkSurah } from "./checker.js";
import { HANDOVER, Relay } from "./logic/handover.js";
import { WELCOME, STARS_HINT, FIRST_BATTLE, TUTORIAL, TUTORIAL_NEXT, TUTORIAL_HELP, TABS, WORLD_TABS, MSG, BATTLE, BATTLE_BUTTON, SOUND, MANAGE } from "./copy.js";
import { HOW_TO_PLAY } from "./copy.js";
import { newQueue, askTip, nextTip, putBack, markTip, tipSeen, treeOrRock } from "./logic/tips.js";
import { pressHand, editWithTool, letGo } from "./logic/edit.js";

const $ = (id) => document.getElementById(id);
const sound = new Sound();

// The canvas has RES pixels for each CSS pixel and is shown at the window's
// size, and textures that are a power of two in size get mipmaps, so Nureen and
// the town stay sharp at any zoom on any screen.
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#1d1626",
  scale: { mode: Phaser.Scale.NONE, width: window.innerWidth * RES, height: window.innerHeight * RES, zoom: 1 / RES },
  render: { mipmapFilter: "LINEAR_MIPMAP_LINEAR" },
  scene: [CityScene, BattleScene],
});
function fitCanvas() {
  const w = Math.round(window.innerWidth * RES), h = Math.round(window.innerHeight * RES);
  if (game.scale.width !== w || game.scale.height !== h) game.scale.resize(w, h);
}
window.addEventListener("resize", fitCanvas);

const minimap = new Minimap($("minimap"), game);

// ---------- bottom bar ----------
// The world shows above the bar; the camera and the minimap's view box use its top.
function measureBar() {
  if (state.mode === "battle") return;
  const top = $("bar").getBoundingClientRect().top;
  if (top > 0 && top < window.innerHeight) layout.barTop = top;
}
new ResizeObserver(measureBar).observe($("bar"));
window.addEventListener("resize", measureBar);
measureBar();

// In a battle the bar is hidden and the battle panel fills the bottom.
function fitBattlePanel() {
  if (state.mode !== "battle") return;
  // the bar is hidden in a battle (the stars and sound sit at the top left), so the panel keeps its own sides (style.css)
  $("battle-panel").style.right = "";
}
window.addEventListener("resize", fitBattlePanel);

// ---------- toast ----------
let toastTimer = null;
function toast(text, ms = 2600) {
  const el = $("toast");
  el.textContent = MSG[text] ?? text;
  el.classList.add("show");
  el.classList.toggle("long", ms > 2600);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}
bus.on("toast", toast);

// ---------- read aloud ----------
// Bayan, game doc 10 December: for children who cannot read yet, tapping a
// text reads it out with the browser's voice, the introduction most of all.
// A small speaker mark shows which texts can be tapped. Only the game's own
// English words are read, never the Quran (logic/speech.js takes out any
// Arabic), and nothing is read with the sound off.
function readAloud(text) {
  const synth = window.speechSynthesis;
  const say = speakable(text);
  if (!synth || !sound.enabled || !say) return false;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(say);
  const voice = pickVoice(synth.getVoices());
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? "en-GB";
  u.rate = 0.95;
  // the music waits while the voice reads, and comes back after
  u.onstart = () => sound.speak(true);
  u.onend = u.onerror = () => sound.speak(false);
  synth.speak(u);
  return true;
}
function stopReading() {
  window.speechSynthesis?.cancel();
  sound.speak(false);
}
const titled = (titleId, textId) => () => {
  const title = $(titleId).textContent.trim();
  // a panel with no title reads its text alone
  return title ? `${title}${/[.!?]$/.test(title) ? "" : "."} ${$(textId).textContent}` : $(textId).textContent;
};
const tutorialWords = titled("tut-title", "tut-text");
const introWords = titled("battle-intro-title", "battle-intro-text");
for (const [id, words] of [["tut-title", tutorialWords], ["tut-text", tutorialWords], ["pick-title"], ["recite-status"], ["win-text"], ["manage-intro"], ["battle-intro-title", introWords], ["battle-intro-text", introWords], ["toast"]]) {
  const el = $(id);
  el.classList.add("read-aloud");
  el.addEventListener("click", () => {
    sound.unlock();
    if (readAloud(words ? words() : el.textContent) && id === "toast") {
      // a tip being read stays up while it is read
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.remove("show"), 6000);
    }
  });
}
// a new lantern is born when the land grows: a happy chime and a few words;
// with no room left in the houses, the words say a house is needed (Karim and
// Bayan, 13 December 15:47: a house has room for so many Nureens, logic/homes.js)
const homeless = () => homelessCount(state.world.items, state.world.lanterns.length);
bus.on("lanterns-born", (n) => {
  const out = homeless();
  if (out) toast(`${MSG.newLantern(n)} ${MSG.needHouse(out)}`, 5000);
  else toast(MSG.newLantern(n));
  sound.effect("coin", 0.7);
});

// ---------- stars ----------
let shownStars = state.world.stars;
function showStars() {
  const n = state.world.stars;
  $("star-count").textContent = String(n);
  if (n !== shownStars) {
    const el = $("stars");
    el.classList.remove("bump");
    void el.offsetWidth;
    el.classList.add("bump");
  }
  shownStars = n;
  showGrowth();
}

// A thin bar under the stars: new land opened since the last new lantern, out
// of the 43 cells the next one needs; gone once no more lanterns can come.
function showGrowth() {
  const p = lanternProgress(state.world.land);
  const bar = $("grow");
  bar.hidden = !p;
  if (!p) return;
  $("grow-fill").style.transform = `scaleX(${p.share})`;
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", String(p.need));
  bar.setAttribute("aria-valuenow", String(p.done));
  bar.title = `${p.done}/${p.need}`;
}

// ---------- build bar ----------
let tab = "buildings";
let spaceFlash = null; // the kind of prayer space flashing in the shop after the box about it (spaceTip)
// The worlds' tabs (Bayan, 10 December 22:53): a row of Desert, Mushroom and
// Autumn (the third world, "shipwreck" inside the game) above Buildings,
// Nature and Props, shown only once a new world has open land; before that the shop is as it always was. A world's tab is open
// only while some of its open land is in view (CityScene tells which), else it
// is greyed with a lock. shopWorld is the world whose items the shop shows.
let shopWorld = "desert";
let worldsSeen = { open: false, unlocked: [...WORLDS], main: "desert" };
const LOCK = '<svg class="lock" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="8" rx="1.5" fill="currentColor"/><path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
function renderWorldTabs() {
  const row = $("world-tabs");
  row.hidden = !worldsSeen.open;
  row.innerHTML = "";
  if (!worldsSeen.open) return;
  for (const w of WORLDS) {
    const b = document.createElement("button");
    b.type = "button";
    b.role = "tab";
    b.className = `world-tab world-${w}`;
    b.dataset.testid = `world-${w}`;
    const locked = !worldsSeen.unlocked.includes(w);
    b.classList.toggle("locked", locked);
    b.setAttribute("aria-disabled", String(locked));
    b.setAttribute("aria-selected", String(w === shopWorld));
    b.innerHTML = `${locked ? LOCK : ""}<span>${WORLD_TABS[w]}</span>`;
    b.onclick = () => {
      if (locked) return toast(MSG.worldLocked(WORLD_TABS[w]));
      shopWorld = w;
      renderInventory();
    };
    row.append(b);
  }
}
bus.on("worlds-seen", (seen) => {
  worldsSeen = seen;
  // the shop shows a world the child can see: when hers goes out of view, the one filling most of the view
  if (!seen.open) shopWorld = "desert";
  else if (!seen.unlocked.includes(shopWorld) && seen.unlocked.length) shopWorld = seen.unlocked.includes(seen.main) ? seen.main : seen.unlocked[0];
  sound.setWorld(seen.main);
  // an item of a world now out of view stays in hand: the ghost shows red off its land
  renderInventory();
});
const CARRY_ON_STARS = 10;

// A line that explains something shows only the first time (Bayan, 9
// December), remembered in the browser apart from the saved world. Picking an
// item says nothing: carrying it explains itself.
const SEEN_KEY = "lantern-game-seen";
const seen = (() => {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(SEEN_KEY)) || []);
  } catch {
    return new Set();
  }
})();
function firstTime(what) {
  if (seen.has(what)) return false;
  seen.add(what);
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
  } catch {
    // private browsing: shown again next time
  }
  return true;
}

// The shovel's sound (Bayan's file) plays when she picks the shovel and on each
// dig; the stars' sound and the line saying how many follow this long after a dig.
const SHOVEL_TO_STARS_MS = 450;

// The sound of a move or an undo, chosen in logic/sounds.js.
const STEP_VOLUME = { coin: 0.4, shovel: 0.8 };
function playStep(type, undone = false) {
  const name = stepSound(type, undone);
  sound.effect(name, STEP_VOLUME[name]);
}

// The first time she presses something she cannot afford, or her stars fall
// below STARS_LOW, the tutorial's panel says to collect a tree or a rock with
// the shovel, and the shovel blinks (Bayan, 12 December 09:14; it replaced the
// line of 11 December). Once a game, kept in the save; never on the judge
// link. Returns whether it showed or waits to show.
const STARS_LOW = 20;
let lastStars = state.world.stars;
function starsHint() {
  if (state.mode !== "city") return false;
  return tip("full");
}

// ---------- the tutorial's panels (Bayan, 12 December 09:14) ----------
// After the welcome, a panel the first time a spot is full or the stars run
// low (the shovel blinks), after the first tree or rock is collected (Start a
// Quran challenge blinks for a while, but nothing makes her start one), and
// the first time she taps a tree or a rock with nothing in hand. Each has the
// welcome's look and its speaker, shows once a game (logic/tips.js), and
// waits in a queue while she recites, while the Nureens pray or while another
// panel is up. The blinking button stands above the panel's shade and works:
// pressing it closes the panel and does what it always does.
const tips = newQueue();
let tipOpen = null;
const TIP_IMG = { full: "/cursors/shovel.svg", cleared: "/assets/ui/star.png", move: "/cursors/hand.svg" };
// the panel about moving trees and rocks lifts the hand (Bayan, 13 December 14:58)
const TIP_BUTTON = { full: "btn-shovel", cleared: "btn-battle", move: "btn-hand" };
// the shovel blinks until she picks it up, at most this long; the challenge button this long after OK
const SHOVEL_BLINK_MS = 30000;
const BATTLE_BLINK_MS = 6000;
const PANELS = ["tutorial", "battle-intro", "win", "manage", "prayer-panel", "prayer-ask", "place-panel"];
const tipsOn = () => !DEMO && !window.__noHints;
const townFree = () => state.mode === "city" && !state.captive && !prayingNow();
const canShowTip = () => state.world.tutorialDone && townFree() && PANELS.every((id) => !$(id) || $(id).hidden);
let blinkTimers = {};
function blink(id, ms) {
  const b = $(id);
  clearTimeout(blinkTimers[id]);
  b.classList.add("hint-pulse");
  if (ms) blinkTimers[id] = setTimeout(() => b.classList.remove("hint-pulse"), ms);
}
function unblink(id) {
  clearTimeout(blinkTimers[id]);
  $(id).classList.remove("hint-pulse");
}
/** Ask for a panel; returns whether it shows now or waits its turn (false once it has been seen). */
function tip(key, data = null) {
  if (!tipsOn() || !askTip(tips, state.world, key, data)) return false;
  showNextTip();
  return true;
}
function showNextTip() {
  if (tipOpen || !tipsOn()) return;
  const t = nextTip(tips, state.world, canShowTip());
  if (!t) return;
  tipOpen = t;
  const words = TUTORIAL[t.key];
  const text = typeof words.text === "function" ? words.text(t.data) : words.text;
  openPages([{ img: TIP_IMG[t.key], title: words.title, text, next: words.button }], `tip-${t.key}`);
  $("tutorial").dataset.tip = t.key;
  const lift = TIP_BUTTON[t.key];
  if (lift) $(lift).classList.add("hint-lift");
  document.body.classList.toggle("tip-bar", Boolean(lift));
  if (t.key === "full") blink("btn-shovel", SHOVEL_BLINK_MS);
  if (t.key === "move") blink("btn-hand", SHOVEL_BLINK_MS);
  if (t.key === "cleared") blink("btn-battle");
}
/** Close the panel: read (OK, or its blinking button), or put back to show later (a capture or prayer came). */
function closeTip(read) {
  const t = tipOpen;
  if (!t) return;
  tipOpen = null;
  delete $("tutorial").dataset.tip;
  for (const id of Object.values(TIP_BUTTON)) $(id).classList.remove("hint-lift");
  document.body.classList.remove("tip-bar");
  closePages();
  if (!read) {
    putBack(tips, t);
    unblink("btn-battle");
    return;
  }
  markTip(state.world, t.key);
  persist();
  if (t.key === "cleared") blink("btn-battle", BATTLE_BLINK_MS);
  setTimeout(showNextTip, 400);
}
// the blinking button, pressed through the panel, closes it first
for (const id of Object.values(TIP_BUTTON)) $(id).addEventListener("click", () => tipOpen && TIP_BUTTON[tipOpen.key] === id && closeTip(true), { capture: true });
// a capture or the call to prayer closes a panel; it shows again later
for (const ev of ["capture-begun", "resume-battle", "prayer-start"]) bus.on(ev, () => closeTip(false));
setInterval(() => {
  if (tipOpen && !townFree()) closeTip(false);
  showNextTip();
}, 400);
// the shovel picked up: it has done its job
bus.on("tool-changed", () => state.tool?.type === "shovel" && unblink("btn-shovel"));
bus.on("tool-changed", () => state.edit && unblink("btn-hand"));

function setTool(tool, { quiet = false } = {}) {
  if (tool?.type === "shovel" && state.tool?.type !== "shovel") sound.effect("shovel", 0.8);
  state.tool = tool;
  state.edit = editWithTool(tool, state.edit); // the shovel or a shop item turns the hand off
  bus.emit("tool-changed"); // redraws the bar and sets the pointer
  if (tool?.type === "shovel" && firstTime("shovel")) toast("shovelOn");
  else if (tool?.type === "move" && !quiet && firstTime("move")) toast(MSG.moveOn(ITEMS[tool.kind].name));
}

function itemImage(it) {
  // a prayer space shows its world's rug in the bar
  return it.flat ? `/assets/tiles/${it.rugTile ?? it.sprite}.png` : `/assets/props/${it.sprite}.png`;
}

function renderInventory() {
  renderWorldTabs();
  const tabs = document.querySelector("#inventory .tabs");
  tabs.innerHTML = "";
  for (const t of TAB_ORDER) {
    const b = document.createElement("button");
    b.type = "button";
    b.role = "tab";
    b.textContent = TABS[t];
    b.dataset.testid = `tab-${t}`;
    b.setAttribute("aria-selected", String(t === tab));
    b.onclick = () => {
      if (t !== tab) spaceFlash = null;
      tab = t;
      renderInventory();
    };
    tabs.append(b);
  }
  const items = document.querySelector("#inventory .items");
  items.innerHTML = "";
  const shopLocked = worldsSeen.open && !worldsSeen.unlocked.includes(shopWorld);
  $("inventory").classList.toggle("shop-locked", shopLocked);
  for (const it of itemsInTab(tab, shopWorld)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "item";
    b.dataset.testid = `item-${it.kind}`;
    const selected = state.tool?.type === "place" && state.tool.kind === it.kind;
    b.classList.toggle("selected", selected);
    b.classList.toggle("dear", state.world.stars < it.price);
    // just the picture and the price, the name only for a screen reader and on hover (game doc, 10 December: the less text the better)
    b.innerHTML = `<img alt="" src="${itemImage(it)}"><span class="price"><img alt="" src="/assets/ui/star.png">${it.price}</span>`;
    // a house shows how many Nureens can live in it: a small lantern and the number in its top corner
    // (logic/homes.js); the number is drawn by the style sheet, so the card's text is still only its price
    if (it.room) b.insertAdjacentHTML("beforeend", `<span class="room" data-testid="room-${it.kind}" data-room="${it.room}" aria-hidden="true"><span class="room-lantern"></span></span>`);
    b.setAttribute("aria-label", `${it.name}, ${it.price} stars${it.room ? `, ${MSG.roomFor(it.room).toLowerCase()}` : ""}`);
    b.title = it.room ? `${it.name}: ${MSG.roomFor(it.room)}` : it.name;
    // drawn smaller in the bar too, as in the town (the young palm); shopScale
    // when a picture already fills its square and would cover its price
    const shopScale = it.shopScale ?? it.scale;
    if (shopScale && shopScale !== 1) b.querySelector("img").style.transform = `scale(${shopScale})`;
    // the prayer space flashes gently after the box about it, until it is bought or the tab is left
    if (spaceFlash === it.kind) b.classList.add("hint-pulse");
    // the campfire in the bar has its flame too
    if (it.kind === "campfire") b.insertAdjacentHTML("beforeend", '<span class="flame" aria-hidden="true"></span>');
    b.onclick = () => {
      if (prayingNow() || state.mode !== "city") return;
      if (selected) return setTool(null);
      if (!worldsSeen.unlocked.includes(worldOf(it.kind))) return toast(MSG.worldLocked(WORLD_TABS[worldOf(it.kind)]));
      if (state.world.stars < it.price && !starsHint()) toast("noStars");
      setTool({ type: "place", kind: it.kind });
    };
    items.append(b);
  }
  $("btn-shovel").classList.toggle("selected", state.tool?.type === "shovel");
  $("btn-shovel").setAttribute("aria-pressed", String(state.tool?.type === "shovel"));
  $("btn-hand").classList.toggle("selected", state.edit);
  $("btn-hand").setAttribute("aria-pressed", String(state.edit));
}

// The shovel pointer follows the tool, however it was cleared (Esc, a right
// click, the shovel button, or a capture taking the tool away).
function showShovelCursor() {
  document.body.classList.toggle("shovel-mode", state.tool?.type === "shovel");
  // with the hand on the pointer over the world is an open hand, and a closed one while something is carried
  document.body.classList.toggle("hand-mode", state.edit);
  document.body.classList.toggle("hand-holding", state.edit && state.tool?.type === "move");
}
bus.on("tool-changed", showShovelCursor);
bus.on("tool-changed", renderInventory);

// Only in the town: while the darkness takes a lantern the bar still shows for a
// few seconds, and an item or the shovel picked up then went into the battle
// and was still in her hand back in the town (12 December).
$("btn-shovel").onclick = () => !prayingNow() && state.mode === "city" && setTool(state.tool?.type === "shovel" ? null : { type: "shovel" });
// The hand (Bayan, 13 December 14:58): placed things move only while it is on (logic/edit.js).
// Pressed again, or Esc, turns it off.
function setEdit({ tool, edit }) {
  state.edit = edit;
  setTool(tool);
}
$("btn-hand").onclick = () => !prayingNow() && state.mode === "city" && setEdit(pressHand(state.edit));
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && (state.tool || state.edit)) setEdit(letGo());
});
window.addEventListener("contextmenu", (e) => {
  if (state.tool || state.edit) {
    e.preventDefault();
    setEdit(letGo());
  }
});

bus.on("cell-clicked", (c, r) => {
  const tool = state.tool;
  if (!tool || prayingNow()) return;
  if (tool.type === "place") {
    const res = place(state.world, tool.kind, c, r);
    if (!res.ok) {
      // the first time a spot is full: the panel about the shovel
      if (res.problem === "taken" && tip("full")) return;
      toast(res.problem === "world" ? MSG.wrongWorld(WORLD_TABS[worldOf(tool.kind)]) : ({ stars: "noStars", dark: "dark", taken: "taken" }[res.problem] ?? "taken"));
      return;
    }
    sound.effect("coin", 0.7);
    remember(history, { type: "place", id: res.item.id });
    persist();
    // after something dearer than CARRY_ON_STARS the hand is empty, so a second
    // one is not waiting to be put down by mistake (Bayan, 9 December); a path,
    // a rock or a palm stays in hand for the next one
    if (ITEMS[tool.kind].price > CARRY_ON_STARS) setTool(null);
  } else if (tool.type === "move") {
    const res = moveItem(state.world, tool.id, c, r);
    if (!res.ok) {
      toast(res.problem === "world" ? MSG.wrongWorld(WORLD_TABS[worldOf(tool.kind)]) : ({ dark: "dark", taken: "taken" }[res.problem] ?? "taken"));
      return;
    }
    // put down where it stood: nothing changed, so nothing to undo
    if (res.from[0] === c && res.from[1] === r) return setTool(null);
    // nothing bought or sold: the shovel, no money sound
    playStep("move");
    remember(history, { type: "move", id: tool.id, from: res.from, to: [c, r] });
    setTool(null);
    persist();
  } else if (tool.type === "shovel") {
    const res = removeAt(state.world, c, r);
    if (!res.ok) return toast("nothingToDig");
    // the shovel digs, then the stars ring and their number shows, together
    // (Bayan, 9 December)
    sound.effect("shovel", 0.8);
    setTimeout(() => {
      if (res.refund > 0) sound.effect("cash", 0.6);
      toast(MSG.refund(res.refund));
      // the first tree or rock collected: well done, with the stars it really gave
      if (treeOrRock(ITEMS[res.item.kind]) && res.refund > 0) tip("cleared", res.refund);
    }, SHOVEL_TO_STARS_MS);
    remember(history, { type: "dig", item: { ...res.item }, refund: res.refund });
    persist();
  }
});

// One finger drags a line of path on a touch screen: each cell it passes gets a
// path block where one fits, and the whole stroke is one Undo step.
let stroke = null;
bus.on("paint-start", () => {
  stroke = { ids: [], broke: false };
});
bus.on("paint-cell", (c, r) => {
  // the path of whichever world she is building in (Bayan, 11 December)
  const kind = state.tool?.kind;
  if (!stroke || !ITEMS[kind]?.path) return;
  const res = place(state.world, kind, c, r);
  if (!res.ok) {
    if (res.problem === "stars" && !stroke.broke) {
      stroke.broke = true;
      toast("noStars");
    }
    return;
  }
  if (stroke.ids.length % 3 === 0) sound.effect("coin", 0.5);
  stroke.ids.push(res.item.id);
  persist();
});
bus.on("paint-end", () => {
  if (stroke?.ids.length) remember(history, { type: "stroke", ids: stroke.ids });
  stroke = null;
  showUndo();
});

// Undo takes back the last place, move or dig, up to UNDO_DEPTH steps. The
// steps live in memory only; each undo saves the world like any other change.
const history = newHistory();
function showUndo() {
  // with something in hand Undo puts it away, so it is never greyed out then
  const holding = state.tool && state.tool.type !== "shovel";
  $("btn-undo").disabled = history.length === 0 && !holding;
}
bus.on("tool-changed", () => showUndo());
$("btn-undo").onclick = () => {
  if (state.mode !== "city" || prayingNow()) return;
  // with something in hand, Undo only puts it away (a carried item stays where it stood)
  const tool = state.tool;
  if (tool && tool.type !== "shovel") return setTool(null);
  if (tool) setTool(null);
  const res = undo(history, state.world);
  if (res.ok) {
    playStep(res.step.type, true);
    toast("undone");
    persist();
  } else if (res.problem !== "empty") {
    toast({ taken: "undoTaken", dark: "undoTaken", world: "undoTaken", stars: "undoStars" }[res.problem] ?? "undoGone");
  }
  showUndo();
};
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && state.mode === "city") {
    e.preventDefault();
    $("btn-undo").click();
  }
});

// With the hand on, a tap on something already placed picks it up; it follows the
// pointer and a second tap puts it down. Esc, a right click or a capture leaves it
// where it was. With the hand off a tap picks nothing up (Bayan, 13 December 14:58).
bus.on("item-picked", (id, dragged = false) => {
  if (prayingNow()) return;
  const it = state.world.items.find((x) => x.id === id);
  if (!it || state.tool) return;
  if (!state.edit) {
    // the first tap on a tree or a rock: the panel that says they move, and the hand blinks
    if (treeOrRock(ITEMS[it.kind]) && tipsOn() && !tipSeen(state.world, "move")) tip("move");
    else if (firstTime("hand")) toast("handOff");
    return;
  }
  // carried by a drag it goes down where it is let go, so the "tap where it goes" line is not needed
  setTool({ type: "move", id, kind: it.kind }, { quiet: dragged });
});

bus.on("world-changed", () => {
  // the first time the lanterns outgrow the prayer space, a short word (the minimap flashes it red too)
  if (spaceFull(state.world) && spaceRugs(state.world).size && !state.world.spaceFullTold) {
    state.world.spaceFullTold = true;
    saveOnly();
    toast("spaceFull", 4000);
  }
  if (state.world.stars < STARS_LOW && lastStars >= STARS_LOW) starsHint();
  lastStars = state.world.stars;
  showStars();
  showUndo();
  renderInventory();
});
bus.on("dark-mix", (mix) => sound.city(mix));

// ---------- bar buttons ----------
$("btn-battle").onclick = () => {
  sound.unlock();
  if (prayingNow()) return;
  bus.emit("start-capture");
};
$("btn-help").onclick = () => openTutorial();
$("btn-help-tile").onclick = () => openTutorial();
$("btn-help-tile").setAttribute("aria-label", TUTORIAL_HELP);
$("btn-help-tile").title = TUTORIAL_HELP;
$("btn-sound").onclick = () => {
  sound.unlock();
  sound.setEnabled(!sound.enabled);
  if (!sound.enabled) stopReading();
  showSoundButton();
};
function showSoundButton() {
  const b = $("btn-sound");
  b.setAttribute("aria-pressed", String(sound.enabled));
  // a speaker symbol, crossed out when the sound is off
  b.innerHTML = sound.enabled ? SPEAKER_ON : SPEAKER_OFF;
  b.setAttribute("aria-label", sound.enabled ? SOUND.on : SOUND.off);
  b.title = sound.enabled ? SOUND.on : SOUND.off;
}

// ---------- where the stars and the sound symbol go ----------
// Bayan's drawing in the game doc (10 December), on a phone and on a computer:
// in the town the stars and the sound symbol sit at the top right of the shop,
// in its tab row after Buildings, Nature and Props; in a battle they sit in a
// small box in the battle panel.
const SPEAKER = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>';
const SPEAKER_ON = `${SPEAKER}<path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>`;
const SPEAKER_OFF = `${SPEAKER}<path d="M16 9l5 6M21 9l-5 6"/></svg>`;

// The box sits in the battle panel at the right end of the line under the Fog
// bar, where the text wraps round it: on a phone since Bayan, 10 December, and
// on every screen since 13 December 14:58, as at the top left it covered the house.
function placeHud() {
  const box = $("hud"), battleOn = state.mode === "battle";
  const parts = [$("stars"), $("btn-sound")];
  if (battleOn) {
    box.append(...parts);
    box.hidden = false;
    $("battle-panel").querySelector(".meter").after(box);
  } else {
    $("hud-town").append(...parts);
    box.hidden = true;
    if (box.parentElement !== document.body) document.body.append(box);
  }
}
document.addEventListener("pointerdown", () => sound.unlock(), { once: true });

// All sound stops when the child leaves the page (another tab, another app,
// the phone's home screen) and comes back when she returns.
function away() {
  return document.visibilityState === "hidden" || !document.hasFocus();
}
document.addEventListener("visibilitychange", () => {
  sound.suspend(away());
  if (document.visibilityState === "hidden") stopReading();
});
window.addEventListener("pagehide", () => sound.suspend(true));
window.addEventListener("pageshow", () => sound.suspend(away()));
window.addEventListener("blur", () => sound.suspend(true));
window.addEventListener("focus", () => sound.suspend(away()));

// The screen stays on while the game is open and in view (Bayan, 9 December).
// A wake lock ends when the page is hidden, so it is asked for again on return;
// where the browser has none, nothing happens.
let wakeLock = null;
async function keepAwake() {
  if (!("wakeLock" in navigator) || document.visibilityState !== "visible" || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener?.("release", () => (wakeLock = null));
  } catch {
    wakeLock = null; // refused (low battery, no permission): the screen may sleep as usual
  }
}
document.addEventListener("visibilitychange", keepAwake);
window.addEventListener("pageshow", keepAwake);
// some browsers grant it only after a tap
document.addEventListener("pointerdown", keepAwake);
keepAwake();

// While the Nureens pray (Bayan, 11 December evening) building, moving, the
// shovel, Undo and Start battle are greyed and do nothing until Finished praying;
// no music plays from the call to prayer until then.
function prayingNow() {
  return Boolean(game.scene.getScene("city")?.praying);
}
// The first prayer in a world with no prayer space (Bayan, 13 December 14:58): a
// box says the Nureens would love one, the Buildings tab opens and the Prayer
// space in it flashes gently until it is bought or the tab is left. Once a
// world, kept in the save (world.spaceTips). The older browser checks turn it
// off with their hints; ?worlds=open shows it.
const spaceBox = document.createElement("div");
spaceBox.id = "space-tip";
spaceBox.dataset.testid = "space-tip";
spaceBox.setAttribute("role", "status");
spaceBox.hidden = true;
spaceBox.innerHTML = `<img alt="" src=""><p></p><button type="button" data-testid="space-tip-ok"></button>`;
document.body.append(spaceBox);
spaceBox.querySelector("button").onclick = () => (spaceBox.hidden = true);
function spaceTip() {
  if (window.__noHints && !window.__spaceTip) return;
  const w = spaceTipFor(state.world, shopWorld);
  if (!w) return;
  markSpaceTip(state.world, w);
  persist();
  const kind = Object.keys(ITEMS).find((k) => ITEMS[k].rug && worldOf(k) === w);
  spaceBox.querySelector("img").src = `/assets/tiles/${ITEMS[kind].rugTile}.png`;
  spaceBox.querySelector("p").textContent = MSG.spaceTip;
  spaceBox.querySelector("button").textContent = MSG.spaceTipOk;
  spaceBox.hidden = false;
  tab = "buildings";
  spaceFlash = kind;
  renderInventory();
}
bus.on("world-changed", () => {
  if (spaceFlash && state.world.items.some((it) => ITEMS[it.kind]?.rug)) {
    spaceFlash = null;
    spaceBox.hidden = true;
  }
});
bus.on("prayer-start", () => {
  if (state.tool || state.edit) setEdit(letGo());
  spaceTip();
  document.body.classList.add("praying");
  for (const id of ["btn-shovel", "btn-hand", "btn-undo", "btn-battle"]) $(id).setAttribute("aria-disabled", "true");
  sound.pray(true);
});
bus.on("prayer-end", () => {
  document.body.classList.remove("praying");
  for (const id of ["btn-shovel", "btn-hand", "btn-undo", "btn-battle"]) $(id).removeAttribute("aria-disabled");
  sound.pray(false);
});

// ---------- capture and battle ----------
let battle = null;
let current = null; // { surah, ayahs, from, words }; the rules keep their own count in battle.run
const recorder = new Recorder();
// Following along: every TICK_MS the last WINDOW_S seconds go to the checker.
const TICK_MS = 2500;
const WINDOW_S = 10;
// The recording now: a Relay (logic/handover.js) that sends a long surah in
// pieces under the checker's limit of three minutes, with no stop for her.
let rec = null;
recorder.onLost = () => rec && abortRecording(rec, BATTLE.noMic);

bus.on("capture-begun", () => {
  if (state.edit) setEdit(letGo());
  sound.quiet();
  $("btn-battle").hidden = true;
});

// The fog's warning (it was a siren; Bayan, 12 December: nothing frightening).
// It sounds SIREN_LEAD_MS before the fog takes a lantern it can see coming
// (siren-early), and with something in hand that is also the warning: the
// lantern wanders into the fog two seconds after it. One at a time. The sound
// is the soft fog_wind, and only when Bayan's file is there (audio.js);
// without it the warning is the line on the screen alone.
let warningSiren = null;
let warned = false;
const ringing = () => warned && (!warningSiren || (!warningSiren.paused && !warningSiren.ended));
function ringSiren() {
  if (ringing()) return;
  warned = true;
  warningSiren = sound.effect("fog_wind", 0.4) ?? null;
}
bus.on("siren-early", ringSiren);
bus.on("capture-warning", () => {
  toast("warning");
  ringSiren();
});
bus.on("siren-stop", () => {
  if (warningSiren) warningSiren.pause();
  warningSiren = null;
  warned = false;
});
// the bridge scene's calm sounds: a stone settling, flowers growing, Nureen walking home
// (none while she recites, as the music waits then too: nothing must land in the recording)
bus.on("calm-sound", (name) => {
  if (!sound.silenced) sound.effect(name, 0.6);
});

bus.on("captured", (tint, world, at) => {
  state.captive = tint;
  state.captiveWorld = world;
  state.captiveAt = at;
  toast("captured");
  // the fog's wind that warned her goes on; otherwise it starts now
  ringSiren();
  const siren = warningSiren;
  warningSiren = null;
  warned = false;
  setTimeout(() => {
    if (siren) siren.pause();
    startBattle();
  }, 2600);
});

// A battle left before the end waits, darkness, mistakes and all, with its
// lantern still held; the button says Resume battle and takes her back to it
// (Bayan, 9 December). It lasts until the page is closed.
//
// Each battle left part way is counted in the save (leave.js, Bayan 10
// December): the darkness comes back after 4 minutes, not 7. After one leave
// the next challenge cannot be left until she wins it (Bayan, 12 December 09:14:
// "kids can only skip the darkness once"). It takes her back to the challenge she
// left, bridge and all, so Resume challenge keeps its word; the leave button is
// disabled until she wins. (On 10 December, with three leaves allowed, the
// locked round started over at the surah list.)
let paused = null;
let lastSurah = null;
let locked = false;
function showBattleButton() {
  $("btn-battle").textContent = paused ? BATTLE_BUTTON.resume : BATTLE_BUTTON.start;
}

function startBattle() {
  state.mode = "battle";
  locked = leaveLocked(state.world);
  const back = paused;
  paused = null;
  if (!back) {
    const world = battleWorld({ world: state.captiveWorld });
    // her own house, tree and plants in that world, chosen once, so a challenge
    // left and taken up again shows the same ones (Bayan, 12 December 22:41)
    battle = { ...newBattle(), world, shore: ownShore(state.world.items, world, state.captiveAt) };
  } else battle = back.battle;
  lastSurah = null;
  // the battle scene starts from where the darkness and the cracked ground were,
  // in the world she was taken from (a battle kept from before has none: the desert)
  state.battleStart = { darkness: battle.darkness, mistakes: battle.mistakes, world: battleWorld(battle), shore: battle.shore ?? null };
  // the panel shows first: the battle scene lays out its stage round it
  document.body.classList.add("battle-mode");
  $("battle-panel").hidden = false;
  placeHud();
  fitBattlePanel();
  game.scene.sleep("city");
  game.scene.start("battle");
  sound.battle();
  $("pick-title").textContent = battle.earned.length ? BATTLE.pickAgain : BATTLE.pick;
  showDarkness();
  if (back?.current && battle.run && !battle.run.done && battle.run.surah === back.current.surah) resumeSurah(back.current);
  else showSurahList();
  // the first time the darkness attacks, a panel says what to do (Bayan, 11 December); once a game, not on the judge link
  if (!DEMO && !window.__noHints && !state.world.battleIntroSeen) {
    stopReading();
    $("battle-intro-title").textContent = TUTORIAL.rescue.title;
    $("battle-intro-text").textContent = TUTORIAL.rescue.text;
    $("btn-battle-intro").textContent = TUTORIAL.rescue.button;
    $("battle-intro").hidden = false;
  }
}
$("btn-battle-intro").onclick = () => {
  sound.unlock();
  stopReading();
  $("battle-intro").hidden = true;
  state.world.battleIntroSeen = true;
  persist();
};

// Back to the surah she was reciting, from the ayah she got to.
function resumeSurah(c) {
  current = { ...c, shotTo: c.from - 1, live: new Set() };
  $("surah-pick").hidden = true;
  $("recite").hidden = false;
  $("recite-surah").textContent = entryLabel(quran, c.surah);
  showSurah();
}

// The button in the bar: a held lantern from a battle left part way is taken
// straight back to it, with no new capture.
bus.on("resume-battle", () => {
  sound.quiet();
  $("btn-battle").hidden = true;
  startBattle();
});

function showDarkness() {
  $("dark-bar").style.width = `${battle.darkness}%`;
}

// Each surah's power in the list (Bayan, 9 December evening): new (double),
// normal, half after one good recital, or spent and recharging, greyed out
// with how many other surahs bring it back.
function powerOf(s) {
  if (isNew(state.world, s)) return "new";
  const level = levelOf(state.world, s);
  return level === HALF ? "half" : level === SPENT ? "spent" : "normal";
}

const POWER_GROUPS = ["new", "normal", "half", "spent"];

// Bring the power and the surah of the day up to date for today. The browser
// runs set window.__noToday so the older checks keep a list with no pick.
function refreshDay() {
  const day = localDay();
  const power = refreshPower(state.world, day);
  const today = !window.__noToday && refreshToday(state.world, day);
  return power || today;
}

// One surah in the battle list: its names and its power pips (double power has
// two extra pips, the same gold with a glow), greyed with a short count while it recharges.
function surahButton(s, surah, first, last, power, today = false) {
  const info = quran.surahs[String(surah)];
  const b = document.createElement("button");
  b.type = "button";
  // a new surah has a gold rim round its name: it has double power
  b.className = (power === "new" ? "surah new" : power === "spent" ? "surah spent" : "surah") + (today ? " today" : "");
  b.dataset.testid = `surah-${s}`;
  b.dataset.power = power;
  const pips = power === "new" ? '<i></i><i></i><i class="x"></i><i class="x"></i>' : "<i></i><i></i>";
  b.innerHTML = `<span class="sname"></span><span class="sar" lang="ar"></span><span class="tag ${power}"><span class="pow" aria-hidden="true">${pips}</span><span class="ttext"></span></span>`;
  b.querySelector(".sname").textContent = entryLabel(quran, s);
  // a part of al-Baqarah: the surah's name with its ayah numbers
  b.querySelector(".sar").textContent = first ? `${info.name_arabic} ${arabicNumber(first)}${last > first ? `-${arabicNumber(last)}` : ""}` : info.name_arabic;
  // the surah of the day shows no count of goes left (Bayan, 12 December 12:18:
  // just the x3 star badge above it); the count stays in data-left for the checks
  if (today) b.dataset.left = String(todayLeft(state.world));
  b.querySelector(".ttext").textContent = power === "spent" && !today ? BATTLE.tagSpent(rechargeLeft(state.world, s)) : "";
  b.setAttribute("aria-label", [entryLabel(quran, s), today && BATTLE.today, BATTLE.groups[power], b.querySelector(".ttext").textContent].filter(Boolean).join(", "));
  b.disabled = power === "spent";
  b.onclick = () => pickSurah(s);
  return b;
}

// a small gold badge, "x3" or "x2" and the star picture, so a child sees it
// means three or two times the stars (Bayan, 12 December 12:18)
function starBadge(times) {
  const badge = document.createElement("span");
  badge.className = "x3";
  badge.textContent = times;
  const star = document.createElement("img");
  star.src = "/assets/ui/star.png";
  star.alt = BATTLE.starsAlt;
  badge.append(star);
  return badge;
}

function showSurahList() {
  // the surah left part way, so a battle left from the list resumes it
  if (current) lastSurah = current;
  current = null;
  // a new day puts every surah back at normal power, and picks the surah of the day
  if (refreshDay()) persist();
  $("surah-pick").hidden = false;
  $("recite").hidden = true;
  const list = $("surah-list");
  list.innerHTML = "";
  // grouped by power, each group under a small heading, empty groups left out
  // (Bayan, 9 December 23:34): double, normal, half, recharging
  const all = shownEntries(state.world).map((e) => ({ ...e, power: powerOf(e.id) }));
  // the surah of the day has its own spot at the top while it has goes left
  const top = all.find((e) => isToday(state.world, e.id));
  if (top) {
    const h = document.createElement("h3");
    h.className = "today-head";
    h.textContent = BATTLE.today;
    h.append(" ", starBadge(BATTLE.todayTimes));
    list.append(h);
    list.append(surahButton(top.id, top.surah, top.first, top.last, top.power, true));
  }
  const entries = all.filter((e) => e !== top);
  for (const group of POWER_GROUPS) {
    const members = entries.filter((e) => e.power === group);
    if (!members.length) continue;
    const h = document.createElement("h3");
    h.className = "pgroup";
    h.dataset.group = group;
    h.textContent = BATTLE.groups[group];
    if (group === "new") h.append(" ", starBadge(BATTLE.newTimes));
    list.append(h);
    for (const { id: s, surah, first, last, power } of members) list.append(surahButton(s, surah, first, last, power));
  }
  // Manage surahs: which surahs the list shows (Bayan, 9 December late evening)
  const manage = document.createElement("button");
  manage.type = "button";
  manage.className = "manage-open";
  manage.dataset.testid = "manage-surahs";
  manage.textContent = MANAGE.button;
  manage.onclick = openManage;
  list.append(manage);
  const leave = document.createElement("button");
  leave.type = "button";
  leave.className = "link leave";
  leave.dataset.testid = "leave-battle";
  leave.textContent = locked ? BATTLE.leaveLocked : BATTLE.leave;
  leave.disabled = locked;
  leave.onclick = () => {
    if (!locked) endBattle(false);
  };
  list.append(leave);
}

// Manage surahs: a tick for every surah the game has, in groups; the battle
// list shows only the ticked ones. Each change is saved at once, and the last
// ticked surah cannot be unticked.
function openManage() {
  $("manage-title").textContent = MANAGE.title;
  $("manage-intro").textContent = MANAGE.intro;
  $("btn-manage-done").textContent = MANAGE.done;
  $("manage-note").textContent = "";
  renderManage();
  $("manage").hidden = false;
  $("btn-manage-done").focus({ preventScroll: true });
}

function renderManage() {
  const box = $("manage-list");
  box.innerHTML = "";
  const ticked = new Set(chosen(state.world).map(String));
  const tick = (id, label, arabic, on, onChange, testid, disabled = false) => {
    const row = document.createElement("label");
    row.className = "mrow";
    row.innerHTML = `<input type="checkbox"><span class="mname"></span><span class="mar" lang="ar"></span>`;
    const input = row.querySelector("input");
    input.checked = on;
    input.disabled = disabled;
    input.dataset.testid = testid;
    row.querySelector(".mname").textContent = label;
    row.querySelector(".mar").textContent = arabic;
    input.onchange = () => onChange(input.checked);
    return row;
  };
  const changed = (did) => {
    if (did) persist();
    else $("manage-note").textContent = MANAGE.keepOne;
    renderManage();
  };
  for (const g of GROUPS) {
    const section = document.createElement("section");
    section.className = "mgroup";
    const h = document.createElement("h3");
    h.textContent = MANAGE.groups[g.key];
    section.append(h);
    if (g.ids.length > 2) {
      const all = g.ids.every((id) => ticked.has(String(id)));
      const row = tick(g.key, MANAGE.all, "", all, (on) => changed(setGroup(state.world, g.ids, on)), `manage-all-${g.key}`);
      row.classList.add("mall");
      row.querySelector("input").indeterminate = !all && g.ids.some((id) => ticked.has(String(id)));
      section.append(row);
    }
    const rows = document.createElement("div");
    rows.className = "mrows";
    for (const id of g.ids) {
      const e = entryOf(id);
      const info = quran.surahs[String(e.surah)];
      const on = ticked.has(String(id));
      const arabic = e.first ? `${info.name_arabic} ${arabicNumber(e.first)}${e.last > e.first ? `-${arabicNumber(e.last)}` : ""}` : info.name_arabic;
      rows.append(tick(id, entryLabel(quran, id), arabic, on, (v) => changed(setChosen(state.world, id, v)), `manage-${id}`, on && ticked.size === 1));
    }
    section.append(rows);
    box.append(section);
  }
}

$("btn-manage-done").onclick = () => {
  $("manage").hidden = true;
  // a list that now holds only spent surahs opens the oldest again (power.js),
  // and a surah of the day she has unticked is picked again
  refreshDay();
  persist();
  if (battle && !current) showSurahList();
};
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("manage").hidden) $("btn-manage-done").click();
});

function pickSurah(s) {
  if (!canPick(state.world, s)) return;
  const ayahs = entryAyahs(quran, s);
  const before = battle.darkness;
  const count = ayahs.reduce((n, a) => n + a.words.length, 0);
  startSurah(battle, state.world, s, ayahs.length, count);
  // the darkness stays where it is: a surah left part way keeps the light that landed
  if (battle.darkness !== before) bus.emit("battle-hit", battle.darkness, 0);
  showDarkness();
  // every word of the surah in reading order, numbered from its first word;
  // `ayah` is the ayah's place in the entry (1, 2, ...), `num` its number in
  // the mushaf (the same for a whole surah; 255, or 285 and 286, for a part)
  const words = [];
  ayahs.forEach((a, k) => {
    for (const w of a.words) words.push({ ...w, ayah: k + 1, num: a.ayah, i: words.length });
  });
  // shotTo: the last ayah Nureen has thrown light for while the child recites
  // live: ayahs thrown while she recites that the check after Stop has not counted yet
  current = { surah: s, ayahs, from: 1, words, shotTo: 0, live: new Set() };
  $("surah-pick").hidden = true;
  $("recite").hidden = false;
  $("recite-surah").textContent = entryLabel(quran, s);
  showSurah();
}

// Word popup, as in the Nureen app: the surah's words start hidden, each a
// blank slot the width of its word, in reading order (the box is right to
// left), with the ayah's number after its last word. While the child recites
// the whole surah, the words open as she reaches them; at Stop every word is
// coloured by the checker's verdict. Hint opens the next hidden word.
function wordSpans(fromHere = false) {
  const spans = [...$("ayah-words").querySelectorAll(".w")];
  return fromHere ? spans.filter((s) => Number(s.dataset.ayah) >= current.from) : spans;
}

function blankWords() {
  for (const span of wordSpans(true)) {
    span.className = span.dataset.hinted ? "w hinted" : "w blank";
    span.style.animationDelay = "";
  }
  showHint();
}

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const arabicNumber = (n) => String(n).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]);

function showSurah() {
  const box = $("ayah-words");
  box.innerHTML = "";
  for (const w of current.words) {
    const span = document.createElement("span");
    span.className = "w blank";
    span.dataset.i = String(w.i);
    span.dataset.ayah = String(w.ayah);
    span.textContent = w.uthmani;
    box.append(span, " ");
    const last = current.words[w.i + 1]?.ayah !== w.ayah;
    if (last) {
      const end = document.createElement("span");
      end.className = "ayah-end";
      end.textContent = arabicNumber(w.num);
      box.append(end, " ");
    }
  }
  showRecordButton();
  showHint();
  $("recite-status").textContent = firstTime("popup") ? BATTLE.popup : "";
}

// The mushaf number of the ayah at place `k` of the surah being recited.
const numAt = (k) => current.ayahs[k - 1]?.ayah ?? k;

function showRecordButton() {
  const n = current.ayahs.length;
  $("recite-progress").textContent = current.from > 1 ? BATTLE.progressFrom(numAt(current.from), numAt(n)) : BATTLE.progress(n);
  $("btn-record").textContent = current.from > 1 ? BATTLE.recordFrom(numAt(current.from)) : BATTLE.record;
  $("btn-record").disabled = false;
}

/** Open (without a verdict yet) every hidden word up to and including word `upTo`. */
function openUpTo(upTo) {
  let k = 0;
  for (const span of wordSpans(true)) {
    if (Number(span.dataset.i) > upTo) break;
    if (!span.classList.contains("blank")) continue;
    span.className = "w open pop";
    span.style.animationDelay = `${k * 70}ms`;
    k += 1;
  }
  showHint();
  const lastOpen = wordSpans(true).filter((sp) => !sp.classList.contains("blank")).at(-1);
  if (lastOpen) keepInView(lastOpen);
}

// Scroll the word box, and only the word box, so a word just opened shows.
// scrollIntoView also scrolled the panel and the page round it, which moved
// the whole text (Bayan, 11 December: keep the Quran text still).
function keepInView(span) {
  const box = $("ayah-words");
  const top = span.offsetTop - box.offsetTop, bottom = top + span.offsetHeight;
  if (top < box.scrollTop) box.scrollTop = top;
  else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
}

// While recording: one window at a time goes to the checker; a window turned
// away (busy, too many) is skipped, as the next one says the same and more.
// Each answer also tells the relay how far she has got, so a long surah can be
// handed over at the end of an ayah.
let followTimer = null;
function startFollowing() {
  const run = current;
  const relay = rec;
  let next = current.words.find((w) => w.ayah >= current.from)?.i ?? 0;
  let busy = false;
  // a piece due to be handed over, or the old stop when none can be
  const handOver = () => {
    if (rec !== relay || !recorder.recording) return true;
    if (relay.step() === "stop") {
      onRecord();
      return true;
    }
    return false;
  };
  followTimer = setInterval(async () => {
    if (!recorder.recording || current !== run || rec !== relay) return;
    if (handOver()) return;
    if (busy) return;
    busy = true;
    const at = recorder.seconds;
    try {
      const res = await follow(recorder.tail(WINDOW_S), checkerFields(run.surah), next);
      if (recorder.recording && current === run && rec === relay) {
        relay.heard(at, res.reached);
        if (res.reached >= next) {
          next = res.reached + 1;
          openUpTo(res.reached);
          shootSaid(res.reached);
        }
        handOver();
      }
    } catch {
      // skipped; the next window tries again
    } finally {
      busy = false;
    }
  }, TICK_MS);
}

// Nureen throws light at the darkness for each ayah the child is saying, as
// soon as the follow-along has heard half its words (Bayan, 9 December: with a
// real voice the follow-along may never hear an ayah's last word before Stop,
// so waiting for it threw nothing). These throws are for the eye only: the
// meter moves with them, but the ayahs count when the check after Stop passes
// them, and the darkness reaches zero only at Stop, when the last ayah wins.
function halfWordOf(ayah) {
  const ws = current.words.filter((w) => w.ayah === ayah);
  return ws.length ? ws[Math.ceil(ws.length / 2) - 1].i : -1;
}

// The meter after the light of `ayah`: every ayah up to it that has landed
// (or been thrown while she recites) has pushed its share. At Stop, the light
// of the last ayah of a finished surah takes the meter to where the surah
// leaves it: at least half or a third down (battle.js, Bayan 11 December).
function meterAt(run, ayah, final) {
  if (final && ayah >= run.ayahCount && run.done) return battle.darkness;
  const lit = new Set([...run.landed, ...current.live]);
  const n = [...lit].filter((a) => a <= ayah).length;
  return Math.max(0.5, run.from - (run.share * n) / run.ayahCount);
}

/** Words of `ayah` opened with Hint. */
function hintedIn(ayah) {
  return wordSpans().filter((sp) => Number(sp.dataset.ayah) === ayah && sp.dataset.hinted).length;
}

function shoot(ayah, delay = 0, final = false) {
  const run = battle.run;
  if (!final) current.live.add(ayah);
  const darkness = meterAt(run, ayah, final);
  const balls = ballsPerAyah(run.fresh);
  current.shotTo = Math.max(current.shotTo, ayah);
  setTimeout(() => {
    if (!battle || battle.run !== run) return;
    bus.emit("battle-shot", { ayah, balls, darkness });
    $("dark-bar").style.width = `${darkness}%`;
  }, delay);
}

// An ayah with so many words opened with Hint that it can no longer have half
// its words right without one throws nothing (Bayan, 9 December evening).
function shootSaid(reached) {
  const n = current.ayahs.length;
  let k = 0;
  for (let a = Math.max(current.shotTo, current.from - 1) + 1; a <= n && halfWordOf(a) <= reached; a++) {
    current.shotTo = Math.max(current.shotTo, a);
    const count = current.words.filter((w) => w.ayah === a).length;
    if (canStillLand(count, hintedIn(a))) shoot(a, 450 * k++);
  }
}

function stopFollowing() {
  clearInterval(followTimer);
  followTimer = null;
}

async function onRecord() {
  if (!current) return;
  if (!recorder.recording) {
    try {
      await recorder.start();
    } catch {
      $("recite-status").textContent = BATTLE.noMic;
      return;
    }
    const run = current;
    rec = new Relay({
      recorder,
      words: run.words,
      from: run.from,
      check: (audio, from) => checkSurah(audio, checkerFields(run.surah), numAt(from)),
      // a piece handed over while she goes on: its ayahs count now
      apply: (result, from, upTo) => {
        if (current !== run || !battle) return;
        const { wrong, weak } = countVerdict(run, result, from, upTo);
        relay.wrong += wrong;
        relay.weak.push(...weak);
      },
      onFail: () => abortRecording(relay, BATTLE.noChecker),
    });
    const relay = rec;
    sound.silence(true);
    bus.emit("battle-recording", true);
    $("btn-record").textContent = BATTLE.stop;
    $("btn-record").classList.add("live");
    $("recite-status").textContent = firstTime("recording") ? BATTLE.recording : BATTLE.listening;
    // a new try starts from blanks again; words opened with Hint stay open
    blankWords();
    startFollowing();
    return;
  }
  const relay = rec;
  rec = null;
  stopFollowing();
  const { wav, seconds } = await recorder.stop(relay.piece.start);
  sound.silence(false);
  bus.emit("battle-recording", false);
  $("btn-record").classList.remove("live");
  $("btn-record").disabled = true;
  const run = current;
  if (relay.handed) $("recite-status").textContent = BATTLE.checking;
  // the pieces handed over are counted first, in order
  const piece = await relay.finish();
  if (!piece || current !== run || !run) return; // could not check (abortRecording said so), or she left
  if (seconds < 0.5) {
    if (relay.handed) return pieceEnd(run, relay, [], 0);
    $("recite-status").textContent = BATTLE.tooShort;
    showRecordButton();
    return;
  }
  $("recite-status").textContent = BATTLE.checking;
  let result;
  try {
    result = await checkSurah(wav, checkerFields(run.surah), numAt(piece.from));
  } catch {
    $("recite-status").textContent = BATTLE.noChecker;
    takeBackLight();
    showRecordButton();
    return;
  }
  if (current !== run) return; // she picked another surah or left meanwhile
  const { res, wrong, weak, counted, k } = countVerdict(run, result, piece.from, null);
  if (!res.surahDone) {
    if (!counted && !relay.handed) {
      $("recite-status").textContent = BATTLE.notHeard;
      blankWords();
      showRecordButton();
      return;
    }
    return pieceEnd(run, relay, weak, wrong);
  }
  const allWrong = wrong + relay.wrong;
  const allWeak = [...relay.weak, ...weak];
  $("recite-status").textContent = (allWrong ? BATTLE.rightWithMistakes(allWrong) : allWeak.length ? BATTLE.done : BATTLE.right) + weakNote(allWeak);
  $("btn-record").textContent = BATTLE.record; // finished: the button rests, greyed out
  const thisBattle = battle;
  setTimeout(() => {
    // the child may have picked another surah or left in the meantime
    if (battle !== thisBattle) return;
    if (res.won) return winBattle();
    if (current !== run) return;
    $("pick-title").textContent = BATTLE.pickAgain;
    showSurahList();
  }, Math.max(1800, 450 * k + 900));
}

// She stopped before the end of the surah: she goes on from the first ayah she
// did not reach, and the words after it are hidden again.
function pieceEnd(run, relay, weak, wrong) {
  const allWeak = [...relay.weak, ...weak];
  $("recite-status").textContent = BATTLE.goOn(numAt(run.from), wrong + relay.wrong) + weakNote(allWeak);
  blankWords();
  showRecordButton();
}

// The light thrown while she recited that no check has counted goes back.
function takeBackLight() {
  current.shotTo = current.from - 1;
  current.live.clear();
  bus.emit("battle-hit", battle.darkness, 0);
  showDarkness();
}

// The microphone went away or a piece could not be checked: the recording
// stops, the pieces already handed over still count, and she presses again
// from where they got to.
async function abortRecording(relay, text) {
  const run = relay === rec ? current : null;
  if (relay === rec) {
    rec = null;
    stopFollowing();
    await recorder.stop();
    sound.silence(false);
    bus.emit("battle-recording", false);
    $("btn-record").classList.remove("live");
  }
  // the pieces already sent are still counted; nothing after this one is
  await relay.chain;
  relay.failed ??= new Error(text);
  if (!current || (run && current !== run)) return;
  $("recite-status").textContent = text;
  takeBackLight();
  showRecordButton();
}

/**
 * Count the checker's verdict on a piece of the recording checked from ayah
 * place `from`. `upTo` is the last ayah of a piece handed over while she goes
 * on (only ayahs `from` to `upTo` count, and the meter and the words after
 * stay as they are); null for the piece at Stop.
 */
function countVerdict(run, result, from, upTo) {
  const final = upTo == null;
  const inPiece = (a) => a >= from && (final || a <= upTo);
  // every word pops up, one after another in reading order; a word the
  // checker gave no verdict for counts as missed
  const verdict = new Map(result.words.map((w) => [w.index, w.status]));
  wordSpans()
    .filter((span) => inPiece(Number(span.dataset.ayah)))
    .forEach((span, k) => {
      const status = verdict.get(Number(span.dataset.i)) ?? "missed";
      span.className = `w pop ${status}`;
      span.style.animationDelay = `${Math.min(k, 30) * 50}ms`;
    });
  showHint();
  // No reciting again after a mistake (Bayan, 9 December): every ayah up to the
  // last one she was heard saying counts, mistakes and all. An ayah counts as
  // heard when at least one of its words is right. Each wrong or missed word is
  // a mistake: the ground cracks a little more and the surah pays fewer stars.
  // Only when she stopped before the end does she go on, from the first ayah
  // she did not reach. A piece handed over counts every ayah she finished in it.
  const statusOf = (w) => verdict.get(w.i) ?? "missed";
  const hinted = new Set(wordSpans().filter((sp) => sp.dataset.hinted).map((sp) => Number(sp.dataset.i)));
  const part = run.words.filter((w) => inPiece(w.ayah));
  const lastHeard = final ? part.filter((w) => statusOf(w) === "correct").at(-1)?.ayah ?? from - 1 : upTo;
  const counted = part.filter((w) => w.ayah <= lastHeard);
  const right = counted.filter((w) => statusOf(w) === "correct").length;
  const clean = counted.filter((w) => statusOf(w) === "correct" && !hinted.has(w.i)).length;
  wordsChecked(battle, right, counted.length, clean);
  if (counted.length > right) bus.emit("battle-mistakes", battle.mistakes);
  // An ayah's light counts only when at least half its words were right
  // without a hint (Bayan, 9 December evening).
  const lands = (a) => ayahLands(run.words.filter((w) => w.ayah === a).map((w) => ({ correct: statusOf(w) === "correct", hinted: hinted.has(w.i) })));
  const weak = [];
  let res = { surahDone: false, won: false };
  for (let a = from; a <= lastHeard; a++) {
    const hit = lands(a);
    if (!hit) weak.push(a);
    res = ayahRecited(battle, state.world, hit);
  }
  // light thrown while she recited for an ayah that did not land, or (at Stop)
  // that the check did not hear; light for the ayahs after a piece handed over stays
  const takeBack = [...current.live].some((a) => (final && a > lastHeard) || weak.includes(a));
  const thrownTo = final ? Math.min(current.shotTo, lastHeard) : current.shotTo;
  for (const a of [...current.live]) if (final || a <= lastHeard) current.live.delete(a);
  if (takeBack) bus.emit("battle-hit", meterAt(battle.run, thrownTo, false), 0);
  if (final) current.shotTo = Math.min(current.shotTo, lastHeard);
  // light for the ayahs she said well that the follow-along had not reached
  let k = 0;
  for (let a = Math.max(current.shotTo, from - 1) + 1; a <= lastHeard; a++) {
    if (weak.includes(a)) current.shotTo = a;
    else shoot(a, 450 * k++, true);
  }
  if (res.surahDone) persist();
  if (final) {
    const thisBattle = battle;
    setTimeout(() => {
      if (battle !== thisBattle || current !== run) return;
      showDarkness();
      // a finished surah always moves the darkness, even when its last ayah threw no light
      if (res.surahDone && !res.won) bus.emit("battle-hit", battle.darkness, 0);
    }, 450 * k);
  }
  run.from = Math.max(run.from, lastHeard + 1);
  return { res, wrong: counted.length - right, weak, counted: counted.length, k };
}
$("btn-record").onclick = onRecord;

const weakNote = (weak) => (weak.length ? ` ${BATTLE.weak(weak.map(numAt))}` : "");
$("btn-other-surah").onclick = () => {
  if (!recorder.recording) showSurahList();
};

// Hint, kept simple (Bayan, 9 December): it opens the next hidden word in its
// own slot, in Arabic with the sounds in English letters under it, and shows
// nothing in the battle view. With no hidden word left it has nothing to open.
function showHint() {
  $("btn-hint").disabled = !current || !wordSpans(true).some((span) => span.classList.contains("blank"));
}

$("btn-hint").onclick = () => {
  if (!current) return;
  const next = wordSpans(true).find((span) => span.classList.contains("blank"));
  if (!next) return showHint();
  const w = current.words[Number(next.dataset.i)];
  next.dataset.hinted = "1";
  next.dataset.tr = simple(w.translit);
  next.className = "w hinted pop";
  battle.hints += 1;
  showHint();
};

const WIN_CARD_MS = 4000;
function winBattle() {
  const stars = reward(battle);
  // the whole map open: the desert, then the worlds round it, to the border
  const full = isFull(state.world.land) && outerFull(state.world.land);
  state.world.stars += stars;
  // a battle won: back to the normal 7 minutes, and leaving is allowed again
  battleWon(state.world);
  locked = false;
  // every battle won pushes the land out a strip on the side the lantern was
  // taken from (land.js), and a lantern is born for each 5% of the map opened;
  // once the desert is full the land grows on into the mushroom and shipwreck worlds
  if (!full) {
    const land = state.world.land;
    const before = { rects: land.rects.slice(), outer: land.outer && land.outer.slice() };
    growAny(land, state.world.captureSide);
    scatterNewLand(state.world, before, state.world.land);
    bornLanterns(state.world, Date.now());
  }
  persist();
  showGrowth();
  bus.emit("battle-won");
  sound.effect("cash", 0.8);
  // three times replaces double for a new surah that is also the surah of the day
  const doubled = battle.earned.some((e) => e.fresh && !e.daily);
  const tripled = battle.earned.some((e) => e.daily);
  $("win-text").textContent = full ? BATTLE.winTop(stars, doubled, tripled) : BATTLE.win(stars, doubled, tripled);
  // the card waits while the last mist clears and she walks home across the bridge (BattleScene.onWon)
  setTimeout(() => ($("win").hidden = false), WIN_CARD_MS);
}

$("btn-win-close").onclick = () => {
  $("win").hidden = true;
  endBattle(true);
};

function endBattle(wonIt) {
  rec = null; // a piece still being checked no longer counts (current is gone)
  if (recorder.recording) {
    stopFollowing();
    recorder.stop();
    sound.silence(false);
  }
  const left = current ?? lastSurah;
  paused = !wonIt && battle ? { battle, current: left && { ...left } } : null;
  if (paused) {
    battleLeft(state.world);
    persist();
  }
  lastSurah = null;
  showBattleButton();
  game.scene.stop("battle");
  game.scene.wake("city");
  $("battle-panel").hidden = true;
  document.body.classList.remove("battle-mode");
  $("btn-battle").hidden = false;
  state.mode = "city";
  placeHud();
  measureBar();
  battle = null;
  current = null;
  if (wonIt) bus.emit("land-grew");
  bus.emit("battle-over", wonIt);
  sound.city(0);
}

// ---------- welcome and How to play ----------
// A new game opens on one welcome panel with a Start! button (Bayan, 11
// December); How to play, from its button, shows the five pages of the rules.
let page = 0;
let pages = HOW_TO_PLAY;
function openTutorial(welcome = false) {
  const w = TUTORIAL.welcome;
  openPages(welcome ? [{ img: "/assets/ui/lantern_icon.png", title: w.title, text: w.text, next: w.button }] : HOW_TO_PLAY, welcome ? "welcome-start" : "tutorial-next");
}
// the welcome, How to play and the tutorial's panels share one card
function openPages(list, testid) {
  sound.hold(true);
  page = 0;
  pages = list;
  $("tut-next").dataset.testid = testid;
  $("tut-dots").hidden = list.length < 2;
  showPage();
  $("tutorial").hidden = false;
}
function closePages() {
  $("tutorial").hidden = true;
  stopReading();
  // the music starts only now, after the welcome
  if (state.mode === "city") sound.city(0);
  sound.hold(false);
}
function showPage() {
  stopReading();
  const p = pages[page];
  $("tut-img").src = p.img;
  $("tut-title").textContent = p.title;
  $("tut-title").hidden = !p.title;
  $("tut-text").textContent = p.text;
  $("tut-next").textContent = p.next ?? (page === pages.length - 1 ? "Let's build" : TUTORIAL_NEXT);
  $("tut-back").style.visibility = page ? "visible" : "hidden";
  $("tut-dots").textContent = pages.map((_, i) => (i === page ? "●" : "○")).join(" ");
}
$("tut-next").onclick = () => {
  sound.unlock();
  if (page < pages.length - 1) {
    page += 1;
    showPage();
    return;
  }
  if (tipOpen) return closeTip(true);
  closePages();
  if (!state.world.tutorialDone) {
    state.world.tutorialDone = true;
    persist();
  }
};
$("tut-back").onclick = () => {
  page = Math.max(0, page - 1);
  showPage();
};

// ---------- start ----------
showBattleButton();
showSoundButton();
placeHud();
renderInventory();
showStars();
if (!state.world.tutorialDone) openTutorial(true);
// back in a town with more Nureens than room in its houses: a few words say a house is needed
setTimeout(() => {
  const out = homeless();
  if (out && tipsOn() && canShowTip()) toast(MSG.needHouse(out), 4000);
}, 2500);

// Prayer times: the countdown in the bar, the call to prayer and the Nureens' rows (prayerUi.js)
const prayerUi = initPrayer({ bus, state, sound, city: () => game.scene.getScene("city"), toast, judge: DEMO });

// For the browser test: read the state and speed up a capture.
window.__game = {
  prayer: prayerUi,
  prayerScene: () => game.scene.getScene("city").prayer,
  state,
  sound,
  bus,
  game,
  minimap,
  city: () => game.scene.getScene("city"),
  camera: () => game.scene.getScene("city").cameras.main,
  res: RES,
  // the recording's hand-over numbers, so a browser test can make them short
  handover: HANDOVER,
  // the recording now, for the browser test
  relay: () => rec,
  // the zoom as the child sees it, in CSS pixels for each world pixel
  zoom: () => game.scene.getScene("city").cameras.main.zoom / RES,
  battle: () => battle,
  darkness: DARKNESS,
  leave: LEAVE,
  centreOnCell: (c, r) => game.scene.getScene("city").centreOnCell(c, r),
  items: ITEMS,
  land: { openRect, isOpen },
  worldAt,
  // the four lines between the worlds, for the browser test of their smooth edges
  edges: EDGES,
  newWorldsOpen: () => newWorldsOpen(state.world.land),
  worldsSeen: () => worldsSeen,
  shopWorld: () => shopWorld,
  blockedCells: (opts) => [...blockedCells(state.world, opts)],
  doors: () => state.world.items.map((it) => doorOf(it)).filter(Boolean).map((d) => d.door.join(",")),
  doorOf: (it) => doorOf(it),
  placeProblem: (kind, c, r) => placeProblem(state.world, kind, c, r),
  // each prayer space's rugs, [[id, [{ col, row, dx, imam }]], ...], for the browser test
  spaces: () => [...spaceRugs(state.world)].map(([id, rugs]) => [id, rugs.map(({ col, row, dx, imam }) => ({ col, row, dx, imam }))]),
  // whatever covers a cell, base or picture (null when the cell is bare)
  itemAt: (c, r) => itemAt(state.world, c, r),
  // centre of a grid cell on screen, for clicking on the map
  cellToScreen(c, r) {
    const cam = game.scene.getScene("city").cameras.main;
    const wx = (c + 0.5) * 64, wy = (r + 0.5) * 64;
    return { x: ((wx - cam.worldView.x) * cam.zoom) / RES, y: ((wy - cam.worldView.y) * cam.zoom) / RES };
  },
};
