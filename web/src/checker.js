// Records a whole surah and talks to the recitation checker (checker/main.py).
// While the child recites, the last few seconds go to POST /follow every few
// seconds so the hidden words can open as she reaches them; at Stop the whole
// recording goes to POST /check_surah. The microphone is asked for only when
// the child presses the record button. A long surah is sent in pieces while
// the microphone keeps running (cut, and logic/handover.js), so the checker's
// limit of three minutes a recording never stops her.
import { Resampler, encodeWav, joinChunks, sliceChunks, dropBefore, RATE } from "./logic/wav.js";

// On the local game port (3946, dev server or web/serve.py) the checker runs
// separately on 3945. Anywhere else (the hosted game) the checker shares the
// page's origin under /api, so no CORS is needed.
export const CHECKER_API =
  location.port === "3946" ? `http://${location.hostname}:3945` : `${location.origin}/api`;

// The audio thread hands each block of microphone samples to the page.
const WORKLET = `registerProcessor("lantern-tap", class extends AudioWorkletProcessor {
  process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true; }
});`;

/** The microphone as 16 kHz samples, kept in memory until Stop. */
export class Recorder {
  constructor() {
    this.chunks = [];
    this.dropped = 0; // samples from the start already let go (forget)
    this.recording = false;
    this.onLost = null; // called when the microphone goes away while recording
  }

  /** Seconds since the recording started, counting any let go. */
  get seconds() {
    let n = this.dropped;
    for (const c of this.chunks) n += c.length;
    return n / RATE;
  }

  async start() {
    // the audio context is made first, still inside the tap: phone browsers
    // (Safari above all) let sound start only from a tap
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();
    const resumed = this.ctx.resume?.();
    // the browser's own noise filter and level control stay on, as they were
    // for the one-ayah checks: they help in a noisy room and with a quiet voice
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
    } catch (e) {
      this.ctx.close();
      throw e;
    }
    this.chunks = [];
    this.dropped = 0;
    // a microphone unplugged or taken by another app
    for (const t of this.stream.getAudioTracks()) {
      t.onended = () => {
        if (this.recording) this.onLost?.();
      };
    }
    await resumed;
    const resampler = new Resampler(this.ctx.sampleRate);
    const take = (block) => {
      if (this.recording) this.chunks.push(resampler.push(block));
    };
    this.source = this.ctx.createMediaStreamSource(this.stream);
    if (this.ctx.audioWorklet) {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
      await this.ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      this.node = new AudioWorkletNode(this.ctx, "lantern-tap");
      this.node.port.onmessage = (e) => take(e.data);
    } else {
      // older browsers
      this.node = this.ctx.createScriptProcessor(4096, 1, 1);
      this.node.onaudioprocess = (e) => take(e.inputBuffer.getChannelData(0));
    }
    // a muted path to the speakers keeps the audio graph running and plays nothing
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.source.connect(this.node);
    this.node.connect(mute).connect(this.ctx.destination);
    this.recording = true;
  }

  /** The last `seconds` of the recording so far, as WAV. */
  tail(seconds) {
    return new Blob([encodeWav(joinChunks(this.chunks, Math.round(seconds * RATE)))], { type: "audio/wav" });
  }

  /** The recording from `fromS` to `toS` seconds as WAV, while it goes on. */
  cut(fromS, toS = Infinity) {
    const part = sliceChunks(this.chunks, this.dropped, fromS * RATE, toS * RATE);
    return new Blob([encodeWav(part)], { type: "audio/wav" });
  }

  /** Let go of the audio before `beforeS` seconds; it is never sent again. */
  forget(beforeS) {
    this.dropped = dropBefore(this.chunks, this.dropped, beforeS * RATE);
  }

  /** Stop and give back the recording from `fromS` seconds (the whole of it by default) as WAV. */
  async stop(fromS = 0) {
    this.recording = false;
    try {
      this.source?.disconnect();
      this.node?.disconnect();
      this.stream?.getTracks().forEach((t) => t.stop());
      await this.ctx?.close();
    } catch {
      // already closed
    }
    const all = sliceChunks(this.chunks, this.dropped, fromS * RATE);
    this.chunks = [];
    this.dropped = 0;
    return { wav: new Blob([encodeWav(all)], { type: "audio/wav" }), seconds: all.length / RATE };
  }
}

async function post(path, fields, audio) {
  const form = new FormData();
  form.append("audio", audio, "rec.wav");
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  const r = await fetch(`${CHECKER_API}${path}`, { method: "POST", body: form });
  if (!r.ok) throw new Error(`checker said ${r.status}`);
  return r.json();
}

/** How far the child has got: { reached } is the last word heard, counting from the surah's first word. */
export function follow(audio, fields, start) {
  return post("/follow", { ...fields, start }, audio);
}

/**
 * The whole recording judged from `fromAyah` to the end of the surah. `fields`
 * is { surah } or, for a part of a surah, { surah, first, last }.
 */
export function checkSurah(audio, fields, fromAyah) {
  return post("/check_surah", { ...fields, from_ayah: fromAyah }, audio);
}
