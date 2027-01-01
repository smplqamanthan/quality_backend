import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSupplierHviInvoiceLookup,
  normalizeSupplierHviBulkLotPlanningUpdate,
  normalizeSupplierHviLotPlanningUpload,
  normalizeSupplierHviLotPlanningUpdate,
  normalizeSupplierHviResults,
} from "../utils/supplier-hvi-results.js";

test("normalizes supplier HVI rows for upsert", () => {
  const normalized = normalizeSupplierHviResults([{
    lot_no: " LOT-1 ",
    "no of bales": 3,
    avg_mic: 4.1,
    "invoice no": " INV-1 ",
  }]);

  assert.deepEqual(normalized, {
    data: [{
      lot_no: "LOT-1",
      "invoice no": "INV-1",
      "no of bales": 3,
      "fine_mic_below_3.8": null,
      avg_mic: 4.1,
      max_mic: null,
      min_mic: null,
      mic_cv: null,
      len: null,
      ui: null,
      str: null,
      rd: null,
      "avg plus_b": null,
      max_b: null,
      min_b: null,
      plus_b_cv: null,
      sfi: null,
      elong: null,
      trash: null,
    }],
  });
});

test("rejects invalid, duplicate, or unsupported supplier HVI rows", () => {
  assert.match(normalizeSupplierHviResults([]).error, /No supplier HVI results/);
  assert.match(normalizeSupplierHviResults([{ lot_no: "LOT-1", "no of bales": 1.5 }]).error, /integer/);
  assert.match(normalizeSupplierHviResults([
    { lot_no: "LOT-1" },
    { lot_no: "LOT-1" },
  ]).error, /appears more than once/);
  assert.match(normalizeSupplierHviResults([{ lot_no: "LOT-1", supplier: "Supplier A" }]).error, /unsupported column/);
});

test("aggregates supplier HVI values by invoice for imported cotton details", () => {
  const supplierHviByInvoice = buildSupplierHviInvoiceLookup([
    {
      lot_no: "LOT-1",
      "invoice no": " INV-1, INV-1, INV-2 ",
      "no of bales": 2,
      avg_mic: 3.5,
      max_mic: 3.9,
      min_mic: 3.1,
      mic_cv: 1,
      len: 28,
      ui: 82,
      str: 30,
      rd: 70,
      "avg plus_b": 7.2,
      max_b: 8,
      min_b: 6.5,
      plus_b_cv: 2,
    },
    {
      lot_no: "LOT-2",
      "invoice no": "INV-1",
      "no of bales": 6,
      avg_mic: 4.1,
      max_mic: 4.5,
      min_mic: 3.8,
      mic_cv: 3,
      len: 30,
      ui: 84,
      str: 32,
      rd: 72,
      "avg plus_b": 7.6,
      max_b: 8.5,
      min_b: 7,
      plus_b_cv: 4,
    },
  ]);

  assert.deepEqual(supplierHviByInvoice.get("INV-1"), {
    mic: 3.95,
    max_mic: 4.5,
    min_mic: 3.1,
    mic_cv: 2.5,
    uhml: 29.5,
    ui: 83.5,
    str: 31.5,
    rd: 71.5,
    b: 7.5,
    max_b: 8.5,
    min_b: 6.5,
    b_cv_percent: 3.5,
    no_of_container: 2,
    original_stock: 8,
  });
  assert.equal(supplierHviByInvoice.get("INV-2").mic, 3.5);
  assert.equal(supplierHviByInvoice.get("INV-2").no_of_container, 1);
  assert.equal(supplierHviByInvoice.get("INV-2").original_stock, 2);

  const supplierHviWithoutBaleCounts = buildSupplierHviInvoiceLookup([
    { lot_no: "LOT-3", "invoice no": "INV-3", "no of bales": 0, avg_mic: 3.1 },
    { lot_no: "LOT-4", "invoice no": "INV-3", "no of bales": null, avg_mic: 3.5 },
  ]);
  assert.equal(supplierHviWithoutBaleCounts.get("INV-3").mic, 3.3);
  assert.equal(supplierHviWithoutBaleCounts.get("INV-3").no_of_container, 2);
  assert.equal(supplierHviWithoutBaleCounts.get("INV-3").original_stock, 0);
});

test("normalizes lot planning updates and rejects invalid values", () => {
  assert.deepEqual(normalizeSupplierHviLotPlanningUpdate({
    invoice_no: " INV-1 ",
    lot_no: " LOT-1 ",
    planned_stock: 125.5,
    issue_to_unit: " Unit A ",
    product: " ",
  }), {
    data: {
      invoice_no: "INV-1",
      lot_no: "LOT-1",
      planned_stock: 125.5,
      issue_to_unit: "Unit A",
      product: null,
    },
  });
  assert.match(normalizeSupplierHviLotPlanningUpdate({
    invoice_no: "INV-1",
    lot_no: "LOT-1",
    planned_stock: -1,
    issue_to_unit: "",
    product: "",
  }).error, /non-negative/);
});

test("normalizes bulk lot planning rows and rejects duplicate lots", () => {
  assert.deepEqual(normalizeSupplierHviBulkLotPlanningUpdate({
    invoice_no: " INV-1 ",
    rows: [
      {
        lot_no: " LOT-1 ",
        planned_stock: 125,
        issue_to_unit: " Unit A ",
        product: " Cotton ",
      },
      {
        lot_no: "LOT-2",
        planned_stock: 0,
        issue_to_unit: "",
        product: "",
      },
    ],
  }), {
    data: {
      invoice_no: "INV-1",
      rows: [
        {
          lot_no: "LOT-1",
          planned_stock: 125,
          issue_to_unit: "Unit A",
          product: "Cotton",
        },
        {
          lot_no: "LOT-2",
          planned_stock: 0,
          issue_to_unit: null,
          product: null,
        },
      ],
    },
  });
  assert.match(normalizeSupplierHviBulkLotPlanningUpdate({
    invoice_no: "INV-1",
    rows: [
      { lot_no: "LOT-1", planned_stock: 1, issue_to_unit: "", product: "" },
      { lot_no: " LOT-1 ", planned_stock: 2, issue_to_unit: "", product: "" },
    ],
  }).error, /appears more than once/);
});

test("normalizes lot planning upload rows and rejects duplicate invoice-lot pairs", () => {
  assert.deepEqual(normalizeSupplierHviLotPlanningUpload({
    rows: [{
      invoice_no: " INV-1 ",
      lot_no: " LOT-1 ",
      planned_stock: 12,
      issue_to_unit: " Unit A ",
      product: " Cotton ",
    }],
  }), {
    data: {
      rows: [{
        invoice_no: "INV-1",
        lot_no: "LOT-1",
        planned_stock: 12,
        issue_to_unit: "Unit A",
        product: "Cotton",
      }],
    },
  });
  assert.match(normalizeSupplierHviLotPlanningUpload({
    rows: [
      { invoice_no: "INV-1", lot_no: "LOT-1", planned_stock: 1, issue_to_unit: "", product: "" },
      { invoice_no: " INV-1 ", lot_no: " LOT-1 ", planned_stock: 2, issue_to_unit: "", product: "" },
    ],
  }).error, /appears more than once/);
});
