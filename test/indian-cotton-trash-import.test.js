import assert from "node:assert/strict";
import test from "node:test";
import { buildIndianCottonTrashImportPlan } from "../utils/indian-cotton-trash-import.js";

test("plans blank-only Trash updates for existing bargains and reports skips", () => {
  const plan = buildIndianCottonTrashImportPlan(
    [
      { bargainNo: "26GJ201163", trash: 1.77 },
      { bargainNo: "26MH140913", trash: 2.35 },
      { bargainNo: "26MH140929", trash: 1.82 },
      { bargainNo: "26MH140860", trash: 1.54 },
    ],
    [
      { BARGAINNO: "026GJ201163", "TRASH%": null },
      { BARGAINNO: "26MH140913", "TRASH%": 1.9 },
      { BARGAINNO: "26MH140860", "TRASH%": "" },
    ],
  );

  assert.deepEqual(plan, {
    updates: [
      { bargainNo: "026GJ201163", expectedTrash: null, trash: 1.77 },
      { bargainNo: "26MH140860", expectedTrash: "", trash: 1.54 },
    ],
    existingEntries: [{ bargainNo: "26MH140913", trash: 1.9 }],
    notFound: ["26MH140929"],
    ambiguousBargains: [],
    duplicateUploadBargains: [],
  });
});

test("does not plan updates for duplicate uploaded or duplicate result bargains", () => {
  const plan = buildIndianCottonTrashImportPlan(
    [
      { bargainNo: "26GJ201163", trash: 1.77 },
      { bargainNo: "026GJ201163", trash: 1.8 },
      { bargainNo: "26MH140913", trash: 2.35 },
    ],
    [
      { BARGAINNO: "26GJ201163", "TRASH%": null },
      { BARGAINNO: "26MH140913", "TRASH%": null },
      { BARGAINNO: "026MH140913", "TRASH%": null },
    ],
  );

  assert.deepEqual(plan, {
    updates: [],
    existingEntries: [],
    notFound: [],
    ambiguousBargains: ["26MH140913"],
    duplicateUploadBargains: ["26GJ201163"],
  });
});
