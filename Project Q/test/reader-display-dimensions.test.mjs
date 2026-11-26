import assert from "node:assert/strict";
import test from "node:test";
import {
  createReaderGameAreaDimensions,
  createReaderReleaseMarkers,
  getReaderGameAreaDisplayName,
} from "../reader-display-dimensions.mjs";

test("Reader release dimensions supply the marker dates and labels used by Q", () => {
  const markers = createReaderReleaseMarkers({
    releases: [
      { id: "2", name: "1.1", displayName: "Release 1.1", releaseDate: "2026-11-04" },
      { id: "3", name: "1.2", releaseDate: "2026-11-04" },
      { id: "1", name: "1.0", releaseDate: "2026-10-01" },
    ],
  }, { from: "2026-11-01", to: "2026-11-06" });

  assert.deepEqual(markers, [{
    date: "2026-11-04",
    label: "Release 1.1, 1.2",
    versions: [{ name: "1.1", jiraVersionId: "2" }, { name: "1.2", jiraVersionId: "3" }],
  }]);
});

test("Reader Game Area dimensions provide the display name independently of components or labels", () => {
  const dimensions = createReaderGameAreaDimensions({
    availability: "AVAILABLE",
    gameAreas: [{ id: "DICE_FEATURE_COMBAT", name: "Combat", status: "ACTIVE" }],
  });
  assert.equal(getReaderGameAreaDisplayName(dimensions, { id: "DICE_FEATURE_COMBAT", name: "Legacy value" }), "Combat");
  assert.equal(getReaderGameAreaDisplayName(dimensions, { id: "unknown", name: "Unassigned source" }), "Unassigned source");
});
