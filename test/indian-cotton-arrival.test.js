import assert from "node:assert/strict";
import test from "node:test";
import { normalizeIndianCottonArrivalBargainNo } from "../utils/indian-cotton-arrival.js";

test("removes leading zeroes from valid cotton arrival bargain prefixes", () => {
  assert.equal(normalizeIndianCottonArrivalBargainNo("025GJ123456"), "25GJ123456");
  assert.equal(normalizeIndianCottonArrivalBargainNo("026GJ123456"), "26GJ123456");
  assert.equal(normalizeIndianCottonArrivalBargainNo("045GJ123456"), "45GJ123456");
  assert.equal(normalizeIndianCottonArrivalBargainNo("99GJ123456"), "99GJ123456");
});

test("rejects cotton arrival bargain numbers outside the 25-99 prefix range", () => {
  assert.throws(() => normalizeIndianCottonArrivalBargainNo("024GJ123456"), /25 through 99/);
  assert.throws(() => normalizeIndianCottonArrivalBargainNo("100GJ123456"), /25 through 99/);
  assert.throws(() => normalizeIndianCottonArrivalBargainNo(""), /25 through 99/);
});
