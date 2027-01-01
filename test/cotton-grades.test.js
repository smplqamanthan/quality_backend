import assert from "node:assert/strict";
import test from "node:test";
import { normalizeCottonGrade, normalizeCottonGradeParameter } from "../utils/cotton-grades.js";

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

test("stores +B parameter names in canonical case", () => {
  assert.deepEqual(normalizeCottonGrade({
    parameter: " +b ",
    grade: " B1 ",
    limit: " 7.0-8.0 ",
  }), {
    data: {
      parameter: "+B",
      grade: "B1",
      limit: "7.0-8.0",
    },
  });
});

test("normalizes existing lowercase +b parameter names when loaded", () => {
  assert.equal(normalizeCottonGradeParameter(" +b "), "+B");
  assert.equal(normalizeCottonGradeParameter("PlusB"), "+B");
  assert.equal(normalizeCottonGradeParameter("MIC"), "MIC");
});

test("rejects cotton grades with missing required fields", () => {
  assert.match(normalizeCottonGrade({ parameter: "MIC", grade: "A", limit: " " }).error, /Limit is required/);
});
