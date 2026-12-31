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
        Unit: "Unit A",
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
      ignoredMismatches: [],
      mismatches: [{
        bargainNo: "27MH140160",
        unit: "Unit A",
        originalStock: 6,
        noOfBales: 5,
      }],
    }],
    ignoredRows: 1,
    skippedBargains: 0,
    skippedRows: [{
      "PO CODE": "invalid-code",
      "No of bales": 2,
      "Skip Reason": "Invalid or unrecognized PO CODE",
    }],
    skippedBargainDetails: [],
  });
});

test("excludes ignored mismatches from variety totals while returning them for review", () => {
  const summary = buildIndianCottonBalesMismatchSummary(
    [
      { "PO CODE": "PO-026MH140147", "No of bales": 8 },
      { "PO CODE": "PO-027MH140160", "No of bales": 5 },
    ],
    [
      { BARGAINNO: "26MH140147", Category: "Cotton", "Category Type": "Shankar", "Original Stock": 9 },
      { BARGAINNO: "27MH140160", Category: "Cotton", "Category Type": "Shankar", "Original Stock": 6 },
    ],
    ["026MH140147"],
  );

  assert.deepEqual(summary.categories, [{
    category: "Cotton",
    categoryType: "Shankar",
    checkedBargains: 1,
    matchingBargains: 0,
    mismatchedBargains: 1,
    mismatches: [{
      bargainNo: "27MH140160",
      unit: null,
      originalStock: 6,
      noOfBales: 5,
    }],
    ignoredMismatches: [{
      bargainNo: "26MH140147",
      unit: null,
      originalStock: 9,
      noOfBales: 8,
    }],
  }]);
});

test("keeps a variety available to review when all its mismatches are ignored", () => {
  const summary = buildIndianCottonBalesMismatchSummary(
    [{ "PO CODE": "PO-026MH140147", "No of bales": 8 }],
    [{
      BARGAINNO: "26MH140147",
      Category: "Cotton",
      "Category Type": "Shankar",
      Unit: "Unit B",
      "Original Stock": 9,
    }],
    ["26MH140147"],
  );

  assert.equal(summary.categories[0].mismatchedBargains, 0);
  assert.equal(summary.categories[0].checkedBargains, 0);
  assert.deepEqual(summary.categories[0].ignoredMismatches, [{
    bargainNo: "26MH140147",
    unit: "Unit B",
    originalStock: 9,
    noOfBales: 8,
  }]);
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

  assert.deepEqual(summary, {
    categories: [],
    ignoredRows: 1,
    skippedBargains: 1,
    skippedRows: [{
      "PO CODE": "C112302-026MH140147",
      "No of bales": null,
      "Skip Reason": "Missing No of bales",
    }],
    skippedBargainDetails: [{
      bargainNo: "26MH140147",
      poCodes: "C112301-026MH140147, C112302-026MH140147",
      weightShortageRowCount: 2,
      totalNoOfBales: 8,
      skipReason: "One or more weight shortage rows have a missing or invalid No of bales",
      resultMatches: 1,
      matchingBargainNos: "26MH140147",
      originalStock: 8,
      category: "Cotton",
      categoryType: "Shankar",
    }],
  });
});

test("reports missing and duplicate result matches for skipped bargains", () => {
  const summary = buildIndianCottonBalesMismatchSummary(
    [
      { "PO CODE": "PO-026MH140147", "No of bales": 8 },
      { "PO CODE": "PO-027MH140160", "No of bales": 5 },
      { "PO CODE": "PO-028MH140170", "No of bales": 3 },
    ],
    [
      { BARGAINNO: "27MH140160", "Original Stock": 5 },
      { BARGAINNO: "027MH140160", "Original Stock": 5 },
      { BARGAINNO: "28MH140170", "Original Stock": " " },
    ],
  );

  assert.equal(summary.skippedBargains, 3);
  assert.deepEqual(
    summary.skippedBargainDetails.map(({ bargainNo, skipReason }) => ({ bargainNo, skipReason })),
    [
      { bargainNo: "26MH140147", skipReason: "No matching Indian Cotton Results record" },
      { bargainNo: "27MH140160", skipReason: "Multiple Indian Cotton Results records match this bargain" },
      { bargainNo: "28MH140170", skipReason: "Original Stock is blank" },
    ],
  );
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
