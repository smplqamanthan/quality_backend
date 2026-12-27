function getStockValue(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function getImportedCottonStatus({ original_stock, current_stock, planned_stock }) {
  const originalStock = getStockValue(original_stock);
  const currentStock = getStockValue(current_stock);
  const plannedStock = getStockValue(planned_stock);

  if (originalStock === null && currentStock === null && plannedStock === null) return "unused";
  if (currentStock === 0) return "used";

  const balance = originalStock === null && plannedStock === null
    ? null
    : (originalStock ?? 0) - (plannedStock ?? 0);
  if (
    originalStock !== null &&
    currentStock !== null &&
    balance !== null &&
    originalStock === currentStock &&
    currentStock === balance
  ) {
    return "unused";
  }
  if (currentStock !== null && balance !== null && currentStock !== 0 && balance !== 0 && currentStock === balance) {
    return "remaining";
  }
  return "running";
}

export function getImportedCottonCreationStatus(values) {
  if (values.date_of_arrival === null || values.date_of_arrival === undefined || values.date_of_arrival === "") {
    return "upcoming";
  }
  return getImportedCottonStatus(values);
}
