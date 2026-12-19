const cropYearPattern = /\b((?:19|20)\d{2})\s*[-–/]\s*((?:19|20)\d{2}|\d{2})\b/;

export function extractIndianCottonCropYear(value) {
  const match = cropYearPattern.exec(String(value ?? ""));
  if (!match) return null;

  const startYear = Number(match[1]);
  const expectedEndYear = startYear + 1;
  const endYear = match[2].length === 2 ? expectedEndYear : Number(match[2]);
  if (match[2].length === 2 && Number(match[2]) !== expectedEndYear % 100) return null;
  if (endYear !== expectedEndYear) return null;

  return `${startYear}-${String(endYear % 100).padStart(2, "0")}`;
}
