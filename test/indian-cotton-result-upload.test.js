import assert from "node:assert/strict";
import test from "node:test";
import {
  createLotRetestResult,
  getUnsupportedLotRetestColumns,
  hasIndianCottonResults,
  isIndianCottonRetest
} from "../utils/indian-cotton-result-upload.js";

test("detects any nonblank result values without treating metadata as results", () => {
  assert.equal(hasIndianCottonResults({ "Testing Date": "2026-03-05" }), false);
  assert.equal(hasIndianCottonResults({ SCI: "  ", MIC: 4 }), true);
});

test("detects retests from an explicit marker or a changed testing date", () => {
  assert.equal(isIndianCottonRetest("2026-03-05", "2026-03-06"), true);
  assert.equal(isIndianCottonRetest("2026-03-05", "2026-03-05"), false);
  assert.equal(isIndianCottonRetest(null, "2026-03-06"), false);
  assert.equal(isIndianCottonRetest(null, null, true), true);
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
