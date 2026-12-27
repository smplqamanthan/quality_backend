import { extractIndianCottonBargainNoFromPoCode } from "./indian-cotton-bales-matching.js";

export function normalizeLotNowCurrentStockLotNo(value) {
  const lotNo = String(value ?? "").trim().toUpperCase();
  const legacyLotNo = /^6(.+)A$/.exec(lotNo);
  return legacyLotNo ? `26${legacyLotNo[1]}` : lotNo;
}

export function buildLotNowCurrentStockArrivalDateLookup(weightShortageRows) {
  const arrivalDatesByLotNo = new Map();

  for (const row of weightShortageRows) {
    const lotNo = extractIndianCottonBargainNoFromPoCode(row["PO CODE"]);
    const mrnDate = String(row["MRN DATE"] ?? "").trim().slice(0, 10);
    if (!lotNo || !/^\d{4}-\d{2}-\d{2}$/.test(mrnDate)) continue;

    const latestDate = arrivalDatesByLotNo.get(lotNo);
    if (!latestDate || mrnDate > latestDate) arrivalDatesByLotNo.set(lotNo, mrnDate);
  }

  return arrivalDatesByLotNo;
}

export function buildLotNowCurrentStockInvoiceArrivalDateLookup(weightShortageRows) {
  const arrivalDatesByInvoiceNo = new Map();

  for (const row of weightShortageRows) {
    const invoiceNo = String(row["INVOICE NO"] ?? "").trim().toUpperCase();
    const mrnDate = String(row["MRN DATE"] ?? "").trim().slice(0, 10);
    if (!invoiceNo || !/^\d{4}-\d{2}-\d{2}$/.test(mrnDate)) continue;

    const latestDate = arrivalDatesByInvoiceNo.get(invoiceNo);
    if (!latestDate || mrnDate > latestDate) arrivalDatesByInvoiceNo.set(invoiceNo, mrnDate);
  }

  return arrivalDatesByInvoiceNo;
}

export function buildImportedCottonArrivalDateLookup(importedCottonRows) {
  const arrivalDatesByLotNo = new Map();

  for (const row of importedCottonRows) {
    const lotNo = String(row.lot_now ?? "").trim().toUpperCase();
    const arrivalDate = String(row.date_of_arrival ?? "").trim().slice(0, 10);
    if (!lotNo || !/^\d{4}-\d{2}-\d{2}$/.test(arrivalDate)) continue;

    const latestDate = arrivalDatesByLotNo.get(lotNo);
    if (!latestDate || arrivalDate > latestDate) arrivalDatesByLotNo.set(lotNo, arrivalDate);
  }

  return arrivalDatesByLotNo;
}
