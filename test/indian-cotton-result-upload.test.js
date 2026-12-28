import assert from "node:assert/strict";
import test from "node:test";
import {
  createLotRetestResult,
  getUnsupportedLotRetestColumns,
  hasIndianCottonHviResults,
  hasIndianCottonResults,
  isIndianCottonHviUpload,
  isIndianCottonRetest,
  shouldSaveIndianCottonRetest
} from "../utils/indian-cotton-result-upload.js";

test("detects any nonblank result values without treating metadata as results", () => {
  assert.equal(hasIndianCottonResults({ "Testing Date": "2026-03-05" }), false);
  assert.equal(hasIndianCottonResults({ SCI: "  ", MIC: 4 }), true);
});

test("does not mistake moisture and trash values for existing HVI results", () => {
  const moistureAndTrash = { "Probe Moisture": 7.77, MC: 7.19, "TRASH%": 2.27 };
  assert.equal(hasIndianCottonResults(moistureAndTrash), true);
  assert.equal(hasIndianCottonHviResults(moistureAndTrash), false);
  assert.equal(hasIndianCottonHviResults({ MIC: 4 }), true);
  assert.equal(hasIndianCottonHviResults({ "MIC CV%": 1.2 }), true);
  assert.equal(hasIndianCottonHviResults({ STR: 30, CG: "31-2" }), false);
});

test("identifies HVI templates without classifying other result templates as HVI", () => {
  assert.equal(isIndianCottonHviUpload(["SCI", "MIC", "Testing Date"]), true);
  assert.equal(isIndianCottonHviUpload(["Probe Moisture", "MC", "TRASH%", "Testing Date"]), false);
  assert.equal(isIndianCottonHviUpload(["SCI", "MIC", "NEP CNT/G", "Testing Date"]), false);
});

test("detects retests from an explicit marker or a changed testing date", () => {
  assert.equal(isIndianCottonRetest("2026-03-05", "2026-03-06"), true);
  assert.equal(isIndianCottonRetest("2026-03-05", "2026-03-05"), false);
  assert.equal(isIndianCottonRetest(null, "2026-03-06"), false);
  assert.equal(isIndianCottonRetest(null, null, true), true);
});

test("only saves a changed-date HVI upload as a retest when HVI results already exist", () => {
  const incoming = { "Testing Date": "2026-03-06", MIC: 4 };
  assert.equal(shouldSaveIndianCottonRetest({
    "Testing Date": "2026-03-05",
    "Probe Moisture": 7.77,
    MC: 7.19,
    "TRASH%": 2.27
  }, incoming, true), false);
  assert.equal(shouldSaveIndianCottonRetest({
    "Testing Date": "2026-03-05",
    MIC: 3.9
  }, incoming, true), true);
  assert.equal(shouldSaveIndianCottonRetest({
    "Testing Date": "2026-03-05",
    "Probe Moisture": 7.77
  }, incoming, false), true);
});

test("projects only supported results into the retest table and identifies ignored results", () => {
  assert.deepEqual(createLotRetestResult("25ABC123", { SCI: 12, "Testing Date": "2026-03-06" }), {
    BARGAINNO: "25ABC123",
    "Probe Moisture": null,
    MC: null,
    "TRASH%": null,
    SCI: 12,
    MIC: null,
    "MIC CV%": null,
    LEN: null,
    UNF: null,
    SFI: null,
    STR: null,
    ELG: null,
    Rd: null,
    B: null,
    CG: null,
    "Testing Date": "2026-03-06"
  });
  assert.deepEqual(getUnsupportedLotRetestColumns({ "NEP CNT/G": 3, SCI: 12 }), ["NEP CNT/G"]);
});
