import express from "express";
import { supabase } from "../supabase/client.js";
import { paginateSupabasePages } from "../utils/supabase-pagination.js";
import { getImportedCottonStatus } from "../utils/imported-cotton-status.js";
import { buildImportedCottonStockMismatches } from "../utils/imported-cotton-stock-mismatches.js";

const router = express.Router();

const importedCottonColumns = [
  "variety",
  "status",
  "contract_no",
  "invoice_no",
  "date_of_arrival",
  "supplier",
  "scheme",
  "no_of_container",
  "original_stock",
  "current_stock",
  "planned_stock",
  "balance",
  "crop_year",
  "godown_no",
  "lot_now",
  "grade",
  "staple",
  "contractual_parameter",
  "issue_to_unit",
  "product",
  "mic",
  "max_mic",
  "min_mic",
  "mic_cv",
  "uhml",
  "ui",
  "str",
  "rd",
  "b",
  "max_b",
  "min_b",
  "b_cv_percent",
  "supplier_data_received",
  "usage_type",
  "variety_wt",
  "tc_number"
];

const importedCottonNumericColumns = new Set([
  "no_of_container",
  "original_stock",
  "current_stock",
  "planned_stock",
  "balance",
  "mic",
  "max_mic",
  "min_mic",
  "mic_cv",
  "uhml",
  "ui",
  "str",
  "rd",
  "b",
  "max_b",
  "min_b",
  "b_cv_percent"
]);
const importedCottonTextColumns = new Set(importedCottonColumns.filter((column) =>
  !importedCottonNumericColumns.has(column) &&
  column !== "date_of_arrival" &&
  column !== "supplier_data_received"
));
const importedCottonIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeImportedCottonValues(values) {
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    return { error: "Imported cotton values must be provided as an object." };
  }

  const unknownColumn = Object.keys(values).find((column) => !importedCottonColumns.includes(column));
  if (unknownColumn) {
    return { error: `Unsupported imported cotton field: "${unknownColumn}".` };
  }

  const normalizedValues = {};
  for (const [column, value] of Object.entries(values)) {
    if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
      normalizedValues[column] = null;
    } else if (column === "date_of_arrival") {
      const dateText = String(value).trim();
      const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(dateText)
        ? new Date(`${dateText}T00:00:00.000Z`)
        : null;
      if (!dateValue || Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0, 10) !== dateText) {
        return { error: '"date_of_arrival" must be a valid YYYY-MM-DD date.' };
      }
      normalizedValues[column] = dateText;
    } else if (importedCottonNumericColumns.has(column)) {
      const numericValue = typeof value === "number" ? value : Number(String(value).trim());
      if (!Number.isFinite(numericValue)) {
        return { error: `"${column}" must be a valid number.` };
      }
      if (column === "no_of_container" && !Number.isInteger(numericValue)) {
        return { error: '"no_of_container" must be a whole number.' };
      }
      normalizedValues[column] = numericValue;
    } else if (column === "supplier_data_received") {
      if (value === true || value === "true") normalizedValues[column] = true;
      else if (value === false || value === "false") normalizedValues[column] = false;
      else return { error: '"supplier_data_received" must be true or false.' };
    } else if (importedCottonTextColumns.has(column)) {
      normalizedValues[column] = String(value).trim();
    }
  }

  return { values: normalizedValues };
}

router.get("/imported-cotton/records/stock-matches", async (_req, res) => {
  const importedCottonRows = [];
  const weightShortageRows = [];
  try {
    for await (const page of paginateSupabasePages((from, to) => supabase
      .from("imported_cotton_details")
      .select("id, invoice_no, original_stock")
      .order("id", { ascending: true })
      .range(from, to))) {
      importedCottonRows.push(...page);
    }

    for await (const page of paginateSupabasePages((from, to) => supabase
      .from("weight_shortage_details")
      .select('"INVOICE NO", "No of bales"')
      .order("id", { ascending: true })
      .range(from, to))) {
      weightShortageRows.push(...page);
    }

    res.json({
      success: true,
      data: buildImportedCottonStockMismatches(importedCottonRows, weightShortageRows),
    });
  } catch (error) {
    console.error("Imported cotton stock match failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/imported-cotton/records/variety-wt-suggestions", async (_req, res) => {
  const suggestions = new Set();
  try {
    for await (const page of paginateSupabasePages((from, to) => supabase
      .from("weight_shortage_details")
      .select('"VARIETY"')
      .order("id", { ascending: true })
      .range(from, to))) {
      for (const row of page) {
        const variety = row["VARIETY"];
        if (typeof variety === "string" && variety.trim()) suggestions.add(variety.trim());
      }
    }

    res.json({
      success: true,
      data: [...suggestions].sort((left, right) =>
        left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" })
      ),
    });
  } catch (error) {
    console.error("Imported cotton Variety WT suggestions failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/imported-cotton/records", async (_req, res) => {
  try {
    const data = [];
    for await (const page of paginateSupabasePages((from, to) => supabase
      .from("imported_cotton_details")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to))) {
      data.push(...page);
    }

    res.json({ success: true, data });
  } catch (error) {
    console.error("Imported cotton fetch failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post("/imported-cotton/records", async (req, res) => {
  const result = normalizeImportedCottonValues(req.body?.values);
  if (result.error) return res.status(400).json({ success: false, error: result.error });

  try {
    const { data, error } = await supabase
      .from("imported_cotton_details")
      .insert({
        ...result.values,
        status: getImportedCottonStatus(result.values),
      })
      .select("*")
      .single();

    if (error) throw error;
    res.status(201).json({ success: true, data });
  } catch (error) {
    console.error("Imported cotton create failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put("/imported-cotton/records/:id", async (req, res) => {
  const id = String(req.params.id ?? "").trim();
  if (!importedCottonIdPattern.test(id)) {
    return res.status(400).json({ success: false, error: "A valid imported cotton record ID is required." });
  }

  const result = normalizeImportedCottonValues(req.body?.values);
  if (result.error) return res.status(400).json({ success: false, error: result.error });
  if (Object.keys(result.values).length === 0) {
    return res.status(400).json({ success: false, error: "At least one imported cotton field must be provided." });
  }

  try {
    const { data: existingRecord, error: fetchError } = await supabase
      .from("imported_cotton_details")
      .select("original_stock, current_stock, planned_stock")
      .eq("id", id)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!existingRecord) return res.status(404).json({ success: false, error: "Imported cotton record was not found." });

    const values = {
      ...result.values,
      status: getImportedCottonStatus({ ...existingRecord, ...result.values }),
    };
    const { data, error } = await supabase
      .from("imported_cotton_details")
      .update({ ...values, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Imported cotton record was not found." });
    res.json({ success: true, data });
  } catch (error) {
    console.error("Imported cotton update failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete("/imported-cotton/records/:id", async (req, res) => {
  const id = String(req.params.id ?? "").trim();
  if (!importedCottonIdPattern.test(id)) {
    return res.status(400).json({ success: false, error: "A valid imported cotton record ID is required." });
  }

  try {
    const { data, error } = await supabase
      .from("imported_cotton_details")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Imported cotton record was not found." });
    res.json({ success: true, data });
  } catch (error) {
    console.error("Imported cotton delete failed:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
