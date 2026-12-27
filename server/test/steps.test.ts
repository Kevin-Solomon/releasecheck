import assert from "node:assert/strict";
import { test } from "node:test";
import { computeStatus } from "../src/steps.ts";

test("no completed steps means planned", () => {
  assert.equal(computeStatus([false, false, false]), "PLANNED");
});

test("some completed steps means ongoing", () => {
  assert.equal(computeStatus([true, false, false]), "ONGOING");
  assert.equal(computeStatus([true, true, false]), "ONGOING");
});

test("every step completed means done", () => {
  assert.equal(computeStatus([true, true, true]), "DONE");
});
