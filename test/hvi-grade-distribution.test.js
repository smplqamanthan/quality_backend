import assert from "node:assert/strict";
import test from "node:test";
import { normalizeHviGradeDistributionRows } from "../utils/hvi-grade-distribution.js";

test("accepts only summarized invoice and grade counts", () => {
  assert.deepEqual(normalizeHviGradeDistributionRows([{
    invoice_no: " INV-1 ",
    mic_grade: " M1 ",
    plus_b_grade: " B2 ",
    no_of_bales: 3,
  }]), {
    data: [{
      invoice_no: "INV-1",
      mic_grade: "M1",
      plus_b_grade: "B2",
      no_of_bales: 3,
    }],
  });
});

test("rejects bale-level fields, invalid counts, and duplicate summary groups", () => {
  assert.match(normalizeHviGradeDistributionRows([{
    invoice_no: "INV-1",
    mic_grade: "M1",
    plus_b_grade: "B2",
    no_of_bales: 3,
    mic_reading: 3.5,
  }]).error, /unsupported column/);
  assert.match(normalizeHviGradeDistributionRows([{
    invoice_no: "INV-1",
    mic_grade: "M1",
    plus_b_grade: "B2",
    no_of_bales: 0,
  }]).error, /positive integer/);
  assert.match(normalizeHviGradeDistributionRows([
    { invoice_no: "INV-1", mic_grade: "M1", plus_b_grade: "B2", no_of_bales: 1 },
    { invoice_no: "INV-1", mic_grade: "M1", plus_b_grade: "B2", no_of_bales: 2 },
  ]).error, /duplicates/);
});
