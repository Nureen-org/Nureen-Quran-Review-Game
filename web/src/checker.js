// Records one ayah and sends it to the recitation checker (checker/main.py).
// The microphone is asked for only when the child presses the record button.

// On the local game port (3946, dev server or web/serve.py) the checker runs
// separately on 3945. Anywhere else (the hosted game) the checker shares the
// page's origin under /api, so no CORS is needed.
export const CHECKER_API =
  location.port === "3946" ? `http://${location.hostname}:3945` : `${location.origin}/api`;

export class Recorder {
  constructor() {
    this.recorder = null;
    this.stream = null;
    this.chunks = [];
  }

  get recording() {
    return Boolean(this.recorder && this.recorder.state === "recording");
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream);
    this.recorder.ondataavailable = (e) => {
      if (e.data.size) this.chunks.push(e.data);
    };
    this.recorder.start();
  }

  stop() {
    return new Promise((resolve) => {
      const rec = this.recorder;
      rec.onstop = () => {
        this.stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(this.chunks, { type: rec.mimeType });
        this.chunks = [];
        resolve(blob);
      };
      rec.stop();
    });
  }
}

export async function check(blob, surah, ayah) {
  const form = new FormData();
  form.append("audio", blob, blob.type.includes("webm") ? "rec.webm" : "rec.audio");
  form.append("surah", String(surah));
  form.append("ayah", String(ayah));
  const r = await fetch(`${CHECKER_API}/check`, { method: "POST", body: form });
  if (!r.ok) throw new Error(`checker said ${r.status}`);
  return r.json();
}
