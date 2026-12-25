import assert from "node:assert/strict";
import test from "node:test";
import { buildImportedCottonStockMismatches } from "../utils/imported-cotton-stock-mismatches.js";

test("aggregates imported stock and weight-shortage bales, returning only imported invoice mismatches", () => {
  const result = buildImportedCottonStockMismatches(
    [
      { id: "1", invoice_no: "INV-1", original_stock: 100 },
      { id: "2", invoice_no: " inv-1 ", original_stock: 50 },
      { id: "3", invoice_no: "INV-2", original_stock: 30 },
      { id: "4", invoice_no: "INV-3", original_stock: 12 },
    ],
    [
      { "INVOICE NO": "inv-1", "No of bales": 80 },
      { "INVOICE NO": "INV-1", "No of bales": 60 },
      { "INVOICE NO": "INV-2", "No of bales": 30 },
      { "INVOICE NO": "WEIGHT-ONLY", "No of bales": 500 },
    ],
  );

  assert.deepEqual(result, [
    { invoiceNo: "INV-1", originalStock: 150, noOfBales: 140, recordIds: ["1", "2"] },
    { invoiceNo: "INV-3", originalStock: 12, noOfBales: 0, recordIds: ["4"] },
  ]);
});

test("treats missing weight-shortage bales as zero for imported invoices", () => {
  assert.deepEqual(
    buildImportedCottonStockMismatches([{ id: "1", invoice_no: "INV-1", original_stock: 12 }], []),
    [{ invoiceNo: "INV-1", originalStock: 12, noOfBales: 0, recordIds: ["1"] }],
  );
});

test("rejects nonnumeric stock or bale values", () => {
  assert.throws(
    () => buildImportedCottonStockMismatches([{ invoice_no: "INV-1", original_stock: "bad" }], []),
    /original_stock/,
  );
  assert.throws(
    () => buildImportedCottonStockMismatches([], [{ "INVOICE NO": "INV-1", "No of bales": "bad" }]),
    /No of bales/,
  );
});
