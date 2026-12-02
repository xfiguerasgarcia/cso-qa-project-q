import test from "node:test";
import assert from "node:assert/strict";
import { calculateDbHealth } from "../src/index.js";

const available = (points) => ({ availability: "AVAILABLE", points });
const point = (date, created, resolved) => ({ date, availability: "AVAILABLE", created: { issueCount: created }, resolved: { issueCount: resolved } });

test("calculates DB Health as resolved divided by created", () => {
  assert.equal(calculateDbHealth(available([point("2026-11-01", 3, 7)])).value, 233.33);
  assert.equal(calculateDbHealth(available([point("2026-11-01", 4, 4)])).value, 100);
  assert.equal(calculateDbHealth(available([point("2026-11-01", 8, 2)])).value, 25);
});

test("does not convert unavailable Reader results or points to zero", () => {
  const wholeResult = calculateDbHealth({ availability: "UNAVAILABLE", unavailableReasons: ["Historical classification is unavailable."], points: [] });
  assert.deepEqual(wholeResult, { state: "UNAVAILABLE", value: null, reason: "Historical classification is unavailable." });
  assert.equal(calculateDbHealth(available([{ ...point("2026-11-01", 2, 4), availability: "UNAVAILABLE", unavailableReasons: ["Missing evidence"] }])).state, "UNAVAILABLE");
  assert.equal(calculateDbHealth(available([{ ...point("2026-11-01", null, 4) }])).state, "UNAVAILABLE");
});
