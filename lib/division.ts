// Division derived from a class's grade — the teacher access unit (ADR 0008).
// Mirrors the database derive_division() so the app stamps the same value the
// DB would. LKG/UKG/pre-primary (null) and grades 1–5 are primary; 6–12 secondary.

export type Division = "primary" | "secondary";

export function divisionForGrade(
  grade: number | null | undefined,
): Division {
  if (grade == null) return "primary";
  return grade >= 6 && grade <= 12 ? "secondary" : "primary";
}
