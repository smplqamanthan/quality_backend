const NUMERIC_HVI_COLUMNS = ["LEN", "UNF", "STR", "ELG", "SCI", "SFI", "MIC", "Rd", "B"];
const HVI_PARAMETER_COLUMNS = [...NUMERIC_HVI_COLUMNS, "MIC CV%", "CG"];

function isBlank(value) {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

function roundToTwoDecimals(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function parseBaleSerial(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 1 && value <= 30 ? value : null;
  }

  const text = String(value ?? "").trim();
  const directNumber = Number(text);
  if (text && Number.isInteger(directNumber)) {
    return directNumber >= 1 && directNumber <= 30 ? directNumber : null;
  }

  const fraction = /^(\d+)\s*\/\s*\d+$/.exec(text);
  if (fraction) {
    const serial = Number(fraction[1]);
    return serial >= 1 && serial <= 30 ? serial : null;
  }

  const numericParts = text.match(/\d+/g);
  if (!numericParts?.length) return null;
  const serial = Number(numericParts[numericParts.length - 1]);
  return Number.isSafeInteger(serial) && serial >= 1 && serial <= 30 ? serial : null;
}

function compareLotBaleIds(left, right) {
  const leftText = String(left ?? "").trim();
  const rightText = String(right ?? "").trim();
  const leftNumber = Number(leftText);
  const rightNumber = Number(rightText);

  if (leftText && rightText && Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) {
    return leftNumber - rightNumber;
  }

  return leftText.localeCompare(rightText, undefined, { numeric: true, sensitivity: "base" });
}

function aggregateReadings(readings) {
  const values = {};

  for (const column of NUMERIC_HVI_COLUMNS) {
    const readingsForColumn = readings
      .map((reading) => reading[column])
      .filter((value) => typeof value === "number" && Number.isFinite(value));
    if (readingsForColumn.length === 0) continue;

    const mean = readingsForColumn.reduce((sum, value) => sum + value, 0) / readingsForColumn.length;
    values[column] = roundToTwoDecimals(mean);

    if (column === "MIC" && mean !== 0) {
      const variance = readingsForColumn.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / readingsForColumn.length;
      values["MIC CV%"] = roundToTwoDecimals((Math.sqrt(variance) / mean) * 100);
    }
  }

  const colorGrades = new Map();
  for (const reading of readings) {
    const colorGrade = reading.CG;
    if (isBlank(colorGrade)) continue;
    const key = String(colorGrade).trim().toLowerCase();
    const existing = colorGrades.get(key);
    colorGrades.set(key, {
      value: existing?.value ?? String(colorGrade).trim(),
      count: (existing?.count ?? 0) + 1
    });
  }
  const mostFrequentColorGrade = [...colorGrades.values()].sort((left, right) =>
    right.count - left.count || left.value.localeCompare(right.value, undefined, { numeric: true, sensitivity: "base" })
  )[0];
  if (mostFrequentColorGrade) values.CG = mostFrequentColorGrade.value;

  const testingDates = readings
    .map((reading) => reading["Testing Date"])
    .filter((value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value))
    .sort();

  return { values, testingDate: testingDates[0] ?? null };
}

export function getIndianCottonHviUpdateValues(values) {
  const updateValues = {};
  for (const [column, value] of Object.entries(values)) {
    if (HVI_PARAMETER_COLUMNS.includes(column) && !isBlank(value)) updateValues[column] = value;
  }
  return Object.keys(updateValues).length > 0 ? updateValues : null;
}

export function getIndianCottonHviTestingDateUpdateValue(testingDate) {
  return !isBlank(testingDate) ? testingDate : null;
}

export function extractIndianCottonHviBargainNo(lotId) {
  const match = /(?:^|[^A-Za-z0-9])(0?(?:2[5-9]|30)[A-Za-z0-9]*)/.exec(String(lotId ?? "").trim());
  return match?.[1] || null;
}

export function canonicalIndianCottonHviBargainNo(bargainNo) {
  return bargainNo.startsWith("0") ? bargainNo.slice(1) : bargainNo;
}

export function indianCottonHviBargainNoVariants(bargainNo) {
  const canonical = canonicalIndianCottonHviBargainNo(bargainNo);
  return [...new Set([bargainNo, canonical, `0${canonical}`])];
}

export function groupIndianCottonHviReadings(rows) {
  const groups = new Map();
  const invalidLotIds = [];
  const invalidBaleIds = [];

  rows.forEach((row) => {
    const bargainNo = extractIndianCottonHviBargainNo(row.lotId);
    if (!bargainNo) {
      invalidLotIds.push({ row: row.rowNumber, lotId: String(row.lotId ?? "").trim() });
      return;
    }

    const serial = parseBaleSerial(row.baleId);
    if (serial === null) {
      invalidBaleIds.push({
        row: row.rowNumber,
        lotId: String(row.lotId ?? "").trim(),
        baleId: String(row.baleId ?? "").trim()
      });
      return;
    }

    const canonicalBargainNo = canonicalIndianCottonHviBargainNo(bargainNo);
    let group = groups.get(canonicalBargainNo);
    if (!group) {
      group = { bargainNo, readings: [] };
      groups.set(canonicalBargainNo, group);
    }

    group.readings.push({ ...row, serial });
  });

  const batches = [];
  for (const [canonicalBargainNo, group] of groups) {
    const readings = group.readings.every((reading) => !isBlank(reading.lotBale))
      ? group.readings
        .map((reading, index) => ({ ...reading, originalOrder: index }))
        .sort((left, right) =>
          compareLotBaleIds(left.lotBale, right.lotBale) || left.originalOrder - right.originalOrder
        )
      : group.readings;
    const runs = [{ readings: [], isRetest: false }];

    for (const reading of readings) {
      if (reading.serial === 1 && runs[runs.length - 1].readings.length > 0) {
        runs.push({ readings: [], isRetest: false });
      }
      const run = runs[runs.length - 1];
      run.readings.push(reading.values);
      if (/retest/i.test(String(reading.lotId ?? ""))) run.isRetest = true;
    }

    runs.forEach(({ readings: runReadings, isRetest }, index) => {
      const { values, testingDate } = aggregateReadings(runReadings);
      if (Object.keys(values).length === 0 && !testingDate) return;
      batches.push({
        bargainNo: group.bargainNo,
        canonicalBargainNo,
        runNumber: index + 1,
        values,
        testingDate,
        isRetest
      });
    });
  }

  return { batches, invalidLotIds, invalidBaleIds };
}

export function indianCottonHviResultsMatch(left, right) {
  const leftEntries = Object.entries(left).sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey));
  const rightEntries = Object.entries(right).sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey));
  return JSON.stringify(leftEntries) === JSON.stringify(rightEntries);
}
