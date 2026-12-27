import assert from "node:assert/strict";
import test from "node:test";
import { normalizeLotNowCurrentStockRows } from "../utils/lot-now-current-stock.js";
import {
  buildImportedCottonArrivalDateLookup,
  buildLotNowCurrentStockArrivalDateLookup,
  buildLotNowCurrentStockInvoiceArrivalDateLookup,
  normalizeLotNowCurrentStockLotNo,
} from "../utils/lot-now-current-stock-arrival-dates.js";

test("normalizes lot now stock values and preserves a blank date for the table default", () => {
  const [row] = normalizeLotNowCurrentStockRows([{
    warehouse: "  Main ",
    gross_wt: "120.5",
    no_of_elements: "4",
    as_on_date: "",
  }]);

  assert.equal(row.warehouse, "Main");
  assert.equal(row.gross_wt, 120.5);
  assert.equal(row.no_of_elements, 4);
  assert.equal(row.as_on_date, null);
  assert.equal(row.net_wt, null);
});

test("rejects an invalid as-on date", () => {
  assert.throws(
    () => normalizeLotNowCurrentStockRows([{ as_on_date: "2026-02-30" }]),
    /Row 2: "as_on_date" must be a valid YYYY-MM-DD date or blank/,
  );
});

test("rejects fractional element counts and unsupported columns", () => {
  assert.throws(
    () => normalizeLotNowCurrentStockRows([{ no_of_elements: 1.5 }]),
    /"no_of_elements" must be a whole number/,
  );
  assert.throws(
    () => normalizeLotNowCurrentStockRows([{ id: "generated" }]),
    /unsupported column "id"/,
  );
});

test("rejects empty replacement data", () => {
  assert.throws(
    () => normalizeLotNowCurrentStockRows([]),
    /at least one data row/,
  );
});

test("normalizes legacy lot numbers for weight shortage matching", () => {
  assert.equal(normalizeLotNowCurrentStockLotNo("6MH140010A"), "26MH140010");
  assert.equal(normalizeLotNowCurrentStockLotNo("26mh140010"), "26MH140010");
});

test("uses the latest MRN date for each lot extracted from the PO code", () => {
  const arrivalDates = buildLotNowCurrentStockArrivalDateLookup([
    { "PO CODE": "PO-26MH140010", "MRN DATE": "2026-10-03" },
    { "PO CODE": "PO-26MH140010", "MRN DATE": "2026-12-21" },
    { "PO CODE": "PO-26MH140011", "MRN DATE": "2026-11-10" },
    { "PO CODE": "PO-not-a-lot", "MRN DATE": "2026-12-25" },
    { "PO CODE": "PO-26MH140012", "MRN DATE": null },
  ]);

  assert.equal(
    arrivalDates.get(normalizeLotNowCurrentStockLotNo("6MH140010A")),
    "2026-12-21",
  );
  assert.equal(arrivalDates.get("26MH140011"), "2026-11-10");
  assert.equal(arrivalDates.has("26MH140012"), false);
});

test("uses the latest MRN date matched by invoice number", () => {
  const arrivalDates = buildLotNowCurrentStockInvoiceArrivalDateLookup([
    { "INVOICE NO": " lot-001 ", "MRN DATE": "2026-10-03" },
    { "INVOICE NO": "LOT-001", "MRN DATE": "2026-12-21" },
    { "INVOICE NO": null, "MRN DATE": "2026-12-25" },
  ]);

  assert.equal(arrivalDates.get("LOT-001"), "2026-12-21");
  assert.equal(arrivalDates.size, 1);
});

test("uses imported cotton arrival dates as fallback values keyed by lot now", () => {
  const arrivalDates = buildImportedCottonArrivalDateLookup([
    { lot_now: " lot-001 ", date_of_arrival: "2026-08-14" },
    { lot_now: "LOT-001", date_of_arrival: "2026-09-20" },
    { lot_now: "LOT-002", date_of_arrival: null },
  ]);

  assert.equal(arrivalDates.get("LOT-001"), "2026-09-20");
  assert.equal(arrivalDates.has("LOT-002"), false);
});
