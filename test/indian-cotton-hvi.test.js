import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalIndianCottonHviBargainNo,
  extractIndianCottonHviBargainNo,
  getIndianCottonHviTestingDateUpdateValue,
  getIndianCottonHviUpdateValues,
  groupIndianCottonHviReadings,
  indianCottonHviResultsMatch,
  indianCottonHviBargainNoVariants
} from "../utils/indian-cotton-hvi.js";

test("extracts allowed alphanumeric bargain tokens from LotID", () => {
  assert.equal(extractIndianCottonHviBargainNo("VFB_S-6 PCP_25GJ235074"), "25GJ235074");
  assert.equal(extractIndianCottonHviBargainNo("VFB_S-6 PCP_025GJ235074"), "025GJ235074");
  assert.equal(extractIndianCottonHviBargainNo("VFB_S-6 PCP_24GJ235074"), null);
  assert.deepEqual(indianCottonHviBargainNoVariants("25GJ235074"), ["25GJ235074", "025GJ235074"]);
  assert.equal(canonicalIndianCottonHviBargainNo("026GJ200928"), "26GJ200928");
  assert.deepEqual(indianCottonHviBargainNoVariants("026GJ200928"), ["026GJ200928", "26GJ200928"]);
});

test("averages readings per BaleID reset and computes population MIC CV%", () => {
  const { batches, invalidLotIds, invalidBaleIds } = groupIndianCottonHviReadings([
    {
      rowNumber: 2,
      lotId: "VFB_S-6 PCP_25GJ235074",
      baleId: "1/2",
      values: { LEN: 28, SCI: 13, MIC: 4, CG: "41-2", "Testing Date": "2026-03-05" }
    },
    {
      rowNumber: 3,
      lotId: "VFB_S-6 PCP_25GJ235074",
      baleId: "2/2",
      values: { LEN: 32, SCI: 17, MIC: 6, CG: "31-1", "Testing Date": "2026-03-04" }
    },
    {
      rowNumber: 4,
      lotId: "VFB_S-6 PCP_25GJ235074",
      baleId: "1/2",
      values: { LEN: 30, SCI: 19, MIC: 5, CG: "31-2", "Testing Date": "2026-03-03" }
    },
    {
      rowNumber: 5,
      lotId: "VFB_S-6 PCP_25GJ235074",
      baleId: "2/2",
      values: { LEN: 34, SCI: 23, MIC: 7, CG: "31-2", "Testing Date": "2026-03-02" }
    }
  ]);

  assert.deepEqual(invalidLotIds, []);
  assert.deepEqual(invalidBaleIds, []);
  assert.equal(batches.length, 2);
  assert.deepEqual(batches[0].values, {
    LEN: 30,
    SCI: 15,
    MIC: 5,
    "MIC CV%": 20,
    CG: "31-1"
  });
  assert.equal(batches[0].testingDate, "2026-03-04");
  assert.deepEqual(batches[1].values, {
    LEN: 32,
    SCI: 21,
    MIC: 6,
    "MIC CV%": 16.67,
    CG: "31-2"
  });
  assert.equal(batches[1].testingDate, "2026-03-02");
});

test("keeps Testing Date separate from HVI parameter values", () => {
  const { batches } = groupIndianCottonHviReadings([
    {
      rowNumber: 2,
      lotId: "VFB_S-6 PCP_25GJ235074",
      baleId: "1/1",
      values: { LEN: 30, "Testing Date": "2026-03-04" }
    }
  ]);

  assert.deepEqual(batches[0].values, { LEN: 30 });
  assert.equal(batches[0].testingDate, "2026-03-04");
});

test("keeps a date-only batch so Testing Date can be filled independently", () => {
  const { batches } = groupIndianCottonHviReadings([
    {
      rowNumber: 2,
      lotId: "VFB_S-6 PCP_25GJ235074",
      baleId: "1/1",
      values: { "Testing Date": "2026-03-04" }
    }
  ]);

  assert.deepEqual(batches, [{
    bargainNo: "25GJ235074",
    canonicalBargainNo: "25GJ235074",
    runNumber: 1,
    values: {},
    testingDate: "2026-03-04",
    isRetest: false
  }]);
});

test("marks HVI batches as retests when LotID contains retest", () => {
  const { batches } = groupIndianCottonHviReadings([{
    rowNumber: 2,
    lotId: "VFB_S-6 PCP_25GJ235074 RETEST",
    baleId: "1/1",
    values: { LEN: 30 }
  }]);

  assert.equal(batches[0].isRetest, true);
});

test("builds HVI parameter updates from supplied values and excludes Testing Date", () => {
  assert.deepEqual(
    getIndianCottonHviUpdateValues({
      LEN: 30,
      UNF: 82,
      STR: 31,
      MIC: 5,
      CG: "41-2",
      "Testing Date": "2026-03-05"
    }),
    { LEN: 30, UNF: 82, STR: 31, MIC: 5, CG: "41-2" }
  );
});

test("returns the uploaded Testing Date independently of HVI parameters", () => {
  assert.equal(getIndianCottonHviTestingDateUpdateValue("2026-03-05"), "2026-03-05");
  assert.equal(getIndianCottonHviTestingDateUpdateValue(null), null);
});

test("does not split a single batch when numeric BaleIDs are lexicographically sorted", () => {
  const baleIds = Array.from({ length: 30 }, (_, index) => String(index + 1)).sort();
  const { batches } = groupIndianCottonHviReadings(
    baleIds.map((baleId, index) => ({
      rowNumber: index + 2,
      lotId: "VFB_S-6 PCP_26GJ200880",
      baleId,
      values: { LEN: Number(baleId) }
    }))
  );

  assert.equal(batches.length, 1);
  assert.equal(batches[0].values.LEN, 15.5);
});

test("sorts readings by LotBale before detecting BaleID resets", () => {
  const baleIds = [
    ...Array.from({ length: 11 }, (_, index) => index + 20),
    ...Array.from({ length: 19 }, (_, index) => index + 1)
  ];
  const { batches } = groupIndianCottonHviReadings(
    baleIds.map((baleId, index) => ({
      rowNumber: index + 2,
      lotId: "VYS_M-1_26TS145081 KATEPALLY",
      baleId,
      lotBale: 202676 + baleId,
      values: { LEN: baleId }
    }))
  );

  assert.equal(batches.length, 1);
  assert.equal(batches[0].values.LEN, 15.5);
});

test("still detects a real BaleID reset in LotBale order", () => {
  const { batches } = groupIndianCottonHviReadings(
    Array.from({ length: 60 }, (_, index) => {
      const baleId = (index % 30) + 1;
      return {
        rowNumber: index + 2,
        lotId: "VFB_S-6 PCP_26GJ200880",
        baleId,
        lotBale: index + 1,
        values: { LEN: baleId }
      };
    })
  );

  assert.equal(batches.length, 2);
  assert.equal(batches[0].values.LEN, 15.5);
  assert.equal(batches[1].values.LEN, 15.5);
});

test("compares aggregate results independent of object key order", () => {
  assert.equal(indianCottonHviResultsMatch({ LEN: 30, MIC: 5 }, { MIC: 5, LEN: 30 }), true);
  assert.equal(indianCottonHviResultsMatch({ LEN: 30 }, { LEN: 31 }), false);
});

test("chooses the most frequent color grade and accepts BaleID serials above 30", () => {
  const { batches, invalidBaleIds } = groupIndianCottonHviReadings([
    { rowNumber: 2, lotId: "25GJ235074", baleId: 1, values: { CG: "31-2" } },
    { rowNumber: 3, lotId: "25GJ235074", baleId: 2, values: { CG: "41-1" } },
    { rowNumber: 4, lotId: "25GJ235074", baleId: 3, values: { CG: "31-2" } },
    { rowNumber: 5, lotId: "25GJ235074", baleId: 31, values: { CG: "41-2" } },
    { rowNumber: 6, lotId: "25GJ235074", baleId: 0, values: { CG: "41-2" } }
  ]);

  assert.equal(batches[0].values.CG, "31-2");
  assert.deepEqual(invalidBaleIds, [{ row: 6, lotId: "25GJ235074", baleId: "0" }]);
});
