import assert from "node:assert/strict";
import test from "node:test";
import { extractIndianCottonCropYear } from "../utils/indian-cotton-crop-year.js";

test("extracts crop years while ignoring descriptive Remark 2 text", () => {
  assert.equal(extractIndianCottonCropYear("2026-27"), "2026-27");
  assert.equal(extractIndianCottonCropYear("Cotton Crop Year 2026-27"), "2026-27");
  assert.equal(extractIndianCottonCropYear("Crop Year: 2026–2027"), "2026-27");
  assert.equal(extractIndianCottonCropYear("2019-20"), "2019-20");
  assert.equal(extractIndianCottonCropYear("1999-00"), "1999-00");
  assert.equal(extractIndianCottonCropYear("cotton crop year"), null);
  assert.equal(extractIndianCottonCropYear("2026-28"), null);
});
