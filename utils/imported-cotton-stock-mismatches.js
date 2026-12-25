function normalizeInvoiceNo(value) {
  return value === null || value === undefined ? "" : String(value).trim().toLocaleUpperCase();
}

function getAmount(value, column) {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) return 0;
  const amount = Number(value);
  if (!Number.isFinite(amount)) throw new Error(`"${column}" must contain a valid number.`);
  return amount;
}

export function buildImportedCottonStockMismatches(importedCottonRows, weightShortageRows) {
  const importedByInvoice = new Map();
  for (const row of importedCottonRows) {
    const invoiceNo = row.invoice_no === null || row.invoice_no === undefined
      ? ""
      : String(row.invoice_no).trim();
    const invoiceKey = normalizeInvoiceNo(invoiceNo);
    if (!invoiceKey) continue;

    const imported = importedByInvoice.get(invoiceKey) ?? { invoiceNo, originalStock: 0, recordIds: [] };
    imported.originalStock += getAmount(row.original_stock, "original_stock");
    if (row.id !== null && row.id !== undefined) imported.recordIds.push(String(row.id));
    importedByInvoice.set(invoiceKey, imported);
  }

  const balesByInvoice = new Map();
  for (const row of weightShortageRows) {
    const invoiceKey = normalizeInvoiceNo(row["INVOICE NO"]);
    if (!invoiceKey) continue;
    const noOfBales = balesByInvoice.get(invoiceKey) ?? 0;
    balesByInvoice.set(invoiceKey, noOfBales + getAmount(row["No of bales"], "No of bales"));
  }

  return [...importedByInvoice.entries()]
    .flatMap(([invoiceKey, imported]) => {
      const noOfBales = balesByInvoice.get(invoiceKey) ?? 0;
      return imported.originalStock === noOfBales
        ? []
        : [{
          invoiceNo: imported.invoiceNo,
          originalStock: imported.originalStock,
          noOfBales,
          recordIds: imported.recordIds,
        }];
    })
    .sort((left, right) =>
      left.invoiceNo.localeCompare(right.invoiceNo, undefined, { numeric: true, sensitivity: "base" })
    );
}
