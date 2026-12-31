import { canonicalIndianCottonHviBargainNo } from "./indian-cotton-hvi.js";
import { normalizeIndianCottonArrivalBargainNo } from "./indian-cotton-arrival.js";

function isBlank(value) {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

export function extractIndianCottonBargainNoFromPoCode(value) {
  const poCode = String(value ?? "").trim();
  const match = /(?:^|-)(0*2[5-9][a-z0-9]*)$/i.exec(poCode);
  if (!match) return null;

  try {
    return normalizeIndianCottonArrivalBargainNo(match[1]).toUpperCase();
  } catch {
    return null;
  }
}

export function buildIndianCottonSupplierUpdates(weightShortageRows, resultRows) {
  const suppliersByBargain = new Map();
  let ignoredRows = 0;

  for (const row of weightShortageRows) {
    const bargainNo = extractIndianCottonBargainNoFromPoCode(row["PO CODE"]);
    const supplier = String(row.SUPPLIER ?? "").trim();
    if (!bargainNo || !supplier) {
      ignoredRows += 1;
      continue;
    }

    const key = canonicalIndianCottonHviBargainNo(bargainNo).toUpperCase();
    const existing = suppliersByBargain.get(key);
    if (existing && existing.supplier !== supplier) existing.conflict = true;
    else if (!existing) suppliersByBargain.set(key, { bargainNo, supplier, conflict: false });
  }

  const resultsByBargain = new Map();
  const duplicateResults = new Set();
  for (const row of resultRows) {
    const bargainNo = String(row.BARGAINNO ?? "").trim();
    if (!bargainNo) continue;

    const key = canonicalIndianCottonHviBargainNo(bargainNo).toUpperCase();
    if (resultsByBargain.has(key)) duplicateResults.add(key);
    else resultsByBargain.set(key, row);
  }

  const updates = [];
  let conflictingBargains = 0;
  let missingResultBargains = 0;
  let duplicateResultBargains = 0;
  let alreadyFilledBargains = 0;
  for (const [key, source] of suppliersByBargain) {
    if (source.conflict) {
      conflictingBargains += 1;
      continue;
    }
    if (duplicateResults.has(key)) {
      duplicateResultBargains += 1;
      continue;
    }

    const result = resultsByBargain.get(key);
    if (!result) {
      missingResultBargains += 1;
      continue;
    }
    if (!isBlank(result.Supplier)) {
      alreadyFilledBargains += 1;
      continue;
    }
    updates.push({ bargainNo: String(result.BARGAINNO).trim(), supplier: source.supplier });
  }

  return {
    updates,
    ignoredRows,
    conflictingBargains,
    missingResultBargains,
    duplicateResultBargains,
    alreadyFilledBargains,
  };
}

export function buildIndianCottonBalesMismatchSummary(weightShortageRows, resultRows, ignoredBargainNos = []) {
  const balesByBargain = new Map();
  const invalidBargains = new Set();
  const rowsByBargain = new Map();
  const skippedRows = [];
  let ignoredRows = 0;

  for (const row of weightShortageRows) {
    const bargainNo = extractIndianCottonBargainNoFromPoCode(row["PO CODE"]);
    const bales = Number(row["No of bales"]);
    const reasons = [];
    if (!bargainNo) {
      reasons.push("Invalid or unrecognized PO CODE");
    } else {
      const bargainRows = rowsByBargain.get(bargainNo) ?? [];
      bargainRows.push(row);
      rowsByBargain.set(bargainNo, bargainRows);
    }

    if (isBlank(row["No of bales"])) {
      reasons.push("Missing No of bales");
    } else if (!Number.isFinite(bales)) {
      reasons.push("No of bales is not numeric");
    }

    if (reasons.length > 0) {
      ignoredRows += 1;
      skippedRows.push({ ...row, "Skip Reason": reasons.join("; ") });
    }

    if (!bargainNo) continue;
    if (isBlank(row["No of bales"]) || !Number.isFinite(bales)) {
      invalidBargains.add(bargainNo);
      continue;
    }
    balesByBargain.set(bargainNo, (balesByBargain.get(bargainNo) ?? 0) + bales);
  }

  const resultsByBargain = new Map();
  for (const row of resultRows) {
    const bargainNo = String(row.BARGAINNO ?? "").trim();
    if (!bargainNo) continue;

    const key = canonicalIndianCottonHviBargainNo(bargainNo).toUpperCase();
    const matches = resultsByBargain.get(key) ?? [];
    matches.push(row);
    resultsByBargain.set(key, matches);
  }

  const categoryCounts = new Map();
  const skippedBargainDetails = [];
  const ignoredBargains = new Set(ignoredBargainNos.map((bargainNo) =>
    canonicalIndianCottonHviBargainNo(String(bargainNo).trim()).toUpperCase()
  ));
  const bargainNumbers = new Set([...balesByBargain.keys(), ...invalidBargains]);
  for (const bargainNo of bargainNumbers) {
    const bales = balesByBargain.get(bargainNo) ?? null;
    const resultMatches = resultsByBargain.get(bargainNo) ?? [];
    const result = resultMatches[0] ?? null;
    const reasons = [];
    if (invalidBargains.has(bargainNo)) {
      reasons.push("One or more weight shortage rows have a missing or invalid No of bales");
    }
    if (resultMatches.length === 0) reasons.push("No matching Indian Cotton Results record");
    if (resultMatches.length > 1) reasons.push("Multiple Indian Cotton Results records match this bargain");
    if (result && isBlank(result["Original Stock"])) reasons.push("Original Stock is blank");

    const originalStock = result && !isBlank(result["Original Stock"])
      ? Number(result["Original Stock"])
      : null;
    if (result && originalStock !== null && !Number.isFinite(originalStock)) {
      reasons.push("Original Stock is not numeric");
    }

    if (reasons.length > 0) {
      const sourceRows = rowsByBargain.get(bargainNo) ?? [];
      skippedBargainDetails.push({
        bargainNo,
        poCodes: [...new Set(sourceRows.map((row) => String(row["PO CODE"] ?? "").trim()).filter(Boolean))].join(", "),
        weightShortageRowCount: sourceRows.length,
        totalNoOfBales: bales,
        skipReason: reasons.join("; "),
        resultMatches: resultMatches.length,
        matchingBargainNos: [...new Set(resultMatches.map((row) => String(row.BARGAINNO ?? "").trim()).filter(Boolean))].join(", "),
        originalStock: result?.["Original Stock"] ?? null,
        category: result?.Category ?? null,
        categoryType: result?.["Category Type"] ?? null,
      });
      continue;
    }

    const category = isBlank(result.Category) ? "Uncategorized" : String(result.Category).trim();
    const categoryType = isBlank(result["Category Type"])
      ? "Unspecified"
      : String(result["Category Type"]).trim();
    const key = JSON.stringify([category, categoryType]);
    const counts = categoryCounts.get(key) ?? {
      category,
      categoryType,
      checkedBargains: 0,
      matchingBargains: 0,
      mismatchedBargains: 0,
      mismatches: [],
      ignoredMismatches: [],
    };

    if (Math.abs(bales - originalStock) < 1e-9) {
      counts.checkedBargains += 1;
      counts.matchingBargains += 1;
    }
    else {
      const mismatch = {
        bargainNo: String(result.BARGAINNO).trim(),
        unit: result.Unit ?? null,
        originalStock,
        noOfBales: bales,
      };
      if (ignoredBargains.has(canonicalIndianCottonHviBargainNo(mismatch.bargainNo).toUpperCase())) {
        counts.ignoredMismatches.push(mismatch);
      } else {
        counts.checkedBargains += 1;
        counts.mismatchedBargains += 1;
        counts.mismatches.push(mismatch);
      }
    }
    categoryCounts.set(key, counts);
  }

  const categories = [...categoryCounts.values()].sort((left, right) =>
    left.category.localeCompare(right.category) || left.categoryType.localeCompare(right.categoryType)
  );
  return {
    categories,
    ignoredRows,
    skippedBargains: skippedBargainDetails.length,
    skippedRows,
    skippedBargainDetails,
  };
}
