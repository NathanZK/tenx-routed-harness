import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { POOL } from "./prices.ts";

const catalogue = JSON.parse(readFileSync(new URL("./fixtures/pi-catalogue-1.8.0.json", import.meta.url), "utf8"));

test("two providers, and the gap is at least 3x on input and on output", () => {
  assert.notEqual(POOL.strong.provider, POOL.cheap.provider);
  assert.equal(POOL.strong.reference.input / POOL.cheap.reference.input, 5);
  assert.equal(POOL.strong.reference.output / POOL.cheap.reference.output, 6.25);
  assert.ok(POOL.strong.reference.input / POOL.cheap.reference.input >= 3);
  assert.ok(POOL.strong.reference.output / POOL.cheap.reference.output >= 3);
});

test("every price has a source and a date; paid cost is zero", () => {
  for (const m of Object.values(POOL)) {
    assert.match(m.source, /^https:\/\//);
    assert.match(m.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(Object.values(m.paid).every((v) => v === 0));
  }
});

test("model ids and efforts exist in the Pi 1.8.0 catalogue", () => {
  for (const m of Object.values(POOL)) {
    const entry = catalogue[m.id];
    assert.ok(entry, m.id);
    const levels = Object.entries(entry.thinkingLevelMap).filter(([, v]) => v !== null).map(([k]) => k);
    for (const e of m.efforts) assert.ok(levels.includes(e), `${m.id} ${e}`);
  }
});

test("pi/models.json pins Hydrogen to the reference price", () => {
  const f = JSON.parse(readFileSync(new URL("../pi/models.json", import.meta.url), "utf8"));
  const o = f.providers.google.modelOverrides["gemini-4-hydrogen"];
  assert.deepEqual(o.cost, POOL.strong.reference);
  assert.equal(o.promptCache.short, 300);
  assert.equal(POOL.strong.cache_ttl_s, o.promptCache.short);
});

test("pi/settings.json turns cache warming off (promptCache.short would otherwise spend free quota)", () => {
  const s = JSON.parse(readFileSync(new URL("../pi/settings.json", import.meta.url), "utf8"));
  assert.equal(s.cacheWarming, "off");
});
