import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fold, prepare, search } from "../src/logic/places.js";

const data = JSON.parse(readFileSync(new URL("../public/cities.json", import.meta.url), "utf8"));
const list = prepare(data);

test("fold takes off accents and case", () => {
  assert.equal(fold("Utrécht"), "utrecht");
  assert.equal(fold("  São  Paulo "), "sao paulo");
});

test("Utrecht finds Utrecht in the Netherlands first", () => {
  const got = search(list, "Utrecht");
  assert.equal(got[0].label, "Utrecht, The Netherlands");
  assert.ok(Math.abs(got[0].lat - 52.09) < 0.05 && Math.abs(got[0].lon - 5.12) < 0.05);
});

test("a prefix, any case and accents, biggest first, at most 8", () => {
  const got = search(list, "ams");
  assert.equal(got[0].name, "Amsterdam");
  assert.ok(got.length <= 8);
  assert.deepEqual(search(list, "mUnch").map((p) => p.name)[0], "Munich");
});

test("a country lists its biggest places", () => {
  const got = search(list, "Morocco");
  assert.ok(got.length >= 5, JSON.stringify(got));
  assert.ok(got.every((p) => p.country === "Morocco"));
  assert.equal(got[0].name, "Casablanca");
});

test("an Arabic name finds the place", () => {
  const got = search(list, "القاهرة");
  assert.ok(got.some((p) => p.name === "Cairo"), JSON.stringify(got));
});

test("nothing typed, nothing found", () => {
  assert.deepEqual(search(list, "  "), []);
  assert.deepEqual(search(list, "zzzzqq"), []);
});

test("a country is found by any word of its name: netherl lists the Netherlands' biggest towns", () => {
  const got = search(list, "netherl");
  assert.equal(got.length, 8);
  assert.ok(got.every((p) => p.country === "The Netherlands"));
  assert.ok(got.some((p) => p.name === "Rotterdam") && got.some((p) => p.name === "Amsterdam"));
});
