import express from "express";
import { supabase } from "../supabase/client.js";
import {
  canonicalIndianCottonHviBargainNo,
  extractIndianCottonHviBargainNo,
  getIndianCottonHviTestingDateUpdateValue,
  getIndianCottonHviUpdateValues,
  groupIndianCottonHviReadings,
  indianCottonHviBargainNoVariants,
  indianCottonHviResultsMatch
} from "../utils/indian-cotton-hvi.js";
import { extractIndianCottonCropYear } from "../utils/indian-cotton-crop-year.js";
import {
  normalizeIndianCottonArrivalBargainNo,
  normalizeIndianCottonArrivalGodown
} from "../utils/indian-cotton-arrival.js";
import {
  buildIndianCottonSupplierUpdates,
  buildIndianCottonBalesMismatchSummary,
  extractIndianCottonBargainNoFromPoCode
} from "../utils/indian-cotton-bales-matching.js";
import { buildIndianCottonTrashImportPlan } from "../utils/indian-cotton-trash-import.js";
import { getIndianCottonTrackerPeriod } from "../utils/indian-cotton-tracker.js";
import { paginateSupabasePages } from "../utils/supabase-pagination.js";
import {
  filterDuplicateWeightShortageRows,
  weightShortageDuplicateColumns
} from "../utils/weight-shortage-deduplication.js";
import {
  createLotRetestResult,
  getUnsupportedLotRetestColumns,
  hasIndianCottonHviResults,
  hasIndianCottonResults,
  indianCottonResultValueColumns,
  isIndianCottonHviUpload,
  shouldSaveIndianCottonRetest,
  isIndianCottonRetest
} from "../utils/indian-cotton-result-upload.js";
import {
  normalizeSupplierHviBulkLotPlanningUpdate,
  normalizeSupplierHviLotPlanningUpload,
  normalizeSupplierHviLotPlanningUpdate,
  normalizeSupplierHviResults,
} from "../utils/supplier-hvi-results.js";
import { normalizeCottonGrade, normalizeCottonGradeParameter } from "../utils/cotton-grades.js";
import { normalizeHviGradeDistributionRows } from "../utils/hvi-grade-distribution.js";

const router = express.Router();
const indianCottonColumns = [
  "BARGAINNO",
  "Category",
  "Category Type",
  "STATION",
  "Arrival date",
  "Original Stock",
  "Stock",
  "Godwn",
  "Lotno",
  "Remarks",
  "Remark 2",
  "Sno",
  "PSN",
  "Kg/Bale",
  "Unit",
  "Probe Moisture",
  "MC",
  "TRASH%",
  "SCI",
  "MIC",
  "MIC CV%",
  "LEN",
  "UNF",
  "SFI",
  "STR",
  "ELG",
  "Rd",
  "B",
  "CG",
  "Testing Date",
  "CSP",
  "NEP CNT/G",
  "NEP(UM)",
  "SCN CNT/G",
  "SCN(UM)",
  "SFC(W)",
  "UQL",
  "L(N)",
  "SFC(N)",
  "FINE",
  "IFC%",
  "MAT RATIO",
  "Afis Testing   Date",
  "Supplier"
];
const indianCottonUpdatableColumns = indianCottonColumns.filter((column) => column !== "BARGAINNO");

const indianCottonReportFilterColumns = [
  "BARGAINNO",
  "Category",
  "Category Type",
  "STATION",
  "Arrival date",
  "Testing Date",
  "Godwn",
  "Lotno",
  "Remarks",
  "Remark 2",
  "Unit",
  "Supplier",
  "Afis Testing   Date"
];

const indianCottonReportNumericFilterColumns = new Set([
  "Probe Moisture",
  "MC",
  "TRASH%",
  "SCI",
  "MIC",
  "MIC CV%",
  "LEN",
  "UNF",
  "SFI",
  "STR",
  "ELG",
  "Rd",
  "B",
  "CSP",
  "NEP CNT/G",
  "NEP(UM)",
  "SCN CNT/G",
  "SCN(UM)",
  "SFC(W)",
  "UQL",
  "L(N)",
  "SFC(N)",
  "FINE",
  "IFC%",
  "MAT RATIO"
]);

const indianCottonReportDateRangeColumns = new Set(["Arrival date", "Testing Date"]);

const parseIndianCottonReportFilters = (query) => {
  let filters = {};
  let numericFilters = {};
  let dateRange = null;
  let categoryTypePairs = null;

  if (query.filters !== undefined) {
    if (typeof query.filters !== "string") return { error: "Report filters must be a JSON object." };
    try {
      filters = JSON.parse(query.filters);
    } catch {
      return { error: "Report filters must be valid JSON." };
    }
    if (!filters || typeof filters !== "object" || Array.isArray(filters)) {
      return { error: "Report filters must be a JSON object." };
    }
    if (Object.entries(filters).some(([column, values]) =>
      !indianCottonReportFilterColumns.includes(column) ||
      !Array.isArray(values) ||
      values.some((value) => typeof value !== "string")
    )) {
      return { error: "One or more Indian cotton report filters are invalid." };
    }
  }

  if (query.numericFilters !== undefined) {
    if (typeof query.numericFilters !== "string") return { error: "Numeric report filters must be a JSON object." };
    try {
      numericFilters = JSON.parse(query.numericFilters);
    } catch {
      return { error: "Numeric report filters must be valid JSON." };
    }
    if (!numericFilters || typeof numericFilters !== "object" || Array.isArray(numericFilters)) {
      return { error: "Numeric report filters must be a JSON object." };
    }
    const allowedOperators = new Set(["gte", "gt", "lt", "lte"]);
    if (Object.entries(numericFilters).some(([column, filter]) =>
      !indianCottonReportNumericFilterColumns.has(column) ||
      !filter ||
      typeof filter !== "object" ||
      Array.isArray(filter) ||
      !allowedOperators.has(filter.operator) ||
      typeof filter.value !== "number" ||
      !Number.isFinite(filter.value)
    )) {
      return { error: "One or more numeric report filters are invalid." };
    }
  }

  if (query.categoryTypePairs !== undefined) {
    if (typeof query.categoryTypePairs !== "string") {
      return { error: "Category and type filters must be a JSON array." };
    }
    try {
      categoryTypePairs = JSON.parse(query.categoryTypePairs);
    } catch {
      return { error: "Category and type filters must be valid JSON." };
    }
    if (
      !Array.isArray(categoryTypePairs) ||
      categoryTypePairs.length === 0 ||
      categoryTypePairs.some((pair) =>
        !pair ||
        typeof pair !== "object" ||
        Array.isArray(pair) ||
        typeof pair.category !== "string" ||
        typeof pair.categoryType !== "string"
      )
    ) {
      return { error: "One or more category and type filters are invalid." };
    }
    categoryTypePairs = [...new Map(categoryTypePairs.map((pair) => [
      JSON.stringify([pair.category, pair.categoryType]),
      { category: pair.category, categoryType: pair.categoryType }
    ])).values()];
  }

  const hasDateRange = ["dateColumn", "dateFrom", "dateTo"].some((key) => query[key] !== undefined);
  if (hasDateRange) {
    const { dateColumn, dateFrom, dateTo } = query;
    const isValidDate = (value) => {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    };
    if (
      typeof dateColumn !== "string" ||
      !indianCottonReportDateRangeColumns.has(dateColumn) ||
      !isValidDate(dateFrom) ||
      !isValidDate(dateTo) ||
      dateFrom > dateTo
    ) {
      return { error: "Choose a valid report date field and date range." };
    }
    dateRange = { column: dateColumn, from: dateFrom, to: dateTo };
  }

  return { filters, numericFilters, dateRange, categoryTypePairs };
};

const applyIndianCottonReportFilters = (query, { filters, numericFilters, dateRange }) => {
  let filteredQuery = query;
  for (const [column, values] of Object.entries(filters)) {
    if (values.length > 0) filteredQuery = filteredQuery.in(column, values);
  }
  for (const [column, filter] of Object.entries(numericFilters)) {
    filteredQuery = filteredQuery[filter.operator](column, filter.value);
  }
  if (dateRange) {
    const [year, month, day] = dateRange.to.split("-").map(Number);
    const endExclusive = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
    filteredQuery = filteredQuery
      .gte(dateRange.column, dateRange.from)
      .lt(dateRange.column, endExclusive);
  }
  return filteredQuery;
};

function applyIndianCottonCropYearFilter(query, cropYear, categoryTypePairs = null) {
  const filters = [];
  if (categoryTypePairs && categoryTypePairs.length > 0) {
    const quoteValue = (value) => `"${value.replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"`;
    filters.push(`or(${categoryTypePairs.map((pair) =>
      `and(Category.eq.${quoteValue(pair.category)},"Category Type".eq.${quoteValue(pair.categoryType)})`
    ).join(",")})`);
  }

  if (cropYear) {
    const [startYear, endYear] = cropYear.split("-");
    const fullEndYear = String(Number(startYear) + 1);
    const yearVariants = [
      `${startYear}-${endYear}`,
      `${startYear}–${endYear}`,
      `${startYear}/${endYear}`,
      `${startYear}-${fullEndYear}`,
      `${startYear}–${fullEndYear}`,
      `${startYear}/${fullEndYear}`
    ];
    filters.push(`or(${yearVariants.map((year) => `"Remark 2".ilike.%${year}%`).join(",")})`);
  }

  if (filters.length === 0) return query;
  return query.or(filters.length === 1 ? filters[0].slice(3, -1) : `and(${filters.join(",")})`);
}

const indianCottonTrendParameterColumns = [
  "LEN",
  "UNF",
  "SCI",
  "MIC",
  "MIC CV%",
  "STR",
  "ELG",
  "SFI",
  "Rd",
  "B",
  "TRASH%",
  "MC",
  "Probe Moisture",
  "NEP CNT/G",
  "NEP(UM)",
  "SCN CNT/G",
  "SCN(UM)",
  "SFC(W)",
  "UQL",
  "L(N)",
  "SFC(N)",
  "FINE",
  "IFC%",
  "MAT RATIO"
];
const indianCottonTrendCategoricalColumns = ["CG"];

const indianCottonTrendGroupColumns = {
  BARGAINNO: ["BARGAINNO"],
  categoryType: ["Category", "Category Type"],
  STATION: ["STATION"],
  "Remark 2": ["Remark 2"],
  Godwn: ["Godwn"]
};

const indianCottonNumericColumns = new Set([
  "Original Stock",
  "Stock",
  "Sno",
  "Kg/Bale",
  "Probe Moisture",
  "MC",
  "TRASH%",
  "SCI",
  "MIC",
  "MIC CV%",
  "LEN",
  "UNF",
  "SFI",
  "STR",
  "ELG",
  "Rd",
  "B",
  "CSP",
  "NEP CNT/G",
  "NEP(UM)",
  "SCN CNT/G",
  "SCN(UM)",
  "SFC(W)",
  "UQL",
  "L(N)",
  "SFC(N)",
  "FINE",
  "IFC%",
  "MAT RATIO"
]);

const indianCottonDateColumns = new Set(["Arrival date", "Testing Date", "Afis Testing   Date"]);
const cottonArrivalColumns = [
  "BARGAINNO",
  "Category",
  "Category Type",
  "STATION",
  "Arrival date",
  "Original Stock",
  "Stock",
  "Godwn",
  "Lotno",
  "Remarks",
  "Remark 2",
  "Sno",
  "PSN",
  "Kg/Bale",
  "Unit"
];
const cottonArrivalNumericColumns = new Set(["Original Stock", "Stock", "Sno", "Kg/Bale"]);
const weightShortageColumns = [
  "PO CODE",
  "PO DATE",
  "MRN CODE",
  "MRN DATE",
  "INVOICE NO",
  "INVOICE DATE",
  "SUPPLIER",
  "VARIETY",
  "ITEM TYPE",
  "ITEM NAME",
  "INVOICE QTY",
  "INVOICE BALES",
  "quantity (kg)",
  "No of bales"
];
const weightShortageDateColumns = new Set(["PO DATE", "MRN DATE", "INVOICE DATE"]);
const weightShortageNumericColumns = new Set(["INVOICE QTY", "INVOICE BALES", "quantity (kg)", "No of bales"]);

const indianCottonPendingColumns = ["SCI", "MIC", "MIC CV%", "LEN", "UNF", "SFI", "STR", "ELG", "Rd", "B", "CG"];
const indianCottonAfisColumns = [
  "NEP CNT/G",
  "NEP(UM)",
  "SCN CNT/G",
  "SCN(UM)",
  "SFC(W)",
  "UQL",
  "L(N)",
  "SFC(N)",
  "FINE",
  "IFC%",
  "MAT RATIO",
  "Afis Testing   Date"
];

const indianCottonStatusColumns = {
  pendingResults: indianCottonPendingColumns,
  trashMoisture: ["TRASH%", "MC"],
  probeMoisture: ["Probe Moisture"],
  afis: indianCottonAfisColumns
};
const indianCottonParameterColumns = [
  "Probe Moisture",
  "MC",
  "TRASH%",
  ...indianCottonPendingColumns,
  "CSP",
  ...indianCottonAfisColumns
];
const cottonSamplingHviColumns = [
  "SCI",
  "MIC",
  "MIC CV%",
  "LEN",
  "UNF",
  "SFI",
  "STR",
  "ELG",
  "Rd",
  "B",
  "CG"
];

const indianCottonHviImportColumns = [
  ["UHML", "LEN"],
  ["UI", "UNF"],
  ["Strength", "STR"],
  ["Elongation", "ELG"],
  ["SCI", "SCI"],
  ["SFI", "SFI"],
  ["Mic", "MIC"],
  ["Rd", "Rd"],
  ["PlusB", "B"],
  ["ColorGrade", "CG"],
  ["Date", "Testing Date"]
];
const indianCottonHviImportChunkSize = 10;

function isBlankIndianCottonValue(value) {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

function getRequestedIndianCottonCropYear(req, res) {
  const value = req.query.year;
  if (value === undefined || value === "") return null;
  if (typeof value !== "string" || extractIndianCottonCropYear(value) !== value) {
    res.status(400).json({ success: false, error: "Year must be a valid crop year in YYYY-YY format." });
    return undefined;
  }
  return value;
}

function normalizeIndianCottonHviValues(values, rowNumber, includeMicCv = false) {
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    throw new Error(`Row ${rowNumber}: HVI result values must be provided as an object.`);
  }

  const allowedColumns = new Set(indianCottonHviImportColumns.map(([, resultColumn]) => resultColumn));
  if (includeMicCv) allowedColumns.add("MIC CV%");
  const unknownColumn = Object.keys(values).find((column) => !allowedColumns.has(column));
  if (unknownColumn) {
    throw new Error(`Row ${rowNumber}: unsupported HVI result column "${unknownColumn}".`);
  }

  const normalizedValues = {};
  for (const [column, value] of Object.entries(values)) {
    if (isBlankIndianCottonValue(value)) continue;

    if (indianCottonNumericColumns.has(column)) {
      const numericValue = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(numericValue)) {
        throw new Error(`Row ${rowNumber}: "${column}" must be a valid number.`);
      }
      normalizedValues[column] = numericValue;
    } else if (indianCottonDateColumns.has(column)) {
      const dateValue = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(`${value}T00:00:00.000Z`)
        : null;
      if (!dateValue || Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0, 10) !== value) {
        throw new Error(`Row ${rowNumber}: "${column}" must be a valid YYYY-MM-DD date.`);
      }
      normalizedValues[column] = value;
    } else {
      normalizedValues[column] = String(value).trim();
    }
  }

  return normalizedValues;
}

async function findIndianCottonHviRows(bargainNumbers) {
  const rowsByCanonicalBargainNo = new Map();
  const uniqueBargainNumbers = [...new Set(bargainNumbers)];
  const pageSize = indianCottonHviImportChunkSize;

  for (let offset = 0; offset < uniqueBargainNumbers.length; offset += pageSize) {
    const batch = uniqueBargainNumbers.slice(offset, offset + pageSize);
    const bargainNoVariants = [...new Set(batch.flatMap(indianCottonHviBargainNoVariants))];
    const { data, error } = await supabase
      .from("indian_cotton_results")
      .select("*")
      .in("BARGAINNO", bargainNoVariants);
    if (error) throw error;

    for (const row of data) {
      const bargainNo = extractIndianCottonHviBargainNo(String(row.BARGAINNO ?? ""));
      if (!bargainNo) continue;

      const canonicalBargainNo = canonicalIndianCottonHviBargainNo(bargainNo);
      const matchingRows = rowsByCanonicalBargainNo.get(canonicalBargainNo) || [];
      matchingRows.push(row);
      rowsByCanonicalBargainNo.set(canonicalBargainNo, matchingRows);
    }
  }

  return rowsByCanonicalBargainNo;
}

async function updateIndianCottonHviValues(existing, values, testingDate) {
  const updateValues = { ...(getIndianCottonHviUpdateValues(values) || {}) };
  const testingDateUpdateValue = getIndianCottonHviTestingDateUpdateValue(testingDate);
  if (testingDateUpdateValue) updateValues["Testing Date"] = testingDateUpdateValue;
  if (Object.keys(updateValues).length === 0) return false;

  let updateQuery = supabase
    .from("indian_cotton_results")
    .update(updateValues)
    .eq("BARGAINNO", existing.BARGAINNO);
  for (const column of Object.keys(updateValues)) {
    // The value was checked above; avoid PostgREST filter parsing the percent sign in this column name.
    if (column === "MIC CV%") continue;
    updateQuery = existing[column] === null || existing[column] === undefined
      ? updateQuery.is(column, null)
      : updateQuery.eq(column, existing[column]);
  }

  const { data, error } = await updateQuery.select('"BARGAINNO"');
  if (error) throw error;
  return Boolean(data && data.length > 0);
}

async function saveLotRetestResult(bargainNo, values) {
  const { data: existing, error: lookupError } = await supabase
    .from("lot_retest_result")
    .select("*")
    .eq("BARGAINNO", bargainNo)
    .maybeSingle();
  if (lookupError) throw lookupError;

  const retestResult = createLotRetestResult(bargainNo, values);
  if (existing) {
    for (const [column, value] of Object.entries(retestResult)) {
      if (column !== "BARGAINNO" && value === null) {
        retestResult[column] = existing[column] ?? null;
      }
    }
  }

  const { error } = await supabase
    .from("lot_retest_result")
    .upsert(retestResult, { onConflict: "BARGAINNO" });
  if (error) throw error;
}

async function findUniqueIndianCottonResult(bargainNo) {
  const { data, error } = await supabase
    .from("indian_cotton_results")
    .select("*")
    .in("BARGAINNO", indianCottonHviBargainNoVariants(bargainNo));
  if (error) throw error;
  if (!data || data.length === 0) return { data: null, duplicate: false };
  if (data.length > 1) return { data: null, duplicate: true };
  return { data: data[0], duplicate: false };
}

router.get("/indian-cotton-results/bargain/:bargainNo", async (req, res) => {
  const bargainNo = String(req.params.bargainNo ?? "").trim();
  if (!bargainNo) return res.status(400).json({ success: false, error: "BARGAINNO is required." });

  try {
    const result = await findUniqueIndianCottonResult(bargainNo);
    if (result.duplicate) {
      return res.status(409).json({ success: false, error: "Multiple result rows use this BARGAINNO; edit is unavailable until duplicates are resolved." });
    }
    if (!result.data) return res.status(404).json({ success: false, error: "BARGAINNO was not found in Indian Cotton Results." });
    res.json({ success: true, data: result.data, columns: indianCottonColumns });
  } catch (err) {
    console.error("Indian cotton bargain details fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put("/indian-cotton-results/bargain/:bargainNo", async (req, res) => {
  const bargainNo = String(req.params.bargainNo ?? "").trim();
  const { values } = req.body;
  if (!bargainNo) return res.status(400).json({ success: false, error: "BARGAINNO is required." });
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    return res.status(400).json({ success: false, error: "Updated bargain values must be provided as an object." });
  }
  const entries = Object.entries(values);
  if (entries.length === 0 || entries.some(([column]) => !indianCottonColumns.includes(column))) {
    return res.status(400).json({ success: false, error: "One or more Indian cotton result columns are invalid." });
  }

  const normalizedValues = {};
  for (const [column, value] of entries) {
    if (column === "BARGAINNO" && isBlankIndianCottonValue(value)) {
      return res.status(400).json({ success: false, error: "BARGAINNO cannot be blank." });
    }
    if (isBlankIndianCottonValue(value)) {
      normalizedValues[column] = null;
    } else if (indianCottonNumericColumns.has(column)) {
      const numericValue = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(numericValue)) {
        return res.status(400).json({ success: false, error: `"${column}" must be a valid number.` });
      }
      normalizedValues[column] = numericValue;
    } else if (indianCottonDateColumns.has(column)) {
      const dateValue = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(`${value}T00:00:00.000Z`)
        : null;
      if (!dateValue || Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0, 10) !== value) {
        return res.status(400).json({ success: false, error: `"${column}" must be a valid YYYY-MM-DD date.` });
      }
      normalizedValues[column] = value;
    } else {
      normalizedValues[column] = String(value).trim();
    }
  }

  const updatedBargainNo = String(normalizedValues.BARGAINNO ?? bargainNo).trim();
  if (!updatedBargainNo) {
    return res.status(400).json({ success: false, error: "BARGAINNO cannot be blank." });
  }
  const arrivalValues = Object.fromEntries(
    Object.entries(normalizedValues).filter(([column]) => cottonArrivalColumns.includes(column))
  );

  let resultsUpdated = false;
  try {
    const existing = await findUniqueIndianCottonResult(bargainNo);
    if (existing.duplicate) {
      return res.status(409).json({ success: false, error: "Multiple result rows use this BARGAINNO; edit is unavailable until duplicates are resolved." });
    }
    if (!existing.data) return res.status(404).json({ success: false, error: "BARGAINNO was not found in Indian Cotton Results." });

    const storedBargainNo = String(existing.data.BARGAINNO);
    if (
      canonicalIndianCottonHviBargainNo(updatedBargainNo) !==
      canonicalIndianCottonHviBargainNo(storedBargainNo)
    ) {
      const duplicate = await findUniqueIndianCottonResult(updatedBargainNo);
      if (duplicate.data || duplicate.duplicate) {
        return res.status(409).json({ success: false, error: `BARGAINNO "${updatedBargainNo}" already exists.` });
      }
    }

    let arrivalRecordMissing = false;
    let arrivalBargainNo = null;
    if (Object.keys(arrivalValues).length > 0) {
      const { data: arrivalRows, error: arrivalError } = await supabase
        .from("cotton_arrival")
        .select('"BARGAINNO"')
        .in("BARGAINNO", indianCottonHviBargainNoVariants(storedBargainNo));
      if (arrivalError) throw arrivalError;
      if (arrivalRows.length > 1) {
        return res.status(409).json({
          success: false,
          error: "Multiple Cotton Arrival rows use this BARGAINNO; edit is unavailable until duplicates are resolved."
        });
      }

      if (arrivalRows.length === 0) {
        arrivalRecordMissing = true;
      } else {
        arrivalBargainNo = String(arrivalRows[0].BARGAINNO);
        if (arrivalValues.BARGAINNO && updatedBargainNo !== arrivalBargainNo) {
          const { data: duplicateArrivalRows, error: duplicateArrivalError } = await supabase
            .from("cotton_arrival")
            .select('"BARGAINNO"')
            .in("BARGAINNO", indianCottonHviBargainNoVariants(updatedBargainNo));
          if (duplicateArrivalError) throw duplicateArrivalError;
          if (duplicateArrivalRows.some((row) => String(row.BARGAINNO) !== arrivalBargainNo)) {
            return res.status(409).json({
              success: false,
              error: `BARGAINNO "${updatedBargainNo}" already exists in Cotton Arrival.`
            });
          }
        }
      }
    }

    const { data, error } = await supabase
      .from("indian_cotton_results")
      .update(normalizedValues)
      .eq("BARGAINNO", storedBargainNo)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "BARGAINNO was not found in Indian Cotton Results." });
    resultsUpdated = true;

    let arrivalUpdated = false;
    if (arrivalBargainNo !== null) {
      const { data: updatedArrivalRows, error: updateArrivalError } = await supabase
        .from("cotton_arrival")
        .update(arrivalValues)
        .eq("BARGAINNO", arrivalBargainNo)
        .select('"BARGAINNO"');
      if (updateArrivalError) {
        return res.status(500).json({
          success: false,
          error: `Indian Cotton Results was updated, but Cotton Arrival could not be updated: ${updateArrivalError.message}`
        });
      }
      if (!updatedArrivalRows || updatedArrivalRows.length !== 1) {
        return res.status(409).json({
          success: false,
          error: "Indian Cotton Results was updated, but its Cotton Arrival row changed during the update."
        });
      }
      arrivalUpdated = true;
    }

    res.json({ success: true, data, arrivalUpdated, arrivalRecordMissing });
  } catch (err) {
    console.error("Indian cotton bargain update failed:", err);
    res.status(500).json({
      success: false,
      error: resultsUpdated
        ? `Indian Cotton Results was updated, but Cotton Arrival update failed: ${err.message}`
        : err.message
    });
  }
});

router.delete("/indian-cotton-results/bargain/:bargainNo", async (req, res) => {
  const bargainNo = String(req.params.bargainNo ?? "").trim();
  if (!bargainNo) return res.status(400).json({ success: false, error: "BARGAINNO is required." });

  const tables = req.body?.tables ?? ["indian-cotton-results"];
  const allowedTables = new Set(["cotton_arrival", "indian-cotton-results"]);
  if (
    !Array.isArray(tables) ||
    tables.length === 0 ||
    tables.some((table) => typeof table !== "string" || !allowedTables.has(table)) ||
    new Set(tables).size !== tables.length
  ) {
    return res.status(400).json({ success: false, error: "Choose Cotton Arrival, Indian Cotton Results, or both tables." });
  }

  try {
    let resultsRecord = null;
    let arrivalRecord = null;

    if (tables.includes("indian-cotton-results")) {
      const existing = await findUniqueIndianCottonResult(bargainNo);
      if (existing.duplicate) {
        return res.status(409).json({ success: false, error: "Multiple result rows use this BARGAINNO; delete is unavailable until duplicates are resolved." });
      }
      resultsRecord = existing.data;
    }

    if (tables.includes("cotton_arrival")) {
      const { data, error } = await supabase
        .from("cotton_arrival")
        .select('"BARGAINNO"')
        .in("BARGAINNO", indianCottonHviBargainNoVariants(bargainNo));
      if (error) throw error;
      if ((data?.length ?? 0) > 1) {
        return res.status(409).json({ success: false, error: "Multiple Cotton Arrival rows use this BARGAINNO; delete is unavailable until duplicates are resolved." });
      }
      arrivalRecord = data?.[0] ?? null;
    }

    if (!resultsRecord && !arrivalRecord) {
      const missingTable = tables.length === 1 && tables[0] === "cotton_arrival"
        ? "Cotton Arrival"
        : "Indian Cotton Results";
      return res.status(404).json({ success: false, error: `BARGAINNO was not found in ${missingTable}.` });
    }

    let resultsDeleted = false;
    let arrivalDeleted = false;
    try {
      if (resultsRecord) {
        const { data, error } = await supabase
          .from("indian_cotton_results")
          .delete()
          .eq("BARGAINNO", String(resultsRecord.BARGAINNO))
          .select('"BARGAINNO"')
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Indian Cotton Results row changed before it could be deleted.");
        resultsDeleted = true;
      }

      if (arrivalRecord) {
        const { data, error } = await supabase
          .from("cotton_arrival")
          .delete()
          .eq("BARGAINNO", String(arrivalRecord.BARGAINNO))
          .select('"BARGAINNO"')
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Cotton Arrival row changed before it could be deleted.");
        arrivalDeleted = true;
      }
    } catch (error) {
      if (resultsDeleted || arrivalDeleted) {
        const deletedTables = [
          resultsDeleted ? "Indian Cotton Results" : null,
          arrivalDeleted ? "Cotton Arrival" : null,
        ].filter(Boolean);
        const pendingTables = [
          resultsRecord && !resultsDeleted ? "Indian Cotton Results" : null,
          arrivalRecord && !arrivalDeleted ? "Cotton Arrival" : null,
        ].filter(Boolean);
        return res.status(500).json({
          success: false,
          error: `Deleted from ${deletedTables.join(" and ")}, but could not delete from ${pendingTables.join(" and ")}: ${error.message}`,
        });
      }
      throw error;
    }

    res.json({
      success: true,
      deleted: { cottonArrival: arrivalDeleted, indianCottonResults: resultsDeleted },
    });
  } catch (err) {
    console.error("Indian cotton bargain delete failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/indian-cotton-results/parameters", async (req, res) => {
  const includeAllColumns = req.query.includeAllColumns === "true";
  const includeTestingDate = req.query.includeTestingDate === "true";
  const resultColumns = includeAllColumns
    ? indianCottonColumns.filter((column) => column !== "BARGAINNO")
    : [...indianCottonParameterColumns, ...(includeTestingDate ? ["Testing Date"] : [])];
  const columns = includeAllColumns
    ? indianCottonColumns
    : ["BARGAINNO", "Category", "Category Type", ...resultColumns];
  const bargains = [];

  try {
    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("indian_cotton_results")
        .select(columns.map((column) => `"${column}"`).join(","))
        .range(from, to))) {

      for (const row of data) {
        if (isBlankIndianCottonValue(row.BARGAINNO)) continue;
        const hasMissingData = resultColumns.some((column) => isBlankIndianCottonValue(row[column]));
        if (!hasMissingData) continue;

        bargains.push({
          bargainNo: String(row.BARGAINNO).trim(),
          category: isBlankIndianCottonValue(row.Category) ? "Uncategorized" : String(row.Category).trim(),
          categoryType: isBlankIndianCottonValue(row["Category Type"])
            ? "Unspecified"
            : String(row["Category Type"]).trim(),
          values: Object.fromEntries(resultColumns.map((column) => [column, row[column]]))
        });
      }

    }

    bargains.sort((left, right) => left.bargainNo.localeCompare(right.bargainNo));
    res.json({ success: true, data: bargains });
  } catch (err) {
    console.error("Indian cotton parameter update list fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put("/indian-cotton-results/parameters/:bargainNo", async (req, res) => {
  const { values } = req.body;
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    return res.status(400).json({ success: false, error: "Parameter values must be provided as an object." });
  }

  const entries = Object.entries(values);
  if (entries.length === 0 || entries.some(([column]) => !indianCottonParameterColumns.includes(column))) {
    return res.status(400).json({ success: false, error: "Only Indian cotton result parameters can be updated." });
  }

  const normalizedValues = {};
  for (const [column, value] of entries) {
    if (isBlankIndianCottonValue(value)) {
      return res.status(400).json({ success: false, error: `"${column}" cannot be blank.` });
    }

    if (indianCottonNumericColumns.has(column)) {
      const numericValue = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(numericValue)) {
        return res.status(400).json({ success: false, error: `"${column}" must be a valid number.` });
      }
      normalizedValues[column] = numericValue;
    } else if (indianCottonDateColumns.has(column)) {
      const dateValue = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(`${value}T00:00:00.000Z`)
        : null;
      if (!dateValue || Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0, 10) !== value) {
        return res.status(400).json({ success: false, error: `"${column}" must be a valid YYYY-MM-DD date.` });
      }
      normalizedValues[column] = value;
    } else {
      normalizedValues[column] = String(value).trim();
    }
  }

  try {
    const { data, error } = await supabase
      .from("indian_cotton_results")
      .update(normalizedValues)
      .eq("BARGAINNO", req.params.bargainNo)
      .select('"BARGAINNO"')
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Bargain number was not found." });

    res.json({ success: true, data });
  } catch (err) {
    console.error("Indian cotton parameter update failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/indian-cotton-results/pending/:status", async (req, res) => {
  const fields = indianCottonStatusColumns[req.params.status];
  if (!fields) {
    return res.status(400).json({ success: false, error: "Unknown Indian cotton result status." });
  }
  const cropYear = getRequestedIndianCottonCropYear(req, res);
  if (cropYear === undefined) return;

  const bargains = new Map();

  try {
    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("indian_cotton_results")
        .select(["BARGAINNO", "Category", "Category Type", "Arrival date", "Godwn", "Remark 2", ...fields].map((column) => `"${column}"`).join(","))
        .range(from, to))) {

      for (const row of data) {
        if (isBlankIndianCottonValue(row.BARGAINNO)) continue;
        if (cropYear && extractIndianCottonCropYear(row["Remark 2"]) !== cropYear) continue;
        const missingFields = fields.filter((field) => isBlankIndianCottonValue(row[field]));
        if (missingFields.length > 0) {
          bargains.set(String(row.BARGAINNO).trim(), {
            bargainNo: String(row.BARGAINNO).trim(),
            category: isBlankIndianCottonValue(row.Category) ? "Uncategorized" : String(row.Category).trim(),
            categoryType: isBlankIndianCottonValue(row["Category Type"])
              ? "Unspecified"
              : String(row["Category Type"]).trim(),
            arrivalDate: isBlankIndianCottonValue(row["Arrival date"])
              ? null
              : String(row["Arrival date"]).slice(0, 10),
            godownNo: isBlankIndianCottonValue(row.Godwn) ? "" : String(row.Godwn).trim(),
            missingFields
          });
        }
      }

    }

    res.json({
      success: true,
      data: [...bargains.values()].sort((left, right) => left.bargainNo.localeCompare(right.bargainNo))
    });
  } catch (err) {
    console.error("Indian cotton pending results fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put("/indian-cotton-results/pending/:status/:bargainNo", async (req, res) => {
  const fields = indianCottonStatusColumns[req.params.status];
  if (!fields) {
    return res.status(400).json({ success: false, error: "Unknown Indian cotton result status." });
  }

  const { values } = req.body;
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    return res.status(400).json({ success: false, error: "Result values must be provided as an object." });
  }

  const unknownFields = Object.keys(values).filter((field) => !fields.includes(field));
  if (unknownFields.length > 0 || Object.keys(values).length === 0) {
    return res.status(400).json({ success: false, error: "Only fields for the selected result status can be updated." });
  }

  const normalizedValues = {};
  for (const [field, value] of Object.entries(values)) {
    if (isBlankIndianCottonValue(value)) {
      return res.status(400).json({ success: false, error: `"${field}" cannot be blank.` });
    }

    if (indianCottonNumericColumns.has(field)) {
      const numericValue = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(numericValue) || (field === "Sno" && !Number.isInteger(numericValue))) {
        return res.status(400).json({ success: false, error: `"${field}" must be a valid number.` });
      }
      normalizedValues[field] = numericValue;
    } else if (indianCottonDateColumns.has(field)) {
      const dateValue = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(`${value}T00:00:00.000Z`)
        : null;
      if (!dateValue || Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0, 10) !== value) {
        return res.status(400).json({ success: false, error: `"${field}" must be a valid YYYY-MM-DD date.` });
      }
      normalizedValues[field] = value;
    } else {
      normalizedValues[field] = String(value).trim();
    }
  }

  try {
    const { data, error } = await supabase
      .from("indian_cotton_results")
      .update(normalizedValues)
      .eq("BARGAINNO", req.params.bargainNo)
      .select('"BARGAINNO"')
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Bargain number was not found." });

    res.json({ success: true, data });
  } catch (err) {
    console.error("Indian cotton pending result update failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/indian-cotton-results/report/filters", async (req, res) => {
  const parsedFilters = parseIndianCottonReportFilters(req.query);
  if (parsedFilters.error) {
    return res.status(400).json({ success: false, error: parsedFilters.error });
  }

  const options = Object.fromEntries(indianCottonReportFilterColumns.map((column) => [column, new Set()]));

  try {
    for await (const data of paginateSupabasePages((from, to) => {
      const baseQuery = supabase
        .from("indian_cotton_results")
        .select(indianCottonReportFilterColumns.map((column) => `"${column}"`).join(","));
      return applyIndianCottonCropYearFilter(
        applyIndianCottonReportFilters(baseQuery, parsedFilters),
        null,
        parsedFilters.categoryTypePairs
      ).range(from, to);
    })) {

      for (const row of data) {
        for (const column of indianCottonReportFilterColumns) {
          if (row[column] !== null && row[column] !== undefined && String(row[column]) !== "") {
            options[column].add(String(row[column]));
          }
        }
      }

    }

    res.json({
      success: true,
      data: Object.fromEntries(
        Object.entries(options).map(([column, values]) => [
          column,
          [...values].sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }))
        ])
      )
    });
  } catch (err) {
    console.error("Indian cotton report filter options fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/indian-cotton-results/trend-report", async (req, res) => {
  const parsedFilters = parseIndianCottonReportFilters(req.query);
  if (parsedFilters.error) {
    return res.status(400).json({ success: false, error: parsedFilters.error });
  }

  const groupBy = typeof req.query.groupBy === "string" ? req.query.groupBy : "";
  const groupColumns = indianCottonTrendGroupColumns[groupBy];
  if (!groupColumns) {
    return res.status(400).json({ success: false, error: "Select a valid first column for the trend report." });
  }

  const requestedPage = Number.parseInt(req.query.page, 10);
  const requestedPageSize = Number.parseInt(req.query.pageSize, 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const pageSize = Number.isInteger(requestedPageSize) && requestedPageSize > 0
    ? Math.min(requestedPageSize, 250)
    : 100;
  const sortBy = typeof req.query.sortBy === "string" ? req.query.sortBy : "firstColumn";
  const sortDirection = typeof req.query.sortDirection === "string" ? req.query.sortDirection : "asc";
  const allowedSortColumns = new Set([
    "firstColumn",
    "totalLots",
    "totalBales",
    ...indianCottonTrendParameterColumns,
    ...indianCottonTrendCategoricalColumns
  ]);
  if (!allowedSortColumns.has(sortBy)) {
    return res.status(400).json({ success: false, error: "Select a valid trend report sort column." });
  }
  if (sortDirection !== "asc" && sortDirection !== "desc") {
    return res.status(400).json({ success: false, error: "Trend report sort direction must be asc or desc." });
  }
  const groups = new Map();
  const queryColumns = [...new Set([
    ...groupColumns,
    "BARGAINNO",
    "Original Stock",
    ...indianCottonTrendCategoricalColumns,
    ...indianCottonTrendParameterColumns
  ])];
  const getGroupValue = (row) => {
    if (groupBy === "BARGAINNO") {
      return canonicalIndianCottonHviBargainNo(String(row.BARGAINNO ?? "").trim());
    }
    if (groupBy === "categoryType") {
      const category = isBlankIndianCottonValue(row.Category) ? "Uncategorized" : String(row.Category).trim();
      const categoryType = isBlankIndianCottonValue(row["Category Type"])
        ? "Unspecified"
        : String(row["Category Type"]).trim();
      return `${category} / ${categoryType}`;
    }
    const column = groupColumns[0];
    return isBlankIndianCottonValue(row[column]) ? "Unspecified" : String(row[column]).trim();
  };

  try {
    for await (const data of paginateSupabasePages((from, to) => {
      const baseQuery = supabase
        .from("indian_cotton_results")
        .select(queryColumns.map((column) => `"${column}"`).join(","));
      return applyIndianCottonCropYearFilter(
        applyIndianCottonReportFilters(baseQuery, parsedFilters),
        null,
        parsedFilters.categoryTypePairs
      ).range(from, to);
    })) {

      for (const row of data) {
        const bargainNo = String(row.BARGAINNO ?? "").trim();
        if (!bargainNo) continue;

        const firstColumn = getGroupValue(row);
        const groupKey = groupBy === "BARGAINNO"
          ? canonicalIndianCottonHviBargainNo(bargainNo)
          : groupBy === "categoryType"
            ? JSON.stringify([
              isBlankIndianCottonValue(row.Category) ? "Uncategorized" : String(row.Category).trim(),
              isBlankIndianCottonValue(row["Category Type"]) ? "Unspecified" : String(row["Category Type"]).trim()
            ])
            : firstColumn;
        let group = groups.get(groupKey);
        if (!group) {
          group = {
            firstColumn,
            bargains: new Set(),
            balesByBargain: new Map(),
            categoricalValues: Object.fromEntries(indianCottonTrendCategoricalColumns.map((column) => [column, new Map()])),
            parameters: Object.fromEntries(indianCottonTrendParameterColumns.map((column) => [
              column,
              { total: 0, count: 0 }
            ]))
          };
          groups.set(groupKey, group);
        }

        const canonicalBargainNo = canonicalIndianCottonHviBargainNo(bargainNo);
        group.bargains.add(canonicalBargainNo);
        const originalStock = Number(row["Original Stock"]);
        if (
          !group.balesByBargain.has(canonicalBargainNo) &&
          row["Original Stock"] !== null &&
          row["Original Stock"] !== undefined &&
          row["Original Stock"] !== "" &&
          Number.isFinite(originalStock)
        ) {
          group.balesByBargain.set(canonicalBargainNo, originalStock);
        }

        for (const column of indianCottonTrendParameterColumns) {
          const value = row[column];
          if (value === null || value === undefined || value === "") continue;
          const numericValue = Number(value);
          if (!Number.isFinite(numericValue)) continue;
          group.parameters[column].total += numericValue;
          group.parameters[column].count += 1;
        }
        for (const column of indianCottonTrendCategoricalColumns) {
          const value = row[column];
          if (isBlankIndianCottonValue(value)) continue;
          const normalizedValue = String(value).trim();
          const valueCounts = group.categoricalValues[column];
          valueCounts.set(normalizedValue, (valueCounts.get(normalizedValue) || 0) + 1);
        }
      }

    }

    const allGroups = [...groups.values()]
      .map((group) => ({
        firstColumn: group.firstColumn,
        totalLots: group.bargains.size,
        totalBales: [...group.balesByBargain.values()].reduce((total, bales) => total + bales, 0),
        averages: {
          ...Object.fromEntries(indianCottonTrendParameterColumns.map((column) => {
            const parameter = group.parameters[column];
            return [column, parameter.count > 0 ? parameter.total / parameter.count : null];
          })),
          ...Object.fromEntries(indianCottonTrendCategoricalColumns.map((column) => {
            const valueCounts = group.categoricalValues[column];
            const mode = [...valueCounts.entries()].sort((left, right) =>
              right[1] - left[1] ||
              left[0].localeCompare(right[0], undefined, { numeric: true, sensitivity: "base" })
            )[0]?.[0] ?? null;
            return [column, mode];
          }))
        }
      }))
      .sort((left, right) => {
        const leftValue = sortBy === "firstColumn"
          ? left.firstColumn
          : sortBy === "totalLots" || sortBy === "totalBales"
            ? left[sortBy]
            : left.averages[sortBy];
        const rightValue = sortBy === "firstColumn"
          ? right.firstColumn
          : sortBy === "totalLots" || sortBy === "totalBales"
            ? right[sortBy]
            : right.averages[sortBy];

        if (leftValue === null || leftValue === undefined) return rightValue === null || rightValue === undefined
          ? left.firstColumn.localeCompare(right.firstColumn, undefined, { numeric: true, sensitivity: "base" })
          : 1;
        if (rightValue === null || rightValue === undefined) return -1;

        const comparison = typeof leftValue === "number" && typeof rightValue === "number"
          ? leftValue - rightValue
          : String(leftValue).localeCompare(String(rightValue), undefined, { numeric: true, sensitivity: "base" });
        if (comparison !== 0) return sortDirection === "asc" ? comparison : -comparison;
        return left.firstColumn.localeCompare(right.firstColumn, undefined, { numeric: true, sensitivity: "base" });
      });
    const start = (page - 1) * pageSize;

    res.json({
      success: true,
      data: allGroups.slice(start, start + pageSize),
      columns: [...indianCottonTrendParameterColumns, ...indianCottonTrendCategoricalColumns],
      page,
      pageSize,
      totalRows: allGroups.length
    });
  } catch (err) {
    console.error("Indian cotton trend report fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/indian-cotton-results/testing-history", async (req, res) => {
  const month = typeof req.query.month === "string" ? req.query.month : "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({ success: false, error: "Select a valid month and year." });
  }
  const [year, monthNumber] = month.split("-").map(Number);
  const monthStart = `${month}-01`;
  const nextMonthStart = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 10);
  const groupedLots = new Map();
  const arrivalBargains = new Set();
  const testedBargains = new Set();

  const normalizeDate = (value) => {
    if (typeof value !== "string" || value.trim() === "") return null;
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    const parsedDate = new Date(trimmed);
    return Number.isNaN(parsedDate.getTime()) ? null : parsedDate.toISOString().slice(0, 10);
  };
  const getGroup = (date) => {
    const key = date;
    let group = groupedLots.get(key);
    if (!group) {
      group = { date, arrivalBargains: new Set(), testedBargains: new Set() };
      groupedLots.set(key, group);
    }
    return group;
  };

  try {
    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("cotton_arrival")
        .select('"BARGAINNO", "Category", "Category Type", "Arrival date"')
        .gte("Arrival date", monthStart)
        .lt("Arrival date", nextMonthStart)
        .range(from, to))) {

      for (const row of data) {
        const bargainNo = String(row.BARGAINNO ?? "").trim();
        const date = normalizeDate(row["Arrival date"]);
        if (!bargainNo || !date) continue;

        const identity = JSON.stringify([date, bargainNo]);
        if (arrivalBargains.has(identity)) continue;
        arrivalBargains.add(identity);
        getGroup(date).arrivalBargains.add(bargainNo);
      }

    }

    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("indian_cotton_results")
        .select('"BARGAINNO", "Category", "Category Type", "Testing Date"')
        .gte("Testing Date", monthStart)
        .lt("Testing Date", nextMonthStart)
        .range(from, to))) {

      for (const row of data) {
        const bargainNo = String(row.BARGAINNO ?? "").trim();
        const date = normalizeDate(row["Testing Date"]);
        if (!bargainNo || !date) continue;

        const identity = JSON.stringify([date, bargainNo]);
        if (testedBargains.has(identity)) continue;
        testedBargains.add(identity);
        getGroup(date).testedBargains.add(bargainNo);
      }

    }

    const data = [...groupedLots.values()]
      .map((group) => ({
        date: group.date,
        arrivalLots: group.arrivalBargains.size,
        testedLots: group.testedBargains.size
      }))
      .sort((left, right) => left.date.localeCompare(right.date));

    res.json({ success: true, data });
  } catch (err) {
    console.error("Indian cotton testing history fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/indian-cotton-results/cotton-tracker", async (req, res) => {
  const categoriesByKey = new Map();
  const arrivalsByPeriod = new Map();
  const periodsByKey = new Map();
  const overallByCategory = new Map();
  const testedBargainsByGroup = {
    hvi: new Set(),
    trash: new Set(),
    moisture: new Set(),
    afis: new Set()
  };
  const sampledBargains = new Set();
  const parameterColumnsByGroup = {
    hvi: ["LEN", "UNF", "SCI", "MIC", "MIC CV%", "STR", "ELG", "SFI", "Rd", "B", "CG"],
    trash: ["TRASH%"],
    moisture: ["MC", "Probe Moisture"],
    afis: ["NEP CNT/G", "NEP(UM)", "SCN CNT/G", "SCN(UM)", "SFC(W)", "UQL", "L(N)", "SFC(N)", "FINE", "IFC%", "MAT RATIO"]
  };
  const parameterColumns = [...new Set(Object.values(parameterColumnsByGroup).flat())];
  const requestedAsOf = typeof req.query.asOf === "string" ? req.query.asOf : new Date().toISOString().slice(0, 10);
  const asOfDate = new Date(`${requestedAsOf}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(requestedAsOf) ||
    Number.isNaN(asOfDate.getTime()) ||
    asOfDate.toISOString().slice(0, 10) !== requestedAsOf
  ) {
    return res.status(400).json({ success: false, error: "Select a valid as-of date for Cotton Tracker." });
  }
  const normalizeDate = (value) => {
    if (typeof value !== "string" || value.trim() === "") return null;
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    const parsedDate = new Date(trimmed);
    return Number.isNaN(parsedDate.getTime()) ? null : parsedDate.toISOString().slice(0, 10);
  };
  try {
    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("cotton_lot_sampling")
        .select("bargain_no")
        .range(from, to))) {

      for (const row of data) {
        const bargainNo = String(row.bargain_no ?? "").trim();
        if (bargainNo) sampledBargains.add(canonicalIndianCottonHviBargainNo(bargainNo));
      }

    }

    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("indian_cotton_results")
        .select(["BARGAINNO", ...parameterColumns].map((column) => `"${column}"`).join(","))
        .range(from, to))) {

      for (const row of data) {
        const bargainNo = String(row.BARGAINNO ?? "").trim();
        if (!bargainNo) continue;
        const canonicalBargainNo = canonicalIndianCottonHviBargainNo(bargainNo);
        for (const [group, columns] of Object.entries(parameterColumnsByGroup)) {
          if (columns.some((column) => !isBlankIndianCottonValue(row[column]))) {
            testedBargainsByGroup[group].add(canonicalBargainNo);
          }
        }
      }

    }

    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("cotton_arrival")
        .select('"BARGAINNO", "Arrival date", "Category", "Category Type", "Original Stock"')
        .range(from, to))) {

      for (const row of data) {
        const bargainNo = String(row.BARGAINNO ?? "").trim();
        const date = normalizeDate(row["Arrival date"]);
        if (!bargainNo || !date) continue;
        const period = getIndianCottonTrackerPeriod(date, requestedAsOf);
        if (!period) continue;

        const category = isBlankIndianCottonValue(row.Category) ? "Uncategorized" : String(row.Category).trim();
        const categoryType = isBlankIndianCottonValue(row["Category Type"])
          ? "Unspecified"
          : String(row["Category Type"]).trim();
        const categoryKey = JSON.stringify([category, categoryType]);
        const categoryLabel = `${category} / ${categoryType}`;
        categoriesByKey.set(categoryKey, { key: categoryKey, label: categoryLabel });

        let periodValues = arrivalsByPeriod.get(period.key);
        if (!periodValues) {
          periodValues = new Map();
          arrivalsByPeriod.set(period.key, periodValues);
          periodsByKey.set(period.key, period);
        }
        if (!periodValues.has(categoryKey)) {
          periodValues.set(categoryKey, { bargains: new Set(), balesByBargain: new Map() });
        }
        if (!overallByCategory.has(categoryKey)) {
          overallByCategory.set(categoryKey, {
            bargains: new Set(),
            balesByBargain: new Map(),
            bargainsByTestGroup: Object.fromEntries(Object.keys(testedBargainsByGroup).map((group) => [group, new Set()])),
            balesByTestGroup: Object.fromEntries(Object.keys(testedBargainsByGroup).map((group) => [group, new Map()])),
            sampledBargains: new Set(),
            sampledBalesByBargain: new Map()
          });
        }

        const canonicalBargainNo = canonicalIndianCottonHviBargainNo(bargainNo);
        const periodCell = periodValues.get(categoryKey);
        const overallCell = overallByCategory.get(categoryKey);
        periodCell.bargains.add(canonicalBargainNo);
        overallCell.bargains.add(canonicalBargainNo);
        const matchedTestGroups = Object.keys(testedBargainsByGroup)
          .filter((group) => testedBargainsByGroup[group].has(canonicalBargainNo));
        for (const group of matchedTestGroups) {
          overallCell.bargainsByTestGroup[group].add(canonicalBargainNo);
        }
        const isSampled = sampledBargains.has(canonicalBargainNo);
        if (isSampled) overallCell.sampledBargains.add(canonicalBargainNo);
        const originalStock = Number(row["Original Stock"]);
        if (
          row["Original Stock"] !== null &&
          row["Original Stock"] !== undefined &&
          row["Original Stock"] !== "" &&
          Number.isFinite(originalStock)
        ) {
          if (!periodCell.balesByBargain.has(canonicalBargainNo)) {
            periodCell.balesByBargain.set(canonicalBargainNo, originalStock);
          }
          if (!overallCell.balesByBargain.has(canonicalBargainNo)) {
            overallCell.balesByBargain.set(canonicalBargainNo, originalStock);
          }
          for (const group of matchedTestGroups) {
            const balesByBargain = overallCell.balesByTestGroup[group];
            if (!balesByBargain.has(canonicalBargainNo)) {
              balesByBargain.set(canonicalBargainNo, originalStock);
            }
          }
          if (isSampled && !overallCell.sampledBalesByBargain.has(canonicalBargainNo)) {
            overallCell.sampledBalesByBargain.set(canonicalBargainNo, originalStock);
          }
        }
      }

    }

    const categories = [...categoriesByKey.values()].sort((left, right) =>
      left.label.localeCompare(right.label, undefined, { numeric: true, sensitivity: "base" })
    );
    const rows = [...arrivalsByPeriod.entries()]
      .sort(([leftKey], [rightKey]) =>
        periodsByKey.get(leftKey).sortDate.localeCompare(periodsByKey.get(rightKey).sortDate)
      )
      .map(([periodKey, values]) => ({
        period: periodsByKey.get(periodKey).label,
        values: Object.fromEntries(categories.map((category) => {
          const cell = values.get(category.key);
          return [category.key, {
            totalLots: cell?.bargains?.size ?? 0,
            totalBales: [...(cell?.balesByBargain.values() ?? [])].reduce((total, bales) => total + bales, 0),
          }];
        }))
      }));

    const overall = Object.fromEntries(categories.map((category) => {
      const cell = overallByCategory.get(category.key);
      return [category.key, {
        totalLots: cell?.bargains?.size ?? 0,
        totalBales: [...(cell?.balesByBargain.values() ?? [])].reduce((total, bales) => total + bales, 0),
        hviTestedLots: cell?.bargainsByTestGroup.hvi?.size ?? 0,
        hviTestedBales: [...(cell?.balesByTestGroup.hvi?.values() ?? [])].reduce((total, bales) => total + bales, 0),
        trashLots: cell?.bargainsByTestGroup.trash?.size ?? 0,
        trashBales: [...(cell?.balesByTestGroup.trash?.values() ?? [])].reduce((total, bales) => total + bales, 0),
        moistureLots: cell?.bargainsByTestGroup.moisture?.size ?? 0,
        moistureBales: [...(cell?.balesByTestGroup.moisture?.values() ?? [])].reduce((total, bales) => total + bales, 0),
        afisLots: cell?.bargainsByTestGroup.afis?.size ?? 0,
        afisBales: [...(cell?.balesByTestGroup.afis?.values() ?? [])].reduce((total, bales) => total + bales, 0),
        sampledLots: cell?.sampledBargains?.size ?? 0,
        sampledBales: [...(cell?.sampledBalesByBargain?.values() ?? [])].reduce((total, bales) => total + bales, 0)
      }];
    }));

    res.json({ success: true, asOf: requestedAsOf, categories, rows, overall });
  } catch (err) {
    console.error("Indian cotton tracker fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/indian-cotton-results/report/parameter-summary", async (req, res) => {
  const cropYear = getRequestedIndianCottonCropYear(req, res);
  if (cropYear === undefined) return;

  const parsedFilters = parseIndianCottonReportFilters(req.query);
  if (parsedFilters.error) {
    return res.status(400).json({ success: false, error: parsedFilters.error });
  }

  const columns = [...indianCottonReportNumericFilterColumns];
  const stats = Object.fromEntries(columns.map((column) => [
    column,
    { total: 0, count: 0, min: Infinity, max: -Infinity }
  ]));
  const lotNumbers = new Set();
  const lotBales = new Map();

  try {
    for await (const data of paginateSupabasePages((from, to) => {
      const baseQuery = supabase
        .from("indian_cotton_results")
        .select(["BARGAINNO", "Original Stock", "Remark 2", ...columns].map((column) => `"${column}"`).join(","));
      return applyIndianCottonCropYearFilter(
        applyIndianCottonReportFilters(baseQuery, parsedFilters),
        cropYear,
        parsedFilters.categoryTypePairs
      )
        .range(from, to);
    })) {

      for (const row of data) {
        const bargainNo = String(row.BARGAINNO ?? "").trim();
        if (bargainNo) {
          const canonicalBargainNo = canonicalIndianCottonHviBargainNo(bargainNo);
          lotNumbers.add(canonicalBargainNo);
          const originalStock = Number(row["Original Stock"]);
          if (
            !lotBales.has(canonicalBargainNo) &&
            row["Original Stock"] !== null &&
            row["Original Stock"] !== undefined &&
            row["Original Stock"] !== "" &&
            Number.isFinite(originalStock)
          ) {
            lotBales.set(canonicalBargainNo, originalStock);
          }
        }

        for (const column of columns) {
          const value = row[column];
          if (value === null || value === undefined || value === "") continue;
          const numericValue = Number(value);
          if (!Number.isFinite(numericValue)) continue;
          stats[column].total += numericValue;
          stats[column].count += 1;
          stats[column].min = Math.min(stats[column].min, numericValue);
          stats[column].max = Math.max(stats[column].max, numericValue);
        }
      }

    }

    const data = Object.fromEntries(columns.map((column) => {
      const columnStats = stats[column];
      if (columnStats.count === 0) return [column, { average: null, min: null, max: null, range: null }];
      return [column, {
        average: columnStats.total / columnStats.count,
        min: columnStats.min,
        max: columnStats.max,
        range: columnStats.max - columnStats.min
      }];
    }));

    const totalBales = [...lotBales.values()].reduce((total, bales) => total + bales, 0);
    res.json({
      success: true,
      columns,
      data,
      totalLots: lotNumbers.size,
      totalBales
    });
  } catch (err) {
    console.error("Indian cotton parameter summary fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/indian-cotton-results/report", async (req, res) => {
  const cropYear = getRequestedIndianCottonCropYear(req, res);
  if (cropYear === undefined) return;

  const requestedPage = Number.parseInt(req.query.page, 10);
  const requestedPageSize = Number.parseInt(req.query.pageSize, 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const pageSize = Number.isInteger(requestedPageSize) && requestedPageSize > 0
    ? Math.min(requestedPageSize, 250)
    : 100;
  const sortBy = typeof req.query.sortBy === "string" ? req.query.sortBy : "BARGAINNO";
  const sortDirection = typeof req.query.sortDirection === "string" ? req.query.sortDirection : "asc";
  if (!indianCottonColumns.includes(sortBy)) {
    return res.status(400).json({ success: false, error: "Select a valid report sort column." });
  }
  if (sortDirection !== "asc" && sortDirection !== "desc") {
    return res.status(400).json({ success: false, error: "Report sort direction must be asc or desc." });
  }
  const start = (page - 1) * pageSize;
  const parsedFilters = parseIndianCottonReportFilters(req.query);
  if (parsedFilters.error) {
    return res.status(400).json({ success: false, error: parsedFilters.error });
  }

  try {
    const baseQuery = supabase
      .from("indian_cotton_results")
      .select(indianCottonColumns.map((column) => `"${column}"`).join(","), { count: "exact" });
    let reportQuery = applyIndianCottonCropYearFilter(
      applyIndianCottonReportFilters(baseQuery, parsedFilters),
      cropYear,
      parsedFilters.categoryTypePairs
    )
      .order(sortBy, { ascending: sortDirection === "asc", nullsFirst: false });
    if (sortBy !== "BARGAINNO") {
      reportQuery = reportQuery.order("BARGAINNO", { ascending: true });
    }
    const { data, error, count } = await reportQuery.range(start, start + pageSize - 1);
    if (error) throw error;

    res.json({
      success: true,
      data,
      columns: indianCottonColumns,
      page,
      pageSize,
      totalRows: count || 0
    });
  } catch (err) {
    console.error("Indian cotton report fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/indian-cotton-results/station-correct", async (req, res) => {
  const stationValue = typeof req.body?.stationValue === "string" ? req.body.stationValue.trim() : "";
  const correctedStation = typeof req.body?.correctedStation === "string"
    ? req.body.correctedStation.trim()
    : "";

  if (!stationValue || !correctedStation) {
    return res.status(400).json({
      success: false,
      error: "Select a station and enter its corrected spelling."
    });
  }
  if (stationValue === correctedStation) {
    return res.status(400).json({ success: false, error: "The corrected station name must be different." });
  }

  try {
    const { count, error } = await supabase
      .from("indian_cotton_results")
      .update({ STATION: correctedStation }, { count: "exact" })
      .eq("STATION", stationValue);
    if (error) throw error;
    if (count === null) throw new Error("The number of updated result rows could not be determined.");
    if (count === 0) {
      return res.status(404).json({ success: false, error: "No result rows matched the selected station name." });
    }

    res.json({
      success: true,
      stationValue,
      correctedStation,
      updatedRows: count
    });
  } catch (err) {
    console.error("Indian cotton station spelling correction failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/indian-cotton-results/station-merge", async (req, res) => {
  const parentStation = typeof req.body?.parentStation === "string"
    ? req.body.parentStation.trim()
    : "";
  const requestedStations = req.body?.stationValues;
  if (
    !parentStation ||
    !Array.isArray(requestedStations) ||
    requestedStations.length < 2 ||
    requestedStations.some((station) => typeof station !== "string" || !station.trim())
  ) {
    return res.status(400).json({
      success: false,
      error: "Select at least two station names and choose a parent station."
    });
  }

  const stationValues = [...new Set(requestedStations.map((station) => station.trim()))];
  if (stationValues.length < 2 || !stationValues.includes(parentStation)) {
    return res.status(400).json({
      success: false,
      error: "The parent station must be one of the selected station names."
    });
  }
  const stationsToMerge = stationValues.filter((station) => station !== parentStation);

  try {
    const { count, error } = await supabase
      .from("indian_cotton_results")
      .update({ STATION: parentStation }, { count: "exact" })
      .in("STATION", stationsToMerge);
    if (error) throw error;
    if (count === null) throw new Error("The number of updated result rows could not be determined.");
    if (count === 0) {
      return res.status(404).json({ success: false, error: "No result rows matched the selected station names." });
    }

    res.json({ success: true, parentStation, mergedStations: stationsToMerge, updatedRows: count });
  } catch (err) {
    console.error("Indian cotton station merge failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/indian-cotton-results/summary", async (req, res) => {
  const cropYear = getRequestedIndianCottonCropYear(req, res);
  if (cropYear === undefined) return;

  const arrivalColumns = ["Category", "Category Type", "Original Stock", "Remark 2"];
  const resultColumns = [
    "Category",
    "Category Type",
    "Remark 2",
    "MC",
    "TRASH%",
    "Probe Moisture",
    ...indianCottonPendingColumns,
    ...indianCottonAfisColumns
  ];
  const categoryCounts = new Map();
  const summary = {
    totalRows: 0,
    pendingResults: 0,
    trashMoisture: 0,
    probeMoisture: 0,
    afis: 0
  };
  const years = new Set();
  let latestResultsCropYear = null;

  try {
    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("cotton_arrival")
        .select(arrivalColumns.map((column) => `"${column}"`).join(","))
        .range(from, to))) {

      for (const row of data) {
        const rowCropYear = extractIndianCottonCropYear(row["Remark 2"]);
        if (rowCropYear) years.add(rowCropYear);
        if (rowCropYear && (!latestResultsCropYear || rowCropYear > latestResultsCropYear)) {
          latestResultsCropYear = rowCropYear;
        }
        if (cropYear && rowCropYear !== cropYear) continue;

        summary.totalRows += 1;
        const category = isBlankIndianCottonValue(row.Category) ? "Uncategorized" : String(row.Category).trim();
        const categoryType = isBlankIndianCottonValue(row["Category Type"])
          ? "Unspecified"
          : String(row["Category Type"]).trim();
        const key = JSON.stringify([category, categoryType]);
        const existingCount = categoryCounts.get(key) || { category, categoryType, count: 0, bales: 0 };
        existingCount.count += 1;
        if (!isBlankIndianCottonValue(row["Original Stock"])) {
          const originalStock = Number(row["Original Stock"]);
          if (Number.isFinite(originalStock)) existingCount.bales += originalStock;
        }
        categoryCounts.set(key, existingCount);
      }

    }

    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("indian_cotton_results")
        .select(resultColumns.map((column) => `"${column}"`).join(","))
        .range(from, to))) {

      for (const row of data) {
        const rowCropYear = extractIndianCottonCropYear(row["Remark 2"]);
        if (rowCropYear) years.add(rowCropYear);
        if (cropYear && rowCropYear !== cropYear) continue;

        if (indianCottonPendingColumns.some((column) => isBlankIndianCottonValue(row[column]))) {
          summary.pendingResults += 1;
        }
        if (isBlankIndianCottonValue(row["TRASH%"]) || isBlankIndianCottonValue(row.MC)) {
          summary.trashMoisture += 1;
        }
        if (isBlankIndianCottonValue(row["Probe Moisture"])) {
          summary.probeMoisture += 1;
        }
        if (indianCottonAfisColumns.some((column) => isBlankIndianCottonValue(row[column]))) {
          summary.afis += 1;
        }
      }

    }

    const categories = [...categoryCounts.values()].sort((left, right) =>
      left.category.localeCompare(right.category) || left.categoryType.localeCompare(right.categoryType)
    );
    res.json({
      success: true,
      data: {
        ...summary,
        categories,
        years: [...years].sort((left, right) => right.localeCompare(left)),
        latestResultsCropYear
      }
    });
  } catch (err) {
    console.error("Indian cotton summary fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

async function getCottonSamplingBargains(cropYear = null) {
  const sampledBargains = new Set();
  const hviCompletedBargains = new Set();
  const pendingBargains = [];
  const completedBargains = [];
  const completedBargainNos = new Set();

  for await (const data of paginateSupabasePages((from, to) => supabase
      .from("cotton_lot_sampling")
      .select("bargain_no")
      .order("id", { ascending: true })
      .range(from, to))) {

    for (const row of data) {
      if (!isBlankIndianCottonValue(row.bargain_no)) {
        sampledBargains.add(String(row.bargain_no).trim());
      }
    }

  }

  for await (const data of paginateSupabasePages((from, to) => supabase
      .from("indian_cotton_results")
      .select(["BARGAINNO", ...cottonSamplingHviColumns].map((column) => `"${column}"`).join(","))
      .order("BARGAINNO", { ascending: true })
      .range(from, to))) {

    for (const row of data) {
      if (
        !isBlankIndianCottonValue(row.BARGAINNO) &&
        cottonSamplingHviColumns.some((column) => !isBlankIndianCottonValue(row[column]))
      ) {
        hviCompletedBargains.add(String(row.BARGAINNO).trim());
      }
    }

  }

  for await (const data of paginateSupabasePages((from, to) => supabase
      .from("cotton_arrival")
      .select('"BARGAINNO", "Arrival date", "Category", "Category Type", "Godwn", "Remark 2"')
      .order("BARGAINNO", { ascending: true })
      .range(from, to))) {

    for (const row of data) {
      const bargainNo = String(row.BARGAINNO ?? "").trim();
      if (!bargainNo) continue;
      if (cropYear && extractIndianCottonCropYear(row["Remark 2"]) !== cropYear) continue;

      const category = isBlankIndianCottonValue(row.Category) ? "Uncategorized" : String(row.Category).trim();
      const categoryType = isBlankIndianCottonValue(row["Category Type"])
        ? "Unspecified"
        : String(row["Category Type"]).trim();
      const arrivalDate = isBlankIndianCottonValue(row["Arrival date"])
        ? null
        : String(row["Arrival date"]).slice(0, 10);
      const godown = isBlankIndianCottonValue(row.Godwn) ? "" : String(row.Godwn).trim();

      if (
        (sampledBargains.has(bargainNo) || hviCompletedBargains.has(bargainNo)) &&
        !completedBargainNos.has(bargainNo)
      ) {
        completedBargains.push({ bargainNo, arrivalDate, category, categoryType, godown });
        completedBargainNos.add(bargainNo);
      }

      if (sampledBargains.has(bargainNo) || hviCompletedBargains.has(bargainNo)) continue;

      pendingBargains.push({
        bargainNo,
        arrivalDate,
        category,
        categoryType,
        godown
      });
    }

  }

  const sortByArrivalDateAndCategory = (left, right) => {
    if (left.arrivalDate !== right.arrivalDate) {
      if (!left.arrivalDate) return 1;
      if (!right.arrivalDate) return -1;
      const dateComparison = left.arrivalDate.localeCompare(right.arrivalDate);
      if (dateComparison !== 0) return dateComparison;
    }

    return left.category.localeCompare(right.category) ||
      left.categoryType.localeCompare(right.categoryType) ||
      left.bargainNo.localeCompare(right.bargainNo, undefined, { numeric: true, sensitivity: "base" });
  };
  pendingBargains.sort(sortByArrivalDateAndCategory);
  completedBargains.sort(sortByArrivalDateAndCategory);

  return { pendingBargains, completedBargains };
}

router.get("/cotton/lot-sampling/pending", async (req, res) => {
  const cropYear = getRequestedIndianCottonCropYear(req, res);
  if (cropYear === undefined) return;
  try {
    const { pendingBargains } = await getCottonSamplingBargains(cropYear);
    res.json({ success: true, data: pendingBargains });
  } catch (err) {
    console.error("Cotton pending sampling list fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/cotton/lot-sampling/completed", async (req, res) => {
  const cropYear = getRequestedIndianCottonCropYear(req, res);
  if (cropYear === undefined) return;
  try {
    const { completedBargains } = await getCottonSamplingBargains(cropYear);
    res.json({ success: true, data: completedBargains });
  } catch (err) {
    console.error("Cotton completed sampling list fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/cotton/lot-sampling/pending-summary", async (req, res) => {
  const cropYear = getRequestedIndianCottonCropYear(req, res);
  if (cropYear === undefined) return;
  try {
    const { pendingBargains, completedBargains } = await getCottonSamplingBargains(cropYear);
    const categoryCounts = new Map();

    for (const bargain of pendingBargains) {
      const key = JSON.stringify([bargain.category, bargain.categoryType]);
      const group = categoryCounts.get(key) || {
        category: bargain.category,
        categoryType: bargain.categoryType,
        count: 0
      };
      group.count += 1;
      categoryCounts.set(key, group);
    }

    const categories = [...categoryCounts.values()].sort((left, right) =>
      left.category.localeCompare(right.category) || left.categoryType.localeCompare(right.categoryType)
    );
    res.json({
      success: true,
      data: { totalPending: pendingBargains.length, totalCompleted: completedBargains.length, categories }
    });
  } catch (err) {
    console.error("Cotton pending sampling summary fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/cotton/lot-sampling/mark", async (req, res) => {
  const bargainNo = String(req.body?.bargainNo ?? "").trim();
  if (!bargainNo) {
    return res.status(400).json({ success: false, error: "BARGAINNO is required." });
  }

  try {
    const { data: arrival, error: arrivalError } = await supabase
      .from("cotton_arrival")
      .select('"BARGAINNO"')
      .eq("BARGAINNO", bargainNo)
      .maybeSingle();
    if (arrivalError) throw arrivalError;
    if (!arrival) return res.status(404).json({ success: false, error: "BARGAINNO was not found in cotton_arrival." });

    const { data, error } = await supabase
      .from("cotton_lot_sampling")
      .upsert(
        { bargain_no: bargainNo, user_name: "" },
        { onConflict: "bargain_no", ignoreDuplicates: true }
      )
      .select("id, bargain_no, user_name")
      .maybeSingle();
    if (error) throw error;

    res.json({ success: true, data, alreadyRecorded: !data });
  } catch (err) {
    console.error("Cotton sampling mark failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/cotton-arrival/category-template", async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
  const categoryType = typeof req.query.categoryType === "string" ? req.query.categoryType.trim() : "";
  if (!category || !categoryType) {
    return res.status(400).json({ success: false, error: "Category and category type are required." });
  }

  const cropYear = getRequestedIndianCottonCropYear(req, res);
  if (cropYear === undefined) return;

  const rows = [];
  try {
    for await (const data of paginateSupabasePages((from, to) => {
      let query = supabase
        .from("cotton_arrival")
        .select(cottonArrivalColumns.map((column) => `"${column}"`).join(","))
        .order("BARGAINNO", { ascending: true });
      if (category !== "Uncategorized") query = query.eq("Category", category);
      if (categoryType !== "Unspecified") query = query.eq("Category Type", categoryType);
      return query.range(from, to);
    })) {
      rows.push(...data.filter((row) => {
        const rowCategory = isBlankIndianCottonValue(row.Category) ? "Uncategorized" : String(row.Category).trim();
        const rowCategoryType = isBlankIndianCottonValue(row["Category Type"])
          ? "Unspecified"
          : String(row["Category Type"]).trim();
        return rowCategory === category
          && rowCategoryType === categoryType
          && (!cropYear || extractIndianCottonCropYear(row["Remark 2"]) === cropYear);
      }));
    }

    res.json({ success: true, columns: cottonArrivalColumns, data: rows });
  } catch (err) {
    console.error("Cotton arrival category template fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/cotton-arrival/bulk", async (req, res) => {
  const { rows } = req.body;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ success: false, error: "No cotton arrival rows provided." });
  }

  let normalizedRows;
  try {
    const seenBargainNumbers = new Set();
    normalizedRows = rows.map((row, rowIndex) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Row ${rowIndex + 1} must be an object.`);
      }

      const unknownColumn = Object.keys(row).find((column) => !cottonArrivalColumns.includes(column));
      if (unknownColumn) {
        throw new Error(`Row ${rowIndex + 1} contains an unsupported column: "${unknownColumn}".`);
      }

      let bargainNo;
      try {
        bargainNo = normalizeIndianCottonArrivalBargainNo(row.BARGAINNO);
      } catch (error) {
        throw new Error(`Row ${rowIndex + 1}: ${error.message}`);
      }
      if (seenBargainNumbers.has(bargainNo)) {
        throw new Error(`BARGAINNO "${bargainNo}" appears more than once in the uploaded file.`);
      }
      seenBargainNumbers.add(bargainNo);

      const normalizedRow = {};
      for (const column of cottonArrivalColumns) {
        const value = column === "BARGAINNO" ? bargainNo : row[column];
        if (isBlankIndianCottonValue(value)) {
          normalizedRow[column] = column === "BARGAINNO" ? bargainNo : null;
        } else if (cottonArrivalNumericColumns.has(column)) {
          const numericValue = typeof value === "number" ? value : Number(value);
          if (!Number.isFinite(numericValue) || (column === "Sno" && !Number.isInteger(numericValue))) {
            throw new Error(`Row ${rowIndex + 1}: "${column}" must be a valid number.`);
          }
          normalizedRow[column] = numericValue;
        } else if (indianCottonDateColumns.has(column)) {
          const dateValue = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
            ? new Date(`${value}T00:00:00.000Z`)
            : null;
          if (!dateValue || Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0, 10) !== value) {
            throw new Error(`Row ${rowIndex + 1}: "${column}" must be a valid YYYY-MM-DD date.`);
          }
          normalizedRow[column] = value;
        } else if (column === "Godwn") {
          normalizedRow[column] = normalizeIndianCottonArrivalGodown(value);
        } else {
          normalizedRow[column] = String(value).trim();
        }
      }
      return normalizedRow;
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }

  let uploaded = 0;
  try {
    const batchSize = 500;
    for (let offset = 0; offset < normalizedRows.length; offset += batchSize) {
      const batch = normalizedRows.slice(offset, offset + batchSize);
      const { error } = await supabase
        .from("cotton_arrival")
        .upsert(batch, { onConflict: "BARGAINNO" });
      if (error) throw error;
      uploaded += batch.length;
    }

    res.json({ success: true, uploaded: normalizedRows.length });
  } catch (err) {
    console.error("Cotton arrival upload failed:", err);
    res.status(500).json({
      success: false,
      error: uploaded > 0
        ? `Upload stopped after uploading ${uploaded} arrival records: ${err.message}`
        : err.message
    });
  }
});

router.post("/weight-shortage-details/bulk", async (req, res) => {
  const rows = req.body?.rows;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ success: false, error: "No weight shortage rows provided." });
  }

  let normalizedRows;
  try {
    normalizedRows = rows.map((row, rowIndex) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Row ${rowIndex + 1} must be an object.`);
      }

      const unknownColumn = Object.keys(row).find((column) => !weightShortageColumns.includes(column));
      if (unknownColumn) {
        throw new Error(`Row ${rowIndex + 1} contains an unsupported column: "${unknownColumn}".`);
      }

      const normalizedRow = {};
      for (const column of weightShortageColumns) {
        const value = row[column];
        if (isBlankIndianCottonValue(value)) {
          normalizedRow[column] = null;
        } else if (weightShortageDateColumns.has(column)) {
          const dateText = String(value).trim();
          const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(dateText)
            ? new Date(`${dateText}T00:00:00.000Z`)
            : null;
          if (!dateValue || Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0, 10) !== dateText) {
            throw new Error(`Row ${rowIndex + 1}: "${column}" must be a valid YYYY-MM-DD date.`);
          }
          normalizedRow[column] = dateText;
        } else if (weightShortageNumericColumns.has(column)) {
          const numericValue = typeof value === "number" ? value : Number(String(value).trim());
          if (!Number.isFinite(numericValue)) {
            throw new Error(`Row ${rowIndex + 1}: "${column}" must be a valid number.`);
          }
          normalizedRow[column] = numericValue;
        } else {
          normalizedRow[column] = String(value).trim();
        }
      }
      return normalizedRow;
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : "Weight shortage rows are invalid."
    });
  }

  let uploaded = 0;
  let duplicatesSkipped = 0;
  const seenDuplicateKeys = new Set();
  try {
    const batchSize = 500;
    for (let offset = 0; offset < normalizedRows.length; offset += batchSize) {
      const batch = normalizedRows.slice(offset, offset + batchSize);
      const poCodes = [...new Set(batch.map((row) => row["PO CODE"]).filter((value) => value !== null))];
      const hasBlankPoCode = batch.some((row) => row["PO CODE"] === null);
      const selectColumns = weightShortageDuplicateColumns.map((column) => `"${column}"`).join(",");
      const candidateQueries = [];
      if (poCodes.length > 0) {
        candidateQueries.push((from, to) => supabase
          .from("weight_shortage_details")
          .select(selectColumns)
          .in("PO CODE", poCodes)
          .range(from, to));
      }
      if (hasBlankPoCode) {
        candidateQueries.push((from, to) => supabase
          .from("weight_shortage_details")
          .select(selectColumns)
          .is("PO CODE", null)
          .range(from, to));
      }

      const candidateRowsByQuery = await Promise.all(candidateQueries.map(async (buildPage) => {
        const candidateRows = [];
        for await (const page of paginateSupabasePages(buildPage)) {
          candidateRows.push(...page);
        }
        return candidateRows;
      }));
      const { rows: rowsToInsert, duplicatesSkipped: batchDuplicatesSkipped } =
        filterDuplicateWeightShortageRows(batch, candidateRowsByQuery.flat(), seenDuplicateKeys);
      duplicatesSkipped += batchDuplicatesSkipped;
      if (rowsToInsert.length === 0) continue;

      const { error } = await supabase
        .from("weight_shortage_details")
        .insert(rowsToInsert);
      if (error) throw error;
      uploaded += rowsToInsert.length;
    }

    res.json({ success: true, uploaded, duplicatesSkipped });
  } catch (error) {
    console.error("Weight shortage upload failed:", error);
    res.status(500).json({
      success: false,
      error: uploaded > 0
        ? `Upload stopped after inserting ${uploaded} weight shortage records: ${error.message}`
        : error.message
    });
  }
});

router.get("/weight-shortage-details/search", async (req, res) => {
  const field = typeof req.query.field === "string" ? req.query.field : "";
  const value = typeof req.query.value === "string" ? req.query.value.trim() : "";
  if (!["PO CODE", "INVOICE NO"].includes(field) || !value) {
    return res.status(400).json({ success: false, error: "Choose PO CODE or INVOICE NO and enter a search value." });
  }

  const offset = req.query.offset === undefined ? 0 : Number(req.query.offset);
  const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    return res.status(400).json({ success: false, error: "Search offset and limit must be valid; limit cannot exceed 100." });
  }

  const searchPattern = `%${value.replace(/[\\%_]/g, "\\$&")}%`;
  try {
    const { data, error } = await supabase
      .from("weight_shortage_details")
      .select("*")
      .ilike(field, searchPattern)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + limit);
    if (error) throw error;

    const hasMore = data.length > limit;
    const records = data.slice(0, limit);
    res.json({
      success: true,
      data: records,
      hasMore,
      nextOffset: offset + records.length,
    });
  } catch (error) {
    console.error("Weight shortage search failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/weight-shortage-details/mismatches", async (_req, res) => {
  const weightShortageRows = [];
  try {
    const { data: ignoredBargains, error: ignoredBargainsError } = await supabase
      .from("weight_shortage_bale_mismatch_ignores")
      .select("bargain_no");
    if (ignoredBargainsError) throw ignoredBargainsError;

    for await (const data of paginateSupabasePages((from, to) => supabase
      .from("weight_shortage_details")
      .select('id, "PO CODE", "PO DATE", "MRN CODE", "MRN DATE", "INVOICE NO", "INVOICE DATE", "SUPPLIER", "VARIETY", "ITEM TYPE", "ITEM NAME", "INVOICE QTY", "INVOICE BALES", "quantity (kg)", "No of bales", created_at')
      .range(from, to))) {
      weightShortageRows.push(...data);
    }

    const bargainNumbers = [...new Set(weightShortageRows
      .map((row) => extractIndianCottonBargainNoFromPoCode(row["PO CODE"]))
      .filter(Boolean))];
    const resultRows = [];
    const resultNumberVariants = [...new Set(bargainNumbers.flatMap(indianCottonHviBargainNoVariants))];
    const batchSize = 500;
    for (let offset = 0; offset < resultNumberVariants.length; offset += batchSize) {
      const batch = resultNumberVariants.slice(offset, offset + batchSize);
      const { data, error } = await supabase
        .from("indian_cotton_results")
        .select('"BARGAINNO", "Unit", "Original Stock", "Category", "Category Type"')
        .in("BARGAINNO", batch);
      if (error) throw error;
      resultRows.push(...data);
    }

    res.json({
      success: true,
      ...buildIndianCottonBalesMismatchSummary(
        weightShortageRows,
        resultRows,
        ignoredBargains.map(({ bargain_no }) => bargain_no),
      ),
    });
  } catch (error) {
    console.error("Indian cotton bales mismatch report failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put("/weight-shortage-details/mismatches/:bargainNo/ignore", async (req, res) => {
  const bargainNo = String(req.params.bargainNo ?? "").trim();
  const ignored = req.body?.ignored;
  if (!/^[a-z0-9]+$/i.test(bargainNo)) {
    return res.status(400).json({ success: false, error: "A valid BARGAINNO is required." });
  }
  if (typeof ignored !== "boolean") {
    return res.status(400).json({ success: false, error: "Ignored must be a boolean." });
  }

  const canonicalBargainNo = canonicalIndianCottonHviBargainNo(bargainNo).toUpperCase();
  try {
    const result = ignored
      ? await supabase
        .from("weight_shortage_bale_mismatch_ignores")
        .upsert({ bargain_no: canonicalBargainNo }, { onConflict: "bargain_no" })
      : await supabase
        .from("weight_shortage_bale_mismatch_ignores")
        .delete()
        .eq("bargain_no", canonicalBargainNo);
    if (result.error) throw result.error;

    res.json({ success: true, bargainNo: canonicalBargainNo, ignored });
  } catch (error) {
    console.error("Indian cotton bale mismatch ignore update failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post("/weight-shortage-details/sync-suppliers", async (_req, res) => {
  const weightShortageRows = [];
  try {
    for await (const data of paginateSupabasePages((from, to) => supabase
      .from("weight_shortage_details")
      .select('"PO CODE", "SUPPLIER"')
      .range(from, to))) {
      weightShortageRows.push(...data);
    }

    const bargainNumbers = [...new Set(weightShortageRows
      .map((row) => extractIndianCottonBargainNoFromPoCode(row["PO CODE"]))
      .filter(Boolean))];
    const resultRows = [];
    const resultNumberVariants = [...new Set(bargainNumbers.flatMap(indianCottonHviBargainNoVariants))];
    const batchSize = 500;
    for (let offset = 0; offset < resultNumberVariants.length; offset += batchSize) {
      const batch = resultNumberVariants.slice(offset, offset + batchSize);
      for await (const data of paginateSupabasePages((from, to) => supabase
        .from("indian_cotton_results")
        .select('"BARGAINNO", "Supplier"')
        .in("BARGAINNO", batch)
        .range(from, to))) {
        resultRows.push(...data);
      }
    }

    const summary = buildIndianCottonSupplierUpdates(weightShortageRows, resultRows);
    const updatesBySupplier = new Map();
    for (const update of summary.updates) {
      const bargainNumbersForSupplier = updatesBySupplier.get(update.supplier) || [];
      bargainNumbersForSupplier.push(update.bargainNo);
      updatesBySupplier.set(update.supplier, bargainNumbersForSupplier);
    }

    let updatedBargains = 0;
    let alreadyFilledBargains = summary.alreadyFilledBargains;
    try {
      for (const [supplier, supplierBargains] of updatesBySupplier) {
        const updateBatchSize = 50;
        for (let offset = 0; offset < supplierBargains.length; offset += updateBatchSize) {
          const batch = supplierBargains.slice(offset, offset + updateBatchSize);
          const { data, error } = await supabase.rpc("fill_indian_cotton_result_suppliers", {
            p_updates: batch.map((bargainNo) => ({ bargainNo, supplier })),
          });
          if (error) throw error;
          if (!data?.success || data.updatedBargains + data.alreadyFilledBargains !== batch.length) {
            throw new Error(data?.error || "The database returned an incomplete supplier update result.");
          }
          updatedBargains += data.updatedBargains;
          alreadyFilledBargains += data.alreadyFilledBargains;
        }
      }
    } catch (error) {
      throw new Error(`Supplier sync stopped after updating ${updatedBargains} bargain(s): ${error.message}`);
    }

    res.json({
      success: true,
      updatedBargains,
      alreadyFilledBargains,
      ignoredRows: summary.ignoredRows,
      conflictingBargains: summary.conflictingBargains,
      missingResultBargains: summary.missingResultBargains,
      duplicateResultBargains: summary.duplicateResultBargains,
    });
  } catch (error) {
    console.error("Indian cotton supplier sync failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put("/weight-shortage-details/mismatches/:bargainNo/original-stock", async (req, res) => {
  const bargainNo = String(req.params.bargainNo ?? "").trim();
  const rawOriginalStock = req.body?.originalStock;
  const originalStock = typeof rawOriginalStock === "number"
    ? rawOriginalStock
    : typeof rawOriginalStock === "string" && rawOriginalStock.trim() !== ""
      ? Number(rawOriginalStock.trim())
      : NaN;
  if (!bargainNo) {
    return res.status(400).json({ success: false, error: "BARGAINNO is required." });
  }
  if (!Number.isFinite(originalStock)) {
    return res.status(400).json({ success: false, error: "Original Stock must be a valid number." });
  }

  try {
    const { data, error } = await supabase.rpc("update_indian_cotton_original_stock", {
      p_bargain_numbers: indianCottonHviBargainNoVariants(bargainNo),
      p_original_stock: originalStock,
    });
    if (error) throw error;
    if (!data?.success) {
      return res.status(Number(data?.status) || 409).json({
        success: false,
        error: data?.error || "Original Stock could not be updated in both tables.",
      });
    }

    res.json({ success: true, data });
  } catch (error) {
    console.error("Atomic Indian cotton Original Stock update failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put("/weight-shortage-details/:id", async (req, res) => {
  const id = String(req.params.id ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return res.status(400).json({ success: false, error: "A valid weight shortage record ID is required." });
  }

  const values = req.body?.values;
  if (!values || typeof values !== "object" || Array.isArray(values) || Object.keys(values).length === 0) {
    return res.status(400).json({ success: false, error: "Updated weight shortage values must be provided." });
  }

  const unknownColumn = Object.keys(values).find((column) => !weightShortageColumns.includes(column));
  if (unknownColumn) {
    return res.status(400).json({ success: false, error: `Unsupported weight shortage column: "${unknownColumn}".` });
  }

  const normalizedValues = {};
  for (const [column, value] of Object.entries(values)) {
    if (isBlankIndianCottonValue(value)) {
      normalizedValues[column] = null;
    } else if (weightShortageDateColumns.has(column)) {
      const dateText = String(value).trim();
      const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(dateText)
        ? new Date(`${dateText}T00:00:00.000Z`)
        : null;
      if (!dateValue || Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0, 10) !== dateText) {
        return res.status(400).json({ success: false, error: `"${column}" must be a valid YYYY-MM-DD date.` });
      }
      normalizedValues[column] = dateText;
    } else if (weightShortageNumericColumns.has(column)) {
      const numericValue = typeof value === "number" ? value : Number(String(value).trim());
      if (!Number.isFinite(numericValue)) {
        return res.status(400).json({ success: false, error: `"${column}" must be a valid number.` });
      }
      normalizedValues[column] = numericValue;
    } else {
      normalizedValues[column] = String(value).trim();
    }
  }

  try {
    const { data, error } = await supabase
      .from("weight_shortage_details")
      .update(normalizedValues)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Weight shortage record was not found." });

    res.json({ success: true, data });
  } catch (error) {
    console.error("Weight shortage update failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete("/weight-shortage-details/:id", async (req, res) => {
  const id = String(req.params.id ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return res.status(400).json({ success: false, error: "A valid weight shortage record ID is required." });
  }

  try {
    const { data, error } = await supabase
      .from("weight_shortage_details")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Weight shortage record was not found." });

    res.json({ success: true, data });
  } catch (error) {
    console.error("Weight shortage delete failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

function sameIndianCottonArrivalFieldValue(column, left, right) {
  const leftIsBlank = isBlankIndianCottonValue(left);
  const rightIsBlank = isBlankIndianCottonValue(right);
  if (leftIsBlank || rightIsBlank) return leftIsBlank && rightIsBlank;

  if (cottonArrivalNumericColumns.has(column)) {
    const leftNumber = Number(left);
    const rightNumber = Number(right);
    if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) return leftNumber === rightNumber;
  }
  if (column === "Arrival date") {
    return String(left).slice(0, 10) === String(right).slice(0, 10);
  }
  return String(left).trim() === String(right).trim();
}

function normalizeIndianCottonBargainNoForSync(value) {
  return String(value ?? "").trim().replace(/^0+/, "");
}

function getIndianCottonSyncErrorMessage(error) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const formatValue = (value) => {
      if (typeof value === "string") return value;
      try {
        return JSON.stringify(value);
      } catch {
        return Object.prototype.toString.call(value);
      }
    };
    const details = ["name", "message", "details", "hint", "code", "status", "cause"]
      .filter((key) => error[key] !== undefined && error[key] !== null && error[key] !== "")
      .map((key) => `${key}: ${formatValue(error[key])}`);
    if (details.length > 0) return details.join("; ");
    try {
      return JSON.stringify(error);
    } catch {
      return Object.prototype.toString.call(error);
    }
  }
  return String(error);
}

function isRetryableIndianCottonSyncError(error) {
  const status = Number(error && typeof error === "object" ? error.status : NaN);
  const message = getIndianCottonSyncErrorMessage(error).toLowerCase();
  return (
    /fetch failed|network error|connection reset|timed out|socket hang up/i.test(message) ||
    status === 429 ||
    status >= 500
  );
}

router.post("/indian-cotton-results/sync-arrivals", async (req, res) => {
  const batchSize = 500;
  const updateBatchSize = 10;
  const existingResults = new Map();
  const duplicateResultNumbers = new Set();
  const seenArrivalBargainNumbers = new Set();
  let inserted = 0;
  let updated = 0;
  let unchanged = 0;
  let duplicates = 0;

  try {
    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("indian_cotton_results")
        .select(cottonArrivalColumns.map((column) => `"${column}"`).join(","))
        .range(from, to))) {

      for (const row of data) {
        const bargainNo = String(row.BARGAINNO ?? "").trim();
        if (!bargainNo) continue;
        const normalizedBargainNo = normalizeIndianCottonBargainNoForSync(bargainNo);
        if (existingResults.has(normalizedBargainNo)) duplicateResultNumbers.add(normalizedBargainNo);
        else existingResults.set(normalizedBargainNo, row);
      }

    }

    let rowsToInsert = [];
    let rowsToUpdate = [];
    const insertBatch = async () => {
      if (rowsToInsert.length === 0) return;
      const { error } = await supabase
        .from("indian_cotton_results")
        .insert(rowsToInsert);
      if (error) throw error;
      inserted += rowsToInsert.length;
      rowsToInsert = [];
    };
    const updateBatch = async () => {
      if (rowsToUpdate.length === 0) return;
      const batch = rowsToUpdate;
      rowsToUpdate = [];
      const results = await Promise.all(batch.map(async ({ bargainNo, values }) => {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          let data;
          let error;
          try {
            const result = await supabase
              .from("indian_cotton_results")
              .update(values)
              .eq("BARGAINNO", bargainNo)
              .select('"BARGAINNO"');
            data = result.data;
            error = result.error;
          } catch (requestError) {
            error = requestError;
          }

          if (!error) {
            return data && data.length === 1
              ? null
              : `BARGAINNO "${bargainNo}" did not update exactly one result row.`;
          }
          if (attempt === 2 || !isRetryableIndianCottonSyncError(error)) {
            return `BARGAINNO "${bargainNo}": ${getIndianCottonSyncErrorMessage(error)}`;
          }

          await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
        }
        return `BARGAINNO "${bargainNo}" could not be updated after retries.`;
      }));
      const failures = results.filter((result) => result !== null);
      updated += results.length - failures.length;
      if (failures.length > 0) {
        throw new Error(`Failed to update ${failures.length} existing bargains: ${failures.slice(0, 5).join("; ")}`);
      }
    };

    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("cotton_arrival")
        .select(cottonArrivalColumns.map((column) => `"${column}"`).join(","))
        .range(from, to))) {

      for (const row of data) {
        const bargainNo = String(row.BARGAINNO ?? "").trim();
        if (!bargainNo) continue;
        const normalizedBargainNo = normalizeIndianCottonBargainNoForSync(bargainNo);
        if (
          seenArrivalBargainNumbers.has(normalizedBargainNo) ||
          duplicateResultNumbers.has(normalizedBargainNo)
        ) {
          duplicates += 1;
          continue;
        }

        seenArrivalBargainNumbers.add(normalizedBargainNo);
        const existing = existingResults.get(normalizedBargainNo);
        if (!existing) {
          rowsToInsert.push({ ...row, BARGAINNO: bargainNo });
        } else {
          const values = {};
          for (const column of cottonArrivalColumns) {
            if (
              column !== "BARGAINNO" &&
              !sameIndianCottonArrivalFieldValue(column, row[column], existing[column])
            ) {
              values[column] = row[column] ?? null;
            }
          }
          if (Object.keys(values).length === 0) unchanged += 1;
          else rowsToUpdate.push({
            bargainNo: String(existing.BARGAINNO ?? "").trim(),
            values
          });
        }

        if (rowsToInsert.length >= batchSize) await insertBatch();
        if (rowsToUpdate.length >= updateBatchSize) await updateBatch();
      }

    }

    await insertBatch();
    await updateBatch();
    res.json({
      success: true,
      inserted,
      updated,
      unchanged,
      duplicates,
      arrivalCount: inserted + updated + unchanged + duplicates
    });
  } catch (err) {
    console.error("Indian cotton arrival sync failed:", err);
    res.status(500).json({
      success: false,
      error: inserted > 0 || updated > 0
        ? `Sync stopped after inserting ${inserted} and updating ${updated} bargains: ${err.message}`
        : err.message
    });
  }
});

router.post("/indian-cotton-results/hvi-import", async (req, res) => {
  const { rows } = req.body;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ success: false, error: "No HVI import rows provided." });
  }

  let readings;
  try {
    readings = rows.map((row, rowIndex) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Row ${rowIndex + 2} must be an object.`);
      }
      return {
        rowNumber: rowIndex + 2,
        lotId: row.lotId,
        baleId: row.baleId,
        lotBale: row.lotBale,
        values: normalizeIndianCottonHviValues(row.values, rowIndex + 2)
      };
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }

  try {
    const grouped = groupIndianCottonHviReadings(readings);
    const rowsByBargainNo = new Map();
    for (const batch of grouped.batches) {
      let group = rowsByBargainNo.get(batch.canonicalBargainNo);
      if (!group) {
        group = { bargainNo: batch.bargainNo, options: [] };
        rowsByBargainNo.set(batch.canonicalBargainNo, group);
      }

      const alreadyAdded = group.options.find((option) =>
        indianCottonHviResultsMatch(option.values, batch.values)
      );
      if (alreadyAdded) {
        if (batch.testingDate && (!alreadyAdded.testingDate || batch.testingDate < alreadyAdded.testingDate)) {
          alreadyAdded.testingDate = batch.testingDate;
        }
        alreadyAdded.isRetest ||= batch.isRetest;
      } else {
        group.options.push({
          runNumber: batch.runNumber,
          values: batch.values,
          testingDate: batch.testingDate,
          isRetest: batch.isRetest
        });
      }
    }

    const importedGroups = [...rowsByBargainNo.entries()].map(([canonicalBargainNo, group]) => ({
      bargainNo: group.bargainNo,
      canonicalBargainNo,
      values: group.options[0].values,
      testingDate: group.options[0].testingDate,
      isRetest: group.options[0].isRetest,
      options: group.options,
      hasDifferentResults: group.options.length > 1
    }));
    if (importedGroups.length > indianCottonHviImportChunkSize) {
      return res.status(413).json({
        success: false,
        error: `HVI imports must be sent in batches of no more than ${indianCottonHviImportChunkSize} bargains.`
      });
    }

    const existingRowsByBargainNo = await findIndianCottonHviRows(
      importedGroups.map((group) => group.bargainNo)
    );
    const notFound = [];
    const ambiguousBargains = [];
    const duplicateCandidates = [];
    const duplicateBargains = [];
    const retestedBargains = [];
    let updated = 0;
    let unchanged = 0;
    let retested = 0;

    for (const group of importedGroups) {
      const matchingRows = existingRowsByBargainNo.get(group.canonicalBargainNo) || [];
      if (matchingRows.length === 0) {
        notFound.push(group.bargainNo);
        continue;
      }
      if (matchingRows.length > 1) {
        ambiguousBargains.push(group.bargainNo);
        continue;
      }

      const existing = matchingRows[0];
      if (group.hasDifferentResults) {
        const hasRetestOption = group.options.some((option) =>
          isIndianCottonRetest(existing["Testing Date"], option.testingDate, option.isRetest)
        );
        if (hasIndianCottonHviResults(existing) && !hasRetestOption) {
          duplicateBargains.push(group.bargainNo);
          continue;
        }
        duplicateCandidates.push({
          bargainNo: group.bargainNo,
          options: group.options
        });
        continue;
      }

      if (isIndianCottonRetest(existing["Testing Date"], group.testingDate, group.isRetest)) {
        await saveLotRetestResult(existing.BARGAINNO, {
          ...group.values,
          "Testing Date": group.testingDate
        });
        retested += 1;
        retestedBargains.push(group.bargainNo);
      } else if (hasIndianCottonHviResults(existing) && hasIndianCottonHviResults(group.values)) {
        duplicateBargains.push(group.bargainNo);
      } else if (await updateIndianCottonHviValues(existing, group.values, group.testingDate)) {
        updated += 1;
      } else {
        unchanged += 1;
      }
    }

    res.json({
      success: true,
      updated,
      unchanged,
      retested,
      retestedBargains,
      duplicateBargains,
      notFound,
      invalidLotIds: grouped.invalidLotIds,
      invalidBaleIds: grouped.invalidBaleIds,
      ambiguousBargains,
      duplicateCandidates,
      ignoredRetestValues: [],
      skippedRows: readings.filter((reading) => Object.keys(reading.values).length === 0).length
    });
  } catch (err) {
    console.error("Indian cotton HVI import failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/indian-cotton-results/hvi-import/resolve", async (req, res) => {
  const { rows } = req.body;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ success: false, error: "No selected HVI results were provided." });
  }
  if (rows.length > indianCottonHviImportChunkSize) {
    return res.status(413).json({
      success: false,
      error: `HVI results must be resolved in batches of no more than ${indianCottonHviImportChunkSize} bargains.`
    });
  }

  let selectedRows;
  try {
    const seenBargains = new Set();
    selectedRows = rows.map((row, rowIndex) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Selection ${rowIndex + 1} must be an object.`);
      }
      const bargainNo = extractIndianCottonHviBargainNo(row.bargainNo);
      if (!bargainNo) throw new Error(`Selection ${rowIndex + 1} has an invalid bargain number.`);

      const canonicalBargainNo = canonicalIndianCottonHviBargainNo(bargainNo);
      if (seenBargains.has(canonicalBargainNo)) {
        throw new Error(`Bargain "${bargainNo}" was selected more than once.`);
      }
      seenBargains.add(canonicalBargainNo);

      const normalizedValues = normalizeIndianCottonHviValues(row.values, rowIndex + 1, true);
      const testingDateValue = row.testingDate === undefined
        ? normalizedValues["Testing Date"]
        : row.testingDate;
      delete normalizedValues["Testing Date"];
      const normalizedTestingDate = isBlankIndianCottonValue(testingDateValue)
        ? null
        : normalizeIndianCottonHviValues({ "Testing Date": testingDateValue }, rowIndex + 1, true)["Testing Date"];

      return {
        bargainNo,
        canonicalBargainNo,
        values: normalizedValues,
        testingDate: normalizedTestingDate,
        isRetest: row.isRetest === true
      };
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }

  try {
    const existingRowsByBargainNo = await findIndianCottonHviRows(
      selectedRows.map((row) => row.bargainNo)
    );
    const notFound = [];
    const ambiguousBargains = [];
    const duplicateBargains = [];
    const retestedBargains = [];
    let updated = 0;
    let unchanged = 0;
    let retested = 0;

    for (const row of selectedRows) {
      const matchingRows = existingRowsByBargainNo.get(row.canonicalBargainNo) || [];
      if (matchingRows.length === 0) {
        notFound.push(row.bargainNo);
        continue;
      }
      if (matchingRows.length > 1) {
        ambiguousBargains.push(row.bargainNo);
        continue;
      }

      const existing = matchingRows[0];
      if (isIndianCottonRetest(existing["Testing Date"], row.testingDate, row.isRetest)) {
        await saveLotRetestResult(existing.BARGAINNO, {
          ...row.values,
          "Testing Date": row.testingDate
        });
        retested += 1;
        retestedBargains.push(row.bargainNo);
      } else if (hasIndianCottonHviResults(existing) && hasIndianCottonHviResults(row.values)) {
        duplicateBargains.push(row.bargainNo);
      } else if (await updateIndianCottonHviValues(existing, row.values, row.testingDate)) {
        updated += 1;
      } else {
        unchanged += 1;
      }
    }

    res.json({
      success: true,
      updated,
      unchanged,
      retested,
      retestedBargains,
      duplicateBargains,
      notFound,
      ambiguousBargains
    });
  } catch (err) {
    console.error("Indian cotton HVI duplicate resolution failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/indian-cotton-results/update-bulk", async (req, res) => {
  const { rows, insertMissing = false, overwriteExisting = false } = req.body;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ success: false, error: "No Indian cotton result rows provided." });
  }

  let normalizedRows;
  let updateColumns;
  let isHviUpload = false;
  try {
    const uploadColumns = Object.keys(rows[0] || {});
    if (!uploadColumns.includes("BARGAINNO")) {
      throw new Error("The upload template must include BARGAINNO.");
    }

    const unknownColumns = uploadColumns.filter((column) => !indianCottonColumns.includes(column));
    if (unknownColumns.length > 0) {
      throw new Error(`Unsupported result columns: ${unknownColumns.join(", ")}.`);
    }

    updateColumns = uploadColumns.filter((column) => column !== "BARGAINNO");
    isHviUpload = isIndianCottonHviUpload(updateColumns);
    if (updateColumns.length === 0) {
      throw new Error("The upload template must include at least one Indian Cotton Results column.");
    }
    if (
      (insertMissing || overwriteExisting) &&
      !indianCottonColumns.every((column) => uploadColumns.includes(column))
    ) {
      throw new Error("All Data uploads require every Indian Cotton Results column.");
    }

    const seenBargainNumbers = new Set();
    normalizedRows = rows.map((row, rowIndex) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Row ${rowIndex + 1} must be an object.`);
      }

      const bargainNo = String(row.BARGAINNO ?? "").trim();
      if (!bargainNo) throw new Error(`Row ${rowIndex + 1}: BARGAINNO is required.`);
      if (seenBargainNumbers.has(bargainNo)) {
        throw new Error(`BARGAINNO "${bargainNo}" appears more than once in the uploaded file.`);
      }
      seenBargainNumbers.add(bargainNo);

      const values = {};
      for (const column of updateColumns) {
        const value = row[column];
        if (isBlankIndianCottonValue(value)) {
          values[column] = null;
        } else if (indianCottonNumericColumns.has(column)) {
          const numericValue = typeof value === "number" ? value : Number(value);
          if (!Number.isFinite(numericValue)) {
            throw new Error(`Row ${rowIndex + 1}: "${column}" must be a valid number.`);
          }
          values[column] = numericValue;
        } else if (indianCottonDateColumns.has(column)) {
          const dateValue = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
            ? new Date(`${value}T00:00:00.000Z`)
            : null;
          if (!dateValue || Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0, 10) !== value) {
            throw new Error(`Row ${rowIndex + 1}: "${column}" must be a valid YYYY-MM-DD date.`);
          }
          values[column] = value;
        } else {
          values[column] = String(value).trim();
        }
      }

      return { bargainNo, values };
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }

  let inserted = 0;
  try {
    const existingRows = new Map();
    const batchSize = 200;
    const existingColumns = [...new Set([
      "BARGAINNO",
      ...indianCottonResultValueColumns,
      "Testing Date",
      ...updateColumns
    ])];
    for (let offset = 0; offset < normalizedRows.length; offset += batchSize) {
      const batch = normalizedRows.slice(offset, offset + batchSize);
      const { data, error } = await supabase
        .from("indian_cotton_results")
        .select(existingColumns.map((column) => `"${column}"`).join(","))
        .in("BARGAINNO", batch.map((row) => row.bargainNo));
      if (error) throw error;

      for (const row of data) {
        existingRows.set(String(row.BARGAINNO).trim(), row);
      }
    }

    const missingBargains = normalizedRows
      .filter((row) => !existingRows.has(row.bargainNo));
    if (missingBargains.length > 0 && !insertMissing) {
      return res.status(400).json({
        success: false,
        error: `BARGAINNO not found in Indian Cotton Results: ${missingBargains
          .map((row) => row.bargainNo)
          .slice(0, 10)
          .join(", ")}.`
      });
    }

    if (missingBargains.length > 0) {
      const newRows = missingBargains.map((row) => ({
        BARGAINNO: row.bargainNo,
        ...row.values
      }));
      const batchSize = 500;
      for (let offset = 0; offset < newRows.length; offset += batchSize) {
        const batch = newRows.slice(offset, offset + batchSize);
        const { error } = await supabase
          .from("indian_cotton_results")
          .insert(batch);
        if (error) throw error;
        inserted += batch.length;
      }
    }

    let updated = 0;
    let unchanged = 0;
    let retested = 0;
    const retestedBargains = [];
    const duplicateBargains = [];
    const ignoredRetestValues = [];
    for (const row of normalizedRows) {
      const existing = existingRows.get(row.bargainNo);
      if (!existing) continue;
      const hasExistingResults = isHviUpload
        ? hasIndianCottonHviResults(existing)
        : hasIndianCottonResults(existing);
      const hasIncomingResults = isHviUpload
        ? hasIndianCottonHviResults(row.values)
        : hasIndianCottonResults(row.values);
      if (shouldSaveIndianCottonRetest(existing, row.values, isHviUpload)) {
        await saveLotRetestResult(existing.BARGAINNO, row.values);
        retested += 1;
        retestedBargains.push(row.bargainNo);
        const ignoredColumns = getUnsupportedLotRetestColumns(row.values);
        if (ignoredColumns.length > 0) {
          ignoredRetestValues.push({ bargainNo: row.bargainNo, columns: ignoredColumns });
        }
        continue;
      }
      if (hasExistingResults && hasIncomingResults) {
        duplicateBargains.push(row.bargainNo);
        continue;
      }

      const updateValues = {};
      for (const column of updateColumns) {
        if (overwriteExisting) {
          updateValues[column] = row.values[column];
        } else if (
          !isBlankIndianCottonValue(row.values[column]) &&
          (
            isBlankIndianCottonValue(existing[column]) ||
            (
              isHviUpload &&
              !hasExistingResults &&
              hasIncomingResults &&
              column === "Testing Date"
            )
          )
        ) {
          updateValues[column] = row.values[column];
        }
      }

      if (Object.keys(updateValues).length === 0) {
        unchanged += 1;
        continue;
      }

      const { data, error } = await supabase
        .from("indian_cotton_results")
        .update(updateValues)
        .eq("BARGAINNO", row.bargainNo)
        .select('"BARGAINNO"')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error(`BARGAINNO "${row.bargainNo}" could not be updated.`);
      updated += 1;
    }

    res.json({
      success: true,
      inserted,
      updated,
      unchanged,
      retested,
      retestedBargains,
      duplicateBargains,
      ignoredRetestValues,
      total: normalizedRows.length
    });
  } catch (err) {
    console.error("Indian cotton result bulk update failed:", err);
    res.status(500).json({
      success: false,
      error: inserted > 0
        ? `Upload stopped after inserting ${inserted} new bargains: ${err.message}`
        : err.message
    });
  }
});

router.get("/indian-cotton-results/column-updater/columns", (req, res) => {
  res.json({ success: true, data: indianCottonColumns });
});

router.post("/indian-cotton-results/column-updater/template", async (req, res) => {
  const { columns } = req.body ?? {};
  if (
    !Array.isArray(columns) ||
    columns.length === 0 ||
    columns.some((column) => typeof column !== "string" || !indianCottonUpdatableColumns.includes(column)) ||
    new Set(columns).size !== columns.length
  ) {
    return res.status(400).json({ success: false, error: "Select one or more valid result columns." });
  }

  const records = [];
  const seenBargainNos = new Set();
  const duplicateBargainNos = new Set();
  const templateColumns = [...new Set(["Arrival date", ...columns])];

  try {
    for await (const data of paginateSupabasePages((from, to) => supabase
        .from("indian_cotton_results")
        .select(["BARGAINNO", ...templateColumns].map((column) => `"${column}"`).join(","))
        .order("BARGAINNO", { ascending: true })
        .range(from, to))) {
      for (const row of data) {
        const bargainNo = String(row.BARGAINNO ?? "").trim();
        if (!bargainNo) continue;
        if (seenBargainNos.has(bargainNo)) duplicateBargainNos.add(bargainNo);
        else {
          seenBargainNos.add(bargainNo);
          records.push({
            bargainNo,
            values: Object.fromEntries(templateColumns.map((column) => [column, row[column] ?? null]))
          });
        }
      }
    }

    if (duplicateBargainNos.size > 0) {
      const duplicateList = [...duplicateBargainNos].slice(0, 10).join(", ");
      return res.status(409).json({
        success: false,
        error: `Resolve duplicate BARGAINNO records before using the column updater: ${duplicateList}.`
      });
    }

    res.json({ success: true, data: { columns, records } });
  } catch (err) {
    console.error("Indian cotton column updater template fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/indian-cotton-results/column-updater/upload", async (req, res) => {
  const { columns, rows } = req.body ?? {};
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ success: false, error: "No column updater rows provided." });
  }

  let normalizedRows;
  let updateColumns;
  try {
    if (
      !Array.isArray(columns) ||
      columns.length === 0 ||
      columns.some((column) => typeof column !== "string" || !indianCottonUpdatableColumns.includes(column)) ||
      new Set(columns).size !== columns.length
    ) {
      throw new Error("The file must include one or more valid result columns.");
    }
    updateColumns = columns;

    const seenBargainNos = new Set();
    normalizedRows = rows.map((row, rowIndex) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Row ${rowIndex + 2} must be an object.`);
      }
      const rowHeaders = Object.keys(row);
      if (
        !rowHeaders.includes("BARGAINNO") ||
        rowHeaders.some((column) => column !== "BARGAINNO" && !updateColumns.includes(column))
      ) {
        throw new Error(`Row ${rowIndex + 2} contains columns not selected for this upload.`);
      }

      const bargainNo = String(row.BARGAINNO ?? "").trim();
      if (!bargainNo) throw new Error(`Row ${rowIndex + 2}: BARGAINNO is required.`);
      if (seenBargainNos.has(bargainNo)) {
        throw new Error(`BARGAINNO "${bargainNo}" appears more than once in the uploaded file.`);
      }
      seenBargainNos.add(bargainNo);

      const values = {};
      for (const column of updateColumns) {
        if (!Object.prototype.hasOwnProperty.call(row, column)) continue;
        const value = row[column];
        if (isBlankIndianCottonValue(value)) continue;

        if (indianCottonNumericColumns.has(column)) {
          const numericValue = typeof value === "number" ? value : Number(value);
          if (!Number.isFinite(numericValue) || (column === "Sno" && !Number.isInteger(numericValue))) {
            throw new Error(`Row ${rowIndex + 2}: "${column}" must be a valid number.`);
          }
          values[column] = numericValue;
        } else if (indianCottonDateColumns.has(column)) {
          const dateText = typeof value === "string" ? value.trim() : "";
          const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(dateText)
            ? new Date(`${dateText}T00:00:00.000Z`)
            : null;
          if (
            !dateValue ||
            Number.isNaN(dateValue.getTime()) ||
            dateValue.toISOString().slice(0, 10) !== dateText
          ) {
            throw new Error(`Row ${rowIndex + 2}: "${column}" must be a valid YYYY-MM-DD date.`);
          }
          values[column] = dateText;
        } else {
          values[column] = String(value).trim();
        }
      }

      return { bargainNo, values };
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }

  let updated = 0;
  let unchanged = 0;
  let arrivalUpdated = 0;
  let arrivalRecordMissing = 0;
  try {
    const existingRows = new Set();
    const duplicateExistingBargainNos = new Set();
    const arrivalUpdateColumns = updateColumns.filter((column) => cottonArrivalColumns.includes(column));
    const arrivalRowsByBargain = new Map();
    const duplicateArrivalBargainNos = new Set();
    const batchSize = 200;
    for (let offset = 0; offset < normalizedRows.length; offset += batchSize) {
      const batch = normalizedRows.slice(offset, offset + batchSize);
      const { data, error } = await supabase
        .from("indian_cotton_results")
        .select('"BARGAINNO"')
        .in("BARGAINNO", batch.map((row) => row.bargainNo));
      if (error) throw error;

      for (const row of data) {
        const bargainNo = String(row.BARGAINNO ?? "").trim();
        if (existingRows.has(bargainNo)) duplicateExistingBargainNos.add(bargainNo);
        existingRows.add(bargainNo);
      }

      if (arrivalUpdateColumns.length > 0) {
        const arrivalBargainVariants = [...new Set(batch.flatMap((row) =>
          indianCottonHviBargainNoVariants(row.bargainNo)
        ))];
        const { data: arrivalRows, error: arrivalError } = await supabase
          .from("cotton_arrival")
          .select('"BARGAINNO"')
          .in("BARGAINNO", arrivalBargainVariants);
        if (arrivalError) throw arrivalError;

        for (const arrivalRow of arrivalRows) {
          const key = canonicalIndianCottonHviBargainNo(String(arrivalRow.BARGAINNO ?? "").trim()).toUpperCase();
          if (arrivalRowsByBargain.has(key)) duplicateArrivalBargainNos.add(key);
          else arrivalRowsByBargain.set(key, String(arrivalRow.BARGAINNO).trim());
        }
      }
    }

    const missingBargains = normalizedRows
      .filter((row) => !existingRows.has(row.bargainNo))
      .map((row) => row.bargainNo);
    if (missingBargains.length > 0) {
      return res.status(400).json({
        success: false,
        error: `BARGAINNO not found in Indian Cotton Results: ${missingBargains.slice(0, 10).join(", ")}.`
      });
    }
    if (duplicateExistingBargainNos.size > 0) {
      return res.status(409).json({
        success: false,
        error: `Resolve duplicate BARGAINNO records before updating: ${[...duplicateExistingBargainNos].slice(0, 10).join(", ")}.`
      });
    }
    if (duplicateArrivalBargainNos.size > 0) {
      return res.status(409).json({
        success: false,
        error: `Resolve duplicate Cotton Arrival BARGAINNO records before updating: ${[...duplicateArrivalBargainNos].slice(0, 10).join(", ")}.`
      });
    }

    for (const row of normalizedRows) {
      if (Object.keys(row.values).length === 0) {
        unchanged += 1;
        continue;
      }

      const { data, error } = await supabase
        .from("indian_cotton_results")
        .update(row.values)
        .eq("BARGAINNO", row.bargainNo)
        .select('"BARGAINNO"');
      if (error) throw error;
      if (!data || data.length !== 1) {
        throw new Error(`BARGAINNO "${row.bargainNo}" could not be updated uniquely.`);
      }
      updated += 1;

      if (arrivalUpdateColumns.length > 0) {
        const arrivalValues = Object.fromEntries(arrivalUpdateColumns
          .filter((column) => Object.prototype.hasOwnProperty.call(row.values, column))
          .map((column) => [column, row.values[column]]));
        if (Object.keys(arrivalValues).length > 0) {
          const arrivalKey = canonicalIndianCottonHviBargainNo(row.bargainNo).toUpperCase();
          const arrivalBargainNo = arrivalRowsByBargain.get(arrivalKey);
          if (!arrivalBargainNo) {
            arrivalRecordMissing += 1;
            continue;
          }

          const { data: updatedArrivalRows, error: updateArrivalError } = await supabase
            .from("cotton_arrival")
            .update(arrivalValues)
            .eq("BARGAINNO", arrivalBargainNo)
            .select('"BARGAINNO"');
          if (updateArrivalError) {
            throw new Error(
              `Indian Cotton Results was updated for ${updated} bargain(s), but Cotton Arrival update failed: ${updateArrivalError.message}`
            );
          }
          if (!updatedArrivalRows || updatedArrivalRows.length !== 1) {
            throw new Error(
              `Indian Cotton Results was updated for ${updated} bargain(s), but Cotton Arrival BARGAINNO "${arrivalBargainNo}" could not be updated uniquely.`
            );
          }
          arrivalUpdated += 1;
        }
      }
    }

    res.json({
      success: true,
      updated,
      unchanged,
      arrivalUpdated,
      arrivalRecordMissing,
      total: normalizedRows.length
    });
  } catch (err) {
    console.error("Indian cotton column updater upload failed:", err);
    const error = updated > 0
      ? `Column updater stopped after updating ${updated} bargains and syncing ${arrivalUpdated} Cotton Arrival rows: ${err.message}`
      : err.message;
    res.status(500).json({ success: false, error });
  }
});

router.post("/indian-cotton-results/trash-import", async (req, res) => {
  const { rows } = req.body ?? {};
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ success: false, error: "No Trash report rows provided." });
  }
  if (rows.length > 500) {
    return res.status(400).json({ success: false, error: "A Trash report can contain up to 500 rows." });
  }

  let normalizedRows;
  try {
    normalizedRows = rows.map((row, index) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Row ${index + 1} must be an object.`);
      }
      const bargainNo = extractIndianCottonHviBargainNo(row.lotId);
      if (!bargainNo) {
        throw new Error(`Row ${index + 1}: Lot must contain a valid Indian Cotton BARGAINNO.`);
      }
      if (isBlankIndianCottonValue(row.trash)) {
        throw new Error(`Row ${index + 1}: Trash % is required.`);
      }
      const trash = typeof row.trash === "number" ? row.trash : Number(String(row.trash).trim());
      if (!Number.isFinite(trash)) {
        throw new Error(`Row ${index + 1}: Trash % must be a valid number.`);
      }
      return { bargainNo: bargainNo.toUpperCase(), trash };
    });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }

  const updatedBargains = [];
  const concurrentChanges = [];
  try {
    const resultRows = [];
    const resultNumberVariants = [...new Set(normalizedRows.flatMap((row) =>
      indianCottonHviBargainNoVariants(row.bargainNo)
    ))];
    const batchSize = 200;
    for (let offset = 0; offset < resultNumberVariants.length; offset += batchSize) {
      const batch = resultNumberVariants.slice(offset, offset + batchSize);
      const { data, error } = await supabase
        .from("indian_cotton_results")
        .select('"BARGAINNO", "TRASH%"')
        .in("BARGAINNO", batch);
      if (error) throw error;
      resultRows.push(...data);
    }

    const plan = buildIndianCottonTrashImportPlan(normalizedRows, resultRows);
    for (const update of plan.updates) {
      let updateQuery = supabase
        .from("indian_cotton_results")
        .update({ "TRASH%": update.trash })
        .eq("BARGAINNO", update.bargainNo);
      updateQuery = update.expectedTrash === null || update.expectedTrash === undefined
        ? updateQuery.is('"TRASH%"', null)
        : updateQuery.eq('"TRASH%"', update.expectedTrash);
      const { data, error } = await updateQuery.select('"BARGAINNO"');
      if (error) throw error;
      if (data.length > 1) {
        throw new Error(`BARGAINNO "${update.bargainNo}" matched multiple rows while updating Trash %.`);
      }
      if (data.length === 1) {
        updatedBargains.push(update.bargainNo);
        continue;
      }

      const { data: currentRows, error: currentRowsError } = await supabase
        .from("indian_cotton_results")
        .select('"BARGAINNO", "TRASH%"')
        .eq("BARGAINNO", update.bargainNo);
      if (currentRowsError) throw currentRowsError;
      if (currentRows.length === 1 && !isBlankIndianCottonValue(currentRows[0]["TRASH%"])) {
        plan.existingEntries.push({
          bargainNo: update.bargainNo,
          trash: currentRows[0]["TRASH%"],
        });
      } else if (currentRows.length === 0) {
        plan.notFound.push(update.bargainNo);
      } else {
        concurrentChanges.push(update.bargainNo);
      }
    }

    res.json({
      success: true,
      updatedBargains,
      existingEntries: plan.existingEntries,
      notFound: plan.notFound,
      ambiguousBargains: plan.ambiguousBargains,
      duplicateUploadBargains: plan.duplicateUploadBargains,
      concurrentChanges,
    });
  } catch (error) {
    console.error("Indian cotton Trash report import failed:", error);
    res.status(500).json({
      success: false,
      error: updatedBargains.length > 0
        ? `Trash import stopped after updating ${updatedBargains.length} bargain(s): ${error.message}`
        : error.message,
      updatedBargains,
    });
  }
});

router.post("/indian-cotton-results/bulk", async (req, res) => {
  const { rows } = req.body;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ success: false, error: "No Indian cotton rows provided." });
  }

  let normalizedRows;
  try {
    const seenBargainNos = new Set();
    normalizedRows = rows.map((row, rowIndex) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Row ${rowIndex + 1} must be an object.`);
      }

      const unknownColumn = Object.keys(row).find((column) => !indianCottonColumns.includes(column));
      if (unknownColumn) {
        throw new Error(`Row ${rowIndex + 1} contains an unsupported column: "${unknownColumn}".`);
      }

      const normalizedRow = {};
      for (const column of indianCottonColumns) {
        const value = row[column];
        if (
          value === null ||
          value === undefined ||
          (typeof value === "string" && value.trim() === "")
        ) {
          normalizedRow[column] = null;
        } else if (indianCottonNumericColumns.has(column)) {
          const numericValue = typeof value === "number" ? value : Number(value);
          if (!Number.isFinite(numericValue) || (column === "Sno" && !Number.isInteger(numericValue))) {
            throw new Error(`Row ${rowIndex + 1}: "${column}" must be a valid number.`);
          }
          normalizedRow[column] = numericValue;
        } else if (indianCottonDateColumns.has(column)) {
          const parsedDate = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
            ? new Date(`${value}T00:00:00.000Z`)
            : null;
          if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== value) {
            throw new Error(`Row ${rowIndex + 1}: "${column}" must be a valid YYYY-MM-DD date.`);
          }
          normalizedRow[column] = value;
        } else {
          normalizedRow[column] = String(value);
        }
      }
      const bargainNo = String(normalizedRow.BARGAINNO ?? "").trim();
      if (!bargainNo) throw new Error(`Row ${rowIndex + 1}: BARGAINNO is required.`);
      if (seenBargainNos.has(bargainNo)) {
        throw new Error(`BARGAINNO "${bargainNo}" appears more than once in the uploaded file.`);
      }
      seenBargainNos.add(bargainNo);
      normalizedRow.BARGAINNO = bargainNo;
      return normalizedRow;
    });

  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }

  let inserted = 0;
  try {
    const batchSize = 500;
    const existingRows = new Map();
    for (let offset = 0; offset < normalizedRows.length; offset += batchSize) {
      const batch = normalizedRows.slice(offset, offset + batchSize);
      const { data, error } = await supabase
        .from("indian_cotton_results")
        .select("*")
        .in("BARGAINNO", batch.map((row) => row.BARGAINNO));
      if (error) throw error;
      for (const row of data) {
        existingRows.set(String(row.BARGAINNO).trim(), row);
      }
    }

    const missingRows = normalizedRows.filter((row) => !existingRows.has(row.BARGAINNO));
    for (let offset = 0; offset < missingRows.length; offset += batchSize) {
      const batch = missingRows.slice(offset, offset + batchSize);
      const { error } = await supabase
        .from("indian_cotton_results")
        .insert(batch);
      if (error) throw error;
      inserted += batch.length;
    }

    let updated = 0;
    let unchanged = 0;
    let retested = 0;
    const retestedBargains = [];
    const duplicateBargains = [];
    const ignoredRetestValues = [];
    for (const row of normalizedRows) {
      const existing = existingRows.get(row.BARGAINNO);
      if (!existing) continue;
      if (isIndianCottonRetest(existing["Testing Date"], row["Testing Date"])) {
        await saveLotRetestResult(existing.BARGAINNO, row);
        retested += 1;
        retestedBargains.push(row.BARGAINNO);
        const ignoredColumns = getUnsupportedLotRetestColumns(row);
        if (ignoredColumns.length > 0) {
          ignoredRetestValues.push({ bargainNo: row.BARGAINNO, columns: ignoredColumns });
        }
        continue;
      }
      if (hasIndianCottonResults(existing) && hasIndianCottonResults(row)) {
        duplicateBargains.push(row.BARGAINNO);
        continue;
      }

      const updateValues = {};
      for (const column of indianCottonUpdatableColumns) {
        if (
          !isBlankIndianCottonValue(row[column]) &&
          isBlankIndianCottonValue(existing[column])
        ) {
          updateValues[column] = row[column];
        }
      }
      if (Object.keys(updateValues).length === 0) {
        unchanged += 1;
        continue;
      }

      const { data, error } = await supabase
        .from("indian_cotton_results")
        .update(updateValues)
        .eq("BARGAINNO", row.BARGAINNO)
        .select('"BARGAINNO"')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error(`BARGAINNO "${row.BARGAINNO}" could not be updated.`);
      updated += 1;
    }

    res.json({
      success: true,
      inserted,
      updated,
      unchanged,
      retested,
      retestedBargains,
      duplicateBargains,
      ignoredRetestValues
    });
  } catch (err) {
    console.error("Indian cotton upload failed:", err);
    res.status(500).json({
      success: false,
      error: inserted > 0
        ? `Upload stopped after inserting ${inserted} rows: ${err.message}`
        : err.message
    });
  }
});

const cottonQualityLimitOperators = new Set(["<", "<=", ">", ">="]);
const cottonQualityLimitColumns = "id, parameter_name, condition_operator, threshold, min_limit, max_limit, is_active, created_at, category";

function normalizeCottonQualityLimit(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "A quality parameter limit is required." };
  }

  const parameterName = typeof input.parameter_name === "string" ? input.parameter_name.trim() : "";
  const conditionOperator = input.condition_operator;
  const thresholdValue = input.threshold;
  const threshold = typeof thresholdValue === "number" || (
    typeof thresholdValue === "string" && thresholdValue.trim() !== ""
  )
    ? Number(thresholdValue)
    : Number.NaN;
  const normalizeBound = (value) => {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value !== "number" && typeof value !== "string") return Number.NaN;
    return typeof value === "string" && value.trim() === "" ? null : Number(value);
  };
  const minLimit = normalizeBound(input.min_limit);
  const maxLimit = normalizeBound(input.max_limit);
  const category = input.category === null || input.category === undefined
    ? null
    : typeof input.category === "string"
      ? input.category.trim() || null
      : undefined;

  if (!parameterName) return { error: "Parameter name is required." };
  if (!cottonQualityLimitOperators.has(conditionOperator)) {
    return { error: "Condition operator must be <, <=, >, or >=." };
  }
  if (!Number.isFinite(threshold)) return { error: "Threshold must be a valid number." };
  if (minLimit !== null && !Number.isFinite(minLimit)) return { error: "Minimum limit must be a valid number." };
  if (maxLimit !== null && !Number.isFinite(maxLimit)) return { error: "Maximum limit must be a valid number." };
  if (minLimit !== null && maxLimit !== null && minLimit > maxLimit) {
    return { error: "Minimum limit cannot be greater than maximum limit." };
  }
  if (category === undefined) return { error: "Category must be text." };
  if (input.is_active !== undefined && input.is_active !== null && typeof input.is_active !== "boolean") {
    return { error: "Active status must be true or false." };
  }

  return {
    data: {
      parameter_name: parameterName,
      condition_operator: conditionOperator,
      threshold,
      min_limit: minLimit,
      max_limit: maxLimit,
      is_active: input.is_active !== false,
      category
    }
  };
}

router.get("/cotton/quality-parameter-limits", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("cotton_quality_parameter_limits")
      .select(cottonQualityLimitColumns)
      .order("parameter_name", { ascending: true })
      .order("category", { ascending: true })
      .order("threshold", { ascending: true });

    if (error) throw error;
    res.json({ success: true, data });
  } catch (error) {
    console.error("Cotton quality parameter limits fetch failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/cotton/grades", async (_req, res) => {
  try {
    const { data, error } = await supabase
      .from("grade")
      .select("*")
      .order("parameter", { ascending: true })
      .order("grade", { ascending: true });
    if (error) throw error;
    res.json({
      success: true,
      data: data.map((grade) => ({
        ...grade,
        parameter: normalizeCottonGradeParameter(grade.parameter),
      })),
    });
  } catch (error) {
    console.error("Cotton grades fetch failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post("/cotton/grades", async (req, res) => {
  const normalized = normalizeCottonGrade(req.body);
  if (normalized.error) {
    return res.status(400).json({ success: false, error: normalized.error });
  }

  try {
    const { data, error } = await supabase
      .from("grade")
      .insert(normalized.data)
      .select("*")
      .single();
    if (error) throw error;
    res.status(201).json({ success: true, data });
  } catch (error) {
    console.error("Cotton grade creation failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put("/cotton/grades/:id", async (req, res) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
    return res.status(400).json({ success: false, error: "Grade ID must be a valid UUID." });
  }

  const normalized = normalizeCottonGrade(req.body);
  if (normalized.error) {
    return res.status(400).json({ success: false, error: normalized.error });
  }

  try {
    const { data, error } = await supabase
      .from("grade")
      .update(normalized.data)
      .eq("id", req.params.id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, error: "Cotton grade not found." });
    }
    res.json({ success: true, data });
  } catch (error) {
    console.error("Cotton grade update failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete("/cotton/grades/:id", async (req, res) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
    return res.status(400).json({ success: false, error: "Grade ID must be a valid UUID." });
  }

  try {
    const { data, error } = await supabase
      .from("grade")
      .delete()
      .eq("id", req.params.id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, error: "Cotton grade not found." });
    }
    res.json({ success: true });
  } catch (error) {
    console.error("Cotton grade deletion failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/cotton/hvi-grade-distribution", async (req, res) => {
  const invoiceNo = typeof req.query.invoice_no === "string" ? req.query.invoice_no.trim() : "";
  if (!invoiceNo) {
    return res.status(400).json({ success: false, error: "Invoice number is required." });
  }

  try {
    const { data, error } = await supabase
      .from("hvi_grade_distribution")
      .select("*")
      .eq("invoice_no", invoiceNo)
      .order("mic_grade", { ascending: true })
      .order("plus_b_grade", { ascending: true });
    if (error) throw error;
    res.json({ success: true, data });
  } catch (error) {
    console.error("HVI grade distribution fetch failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post("/cotton/hvi-grade-distribution/replace", async (req, res) => {
  const normalized = normalizeHviGradeDistributionRows(req.body?.rows);
  if (normalized.error) {
    return res.status(400).json({ success: false, error: normalized.error });
  }

  try {
    const { data, error } = await supabase.rpc("replace_hvi_grade_distribution", {
      p_rows: normalized.data,
    });
    if (error) throw error;
    res.json({ success: true, updated: data });
  } catch (error) {
    console.error("HVI grade distribution replacement failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post("/cotton/quality-parameter-limits", async (req, res) => {
  const normalized = normalizeCottonQualityLimit(req.body);
  if (normalized.error) {
    return res.status(400).json({ success: false, error: normalized.error });
  }

  try {
    const { data, error } = await supabase
      .from("cotton_quality_parameter_limits")
      .insert(normalized.data)
      .select(cottonQualityLimitColumns)
      .single();

    if (error) throw error;
    res.status(201).json({ success: true, data });
  } catch (error) {
    console.error("Cotton quality parameter limit creation failed:", error);
    const status = error.code === "23505" ? 409 : 500;
    const message = status === 409
      ? "A limit with this parameter, operator, and threshold already exists."
      : error.message;
    res.status(status).json({ success: false, error: message });
  }
});

router.put("/cotton/quality-parameter-limits/:id", async (req, res) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
    return res.status(400).json({ success: false, error: "Limit ID must be a valid UUID." });
  }

  const normalized = normalizeCottonQualityLimit(req.body);
  if (normalized.error) {
    return res.status(400).json({ success: false, error: normalized.error });
  }

  try {
    const { data, error } = await supabase
      .from("cotton_quality_parameter_limits")
      .update(normalized.data)
      .eq("id", req.params.id)
      .select(cottonQualityLimitColumns)
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Quality parameter limit was not found." });
    res.json({ success: true, data });
  } catch (error) {
    console.error("Cotton quality parameter limit update failed:", error);
    const status = error.code === "23505" ? 409 : 500;
    const message = status === 409
      ? "A limit with this parameter, operator, and threshold already exists."
      : error.message;
    res.status(status).json({ success: false, error: message });
  }
});

// Get cotton distribution criteria
router.get("/cotton/criteria", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("criteria")
      .select("id, parameter, operator, criteria_value, percent_value")
      .order("id", { ascending: true });

    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Update cotton distribution criteria
router.put("/cotton/criteria", async (req, res) => {
  const { criteria } = req.body;
  const allowedOperators = new Set(["<", "<=", ">", ">=", "="]);

  if (!Array.isArray(criteria) || criteria.length === 0) {
    return res.status(400).json({ success: false, error: "Criteria must be a non-empty array" });
  }

  const invalidCriterion = criteria.find((criterion) =>
    !Number.isInteger(Number(criterion.id)) ||
    Number(criterion.id) <= 0 ||
    !allowedOperators.has(criterion.operator) ||
    !Number.isFinite(Number(criterion.criteria_value))
  );
  if (invalidCriterion) {
    return res.status(400).json({ success: false, error: "Each criterion must have a valid id, operator, and numeric value" });
  }

  const ids = criteria.map((criterion) => Number(criterion.id));
  if (new Set(ids).size !== ids.length) {
    return res.status(400).json({ success: false, error: "Criteria IDs must be unique" });
  }

  try {
    const updates = await Promise.all(criteria.map(({ id, operator, criteria_value }) =>
      supabase
        .from("criteria")
        .update({ operator, criteria_value: Number(criteria_value) })
        .eq("id", Number(id))
        .select("id, parameter, operator, criteria_value, percent_value")
        .single()
    ));

    const failedUpdate = updates.find(({ error }) => error);
    if (failedUpdate) throw failedUpdate.error;

    const data = updates.map(({ data: updatedCriterion }) => updatedCriterion)
      .sort((left, right) => Number(left.id) - Number(right.id));
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get all cotton groups/varieties
router.get("/cotton/groups", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("cotton_groups")
      .select("*")
      .order("cotton_group", { ascending: true });

    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get planning history
router.get("/cotton/planning", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("cotton_planning")
      .select(`
        *,
        cotton_planning_blend (*)
      `)
      .order("unit", { ascending: true });

    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Save a new planning
router.post("/cotton/planning", async (req, res) => {
  const { unit, laydown_consumption, no_of_bales_per_laydown, blend } = req.body;
  
  if (!unit || laydown_consumption === undefined || no_of_bales_per_laydown === undefined) {
    return res.status(400).json({ success: false, error: "Missing required fields" });
  }

  try {
    // 1. Insert into cotton_planning
    const { data: planningData, error: planningError } = await supabase
      .from("cotton_planning")
      .insert([{ unit, laydown_consumption, no_of_bales_per_laydown }])
      .select()
      .single();

    if (planningError) throw planningError;

    // 2. Insert into cotton_planning_blend if provided
    if (blend && Array.isArray(blend) && blend.length > 0) {
      const blendData = blend.map(item => ({
        planning_id: planningData.id,
        unit: planningData.unit,
        cotton_variety: item.cotton_variety,
        percentage: item.percentage,
        calculated_bales: item.calculated_bales
      }));

      const { error: blendError } = await supabase
        .from("cotton_planning_blend")
        .insert(blendData);

      if (blendError) throw blendError;
    }

    res.json({ success: true, data: planningData });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Delete a planning
router.delete("/cotton/planning/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { deleted_by } = req.query;
    
    // First delete blends due to foreign key
    const { error: blendError } = await supabase
      .from("cotton_planning_blend")
      .delete()
      .eq("planning_id", id);

    if (blendError) throw blendError;

    const { error: planningError } = await supabase
      .from("cotton_planning")
      .delete()
      .eq("id", id);

    if (planningError) throw planningError;

    if (deleted_by) {
      const { data: userData } = await supabase
        .from("login_details")
        .select("work_details")
        .eq("full_name", deleted_by)
        .single();
      
      const newWorkDetails = (userData?.work_details ? userData.work_details + "\n" : "") + 
        `Deleted cotton planning ID ${id} at ${new Date().toLocaleString()}`;
      
      await supabase
        .from("login_details")
        .update({ work_details: newWorkDetails })
        .eq("full_name", deleted_by);
    }

    res.json({ success: true, message: "Planning deleted" });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Update a planning
router.put("/cotton/planning/:id", async (req, res) => {
  const { id } = req.params;
  const { unit, laydown_consumption, no_of_bales_per_laydown, blend } = req.body;
  
  if (!unit || laydown_consumption === undefined || no_of_bales_per_laydown === undefined) {
    return res.status(400).json({ success: false, error: "Missing required fields" });
  }

  try {
    // 1. Update main table
    const { error: planningError } = await supabase
      .from("cotton_planning")
      .update({ unit, laydown_consumption, no_of_bales_per_laydown })
      .eq("id", id);

    if (planningError) throw planningError;

    // 1.5. Always update unit name in blend table to keep in sync
    const { error: syncError } = await supabase
      .from("cotton_planning_blend")
      .update({ unit: unit })
      .eq("planning_id", id);

    if (syncError) throw syncError;

    // 2. Only update blends if provided
    if (blend && Array.isArray(blend)) {
      // Delete old blends
      const { error: deleteError } = await supabase
        .from("cotton_planning_blend")
        .delete()
        .eq("planning_id", id);

      if (deleteError) throw deleteError;

      // Insert new blends
      if (blend.length > 0) {
        const blendData = blend.map(item => ({
          planning_id: id,
          unit: unit,
          cotton_variety: item.cotton_variety,
          percentage: item.percentage,
          calculated_bales: item.calculated_bales
        }));

        const { error: blendError } = await supabase
          .from("cotton_planning_blend")
          .insert(blendData);

        if (blendError) throw blendError;
      }
    }

    res.json({ success: true, message: "Planning updated" });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Add a new cotton group/variety
router.post("/cotton/groups", async (req, res) => {
  const { cotton_group, cotton_variety, avg_bale_weight } = req.body;
  
  if (!cotton_group || !cotton_variety || avg_bale_weight === undefined) {
    return res.status(400).json({ success: false, error: "Missing required fields" });
  }

  try {
    const { data, error } = await supabase
      .from("cotton_groups")
      .insert([{ cotton_group, cotton_variety, avg_bale_weight }])
      .select()
      .single();
    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Update a cotton group/variety
router.put("/cotton/groups/:id", async (req, res) => {
  const { id } = req.params;
  const { cotton_group, cotton_variety, avg_bale_weight } = req.body;

  if (!cotton_group || !cotton_variety || avg_bale_weight === undefined) {
    return res.status(400).json({ success: false, error: "Missing required fields" });
  }

  try {
    const { data, error } = await supabase
      .from("cotton_groups")
      .update({ cotton_group, cotton_variety, avg_bale_weight })
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Delete a cotton group/variety
router.delete("/cotton/groups/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { deleted_by } = req.query;
    const { error } = await supabase
      .from("cotton_groups")
      .delete()
      .eq("id", id);
    if (error) throw error;

    if (deleted_by) {
      const { data: userData } = await supabase
        .from("login_details")
        .select("work_details")
        .eq("full_name", deleted_by)
        .single();
      
      const newWorkDetails = (userData?.work_details ? userData.work_details + "\n" : "") + 
        `Deleted cotton variety ID ${id} at ${new Date().toLocaleString()}`;
      
      await supabase
        .from("login_details")
        .update({ work_details: newWorkDetails })
        .eq("full_name", deleted_by);
    }

    res.json({ success: true, message: "Variety deleted" });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/cotton/supplier-hvi-results", async (req, res) => {
  const invoiceNo = typeof req.query.invoice_no === "string" ? req.query.invoice_no.trim() : "";
  if (!invoiceNo) {
    return res.status(400).json({ success: false, error: "Invoice number is required." });
  }

  try {
    const matchingResults = [];
    for await (const page of paginateSupabasePages((from, to) => supabase
      .from("supplier_hvi_results")
      .select("*")
      .order("lot_no", { ascending: true })
      .range(from, to))) {
      matchingResults.push(...page.filter((row) =>
        String(row["invoice no"] ?? "")
          .split(",")
          .some((value) => value.trim() === invoiceNo)
      ));
    }
    res.json({ success: true, data: matchingResults });
  } catch (error) {
    console.error("Supplier HVI results fetch failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post("/cotton/supplier-hvi-results", async (req, res) => {
  const normalized = normalizeSupplierHviResults(req.body?.results);
  if (normalized.error) {
    return res.status(400).json({ success: false, error: normalized.error });
  }

  try {
    const { data, error } = await supabase.rpc(
      "upsert_supplier_hvi_results_and_sync_imported_cotton",
      { p_rows: normalized.data }
    );
    if (error) throw error;
    if (
      !data ||
      typeof data.supplier_rows_updated !== "number" ||
      typeof data.imported_cotton_rows_updated !== "number"
    ) {
      throw new Error("Supplier HVI synchronization returned invalid update counts.");
    }

    res.json({
      success: true,
      updated: data.supplier_rows_updated,
      importedCottonUpdated: data.imported_cotton_rows_updated,
    });
  } catch (error) {
    console.error("Supplier HVI results update failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put("/cotton/supplier-hvi-lot-planning/bulk", async (req, res) => {
  const normalized = normalizeSupplierHviBulkLotPlanningUpdate(req.body);
  if (normalized.error) {
    return res.status(400).json({ success: false, error: normalized.error });
  }

  try {
    const { data, error } = await supabase.rpc("update_supplier_hvi_lot_planning_bulk", {
      p_invoice_no: normalized.data.invoice_no,
      p_rows: normalized.data.rows,
    });
    if (error) throw error;
    if (
      !data ||
      typeof data.lots_updated !== "number" ||
      typeof data.supplier_rows_updated !== "number" ||
      typeof data.imported_cotton_rows_updated !== "number"
    ) {
      throw new Error("Bulk lot planning synchronization returned invalid update counts.");
    }

    res.json({
      success: true,
      data: {
        lotsUpdated: data.lots_updated,
        supplierRowsUpdated: data.supplier_rows_updated,
        importedCottonUpdated: data.imported_cotton_rows_updated,
      },
    });
  } catch (error) {
    console.error("Bulk supplier HVI lot planning update failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post("/cotton/supplier-hvi-lot-planning/upload", async (req, res) => {
  const normalized = normalizeSupplierHviLotPlanningUpload(req.body);
  if (normalized.error) {
    return res.status(400).json({ success: false, error: normalized.error });
  }

  try {
    const { data, error } = await supabase.rpc("import_supplier_hvi_lot_planning", {
      p_rows: normalized.data.rows,
    });
    if (error) throw error;
    if (
      !data ||
      typeof data.rows_updated !== "number" ||
      typeof data.supplier_rows_updated !== "number" ||
      typeof data.imported_cotton_rows_updated !== "number"
    ) {
      throw new Error("Lot planning upload returned invalid update counts.");
    }

    res.json({
      success: true,
      data: {
        rowsUpdated: data.rows_updated,
        supplierRowsUpdated: data.supplier_rows_updated,
        importedCottonUpdated: data.imported_cotton_rows_updated,
      },
    });
  } catch (error) {
    console.error("Supplier HVI lot planning upload failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put("/cotton/supplier-hvi-lot-planning", async (req, res) => {
  const normalized = normalizeSupplierHviLotPlanningUpdate(req.body);
  if (normalized.error) {
    return res.status(400).json({ success: false, error: normalized.error });
  }

  try {
    const { data, error } = await supabase.rpc("update_supplier_hvi_lot_planning", {
      p_invoice_no: normalized.data.invoice_no,
      p_lot_no: normalized.data.lot_no,
      p_planned_stock: normalized.data.planned_stock,
      p_issue_to_unit: normalized.data.issue_to_unit,
      p_product: normalized.data.product,
    });
    if (error) throw error;
    if (
      !data ||
      typeof data.supplier_rows_updated !== "number" ||
      typeof data.imported_cotton_rows_updated !== "number"
    ) {
      throw new Error("Lot planning synchronization returned invalid update counts.");
    }

    res.json({
      success: true,
      data: {
        supplierRowsUpdated: data.supplier_rows_updated,
        importedCottonUpdated: data.imported_cotton_rows_updated,
      },
    });
  } catch (error) {
    console.error("Supplier HVI lot planning update failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
