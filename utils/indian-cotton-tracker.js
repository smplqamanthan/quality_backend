function monthLabel(month) {
  return new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  });
}

export function getIndianCottonTrackerPeriod(date, asOf) {
  const month = date.slice(0, 7);
  const currentMonth = asOf.slice(0, 7);
  const currentDay = Number(asOf.slice(8, 10));

  if (month > currentMonth) return null;
  if (month < currentMonth) {
    return {
      key: `month:${month}`,
      sortDate: `${month}-01`,
      label: monthLabel(month)
    };
  }

  const day = Number(date.slice(8, 10));
  if (day > currentDay) return null;
  if (day <= 28) {
    const week = Math.ceil(day / 7);
    const weekStart = (week - 1) * 7 + 1;
    const weekEnd = week * 7;
    if (currentDay >= weekEnd) {
      return {
        key: `week:${month}:${week}`,
        sortDate: `${month}-${String(weekStart).padStart(2, "0")}`,
        label: `Week ${week} (${weekStart}-${weekEnd}) · ${monthLabel(month)}`
      };
    }
  }

  return {
    key: `day:${date}`,
    sortDate: date,
    label: new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC"
    })
  };
}
