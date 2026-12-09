import { test } from "node:test";
import assert from "node:assert/strict";
import { Resampler, encodeWav, joinChunks, RATE } from "../src/logic/wav.js";

test("48 kHz comes down to 16 kHz in chunks of any size, with no samples lost or doubled", () => {
  const r = new Resampler(48000);
  let n = 0;
  for (const size of [128, 128, 1000, 7, 3333, 2]) n += r.push(new Float32Array(size).fill(0.5)).length;
  const total = 128 + 128 + 1000 + 7 + 3333 + 2;
  assert.ok(Math.abs(n - total / 3) <= 1, `${n} vs ${total / 3}`);
});

test("a 44.1 kHz stream keeps its length in time, and a steady level stays steady", () => {
  const r = new Resampler(44100);
  const out = [];
  for (let k = 0; k < 100; k++) out.push(r.push(new Float32Array(441).fill(-0.25)));
  const all = joinChunks(out);
  assert.ok(Math.abs(all.length - RATE) <= 1);
  assert.ok(all.every((x) => Math.abs(x + 0.25) < 1e-6));
});

test("WAV bytes: a 44-byte header, then 16-bit samples, clipped at full scale", () => {
  const buf = encodeWav(Float32Array.from([0, 1, -1, 2]));
  const v = new DataView(buf);
  assert.equal(buf.byteLength, 44 + 8);
  assert.equal(String.fromCharCode(...new Uint8Array(buf, 0, 4)), "RIFF");
  assert.equal(v.getUint32(24, true), 16000);
  assert.deepEqual([0, 1, 2, 3].map((k) => v.getInt16(44 + 2 * k, true)), [0, 32767, -32767, 32767]);
});

test("the last seconds of a recording made of many chunks", () => {
  const chunks = [Float32Array.from([1, 2, 3]), Float32Array.from([4, 5]), Float32Array.from([6, 7, 8, 9])];
  assert.deepEqual([...joinChunks(chunks, 5)], [5, 6, 7, 8, 9]);
  assert.deepEqual([...joinChunks(chunks)], [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual([...joinChunks(chunks, 50)].length, 9);
});
