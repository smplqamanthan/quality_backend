const validBargainPrefix = /^(?:2[5-9]|[3-9]\d)/;

export function normalizeIndianCottonArrivalBargainNo(value) {
  const bargainNo = String(value ?? "").trim();
  const normalizedBargainNo = bargainNo.replace(/^0+(?=(?:2[5-9]|[3-9]\d))/, "");
  if (!validBargainPrefix.test(normalizedBargainNo)) {
    throw new Error("BARGAINNO must start with a two-digit prefix from 25 through 99.");
  }
  return normalizedBargainNo;
}
