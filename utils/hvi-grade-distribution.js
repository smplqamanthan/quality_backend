const allowedColumns = new Set(["invoice_no", "mic_grade", "plus_b_grade", "no_of_bales"]);

export function normalizeHviGradeDistributionRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { error: "No HVI grade distribution rows provided." };
  }

  const seenCombinations = new Set();
  const data = [];
  for (const [index, row] of rows.entries()) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      return { error: `Row ${index + 1} must be a summary object.` };
    }

    const unsupportedColumn = Object.keys(row).find((column) => !allowedColumns.has(column));
    if (unsupportedColumn) {
      return { error: `Row ${index + 1} contains an unsupported column: "${unsupportedColumn}".` };
    }

    const invoiceNo = typeof row.invoice_no === "string" ? row.invoice_no.trim() : "";
    const micGrade = typeof row.mic_grade === "string" ? row.mic_grade.trim() : "";
    const plusBGrade = typeof row.plus_b_grade === "string" ? row.plus_b_grade.trim() : "";
    const baleCount = row.no_of_bales;
    if (!invoiceNo || !micGrade || !plusBGrade) {
      return { error: `Row ${index + 1} requires invoice_no, mic_grade, and plus_b_grade.` };
    }
    if (!Number.isInteger(baleCount) || baleCount <= 0) {
      return { error: `Row ${index + 1}: no_of_bales must be a positive integer.` };
    }

    const combination = JSON.stringify([invoiceNo, micGrade, plusBGrade]);
    if (seenCombinations.has(combination)) {
      return { error: `Row ${index + 1} duplicates an invoice and grade combination.` };
    }
    seenCombinations.add(combination);
    data.push({
      invoice_no: invoiceNo,
      mic_grade: micGrade,
      plus_b_grade: plusBGrade,
      no_of_bales: baleCount,
    });
  }

  return { data };
}
