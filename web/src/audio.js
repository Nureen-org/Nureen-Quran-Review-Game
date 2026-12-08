// Music and sound effects. Browsers only allow sound after a click, so
// unlock() runs from the tutorial's first button (or any first click).

const BASE = "/assets/sounds/";
const MUSIC_VOL = { nasheed: 0.45, battle: 0.4, growl: 0.5 };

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
    this.unlocked = false;
    this.music = { nasheed: make("nasheed", true), battle: make("battle", true), growl: make("growl", true) };
    this.target = { nasheed: 0, battle: 0, growl: 0 };
    this.silenced = false; // while the child recites
    setInterval(() => this.step(), 50);
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    for (const a of Object.values(this.music)) a.play().catch(() => {});
  }

  setEnabled(on) {
    this.enabled = on;
  }

  /** City: nasheed, fading into growls as the view nears the darkness (0..1). */
  city(darkMix = 0) {
    this.target = { nasheed: 1 - darkMix, battle: 0, growl: darkMix };
  }

  battle() {
    this.target = { nasheed: 0, battle: 1, growl: 0.25 };
  }

  quiet() {
    this.target = { nasheed: 0, battle: 0, growl: 0 };
  }

  silence(on) {
    this.silenced = on;
    this.step();
  }

  step() {
    for (const [k, a] of Object.entries(this.music)) {
      if (this.silenced) {
        a.volume = 0; // at once, so no music lands in the recording
        continue;
      }
      const want = this.enabled ? this.target[k] * MUSIC_VOL[k] : 0;
      const v = a.volume + Math.max(-0.04, Math.min(0.04, want - a.volume));
      a.volume = Math.max(0, Math.min(1, v));
      if (this.unlocked && want > 0 && a.paused) a.play().catch(() => {});
    }
  }

  effect(name, volume = 0.8) {
    if (!this.enabled || !this.unlocked) return;
    const a = new Audio(BASE + name + ".mp3");
    a.volume = volume;
    a.play().catch(() => {});
    return a;
  }
}
