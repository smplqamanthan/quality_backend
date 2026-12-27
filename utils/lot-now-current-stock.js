export const lotNowCurrentStockColumns = [
  "warehouse",
  "godown_no",
  "location_no",
  "item_type",
  "article",
  "typr_i",
  "typr_ii",
  "lot_no",
  "gross_wt",
  "net_wt",
  "no_of_elements",
  "rate",
  "value",
  "avg_weight",
  "as_on_date",
];

const lotNowCurrentStockNumericColumns = new Set([
  "gross_wt",
  "net_wt",
  "no_of_elements",
  "rate",
  "value",
  "avg_weight",
]);
const lotNowCurrentStockIntegerColumns = new Set(["no_of_elements"]);
const lotNowCurrentStockDateColumn = "as_on_date";

function isBlank(value) {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

function isValidIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return year > 0
    && date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function normalizeLotNowCurrentStockRow(row, rowNumber) {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw new Error(`Row ${rowNumber} must be an object.`);
  }

  const unknownColumn = Object.keys(row).find((column) => !lotNowCurrentStockColumns.includes(column));
  if (unknownColumn) throw new Error(`Row ${rowNumber} contains unsupported column "${unknownColumn}".`);

  const normalizedRow = {};
  for (const column of lotNowCurrentStockColumns) {
    const value = row[column];
    if (isBlank(value)) {
      normalizedRow[column] = null;
    } else if (column === lotNowCurrentStockDateColumn) {
      const dateText = String(value).trim();
      if (!isValidIsoDate(dateText)) {
        throw new Error(`Row ${rowNumber}: "${column}" must be a valid YYYY-MM-DD date or blank.`);
      }
      normalizedRow[column] = dateText;
    } else if (lotNowCurrentStockNumericColumns.has(column)) {
      const numericValue = typeof value === "number" ? value : Number(String(value).trim());
      if (!Number.isFinite(numericValue)) {
        throw new Error(`Row ${rowNumber}: "${column}" must be a valid number.`);
      }
      if (
        lotNowCurrentStockIntegerColumns.has(column)
        && (!Number.isInteger(numericValue) || numericValue < -2147483648 || numericValue > 2147483647)
      ) {
        throw new Error(`Row ${rowNumber}: "${column}" must be a whole number within the supported range.`);
      }
      normalizedRow[column] = numericValue;
    } else if (typeof value === "object") {
      throw new Error(`Row ${rowNumber}: "${column}" must be text.`);
    } else {
      normalizedRow[column] = String(value).trim();
    }
  }

  return normalizedRow;
}

export function normalizeLotNowCurrentStockRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("The upload must contain at least one data row.");
  }
  return rows.map((row, index) => normalizeLotNowCurrentStockRow(row, index + 2));
}
