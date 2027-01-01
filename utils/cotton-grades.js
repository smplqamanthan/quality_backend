export function normalizeCottonGradeParameter(value) {
  const parameter = typeof value === "string" ? value.trim() : "";
  const normalizedParameter = parameter.toUpperCase().replace(/[^A-Z0-9+]/g, "");
  return normalizedParameter === "+B" || normalizedParameter === "PLUSB" ? "+B" : parameter;
}

export function normalizeCottonGrade(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "A cotton grade is required." };
  }

  const parameter = normalizeCottonGradeParameter(input.parameter);
  const grade = typeof input.grade === "string" ? input.grade.trim() : "";
  const limit = typeof input.limit === "string" ? input.limit.trim() : "";
  if (!parameter) return { error: "Parameter is required." };
  if (!grade) return { error: "Grade is required." };
  if (!limit) return { error: "Limit is required." };

  return { data: { parameter, grade, limit } };
}
