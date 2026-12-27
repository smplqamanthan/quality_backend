export function normalizeCottonGrade(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "A cotton grade is required." };
  }

  const parameter = typeof input.parameter === "string" ? input.parameter.trim() : "";
  const grade = typeof input.grade === "string" ? input.grade.trim() : "";
  const limit = typeof input.limit === "string" ? input.limit.trim() : "";
  if (!parameter) return { error: "Parameter is required." };
  if (!grade) return { error: "Grade is required." };
  if (!limit) return { error: "Limit is required." };

  return { data: { parameter, grade, limit } };
}
