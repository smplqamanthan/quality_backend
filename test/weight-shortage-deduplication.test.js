import assert from "node:assert/strict";
import test from "node:test";
import { filterDuplicateWeightShortageRows } from "../utils/weight-shortage-deduplication.js";

const existingRow = {
  "PO CODE": "PO-1",
  "MRN CODE": "MRN-1",
  "INVOICE NO": "INV-1",
  "INVOICE DATE": "2026-01-31",
  "No of bales": 10,
};

test("skips a weight shortage row when all duplicate fields match", () => {
  const result = filterDuplicateWeightShortageRows(
    [{ ...existingRow, "No of bales": "10.00" }],
    [existingRow],
  );

  assert.deepEqual(result, { rows: [], duplicatesSkipped: 1 });
});

test("accepts a weight shortage row when any duplicate field differs", () => {
  const changes = [
    ["PO CODE", "PO-2"],
    ["MRN CODE", "MRN-2"],
    ["INVOICE NO", "INV-2"],
    ["INVOICE DATE", "2026-02-01"],
    ["No of bales", 11],
  ];

  for (const [column, value] of changes) {
    const result = filterDuplicateWeightShortageRows(
      [{ ...existingRow, [column]: value }],
      [existingRow],
    );

    assert.equal(result.rows.length, 1, `${column} differences must not count as duplicates`);
    assert.equal(result.duplicatesSkipped, 0);
  }
});

test("skips duplicates repeated within the same upload", () => {
  const result = filterDuplicateWeightShortageRows([
    existingRow,
    { ...existingRow, "No of bales": "10.0" },
    { ...existingRow, "PO CODE": "PO-2" },
  ], []);

  assert.deepEqual(result, {
    rows: [existingRow, { ...existingRow, "PO CODE": "PO-2" }],
    duplicatesSkipped: 1,
  });
});
