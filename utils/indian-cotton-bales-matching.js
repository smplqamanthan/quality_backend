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

export function buildIndianCottonBalesMismatchSummary(weightShortageRows, resultRows) {
  const balesByBargain = new Map();
  const invalidBargains = new Set();
  let ignoredRows = 0;

  for (const row of weightShortageRows) {
    const bargainNo = extractIndianCottonBargainNoFromPoCode(row["PO CODE"]);
    const bales = Number(row["No of bales"]);
    if (!bargainNo) {
      ignoredRows += 1;
      continue;
    }
    if (isBlank(row["No of bales"]) || !Number.isFinite(bales)) {
      ignoredRows += 1;
      invalidBargains.add(bargainNo);
      continue;
    }

    balesByBargain.set(bargainNo, (balesByBargain.get(bargainNo) ?? 0) + bales);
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

  const categoryCounts = new Map();
  let skippedBargains = 0;
  for (const [bargainNo, bales] of balesByBargain) {
    const result = resultsByBargain.get(bargainNo);
    if (invalidBargains.has(bargainNo) || !result || duplicateResults.has(bargainNo) || isBlank(result["Original Stock"])) {
      skippedBargains += 1;
      continue;
    }

    const originalStock = Number(result["Original Stock"]);
    if (!Number.isFinite(originalStock)) {
      skippedBargains += 1;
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
    };

    counts.checkedBargains += 1;
    if (Math.abs(bales - originalStock) < 1e-9) counts.matchingBargains += 1;
    else {
      counts.mismatchedBargains += 1;
      counts.mismatches.push({
        bargainNo: String(result.BARGAINNO).trim(),
        originalStock,
        noOfBales: bales,
      });
    }
    categoryCounts.set(key, counts);
  }
  for (const bargainNo of invalidBargains) {
    if (!balesByBargain.has(bargainNo)) skippedBargains += 1;
  }

  const categories = [...categoryCounts.values()].sort((left, right) =>
    left.category.localeCompare(right.category) || left.categoryType.localeCompare(right.categoryType)
  );
  return { categories, ignoredRows, skippedBargains };
}
