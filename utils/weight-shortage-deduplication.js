export const weightShortageDuplicateColumns = [
  "PO CODE",
  "INVOICE NO",
];

function normalizeDuplicateValue(column, value) {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    return null;
  }

  return String(value).trim();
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
