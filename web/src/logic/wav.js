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

/**
 * The samples from `from` up to `to` (sample counts from the start of the
 * recording) out of chunks that begin `offset` samples in, as one array.
 * The parts of the range already dropped or not yet recorded are left out.
 */
export function sliceChunks(chunks, offset, from, to = Infinity) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const a = Math.max(0, Math.round(from) - offset);
  const b = Math.min(total, Math.round(to) - offset);
  const out = new Float32Array(Math.max(0, b - a));
  let at = 0; // where chunk k starts, from the first chunk kept
  for (const c of chunks) {
    const s = Math.max(a, at), e = Math.min(b, at + c.length);
    if (e > s) out.set(c.subarray(s - at, e - at), s - a);
    at += c.length;
    if (at >= b) break;
  }
  return out;
}

/**
 * Drops the whole chunks that end at or before sample `before` (counted from
 * the start of the recording). Returns how many samples are now dropped in all.
 */
export function dropBefore(chunks, offset, before) {
  while (chunks.length && offset + chunks[0].length <= before) offset += chunks.shift().length;
  return offset;
}
