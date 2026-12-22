import assert from "node:assert/strict";
import test from "node:test";
import {
  buildIndianCottonBalesMismatchSummary,
  buildIndianCottonSupplierUpdates,
  extractIndianCottonBargainNoFromPoCode,
} from "../utils/indian-cotton-bales-matching.js";

test("extracts normalized bargain numbers from weight shortage PO codes", () => {
  assert.equal(extractIndianCottonBargainNoFromPoCode("C112301-026MH140147"), "26MH140147");
  assert.equal(extractIndianCottonBargainNoFromPoCode("C112301-026mh140147"), "26MH140147");
  assert.equal(extractIndianCottonBargainNoFromPoCode("C112301-OTHER"), null);
});

test("aggregates bales by bargain and counts mismatches by category and type", () => {
  const summary = buildIndianCottonBalesMismatchSummary(
    [
      { "PO CODE": "C112301-026MH140147", "No of bales": 8 },
      { "PO CODE": "C112302-026MH140147", "No of bales": 4 },
      { "PO CODE": "C112303-027MH140160", "No of bales": 5 },
      { "PO CODE": "invalid-code", "No of bales": 2 },
    ],
    [
      {
        BARGAINNO: "26MH140147",
        Category: "Cotton",
        "Category Type": "Shankar",
        "Original Stock": 12,
      },
      {
        BARGAINNO: "27MH140160",
        Category: "Cotton",
        "Category Type": "Shankar",
        "Original Stock": 6,
      },
    ],
  );

  assert.deepEqual(summary, {
    categories: [{
      category: "Cotton",
      categoryType: "Shankar",
      checkedBargains: 2,
      matchingBargains: 1,
      mismatchedBargains: 1,
      mismatches: [{
        bargainNo: "27MH140160",
        originalStock: 6,
        noOfBales: 5,
      }],
    }],
    ignoredRows: 1,
    skippedBargains: 0,
  });
});

test("skips a bargain when any of its weight shortage rows has an invalid bale count", () => {
  const summary = buildIndianCottonBalesMismatchSummary(
    [
      { "PO CODE": "C112301-026MH140147", "No of bales": 8 },
      { "PO CODE": "C112302-026MH140147", "No of bales": null },
    ],
    [{
      BARGAINNO: "26MH140147",
      Category: "Cotton",
      "Category Type": "Shankar",
      "Original Stock": 8,
    }],
  );

  assert.deepEqual(summary, { categories: [], ignoredRows: 1, skippedBargains: 1 });
});

test("builds supplier updates by normalized bargain and skips ambiguous or unmatched suppliers", () => {
  const summary = buildIndianCottonSupplierUpdates(
    [
      { "PO CODE": "PO-026MH140147", SUPPLIER: "Supplier A" },
      { "PO CODE": "PO-26MH140147", SUPPLIER: "Supplier A" },
      { "PO CODE": "PO-027MH140160", SUPPLIER: "Supplier B" },
      { "PO CODE": "PO-27MH140160", SUPPLIER: "Supplier X" },
      { "PO CODE": "PO-028MH140170", SUPPLIER: "Supplier C" },
      { "PO CODE": "PO-029MH140180", SUPPLIER: "Supplier D" },
      { "PO CODE": "PO-25MH140130", SUPPLIER: "Supplier E" },
      { "PO CODE": "invalid-code", SUPPLIER: "Supplier D" },
      { "PO CODE": "PO-030MH140190", SUPPLIER: " " },
    ],
    [
      { BARGAINNO: "26MH140147" },
      { BARGAINNO: "27MH140160" },
      { BARGAINNO: "28MH140170" },
      { BARGAINNO: "028MH140170" },
      { BARGAINNO: "25MH140130", Supplier: "Existing Supplier" },
    ],
  );

  assert.deepEqual(summary, {
    updates: [{ bargainNo: "26MH140147", supplier: "Supplier A" }],
    ignoredRows: 2,
    conflictingBargains: 1,
    missingResultBargains: 1,
    duplicateResultBargains: 1,
    alreadyFilledBargains: 1,
  });
});
