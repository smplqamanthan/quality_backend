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

test("skips a weight shortage row when PO CODE and INVOICE NO match", () => {
  const result = filterDuplicateWeightShortageRows(
    [{ ...existingRow, "No of bales": "10.00" }],
    [existingRow],
  );

  assert.deepEqual(result, { rows: [], duplicatesSkipped: 1 });
});

test("skips same PO CODE and INVOICE NO even when other fields differ", () => {
  const result = filterDuplicateWeightShortageRows(
    [{ ...existingRow, "MRN CODE": "MRN-2", "No of bales": 11 }],
    [existingRow],
  );

  assert.deepEqual(result, { rows: [], duplicatesSkipped: 1 });
});

test("accepts the same invoice number when PO CODE differs", () => {
  const result = filterDuplicateWeightShortageRows(
    [{ ...existingRow, "PO CODE": "PO-2" }],
    [existingRow],
  );

  assert.deepEqual(result, {
    rows: [{ ...existingRow, "PO CODE": "PO-2" }],
    duplicatesSkipped: 0,
  });
});

test("accepts the same PO CODE when invoice number differs", () => {
  const result = filterDuplicateWeightShortageRows(
    [{ ...existingRow, "INVOICE NO": "INV-2" }],
    [existingRow],
  );

  assert.deepEqual(result, {
    rows: [{ ...existingRow, "INVOICE NO": "INV-2" }],
    duplicatesSkipped: 0,
  });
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
