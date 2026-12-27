import assert from "node:assert/strict";
import test from "node:test";
import { getImportedCottonCreationStatus, getImportedCottonStatus } from "../utils/imported-cotton-status.js";

test("defaults an empty new record to unused", () => {
  assert.equal(getImportedCottonStatus({}), "unused");
});

test("marks a new record without an arrival date as upcoming", () => {
  assert.equal(
    getImportedCottonCreationStatus({ date_of_arrival: null, original_stock: 100 }),
    "upcoming",
  );
});

test("calculates status normally for a new record with an arrival date", () => {
  assert.equal(
    getImportedCottonCreationStatus({ date_of_arrival: "2026-12-26", original_stock: 100 }),
    "running",
  );
});

test("marks a nonblank zero current stock as used", () => {
  assert.equal(
    getImportedCottonStatus({ original_stock: 100, current_stock: 0, planned_stock: 100 }),
    "used",
  );
});

test("marks equal original, current, and balance stocks as unused", () => {
  assert.equal(
    getImportedCottonStatus({ original_stock: 100, current_stock: 100, planned_stock: 0 }),
    "unused",
  );
});

test("marks nonzero current stock equal to balance as remaining", () => {
  assert.equal(
    getImportedCottonStatus({ original_stock: 100, current_stock: 40, planned_stock: 60 }),
    "remaining",
  );
});

test("marks all other stock combinations as running", () => {
  assert.equal(
    getImportedCottonStatus({ original_stock: 100, current_stock: 20, planned_stock: 40 }),
    "running",
  );
});
