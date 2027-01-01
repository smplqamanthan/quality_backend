const numericColumns = [
  "no of bales",
  "fine_mic_below_3.8",
  "avg_mic",
  "max_mic",
  "min_mic",
  "mic_cv",
  "len",
  "ui",
  "str",
  "rd",
  "avg plus_b",
  "max_b",
  "min_b",
  "plus_b_cv",
  "sfi",
  "elong",
  "trash"
];

const allowedColumns = new Set(["lot_no", "invoice no", ...numericColumns]);
const integerColumns = new Set(["no of bales", "fine_mic_below_3.8"]);
const importedCottonHviFields = [
  { field: "mic", source: "avg_mic", aggregation: "weighted-average" },
  { field: "max_mic", source: "max_mic", aggregation: "maximum" },
  { field: "min_mic", source: "min_mic", aggregation: "minimum" },
  { field: "mic_cv", source: "mic_cv", aggregation: "weighted-average" },
  { field: "uhml", source: "len", aggregation: "weighted-average" },
  { field: "ui", source: "ui", aggregation: "weighted-average" },
  { field: "str", source: "str", aggregation: "weighted-average" },
  { field: "rd", source: "rd", aggregation: "weighted-average" },
  { field: "b", source: "avg plus_b", aggregation: "weighted-average" },
  { field: "max_b", source: "max_b", aggregation: "maximum" },
  { field: "min_b", source: "min_b", aggregation: "minimum" },
  { field: "b_cv_percent", source: "plus_b_cv", aggregation: "weighted-average" },
];

function aggregateSupplierHviValue(rows, source, aggregation) {
  const values = rows
    .map((row) => ({
      value: row[source],
      weight: row["no of bales"],
    }))
    .filter(({ value }) => typeof value === "number" && Number.isFinite(value));
  if (values.length === 0) return null;
  if (aggregation === "maximum") {
    return values.reduce((maximum, { value }) => Math.max(maximum, value), Number.NEGATIVE_INFINITY);
  }
  if (aggregation === "minimum") {
    return values.reduce((minimum, { value }) => Math.min(minimum, value), Number.POSITIVE_INFINITY);
  }

  const weightedValues = values.filter(({ weight }) =>
    typeof weight === "number" && Number.isFinite(weight) && weight > 0
  );
  const averageValues = weightedValues.length > 0 ? weightedValues : values;
  const totalWeight = averageValues.reduce(
    (total, { weight }) => total + (weightedValues.length > 0 ? weight : 1),
    0
  );
  const weightedAverage = averageValues.reduce(
    (total, { value, weight }) => total + value * (weightedValues.length > 0 ? weight : 1),
    0
  ) / totalWeight;
  return Number(weightedAverage.toFixed(2));
}

export function buildSupplierHviInvoiceLookup(rows) {
  const rowsByInvoice = new Map();
  for (const row of rows) {
    const invoiceNumbers = new Set(
      String(row["invoice no"] ?? "")
        .split(",")
        .map((invoiceNo) => invoiceNo.trim())
        .filter(Boolean)
    );
    for (const invoiceNo of invoiceNumbers) {
      const invoiceRows = rowsByInvoice.get(invoiceNo) || [];
      invoiceRows.push(row);
      rowsByInvoice.set(invoiceNo, invoiceRows);
    }
  }

  return new Map([...rowsByInvoice].map(([invoiceNo, invoiceRows]) => [
    invoiceNo,
    {
      ...Object.fromEntries(importedCottonHviFields.map(({ field, source, aggregation }) => [
        field,
        aggregateSupplierHviValue(invoiceRows, source, aggregation),
      ])),
      no_of_container: new Set(
        invoiceRows.map((row) => String(row.lot_no ?? "").trim()).filter(Boolean)
      ).size,
      original_stock: invoiceRows.some((row) => typeof row["no of bales"] === "number")
        ? invoiceRows.reduce(
          (total, row) => total + (typeof row["no of bales"] === "number" ? row["no of bales"] : 0),
          0
        )
        : null,
    },
  ]));
}

export function normalizeSupplierHviResults(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { error: "No supplier HVI results provided." };
  }

  const seenLotNos = new Set();
  const data = [];

  for (const [index, row] of rows.entries()) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      return { error: `Row ${index + 1} must be an object.` };
    }

    const unsupportedColumn = Object.keys(row).find((column) => !allowedColumns.has(column));
    if (unsupportedColumn) {
      return { error: `Row ${index + 1} contains an unsupported column: "${unsupportedColumn}".` };
    }

    const lotNo = typeof row.lot_no === "string" ? row.lot_no.trim() : "";
    if (!lotNo) {
      return { error: `Row ${index + 1}: "lot_no" is required.` };
    }
    if (seenLotNos.has(lotNo)) {
      return { error: `Lot "${lotNo}" appears more than once.` };
    }
    seenLotNos.add(lotNo);

    const invoiceNo = row["invoice no"];
    if (invoiceNo !== null && invoiceNo !== undefined && typeof invoiceNo !== "string") {
      return { error: `Row ${index + 1}: "invoice no" must be text or null.` };
    }

    const normalizedRow = {
      lot_no: lotNo,
      "invoice no": typeof invoiceNo === "string" && invoiceNo.trim() ? invoiceNo.trim() : null
    };
    for (const column of numericColumns) {
      const value = row[column];
      if (value === null || value === undefined) {
        normalizedRow[column] = null;
        continue;
      }
      if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        (integerColumns.has(column) && !Number.isInteger(value))
      ) {
        return { error: `Row ${index + 1}: "${column}" must be a valid ${integerColumns.has(column) ? "integer" : "number"} or null.` };
      }
      normalizedRow[column] = value;
    }
    data.push(normalizedRow);
  }

  return { data };
}

export function normalizeSupplierHviLotPlanningUpdate(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: "Lot planning details must be an object." };
  }

  const invoiceNo = typeof value.invoice_no === "string" ? value.invoice_no.trim() : "";
  const lotNo = typeof value.lot_no === "string" ? value.lot_no.trim() : "";
  if (!invoiceNo) return { error: "Invoice number is required." };
  if (!lotNo) return { error: "Lot number is required." };

  if (typeof value.planned_stock !== "number" || !Number.isFinite(value.planned_stock) || value.planned_stock < 0) {
    return { error: "Planned stock must be a non-negative number." };
  }
  if (typeof value.issue_to_unit !== "string" || typeof value.product !== "string") {
    return { error: "Issue to Unit and Product must be text." };
  }

  return {
    data: {
      invoice_no: invoiceNo,
      lot_no: lotNo,
      planned_stock: value.planned_stock,
      issue_to_unit: value.issue_to_unit.trim() || null,
      product: value.product.trim() || null,
    },
  };
}

export function normalizeSupplierHviBulkLotPlanningUpdate(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: "Lot planning details must be an object." };
  }

  const invoiceNo = typeof value.invoice_no === "string" ? value.invoice_no.trim() : "";
  if (!invoiceNo) return { error: "Invoice number is required." };
  if (!Array.isArray(value.rows) || value.rows.length === 0) {
    return { error: "At least one lot planning row is required." };
  }

  const seenLotNumbers = new Set();
  const rows = [];
  for (const [index, row] of value.rows.entries()) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      return { error: `Row ${index + 1} must be an object.` };
    }

    const lotNo = typeof row.lot_no === "string" ? row.lot_no.trim() : "";
    if (!lotNo) return { error: `Row ${index + 1}: lot number is required.` };
    if (seenLotNumbers.has(lotNo)) {
      return { error: `Lot "${lotNo}" appears more than once.` };
    }
    seenLotNumbers.add(lotNo);

    if (typeof row.planned_stock !== "number" || !Number.isFinite(row.planned_stock) || row.planned_stock < 0) {
      return { error: `Row ${index + 1}: planned stock must be a non-negative number.` };
    }
    if (typeof row.issue_to_unit !== "string" || typeof row.product !== "string") {
      return { error: `Row ${index + 1}: Issue to Unit and Product must be text.` };
    }

    rows.push({
      lot_no: lotNo,
      planned_stock: row.planned_stock,
      issue_to_unit: row.issue_to_unit.trim() || null,
      product: row.product.trim() || null,
    });
  }

  return { data: { invoice_no: invoiceNo, rows } };
}

export function normalizeSupplierHviLotPlanningUpload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: "Lot planning upload must be an object." };
  }
  if (!Array.isArray(value.rows) || value.rows.length === 0) {
    return { error: "At least one lot planning upload row is required." };
  }

  const seenInvoiceLots = new Set();
  const rows = [];
  for (const [index, row] of value.rows.entries()) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      return { error: `Row ${index + 1} must be an object.` };
    }

    const invoiceNo = typeof row.invoice_no === "string" ? row.invoice_no.trim() : "";
    const lotNo = typeof row.lot_no === "string" ? row.lot_no.trim() : "";
    if (!invoiceNo) return { error: `Row ${index + 1}: invoice number is required.` };
    if (!lotNo) return { error: `Row ${index + 1}: lot number is required.` };
    const invoiceLotKey = JSON.stringify([invoiceNo, lotNo]);
    if (seenInvoiceLots.has(invoiceLotKey)) {
      return { error: `Row ${index + 1}: lot "${lotNo}" appears more than once for invoice "${invoiceNo}".` };
    }
    seenInvoiceLots.add(invoiceLotKey);

    if (typeof row.planned_stock !== "number" || !Number.isFinite(row.planned_stock) || row.planned_stock < 0) {
      return { error: `Row ${index + 1}: planned stock must be a non-negative number.` };
    }
    if (typeof row.issue_to_unit !== "string" || typeof row.product !== "string") {
      return { error: `Row ${index + 1}: Issue to Unit and Product must be text.` };
    }

    rows.push({
      invoice_no: invoiceNo,
      lot_no: lotNo,
      planned_stock: row.planned_stock,
      issue_to_unit: row.issue_to_unit.trim() || null,
      product: row.product.trim() || null,
    });
  }

  return { data: { rows } };
}
