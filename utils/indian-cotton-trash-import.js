import { canonicalIndianCottonHviBargainNo } from "./indian-cotton-hvi.js";

function isBlank(value) {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

export function buildIndianCottonTrashImportPlan(rows, resultRows) {
  const uploadedByBargain = new Map();
  const resultsByBargain = new Map();

  for (const row of rows) {
    const key = canonicalIndianCottonHviBargainNo(row.bargainNo).toUpperCase();
    const matchingRows = uploadedByBargain.get(key) ?? [];
    matchingRows.push(row);
    uploadedByBargain.set(key, matchingRows);
  }

  for (const row of resultRows) {
    const bargainNo = String(row.BARGAINNO ?? "").trim();
    if (!bargainNo) continue;
    const key = canonicalIndianCottonHviBargainNo(bargainNo).toUpperCase();
    const matchingRows = resultsByBargain.get(key) ?? [];
    matchingRows.push(row);
    resultsByBargain.set(key, matchingRows);
  }

  const updates = [];
  const existingEntries = [];
  const notFound = [];
  const ambiguousBargains = [];
  const duplicateUploadBargains = [];

  for (const [key, uploadedRows] of uploadedByBargain) {
    const bargainNo = uploadedRows[0].bargainNo;
    if (uploadedRows.length > 1) {
      duplicateUploadBargains.push(bargainNo);
      continue;
    }

    const matchingResults = resultsByBargain.get(key) ?? [];
    if (matchingResults.length === 0) {
      notFound.push(bargainNo);
      continue;
    }
    if (matchingResults.length > 1) {
      ambiguousBargains.push(bargainNo);
      continue;
    }

    const result = matchingResults[0];
    if (!isBlank(result["TRASH%"])) {
      existingEntries.push({
        bargainNo,
        trash: result["TRASH%"],
      });
      continue;
    }

    updates.push({
      bargainNo: String(result.BARGAINNO).trim(),
      expectedTrash: result["TRASH%"],
      trash: uploadedRows[0].trash,
    });
  }

  return {
    updates,
    existingEntries,
    notFound,
    ambiguousBargains,
    duplicateUploadBargains,
  };
}
