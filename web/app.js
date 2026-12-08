const api = window.CHECKER_API;
const surahSel = document.getElementById("surah");
const ayahSel = document.getElementById("ayah");
const ayahText = document.getElementById("ayah-text");
const recordBtn = document.getElementById("record");
const statusEl = document.getElementById("status");
const resultEl = document.getElementById("result");
const heardEl = document.getElementById("heard");

let text = null;
let recorder = null;
let chunks = [];

function currentAyah() {
  return text.surahs[surahSel.value].ayahs.find((a) => a.ayah === Number(ayahSel.value));
}

function showAyah() {
  ayahText.textContent = currentAyah().text_uthmani;
  resultEl.textContent = "";
  heardEl.textContent = "";
  statusEl.textContent = "";
}

function fillAyahs() {
  ayahSel.innerHTML = "";
  for (const a of text.surahs[surahSel.value].ayahs) {
    ayahSel.add(new Option(a.ayah, a.ayah));
  }
  showAyah();
}

async function load() {
  const r = await fetch(`${api}/text`);
  text = await r.json();
  for (const [n, s] of Object.entries(text.surahs)) {
    surahSel.add(new Option(`${n}. ${s.name_simple} ${s.name_arabic}`, n));
  }
  fillAyahs();
}

function showResult(body) {
  resultEl.innerHTML = "";
  for (const w of body.words) {
    const span = document.createElement("span");
    span.className = `word ${w.status}`;
    span.textContent = w.text;
    span.title = w.heard ? `${w.status}, heard: ${w.heard}` : w.status;
    resultEl.append(span, " ");
  }
  statusEl.textContent = body.passed ? "All words correct." : "Not quite. Try again.";
  heardEl.textContent = "Heard: ";
  const heard = document.createElement("bdi");
  heard.textContent = body.heard || "(nothing)";
  heardEl.append(heard);
  if (body.extras.length) {
    const extra = document.createElement("bdi");
    extra.textContent = body.extras.join(" ");
    heardEl.append(" | extra words: ", extra);
  }
  heardEl.append(` | ${body.seconds}s`);
}

async function send(blob) {
  statusEl.textContent = "Checking...";
  const form = new FormData();
  form.append("audio", blob, blob.type.includes("webm") ? "rec.webm" : "rec.audio");
  form.append("surah", surahSel.value);
  form.append("ayah", ayahSel.value);
  try {
    const r = await fetch(`${api}/check`, { method: "POST", body: form });
    const body = await r.json();
    if (!r.ok) {
      statusEl.textContent = `Could not check: ${body.detail}`;
      return;
    }
    showResult(body);
  } catch (e) {
    statusEl.textContent = "Could not reach the checker.";
  }
}

async function start() {
  // The microphone is asked for only here, after the child presses the button.
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    statusEl.textContent = "The microphone is not available.";
    return;
  }
  chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    send(new Blob(chunks, { type: recorder.mimeType }));
    chunks = [];
  };
  recorder.start();
  recordBtn.textContent = "Stop and check";
  statusEl.textContent = "Recording... recite the ayah, then press Stop.";
  resultEl.textContent = "";
}

recordBtn.addEventListener("click", () => {
  if (recorder && recorder.state === "recording") {
    recorder.stop();
    recordBtn.textContent = "Start recording";
  } else {
    start();
  }
});
surahSel.addEventListener("change", fillAyahs);
ayahSel.addEventListener("change", showAyah);
load().catch(() => { statusEl.textContent = "Could not reach the checker."; });
