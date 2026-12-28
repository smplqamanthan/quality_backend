export const indianCottonResultValueColumns = [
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
];

export const lotRetestResultColumns = [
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
  "Testing Date"
];

const indianCottonHviResultValueColumns = [
  "SCI",
  "MIC",
  "MIC CV%",
  "LEN",
  "UNF"
];

const indianCottonHviUploadColumns = new Set([
  ...indianCottonHviResultValueColumns,
  "SFI",
  "STR",
  "ELG",
  "Rd",
  "B",
  "CG",
  "Testing Date"
]);

export function hasIndianCottonResults(row) {
  return indianCottonResultValueColumns.some((column) => {
    const value = row?.[column];
    return value !== null && value !== undefined && !(typeof value === "string" && value.trim() === "");
  });
}

export function hasIndianCottonHviResults(row) {
  return indianCottonHviResultValueColumns.some((column) => {
    const value = row?.[column];
    return value !== null && value !== undefined && !(typeof value === "string" && value.trim() === "");
  });
}

export function isIndianCottonHviUpload(columns) {
  return Array.isArray(columns) &&
    columns.some((column) => indianCottonHviResultValueColumns.includes(column)) &&
    columns.every((column) => indianCottonHviUploadColumns.has(column));
}

export function isIndianCottonRetest(existingTestingDate, incomingTestingDate, forcedRetest = false) {
  if (forcedRetest) return true;
  if (
    existingTestingDate === null ||
    existingTestingDate === undefined ||
    incomingTestingDate === null ||
    incomingTestingDate === undefined
  ) {
    return false;
  }

  const existingDate = String(existingTestingDate).slice(0, 10);
  const incomingDate = String(incomingTestingDate).slice(0, 10);
  return existingDate !== "" && incomingDate !== "" && existingDate !== incomingDate;
}

export function shouldSaveIndianCottonRetest(existing, incoming, isHviUpload) {
  return isIndianCottonRetest(existing?.["Testing Date"], incoming?.["Testing Date"]) &&
    (!isHviUpload || hasIndianCottonHviResults(existing));
}

export function createLotRetestResult(bargainNo, values) {
  return Object.fromEntries([
    ["BARGAINNO", bargainNo],
    ...lotRetestResultColumns.map((column) => [column, values[column] ?? null])
  ]);
}

export function getUnsupportedLotRetestColumns(values) {
  const lotRetestColumns = new Set(lotRetestResultColumns);
  return [...indianCottonResultValueColumns, "Afis Testing   Date"].filter((column) =>
    !lotRetestColumns.has(column) &&
    values[column] !== null &&
    values[column] !== undefined &&
    !(typeof values[column] === "string" && values[column].trim() === "")
  );
}
