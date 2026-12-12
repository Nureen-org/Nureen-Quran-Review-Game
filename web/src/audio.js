// Music and sound effects. Browsers only allow sound after a click, so
// unlock() runs from the tutorial's first button (or any first click).
// No music plays while the tutorial is open (hold), and all sound stops while
// the page is hidden or the window has lost focus (suspend).

const BASE = "/assets/sounds/";
const MUSIC_VOL = { nasheed: 0.45, mushroom: 0.45, shipwreck: 0.45 };
// The calm sounds of the bridge through the fog (Bayan, 12 December), for when
// she sends them: the fog coming close to a lantern in the town, a stone of
// the bridge settling, flowers growing and Nureen walking home. Each plays only
// if its file is in public/assets/sounds; vite.config.js lists the ones there
// when the game is built or served, so a missing one is never fetched.
export const CALM_SOUNDS = ["fog_wind", "stone", "flowers", "walk_home"];
// the town's own sounds: the shovel digging, the coin when stars are spent, the cash when they are earned
const TOWN_SOUNDS = ["shovel", "coin", "cash"];
const CALM_PRESENT = new Set(typeof __CALM_SOUNDS__ !== "undefined" ? __CALM_SOUNDS__ : []);
// Each world's song in the town (Bayan, 10 December 22:53: each world has its
// own anasheed): the desert keeps its nasheed. The song of the world that fills
// most of the view plays, crossfading over about SONG_FADE_S seconds.
const SONGS = { desert: "nasheed", mushroom: "song_mushroom", shipwreck: "autumn_song" };
const SONG_FADE_S = 2.5;
const ADHAN_VOL = 0.8;

function make(name, loop) {
  const a = new Audio(BASE + name + ".mp3");
  a.loop = loop;
  a.preload = "auto";
  a.volume = 0;
  return a;
}

export class Sound {
  constructor() {
    this.enabled = true;
    // the digging, spending and earning sounds stay quiet so nothing plays over
    // the music (Bayan, 12 December 20:36, after Salim: no two sounds at once;
    // "Nada loves the music so that is important to keep"); true brings them back
    this.townSounds = false;
    this.unlocked = false;
    this.music = { nasheed: make("nasheed", true) };
    this.target = { nasheed: 0 };
    // how much of the town's music is each world's song; the desert's alone until a new world opens
    this.world = "desert";
    this.mix = { desert: 1, mushroom: 0, shipwreck: 0 };
    this.silenced = false; // while the child recites
    this.held = false; // while the tutorial is open
    this.suspended = false; // while the child is away from the page
    this.adhanOn = false; // while the call to prayer plays: no music
    this.praying = false; // while the Nureens pray, until Finished praying: no music (Bayan, 11 December)
    this.speaking = false; // while a text is read aloud: no music under the voice
    this.adhanAudio = null;
    this.effects = new Set(); // effects still playing, so they can be stopped
    // the shovel and the stars are loaded at the start, so each plays the
    // moment it is wanted (a phone fetching it only then started it late), and
    // so is the fog's soft wind when its file is there
    this.ready = { shovel: make("shovel", false), cash: make("cash", false) };
    if (CALM_PRESENT.has("fog_wind")) this.ready.fog_wind = make("fog_wind", false);
    setInterval(() => this.step(), 50);
  }

  /** The tutorial is open: no music until it closes. */
  hold(on) {
    this.held = on;
    this.step();
  }

  /** Away from the page: everything stops at once; music comes back on return. */
  suspend(on) {
    if (on === this.suspended) return;
    this.suspended = on;
    if (on) {
      for (const a of Object.values(this.music)) a.pause();
      for (const a of this.effects) a.pause();
      this.effects.clear();
      this.adhanAudio?.pause();
    } else if (this.adhanOn && this.adhanAudio?.paused) this.adhanAudio.play().catch(() => {});
    this.step();
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    // started inside the click, which some browsers need before they allow
    // music later; paused again straight away if music is not wanted yet
    for (const a of Object.values(this.music)) {
      a.play().then(() => (this.held || this.suspended || this.quietNow()) && a.pause()).catch(() => {});
    }
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) this.stopAdhan();
  }

  /**
   * The call to prayer (Bayan, 11 December): the music stops while it plays and
   * comes back when it ends. Only with the sound on; returns whether it started.
   * `maxMs` plays just the start of it with a fade out (the demo link), and
   * `onEnd` runs when it ends or is stopped. The recording is "call to prayer" by
   * ejaz215 (Freesound), CC BY 3.0, via Wikimedia Commons (CREDITS.md). Safari
   * plays the .m4a; the original .ogg is kept for a browser without AAC.
   */
  adhan({ maxMs = 0, onEnd = null } = {}) {
    this.stopAdhan();
    if (!this.enabled || !this.unlocked || this.suspended) return false;
    const a = this.adhanElement();
    try {
      a.currentTime = 0;
    } catch {
      // not loaded yet: it starts from the beginning anyway
    }
    a.muted = false;
    a.volume = ADHAN_VOL;
    this.adhanAudio = a;
    this.adhanOn = true;
    this.adhanEnd = onEnd;
    const finish = () => {
      if (this.adhanAudio !== a) return;
      a.onended = a.onerror = null;
      this.adhanAudio = null;
      this.adhanOn = false;
      clearInterval(this.adhanFade);
      const done = this.adhanEnd;
      this.adhanEnd = null;
      this.step();
      if (done) done();
    };
    a.onended = finish;
    a.onerror = finish;
    a.play().catch(finish);
    if (maxMs > 0) {
      const fadeMs = Math.min(2000, maxMs / 2);
      this.adhanFade = setInterval(() => {
        const left = maxMs - a.currentTime * 1000;
        if (left <= 0) return (a.pause(), finish());
        a.volume = Math.max(0, Math.min(ADHAN_VOL, (left / fadeMs) * ADHAN_VOL));
      }, 100);
    }
    this.step();
    return true;
  }

  /** The one audio element the call to prayer plays on: made once, so it can be started inside a tap (a phone allows sound only from a tap). */
  adhanElement() {
    if (!this.adhanEl) {
      const probe = new Audio();
      const aac = probe.canPlayType('audio/mp4; codecs="mp4a.40.2"') || probe.canPlayType("audio/aac");
      this.adhanEl = new Audio(BASE + (aac ? "adhan.m4a" : "adhan.ogg"));
      this.adhanEl.preload = "none";
    }
    return this.adhanEl;
  }

  /** Started and stopped once inside a tap, silently, so the call to prayer can start later with no tap (as worldSongs does for the world songs). */
  primeAdhan() {
    if (this.adhanPrimed || !this.unlocked) return;
    this.adhanPrimed = true;
    const a = this.adhanElement();
    a.muted = true;
    a.play()
      .then(() => {
        if (!this.adhanOn) {
          a.pause();
          a.currentTime = 0;
          a.muted = false;
        }
      })
      .catch(() => {
        this.adhanPrimed = false;
        a.muted = false;
      });
  }

  stopAdhan() {
    const a = this.adhanAudio;
    if (!a) return;
    a.pause();
    a.onended = a.onerror = null;
    this.adhanAudio = null;
    this.adhanOn = false;
    clearInterval(this.adhanFade);
    const done = this.adhanEnd;
    this.adhanEnd = null;
    this.step();
    if (done) done();
  }

  /**
   * The new worlds have land: their songs are made now (not on every page
   * load, as they are large) and started and stopped once in the next tap, as
   * a phone allows music only from a tap.
   */
  worldSongs() {
    if (this.music.mushroom) return;
    for (const w of ["mushroom", "shipwreck"]) {
      const a = new Audio(BASE + SONGS[w] + ".mp3");
      a.loop = true;
      a.preload = "none";
      a.volume = 0;
      this.music[w] = a;
    }
    const prime = () => {
      for (const w of ["mushroom", "shipwreck"]) {
        const a = this.music[w];
        if (a.paused) a.play().then(() => this.mix[w] < 0.01 && a.pause()).catch(() => {});
      }
    };
    if (typeof document !== "undefined") document.addEventListener("pointerdown", prime, { once: true, capture: true });
  }

  /** The world whose song the town plays now. */
  setWorld(w) {
    this.world = SONGS[w] ? w : "desert";
    if (this.world !== "desert") this.worldSongs();
  }

  /** City: the town's song. Near the fog (darkMix 0..1) it stays as it is: nothing frightening plays there (Bayan, 12 December). */
  city(darkMix = 0) {
    this.fogMix = darkMix;
    this.target = { nasheed: 1 };
  }

  /** The bridge through the fog: the same calm song as the town, paused while she recites (silence). */
  battle() {
    this.target = { nasheed: 1 };
  }

  quiet() {
    this.target = { nasheed: 0 };
  }

  /** Whether a calm sound's file is there to play. */
  hasCalm(name) {
    return CALM_PRESENT.has(name);
  }

  silence(on) {
    this.silenced = on;
    this.step();
  }

  /** The Nureens pray: no music from the call to prayer until Finished praying; it comes back after only if the sound is on. */
  pray(on) {
    this.praying = on;
    this.step();
  }

  /** A text read aloud: the music waits under the voice. */
  speak(on) {
    this.speaking = on;
    this.step();
  }

  /** Whether the music must be silent now: reciting, the call to prayer, the prayer, or a voice reading. */
  quietNow() {
    return this.silenced || this.adhanOn || this.praying || this.speaking;
  }

  step() {
    // by the clock, so a slow page fades in the same time
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const fade = Math.min(0.5, (now - (this.lastStep ?? now - 50)) / 1000) / SONG_FADE_S;
    this.lastStep = now;
    for (const w of Object.keys(this.mix)) this.mix[w] += Math.max(-fade, Math.min(fade, (w === this.world ? 1 : 0) - this.mix[w]));
    for (const [k, a] of Object.entries(this.music)) {
      if (this.suspended) continue;
      if (this.held) {
        a.volume = 0;
        if (!a.paused) a.pause();
        continue;
      }
      if (this.quietNow()) {
        // at once, so no music lands in the recording; paused too, as an
        // iPhone does not let a page change a track's volume
        a.volume = 0;
        if (!a.paused) a.pause();
        continue;
      }
      // the town's music is shared between the worlds' songs (all the nasheed in the desert)
      const song = k === "mushroom" || k === "shipwreck";
      const share = k === "nasheed" ? this.mix.desert : song ? this.mix[k] : 1;
      const want = this.enabled ? (song ? this.target.nasheed : this.target[k]) * share * MUSIC_VOL[k] : 0;
      const v = a.volume + Math.max(-0.04, Math.min(0.04, want - a.volume));
      a.volume = Math.max(0, Math.min(1, v));
      if (this.unlocked && want > 0 && a.paused) a.play().catch(() => {});
      // a world's song faded right out stops (a phone does not let a page turn a track down)
      if (song && want === 0 && a.volume === 0 && !a.paused) a.pause();
    }
  }

  effect(name, volume = 0.8) {
    if (!this.enabled || !this.unlocked || this.suspended) return;
    if (!this.townSounds && TOWN_SOUNDS.includes(name)) return null;
    // a calm sound whose file is not there yet plays nothing, and is not fetched
    if (CALM_SOUNDS.includes(name) && !CALM_PRESENT.has(name)) return null;
    const kept = this.ready[name];
    const a = kept && (kept.paused || kept.ended) ? kept : new Audio(BASE + name + ".mp3");
    if (a === kept) a.currentTime = 0;
    a.volume = volume;
    this.effects.add(a);
    if (!a.hooked) {
      a.hooked = true;
      a.addEventListener("ended", () => this.effects.delete(a));
      a.addEventListener("pause", () => this.effects.delete(a));
    }
    a.play().catch(() => {});
    return a;
  }
}
