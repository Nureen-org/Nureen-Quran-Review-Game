// Sound from the microphone made ready for the checker: brought down to 16 kHz
// mono as it comes in, and packed as 16-bit WAV. Pure, with no browser in it.

export const RATE = 16000;

/**
 * Brings a stream of samples from the microphone's rate down to RATE. Each
 * output sample is the mean of the input samples it covers, which also keeps
 * hiss above 8 kHz out. Keeps its place between chunks.
 */
export class Resampler {
  constructor(fromRate, toRate = RATE) {
    this.step = fromRate / toRate;
    this.pos = 0; // where the next output sample starts, in input samples from the start of the next chunk
    this.sum = 0;
    this.count = 0;
  }

  push(input) {
    const out = [];
    for (let i = 0; i < input.length; i++) {
      this.sum += input[i];
      this.count += 1;
      if (i + 1 >= this.pos + this.step) {
        out.push(this.sum / this.count);
        this.sum = 0;
        this.count = 0;
        this.pos += this.step;
      }
    }
    this.pos -= input.length;
    return Float32Array.from(out);
  }
}

/** 16-bit mono WAV bytes for samples from -1 to 1. */
export function encodeWav(samples, rate = RATE) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const text = (at, s) => [...s].forEach((ch, k) => v.setUint8(at + k, ch.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return buf;
}

/** Joins chunks of samples into one array; `fromEnd` keeps only the last that many. */
export function joinChunks(chunks, fromEnd = Infinity) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const n = Math.min(total, fromEnd);
  const out = new Float32Array(n);
  let at = n;
  for (let k = chunks.length - 1; k >= 0 && at > 0; k--) {
    const c = chunks[k];
    const take = Math.min(c.length, at);
    out.set(c.subarray(c.length - take), at - take);
    at -= take;
  }
  return out;
}
