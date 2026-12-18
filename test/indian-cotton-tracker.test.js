import assert from "node:assert/strict";
import test from "node:test";
import { getIndianCottonTrackerPeriod } from "../utils/indian-cotton-tracker.js";

test("groups prior months monthly and current month dates daily before the first full week", () => {
  assert.deepEqual(getIndianCottonTrackerPeriod("2026-11-18", "2026-12-03"), {
    key: "month:2026-11",
    sortDate: "2026-11-01",
    label: "November 2026"
  });
  assert.equal(getIndianCottonTrackerPeriod("2026-12-03", "2026-12-03").key, "day:2026-12-03");
  assert.equal(getIndianCottonTrackerPeriod("2026-12-04", "2026-12-03"), null);
});

test("collapses completed weeks and keeps the current partial week daily", () => {
  const asOfDayNine = "2026-12-09";
  assert.equal(getIndianCottonTrackerPeriod("2026-12-07", asOfDayNine).key, "week:2026-12:1");
  assert.equal(getIndianCottonTrackerPeriod("2026-12-08", asOfDayNine).key, "day:2026-12-08");
  assert.equal(getIndianCottonTrackerPeriod("2026-12-09", asOfDayNine).key, "day:2026-12-09");

  const asOfDayEighteen = "2026-12-18";
  assert.equal(getIndianCottonTrackerPeriod("2026-12-14", asOfDayEighteen).key, "week:2026-12:2");
  assert.equal(getIndianCottonTrackerPeriod("2026-12-15", asOfDayEighteen).key, "day:2026-12-15");
});

test("keeps days 29 to 31 daily even after week four is complete", () => {
  assert.equal(getIndianCottonTrackerPeriod("2026-12-28", "2026-12-31").key, "week:2026-12:4");
  assert.equal(getIndianCottonTrackerPeriod("2026-12-29", "2026-12-31").key, "day:2026-12-29");
  assert.equal(getIndianCottonTrackerPeriod("2026-12-31", "2026-12-31").key, "day:2026-12-31");
});
