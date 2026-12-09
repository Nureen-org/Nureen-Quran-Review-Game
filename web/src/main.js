// Starts the game and runs the page's controls: build bar, stars, battle panel, tutorial.
import Phaser from "phaser";
import "./style.css";
import quran from "../../data/quran_text.json";
import { CityScene } from "./scenes/CityScene.js";
import { BattleScene } from "./scenes/BattleScene.js";
import { bus, state, persist, layout } from "./state.js";
import { ITEMS, TABS as TAB_ORDER, itemsInTab } from "./logic/catalogue.js";
import { place, placeProblem, removeAt, moveItem } from "./logic/grid.js";
import { maxLevel } from "./logic/land.js";
import { newHistory, remember, undo } from "./logic/undo.js";
import { ayahRecited, isNew, newBattle, reward, startSurah } from "./logic/battle.js";
import { simple } from "./logic/translit.js";
import { scatterNewLand } from "./logic/scatter.js";
import { Minimap } from "./minimap.js";
import { Sound } from "./audio.js";
import { Recorder, check } from "./checker.js";
import { TUTORIAL, TUTORIAL_NEXT, TABS, MSG, BATTLE, SOUND } from "./copy.js";

const $ = (id) => document.getElementById(id);
const sound = new Sound();
const SURAHS = [1, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114];

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#1d1626",
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  scene: [CityScene, BattleScene],
});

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

// In a battle the bar keeps only the stars, How to play and Sound at the
// bottom right; the battle panel fills the rest of the bottom.
function fitBattlePanel() {
  if (state.mode !== "battle") return;
  const left = $("bar").getBoundingClientRect().left;
  $("battle-panel").style.right = `${window.innerWidth - left + 10}px`;
}
window.addEventListener("resize", fitBattlePanel);

// ---------- toast ----------
let toastTimer = null;
function toast(text) {
  const el = $("toast");
  el.textContent = MSG[text] ?? text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
bus.on("toast", toast);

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
}

// ---------- build bar ----------
let tab = "buildings";

function setTool(tool) {
  state.tool = tool;
  bus.emit("tool-changed"); // redraws the bar and sets the pointer
  if (tool?.type === "shovel") toast("shovelOn");
  else if (tool?.type === "place") toast(MSG.placeOn(ITEMS[tool.kind].name));
  else if (tool?.type === "move") toast(MSG.moveOn(ITEMS[tool.kind].name));
}

function itemImage(it) {
  return it.flat ? `/assets/tiles/${it.sprite}.png` : `/assets/props/${it.sprite}.png`;
}

function renderInventory() {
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
      tab = t;
      renderInventory();
    };
    tabs.append(b);
  }
  const items = document.querySelector("#inventory .items");
  items.innerHTML = "";
  for (const it of itemsInTab(tab)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "item";
    b.dataset.testid = `item-${it.kind}`;
    const selected = state.tool?.type === "place" && state.tool.kind === it.kind;
    b.classList.toggle("selected", selected);
    b.classList.toggle("dear", state.world.stars < it.price);
    b.innerHTML = `<img alt="" src="${itemImage(it)}"><span class="name"></span><span class="price"><img alt="" src="/assets/ui/star.png">${it.price}</span>`;
    b.querySelector(".name").textContent = it.name;
    b.onclick = () => {
      if (selected) return setTool(null);
      if (state.world.stars < it.price) toast("noStars");
      setTool({ type: "place", kind: it.kind });
    };
    items.append(b);
  }
  $("btn-shovel").classList.toggle("selected", state.tool?.type === "shovel");
  $("btn-shovel").setAttribute("aria-pressed", String(state.tool?.type === "shovel"));
}

// The shovel pointer follows the tool, however it was cleared (Esc, a right
// click, the shovel button, or a capture taking the tool away).
function showShovelCursor() {
  document.body.classList.toggle("shovel-mode", state.tool?.type === "shovel");
}
bus.on("tool-changed", showShovelCursor);
bus.on("tool-changed", renderInventory);

$("btn-shovel").onclick = () => setTool(state.tool?.type === "shovel" ? null : { type: "shovel" });
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.tool) setTool(null);
});
window.addEventListener("contextmenu", (e) => {
  if (state.tool) {
    e.preventDefault();
    setTool(null);
  }
});

bus.on("cell-clicked", (c, r) => {
  const tool = state.tool;
  if (!tool) return;
  if (tool.type === "place") {
    const res = place(state.world, tool.kind, c, r);
    if (!res.ok) {
      toast({ stars: "noStars", dark: "dark", taken: "taken" }[res.problem] ?? "taken");
      return;
    }
    sound.effect("coin", 0.7);
    remember(history, { type: "place", id: res.item.id });
    persist();
  } else if (tool.type === "move") {
    const res = moveItem(state.world, tool.id, c, r);
    if (!res.ok) {
      toast({ dark: "dark", taken: "taken" }[res.problem] ?? "taken");
      return;
    }
    sound.effect("coin", 0.4);
    remember(history, { type: "move", id: tool.id, from: res.from, to: [c, r] });
    setTool(null);
    persist();
  } else if (tool.type === "shovel") {
    const res = removeAt(state.world, c, r);
    if (!res.ok) return toast("nothingToDig");
    if (res.refund > 0) sound.effect("cash", 0.6);
    toast(MSG.refund(res.refund));
    remember(history, { type: "dig", item: { ...res.item }, refund: res.refund });
    persist();
  }
});

// Undo takes back the last place, move or dig, up to UNDO_DEPTH steps. The
// steps live in memory only; each undo saves the world like any other change.
const history = newHistory();
function showUndo() {
  $("btn-undo").disabled = history.length === 0;
}
$("btn-undo").onclick = () => {
  if (state.mode !== "city") return;
  if (state.tool) setTool(null);
  const res = undo(history, state.world);
  if (res.ok) {
    sound.effect("coin", 0.4);
    toast("undone");
    persist();
  } else if (res.problem !== "empty") {
    toast({ taken: "undoTaken", dark: "undoTaken", stars: "undoStars" }[res.problem] ?? "undoGone");
  }
  showUndo();
};
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && state.mode === "city") {
    e.preventDefault();
    $("btn-undo").click();
  }
});

// A tap on something already placed picks it up; it follows the pointer and a
// second tap puts it down. Esc, a right click or a capture leaves it where it was.
bus.on("item-picked", (id) => {
  const it = state.world.items.find((x) => x.id === id);
  if (it && !state.tool) setTool({ type: "move", id, kind: it.kind });
});

bus.on("world-changed", () => {
  showStars();
  showUndo();
  renderInventory();
});
bus.on("dark-mix", (mix) => sound.city(mix));

// ---------- bar buttons ----------
$("btn-battle").onclick = () => {
  sound.unlock();
  bus.emit("start-capture");
};
$("btn-help").onclick = () => openTutorial();
$("btn-sound").onclick = () => {
  sound.unlock();
  sound.setEnabled(!sound.enabled);
  $("btn-sound").textContent = sound.enabled ? SOUND.on : SOUND.off;
  $("btn-sound").setAttribute("aria-pressed", String(sound.enabled));
};
document.addEventListener("pointerdown", () => sound.unlock(), { once: true });

// All sound stops when the child leaves the page (another tab, another app,
// the phone's home screen) and comes back when she returns.
function away() {
  return document.visibilityState === "hidden" || !document.hasFocus();
}
document.addEventListener("visibilitychange", () => sound.suspend(away()));
window.addEventListener("pagehide", () => sound.suspend(true));
window.addEventListener("pageshow", () => sound.suspend(away()));
window.addEventListener("blur", () => sound.suspend(true));
window.addEventListener("focus", () => sound.suspend(away()));

// ---------- capture and battle ----------
let battle = null;
let current = null; // { surah, index, ayahs }; the rules keep their own count in battle.run
let hintIndex = 0; // for the cloud once every word is showing
const recorder = new Recorder();

bus.on("capture-begun", () => {
  sound.quiet();
  $("btn-battle").hidden = true;
});

bus.on("captured", (tint) => {
  state.captive = tint;
  toast("captured");
  const siren = sound.effect("siren", 0.55);
  setTimeout(() => {
    if (siren) siren.pause();
    startBattle();
  }, 2600);
});

function startBattle() {
  state.mode = "battle";
  battle = newBattle(state.world);
  game.scene.sleep("city");
  game.scene.start("battle");
  sound.battle();
  document.body.classList.add("battle-mode");
  $("battle-panel").hidden = false;
  fitBattlePanel();
  $("pick-title").textContent = BATTLE.pick;
  showDarkness();
  showSurahList();
}

function showDarkness() {
  $("dark-bar").style.width = `${battle.darkness}%`;
}

function showSurahList() {
  current = null;
  $("surah-pick").hidden = false;
  $("recite").hidden = true;
  const list = $("surah-list");
  list.innerHTML = "";
  for (const s of SURAHS) {
    const info = quran.surahs[String(s)];
    const b = document.createElement("button");
    b.type = "button";
    b.className = "surah";
    b.dataset.testid = `surah-${s}`;
    const fresh = isNew(state.world, s);
    b.innerHTML = `<span class="sname"></span><span class="sar" lang="ar"></span><span class="tag ${fresh ? "new" : "half"}"></span>`;
    b.querySelector(".sname").textContent = `${s}. ${info.name_simple}`;
    b.querySelector(".sar").textContent = info.name_arabic;
    b.querySelector(".tag").textContent = fresh ? BATTLE.tagNew : BATTLE.tagHalf;
    b.onclick = () => pickSurah(s);
    list.append(b);
  }
  const leave = document.createElement("button");
  leave.type = "button";
  leave.className = "link leave";
  leave.textContent = BATTLE.leave;
  leave.onclick = () => endBattle(false);
  list.append(leave);
}

function pickSurah(s) {
  const ayahs = quran.surahs[String(s)].ayahs;
  const before = battle.darkness;
  startSurah(battle, state.world, s, ayahs.length);
  // a surah left part way gives its push back
  if (battle.darkness !== before) bus.emit("battle-hit", battle.darkness, 0);
  showDarkness();
  current = { surah: s, index: 0, ayahs };
  $("surah-pick").hidden = true;
  $("recite").hidden = false;
  $("recite-surah").textContent = `${s}. ${quran.surahs[String(s)].name_simple}`;
  showAyah();
}

// Word popup, as in the Nureen app: the ayah's words start hidden, each a blank
// slot the width of its word, in reading order (the box is right to left).
// Hint opens the next hidden word. The checker judges the whole ayah at once,
// so after a check every word pops up coloured by its verdict.
function wordSpans() {
  return [...$("ayah-words").querySelectorAll(".w")];
}

function blankWords() {
  for (const span of wordSpans()) {
    span.className = span.dataset.hinted ? "w hinted" : "w blank";
    span.style.animationDelay = "";
  }
}

function showAyah() {
  const a = current.ayahs[current.index];
  hintIndex = 0;
  $("recite-progress").textContent = BATTLE.progress(current.index + 1, current.ayahs.length);
  const box = $("ayah-words");
  box.innerHTML = "";
  a.words.forEach((w, i) => {
    const span = document.createElement("span");
    span.className = "w blank";
    span.dataset.i = String(i);
    span.textContent = w.uthmani;
    box.append(span, " ");
  });
  $("recite-status").textContent = BATTLE.popup;
  $("btn-record").textContent = BATTLE.record;
  $("btn-record").disabled = false;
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
    sound.silence(true);
    bus.emit("battle-recording", true);
    $("btn-record").textContent = BATTLE.stop;
    $("btn-record").classList.add("live");
    $("recite-status").textContent = BATTLE.recording;
    // a new try starts from blanks again; words opened with Hint stay open
    blankWords();
    return;
  }
  const blob = await recorder.stop();
  sound.silence(false);
  bus.emit("battle-recording", false);
  $("btn-record").classList.remove("live");
  $("btn-record").textContent = BATTLE.record;
  $("btn-record").disabled = true;
  $("recite-status").textContent = BATTLE.checking;
  const a = current.ayahs[current.index];
  let result;
  try {
    result = await check(blob, current.surah, a.ayah);
  } catch {
    $("recite-status").textContent = BATTLE.noChecker;
    $("btn-record").disabled = false;
    return;
  }
  // every word pops up, one after another in reading order; a word the
  // checker gave no verdict for counts as missed
  const verdict = new Map(result.words.map((w) => [w.index, w.status]));
  wordSpans().forEach((span, i) => {
    const status = verdict.get(Number(span.dataset.i)) ?? "missed";
    span.className = `w pop ${status}`;
    span.style.animationDelay = `${i * 70}ms`;
  });
  if (!result.passed) {
    battle.mistakes += 1;
    bus.emit("battle-miss");
    $("recite-status").textContent = BATTLE.wrong;
    $("btn-record").disabled = false;
    return;
  }
  const res = ayahRecited(battle, state.world);
  bus.emit("battle-hit", battle.darkness, res.surahDone ? 4 : 3);
  showDarkness();
  $("recite-status").textContent = BATTLE.right;
  current.index += 1;
  const surahDone = res.surahDone;
  const thisBattle = battle, thisRun = current;
  setTimeout(() => {
    // the child may have picked another surah or left in the meantime
    if (battle !== thisBattle) return;
    if (res.won) return winBattle();
    if (current !== thisRun) return;
    if (surahDone) {
      $("pick-title").textContent = BATTLE.pickAgain;
      showSurahList();
    } else showAyah();
  }, 1500);
}
$("btn-record").onclick = onRecord;
$("btn-other-surah").onclick = () => {
  if (!recorder.recording) showSurahList();
};

// Hint: opens the next hidden word in the ayah and shows it in the cloud, which
// then puffs away; a new cloud comes back after half a second. Once every word
// is showing, the cloud goes through the words in turn as before.
$("btn-hint").onclick = () => {
  if (!current) return;
  const words = current.ayahs[current.index].words;
  const next = wordSpans().find((span) => span.classList.contains("blank"));
  let w;
  if (next) {
    w = words[Number(next.dataset.i)];
    next.dataset.hinted = "1";
    next.className = "w hinted pop";
  } else {
    w = words[hintIndex % words.length];
    hintIndex += 1;
  }
  battle.hints += 1;
  $("hint-ar").textContent = w.uthmani;
  $("hint-tr").textContent = simple(w.translit);
  const cloud = $("hint-cloud");
  $("btn-hint").hidden = true;
  cloud.hidden = false;
  cloud.classList.remove("puff");
  void cloud.offsetWidth;
  cloud.classList.add("grow");
  setTimeout(() => {
    cloud.classList.remove("grow");
    cloud.classList.add("puff");
    setTimeout(() => {
      cloud.hidden = true;
      cloud.classList.remove("puff");
      setTimeout(() => ($("btn-hint").hidden = false), 500);
    }, 600);
  }, 2600);
};

function winBattle() {
  const stars = reward(battle);
  const grew = state.world.landLevel < maxLevel();
  state.world.stars += stars;
  if (grew) {
    state.world.landLevel += 1;
    scatterNewLand(state.world, state.world.landLevel - 1, state.world.landLevel);
  }
  persist();
  bus.emit("battle-won");
  sound.effect("cash", 0.8);
  $("win-text").textContent = grew ? BATTLE.win(stars, battle.newSurahs.length) : BATTLE.winTop(stars);
  setTimeout(() => ($("win").hidden = false), 1200);
}

$("btn-win-close").onclick = () => {
  $("win").hidden = true;
  endBattle(true);
};

function endBattle(wonIt) {
  game.scene.stop("battle");
  game.scene.wake("city");
  $("battle-panel").hidden = true;
  document.body.classList.remove("battle-mode");
  $("btn-battle").hidden = false;
  state.mode = "city";
  measureBar();
  battle = null;
  current = null;
  if (wonIt) bus.emit("land-grew");
  bus.emit("battle-over", wonIt);
  sound.city(0);
}

// ---------- tutorial ----------
let page = 0;
function openTutorial() {
  sound.hold(true);
  page = 0;
  showPage();
  $("tutorial").hidden = false;
}
function showPage() {
  const p = TUTORIAL[page];
  $("tut-img").src = p.img;
  $("tut-title").textContent = p.title;
  $("tut-text").textContent = p.text;
  $("tut-next").textContent = p.next ?? TUTORIAL_NEXT;
  $("tut-back").style.visibility = page ? "visible" : "hidden";
  $("tut-dots").textContent = TUTORIAL.map((_, i) => (i === page ? "●" : "○")).join(" ");
}
$("tut-next").onclick = () => {
  sound.unlock();
  if (page < TUTORIAL.length - 1) {
    page += 1;
    showPage();
    return;
  }
  $("tutorial").hidden = true;
  if (!state.world.tutorialDone) {
    state.world.tutorialDone = true;
    persist();
  }
  // the music starts only now, after the tutorial
  if (state.mode === "city") sound.city(0);
  sound.hold(false);
};
$("tut-back").onclick = () => {
  page = Math.max(0, page - 1);
  showPage();
};

// ---------- start ----------
renderInventory();
showStars();
if (!state.world.tutorialDone) openTutorial();

// For the browser test: read the state and speed up a capture.
window.__game = {
  state,
  sound,
  bus,
  game,
  minimap,
  city: () => game.scene.getScene("city"),
  camera: () => game.scene.getScene("city").cameras.main,
  centreOnCell: (c, r) => game.scene.getScene("city").centreOnCell(c, r),
  placeProblem: (kind, c, r) => placeProblem(state.world, kind, c, r),
  // centre of a grid cell on screen, for clicking on the map
  cellToScreen(c, r) {
    const cam = game.scene.getScene("city").cameras.main;
    const wx = (c + 0.5) * 64, wy = (r + 0.5) * 64;
    return { x: (wx - cam.worldView.x) * cam.zoom, y: (wy - cam.worldView.y) * cam.zoom };
  },
};
