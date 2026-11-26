import assert from "node:assert/strict";
import test from "node:test";
import {
  READER_MODE_CONTRACT_VERSION,
  READER_MODE_OPERATIONS,
  createReaderModeFactRequest,
  createReaderModeReleaseSubsetRequest,
  createReaderModeRequest,
  toReaderRequestPayload,
} from "../reader-mode-contract.mjs";

test("Reader-mode contract normalizes reusable game and factual request parameters", () => {
  const request = createReaderModeFactRequest({
    operation: READER_MODE_OPERATIONS.ISSUE_FACTS,
    game: " dice-with-buddies ",
    context: "live",
    from: "2026-11-01",
    to: "2026-11-06",
    metrics: ["open", "priority"],
  });

  assert.equal(READER_MODE_CONTRACT_VERSION, "project-q-reader-mode.v1");
  assert.equal(request.game, "dice-with-buddies");
  assert.equal(request.context, "LIVE");
  assert.deepEqual(toReaderRequestPayload(request), {
    game: "dice-with-buddies",
    context: "LIVE",
    from: "2026-11-01",
    to: "2026-11-06",
    metrics: ["open", "priority"],
  });
});

test("Reader-mode contract rejects source implementation details and invalid factual windows", () => {
  assert.throws(
    () => createReaderModeRequest({
      operation: READER_MODE_OPERATIONS.ISSUES,
      game: "stumble-guys",
      context: "LIVE",
      jql: "project = SPACE",
    }),
    /must not include jql/,
  );
  assert.throws(
    () => createReaderModeFactRequest({
      operation: READER_MODE_OPERATIONS.CYCLE_TIME_FACTS,
      game: "stumble-guys",
      context: "DEV",
      from: "2026-11-06",
      to: "2026-11-01",
    }),
    /from must not be after to/,
  );
});

test("Reader-mode release subset requests remain factual and do not require a milestone implementation in Q", () => {
  const request = createReaderModeReleaseSubsetRequest({
    game: "stumble-guys",
    releaseId: 40649,
    cohort: "POST_RELEASE_DEFECTS",
    asOf: "2026-11-06",
  });

  assert.deepEqual(toReaderRequestPayload(request), {
    game: "stumble-guys",
    releaseId: "40649",
    cohort: "POST_RELEASE_DEFECTS",
    asOf: "2026-11-06",
    pageSize: 500,
  });
});
