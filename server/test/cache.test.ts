import assert from "node:assert/strict";
import { test } from "node:test";
import { ResponseCache } from "../src/cache.ts";

const loaded = (text: string, ...tags: string[]) => ({ text, tags: new Set(tags) });

test("serves repeat reads from memory until a matching write", async () => {
  const cache = new ResponseCache();
  let loads = 0;
  const read = () => cache.get("key", async () => loaded(`load ${++loads}`, "a"));
  assert.equal(await read(), "load 1");
  assert.equal(await read(), "load 1");
  cache.invalidate("b");
  assert.equal(await read(), "load 1");
  cache.invalidate("a");
  assert.equal(await read(), "load 2");
});

test("identical reads at the same moment share one load", async () => {
  const cache = new ResponseCache();
  let loads = 0;
  const read = () => cache.get("key", async () => loaded(`load ${++loads}`));
  assert.deepEqual(await Promise.all([read(), read(), read()]), ["load 1", "load 1", "load 1"]);
});

test("a read overtaken by a write is not kept", async () => {
  const cache = new ResponseCache();
  let finish = (_: ReturnType<typeof loaded>) => {};
  const slow = cache.get("key", () => new Promise((resolve) => (finish = resolve)));
  cache.invalidate("a");
  finish(loaded("old", "a"));
  assert.equal(await slow, "old");
  assert.equal(await cache.get("key", async () => loaded("new", "a")), "new");
});

test("failed reads are not kept", async () => {
  const cache = new ResponseCache();
  assert.equal(await cache.get("key", async () => null), null);
  await assert.rejects(cache.get("key", () => Promise.reject(new Error("down"))));
  assert.equal(await cache.get("key", async () => loaded("ok")), "ok");
});
