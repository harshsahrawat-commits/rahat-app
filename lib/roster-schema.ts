import { z } from "zod";

/**
 * What we ask Claude to return per student. Optional fields use `.nullable()`
 * (not `.optional()`) so the JSON Schema generator emits explicit `"null"`
 * union types — Anthropic's structured outputs require all properties to be
 * declared, just made nullable when absent.
 */
export const ParsedStudentSchema = z.object({
  roll_no: z.string().nullable(),
  admission_no: z
    .string()
    .nullable()
    .describe(
      "School-wide student ID (often labelled 'Adm No', 'Admission No', or 'AdmissionNo'). Stable across years; cross-references with school portals like NCS Delhi. Distinct from roll_no — roll changes year to year, admission_no doesn't.",
    ),
  full_name: z.string(),
  father_name: z.string().nullable(),
  mother_name: z.string().nullable(),
  date_of_birth: z
    .string()
    .nullable()
    .describe("ISO format YYYY-MM-DD, or null if not present / ambiguous"),
});

export const ParseRosterResultSchema = z.object({
  students: z.array(ParsedStudentSchema),
  notes: z
    .string()
    .nullable()
    .describe(
      "One short line if you skipped or couldn't make sense of part of the input. Empty otherwise.",
    ),
});

export type ParsedStudent = z.infer<typeof ParsedStudentSchema>;
export type ParseRosterResult = z.infer<typeof ParseRosterResultSchema>;
