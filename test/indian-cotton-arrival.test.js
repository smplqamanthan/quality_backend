import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeIndianCottonArrivalBargainNo,
  normalizeIndianCottonArrivalGodown
} from "../utils/indian-cotton-arrival.js";

test("accepts cotton arrival bargain numbers starting with prefixes 25 through 29", () => {
  for (const prefix of ["25", "26", "27", "28", "29"]) {
    const bargainNo = `${prefix}GJ123456`;
    assert.equal(normalizeIndianCottonArrivalBargainNo(bargainNo), bargainNo);
  }
});

test("strips leading zeroes when they precede a valid 25-29 prefix", () => {
  for (const prefix of ["25", "26", "27", "28", "29"]) {
    assert.equal(normalizeIndianCottonArrivalBargainNo(`0${prefix}GJ123456`), `${prefix}GJ123456`);
  }
});

test("rejects cotton arrival bargain numbers outside the 25-29 prefix range", () => {
  for (const bargainNo of ["06GJ123456", "024GJ123456", "030GJ123456", "45GJ123456", "99GJ123456", ""]) {
    assert.throws(() => normalizeIndianCottonArrivalBargainNo(bargainNo), /25 through 29/);
  }
});

test("strips a leading Z from a numeric Godwn value", () => {
  assert.equal(normalizeIndianCottonArrivalGodown("Z53"), "53");
  assert.equal(normalizeIndianCottonArrivalGodown(" z53 "), "53");
  assert.equal(normalizeIndianCottonArrivalGodown("53"), "53");
});
