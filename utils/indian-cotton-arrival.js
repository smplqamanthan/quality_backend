const validBargainPrefix = /^2[5-9]/;

export function normalizeIndianCottonArrivalBargainNo(value) {
  const bargainNo = String(value ?? "").trim();
  const normalizedBargainNo = bargainNo.replace(/^0+(?=2[5-9])/, "");
  if (!validBargainPrefix.test(normalizedBargainNo)) {
    throw new Error("BARGAINNO must start with a two-digit prefix from 25 through 29.");
  }
  return normalizedBargainNo;
}

export function normalizeIndianCottonArrivalGodown(value) {
  return String(value ?? "").trim().replace(/^z(?=\d)/i, "");
}
