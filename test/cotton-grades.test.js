import assert from "node:assert/strict";
import test from "node:test";
import { normalizeCottonGrade } from "../utils/cotton-grades.js";

test("normalizes required cotton grade fields", () => {
  assert.deepEqual(normalizeCottonGrade({
    parameter: " MIC ",
    grade: " A ",
    limit: " 3.8 - 4.2 ",
  }), {
    data: {
      parameter: "MIC",
      grade: "A",
      limit: "3.8 - 4.2",
    },
  });
});

test("rejects cotton grades with missing required fields", () => {
  assert.match(normalizeCottonGrade({ parameter: "MIC", grade: "A", limit: " " }).error, /Limit is required/);
});
