import express from "express";
import { supabase } from "../supabase/client.js";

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
  "Testing Date",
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
  "CG",
  "Testing Date"
];

function isBlankIndianCottonValue(value) {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

router.get("/indian-cotton-results/parameters", async (req, res) => {
  const columns = ["BARGAINNO", "Category", "Category Type", ...indianCottonParameterColumns];
  const bargains = [];
  const pageSize = 1000;

  try {
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("indian_cotton_results")
        .select(columns.map((column) => `"${column}"`).join(","))
        .range(offset, offset + pageSize - 1);
      if (error) throw error;

      for (const row of data) {
        if (isBlankIndianCottonValue(row.BARGAINNO)) continue;
        if (!indianCottonParameterColumns.some((column) => isBlankIndianCottonValue(row[column]))) continue;

        bargains.push({
          bargainNo: String(row.BARGAINNO).trim(),
          category: isBlankIndianCottonValue(row.Category) ? "Uncategorized" : String(row.Category).trim(),
          categoryType: isBlankIndianCottonValue(row["Category Type"])
            ? "Unspecified"
            : String(row["Category Type"]).trim(),
          values: Object.fromEntries(indianCottonParameterColumns.map((column) => [column, row[column]]))
        });
      }

      if (data.length < pageSize) break;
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

  const bargains = new Map();
  const pageSize = 1000;

  try {
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("indian_cotton_results")
        .select(["BARGAINNO", "Category", "Category Type", ...fields].map((column) => `"${column}"`).join(","))
        .range(offset, offset + pageSize - 1);
      if (error) throw error;

      for (const row of data) {
        if (isBlankIndianCottonValue(row.BARGAINNO)) continue;
        const missingFields = fields.filter((field) => isBlankIndianCottonValue(row[field]));
        if (missingFields.length > 0) {
          bargains.set(String(row.BARGAINNO).trim(), {
            bargainNo: String(row.BARGAINNO).trim(),
            category: isBlankIndianCottonValue(row.Category) ? "Uncategorized" : String(row.Category).trim(),
            categoryType: isBlankIndianCottonValue(row["Category Type"])
              ? "Unspecified"
              : String(row["Category Type"]).trim(),
            missingFields
          });
        }
      }

      if (data.length < pageSize) break;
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

router.get("/indian-cotton-results/summary", async (req, res) => {
  const arrivalColumns = ["Category", "Category Type", "Original Stock"];
  const resultColumns = [
    "Category",
    "Category Type",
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
  const pageSize = 1000;

  try {
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("cotton_arrival")
        .select(arrivalColumns.map((column) => `"${column}"`).join(","))
        .range(offset, offset + pageSize - 1);
      if (error) throw error;

      for (const row of data) {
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

      if (data.length < pageSize) break;
    }

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("indian_cotton_results")
        .select(resultColumns.map((column) => `"${column}"`).join(","))
        .range(offset, offset + pageSize - 1);
      if (error) throw error;

      for (const row of data) {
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

      if (data.length < pageSize) break;
    }

    const categories = [...categoryCounts.values()].sort((left, right) =>
      left.category.localeCompare(right.category) || left.categoryType.localeCompare(right.categoryType)
    );
    res.json({ success: true, data: { ...summary, categories } });
  } catch (err) {
    console.error("Indian cotton summary fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

async function getPendingCottonSamplingBargains() {
  const sampledBargains = new Set();
  const hviCompletedBargains = new Set();
  const pendingBargains = [];
  const pageSize = 1000;

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("cotton_lot_sampling")
      .select("bargain_no")
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;

    for (const row of data) {
      if (!isBlankIndianCottonValue(row.bargain_no)) {
        sampledBargains.add(String(row.bargain_no).trim());
      }
    }

    if (data.length < pageSize) break;
  }

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("indian_cotton_results")
      .select(["BARGAINNO", ...cottonSamplingHviColumns].map((column) => `"${column}"`).join(","))
      .order("BARGAINNO", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;

    for (const row of data) {
      if (
        !isBlankIndianCottonValue(row.BARGAINNO) &&
        cottonSamplingHviColumns.some((column) => !isBlankIndianCottonValue(row[column]))
      ) {
        hviCompletedBargains.add(String(row.BARGAINNO).trim());
      }
    }

    if (data.length < pageSize) break;
  }

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("cotton_arrival")
      .select('"BARGAINNO", "Category", "Category Type"')
      .order("BARGAINNO", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;

    for (const row of data) {
      const bargainNo = String(row.BARGAINNO ?? "").trim();
      if (!bargainNo || sampledBargains.has(bargainNo) || hviCompletedBargains.has(bargainNo)) continue;

      pendingBargains.push({
        bargainNo,
        category: isBlankIndianCottonValue(row.Category) ? "Uncategorized" : String(row.Category).trim(),
        categoryType: isBlankIndianCottonValue(row["Category Type"])
          ? "Unspecified"
          : String(row["Category Type"]).trim()
      });
    }

    if (data.length < pageSize) break;
  }

  return pendingBargains;
}

router.get("/cotton/lot-sampling/pending", async (req, res) => {
  try {
    const bargains = await getPendingCottonSamplingBargains();
    res.json({ success: true, data: bargains });
  } catch (err) {
    console.error("Cotton pending sampling list fetch failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/cotton/lot-sampling/pending-summary", async (req, res) => {
  try {
    const bargains = await getPendingCottonSamplingBargains();
    const categoryCounts = new Map();

    for (const bargain of bargains) {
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
    res.json({ success: true, data: { totalPending: bargains.length, categories } });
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

      const bargainNo = String(row.BARGAINNO ?? "").trim();
      if (!bargainNo) throw new Error(`Row ${rowIndex + 1}: BARGAINNO is required.`);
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
        } else {
          normalizedRow[column] = String(value).trim();
        }
      }
      return normalizedRow;
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }

  try {
    const { error } = await supabase
      .from("cotton_arrival")
      .insert(normalizedRows);
    if (error) {
      if (error.code === "23505") {
        return res.status(409).json({ success: false, error: "A BARGAINNO in this upload already exists in cotton_arrival." });
      }
      throw error;
    }

    res.json({ success: true, inserted: normalizedRows.length });
  } catch (err) {
    console.error("Cotton arrival upload failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/indian-cotton-results/sync-arrivals", async (req, res) => {
  const pageSize = 1000;
  const batchSize = 500;
  const existingBargainNumbers = new Set();
  const seenArrivalBargainNumbers = new Set();
  let inserted = 0;
  let duplicates = 0;

  try {
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("indian_cotton_results")
        .select('"BARGAINNO"')
        .range(offset, offset + pageSize - 1);
      if (error) throw error;

      for (const row of data) {
        if (!isBlankIndianCottonValue(row.BARGAINNO)) {
          existingBargainNumbers.add(String(row.BARGAINNO).trim());
        }
      }

      if (data.length < pageSize) break;
    }

    let rowsToInsert = [];
    const insertBatch = async () => {
      if (rowsToInsert.length === 0) return;
      const { error } = await supabase
        .from("indian_cotton_results")
        .insert(rowsToInsert);
      if (error) throw error;
      inserted += rowsToInsert.length;
      rowsToInsert = [];
    };

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("cotton_arrival")
        .select(cottonArrivalColumns.map((column) => `"${column}"`).join(","))
        .range(offset, offset + pageSize - 1);
      if (error) throw error;

      for (const row of data) {
        const bargainNo = String(row.BARGAINNO ?? "").trim();
        if (!bargainNo) continue;
        if (existingBargainNumbers.has(bargainNo) || seenArrivalBargainNumbers.has(bargainNo)) {
          duplicates += 1;
          continue;
        }

        seenArrivalBargainNumbers.add(bargainNo);
        rowsToInsert.push({
          ...row,
          BARGAINNO: bargainNo
        });
        if (rowsToInsert.length >= batchSize) await insertBatch();
      }

      if (data.length < pageSize) break;
    }

    await insertBatch();
    res.json({
      success: true,
      inserted,
      duplicates,
      arrivalCount: inserted + duplicates
    });
  } catch (err) {
    console.error("Indian cotton arrival sync failed:", err);
    res.status(500).json({
      success: false,
      error: inserted > 0
        ? `Sync stopped after inserting ${inserted} bargains: ${err.message}`
        : err.message
    });
  }
});

router.post("/indian-cotton-results/update-bulk", async (req, res) => {
  const { rows } = req.body;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ success: false, error: "No Indian cotton result rows provided." });
  }

  let normalizedRows;
  let parameterColumns;
  try {
    const uploadColumns = Object.keys(rows[0] || {});
    if (!uploadColumns.includes("BARGAINNO")) {
      throw new Error("The upload template must include BARGAINNO.");
    }

    const unknownColumns = uploadColumns.filter((column) =>
      column !== "BARGAINNO" && !indianCottonParameterColumns.includes(column)
    );
    if (unknownColumns.length > 0) {
      throw new Error(`Unsupported result columns: ${unknownColumns.join(", ")}.`);
    }

    parameterColumns = uploadColumns.filter((column) => column !== "BARGAINNO");
    if (parameterColumns.length === 0) {
      throw new Error("The upload template must include at least one result parameter.");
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
      for (const column of parameterColumns) {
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

  try {
    const existingRows = new Map();
    const batchSize = 200;
    for (let offset = 0; offset < normalizedRows.length; offset += batchSize) {
      const batch = normalizedRows.slice(offset, offset + batchSize);
      const { data, error } = await supabase
        .from("indian_cotton_results")
        .select(["BARGAINNO", ...parameterColumns].map((column) => `"${column}"`).join(","))
        .in("BARGAINNO", batch.map((row) => row.bargainNo));
      if (error) throw error;

      for (const row of data) {
        existingRows.set(String(row.BARGAINNO).trim(), row);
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

    let updated = 0;
    let unchanged = 0;
    for (const row of normalizedRows) {
      const existing = existingRows.get(row.bargainNo);
      const updateValues = {};
      for (const column of parameterColumns) {
        if (
          !isBlankIndianCottonValue(row.values[column]) &&
          isBlankIndianCottonValue(existing[column])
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

    res.json({ success: true, updated, unchanged, total: normalizedRows.length });
  } catch (err) {
    console.error("Indian cotton result bulk update failed:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/indian-cotton-results/bulk", async (req, res) => {
  const { rows } = req.body;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ success: false, error: "No Indian cotton rows provided." });
  }

  let normalizedRows;
  try {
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
      return normalizedRow;
    });

  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }

  try {
    const { error } = await supabase
      .from("indian_cotton_results")
      .insert(normalizedRows);

    if (error) throw error;
    res.json({ success: true, inserted: normalizedRows.length });
  } catch (err) {
    console.error("Indian cotton upload failed:", err);
    res.status(500).json({ success: false, error: err.message });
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

export default router;
