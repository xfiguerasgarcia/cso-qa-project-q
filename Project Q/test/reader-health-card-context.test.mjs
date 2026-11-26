import assert from "node:assert/strict";
import test from "node:test";
import {
  READER_HEALTH_CARD_CONTEXT_VERSION,
  createReaderHealthCardContext,
} from "../reader-health-card-context.mjs";

test("Reader health-card contexts use one factual shape for every game", () => {
  const context = createReaderHealthCardContext({
    game: { id: "4", displayName: "Dice with Buddies" },
    projectKey: "DICEPROJ",
    mode: "live",
    today: "2026-11-06",
    openBugCount: 12.8,
    readerIssues: [{ source: { issueKey: "DICE-1" } }],
    createdResolved: [{ date: "2026-11-06", created: 2, resolved: 1 }],
    facts: { issueFacts: { factSet: "issue_facts" } },
  });

  assert.equal(context.contextVersion, READER_HEALTH_CARD_CONTEXT_VERSION);
  assert.equal(context.source, "PROJECT_READER");
  assert.equal(context.mode, "LIVE");
  assert.equal(context.openBugCount, 13);
  assert.deepEqual(context.createdResolved, [{ date: "2026-11-06", created: 2, resolved: 1 }]);
  assert.equal(context.facts.issueFacts.factSet, "issue_facts");
});

test("Reader health-card contexts reject a non-Reader environment", () => {
  assert.throws(
    () => createReaderHealthCardContext({ mode: "ALL" }),
    /require DEV or LIVE mode/,
  );
});
