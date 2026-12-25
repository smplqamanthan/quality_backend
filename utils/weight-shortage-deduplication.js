export const weightShortageDuplicateColumns = [
  "PO CODE",
  "MRN CODE",
  "INVOICE NO",
  "INVOICE DATE",
  "No of bales",
];

function normalizeDuplicateValue(column, value) {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    return null;
  }

  if (column === "No of bales") {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) ? numericValue : String(value).trim();
  }

  const text = String(value).trim();
  return column === "INVOICE DATE" ? text.slice(0, 10) : text;
}

export function getWeightShortageDuplicateKey(row) {
  return JSON.stringify(
    weightShortageDuplicateColumns.map((column) => normalizeDuplicateValue(column, row[column])),
  );
}

export function filterDuplicateWeightShortageRows(rows, existingRows, seenKeys = new Set()) {
  const knownKeys = new Set(existingRows.map(getWeightShortageDuplicateKey));
  const uniqueRows = [];
  let duplicatesSkipped = 0;

  for (const row of rows) {
    const key = getWeightShortageDuplicateKey(row);
    if (knownKeys.has(key) || seenKeys.has(key)) {
      duplicatesSkipped += 1;
    } else {
      uniqueRows.push(row);
    }
    knownKeys.add(key);
    seenKeys.add(key);
  }

  return { rows: uniqueRows, duplicatesSkipped };
}
