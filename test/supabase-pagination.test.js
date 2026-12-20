import assert from "node:assert/strict";
import test from "node:test";
import { paginateSupabasePages } from "../utils/supabase-pagination.js";

test("paginates through full pages and the final partial page", async () => {
  const requestedRanges = [];
  const pages = [
    Array.from({ length: 2 }, (_, index) => index),
    [2]
  ];
  const rows = [];

  for await (const page of paginateSupabasePages(async (from, to) => {
    requestedRanges.push([from, to]);
    return { data: pages.shift(), error: null };
  }, 2)) {
    rows.push(...page);
  }

  assert.deepEqual(rows, [0, 1, 2]);
  assert.deepEqual(requestedRanges, [[0, 1], [2, 3]]);
});

test("requests an empty page when the row count is an exact page-size multiple", async () => {
  const requestedRanges = [];
  const pages = [[0, 1], [2, 3], []];
  const rows = [];

  for await (const page of paginateSupabasePages(async (from, to) => {
    requestedRanges.push([from, to]);
    return { data: pages.shift(), error: null };
  }, 2)) {
    rows.push(...page);
  }

  assert.deepEqual(rows, [0, 1, 2, 3]);
  assert.deepEqual(requestedRanges, [[0, 1], [2, 3], [4, 5]]);
});

test("propagates Supabase page errors", async () => {
  const failure = new Error("Query failed");
  const pages = paginateSupabasePages(async () => ({ data: null, error: failure }));

  await assert.rejects(async () => {
    for await (const page of pages) void page;
  }, failure);
});
