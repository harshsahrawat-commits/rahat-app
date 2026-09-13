import { describe, it, expect } from "vitest";
import { ParseRosterResultSchema, ParsedStudentSchema } from "./roster-schema";

describe("ParsedStudentSchema", () => {
  it("accepts a fully-populated student", () => {
    const result = ParsedStudentSchema.safeParse({
      roll_no: "01",
      admission_no: "4521",
      full_name: "Aarav Sharma",
      father_name: "Rajesh Sharma",
      mother_name: "Anita Sharma",
      date_of_birth: "2014-05-12",
    });
    expect(result.success).toBe(true);
  });

  it("accepts a student with only the required name field", () => {
    // Per the schema, optional fields use `.nullable()` so the AI must
    // explicitly null missing fields rather than omit them.
    const result = ParsedStudentSchema.safeParse({
      roll_no: null,
      admission_no: null,
      full_name: "Bhavna Iyer",
      father_name: null,
      mother_name: null,
      date_of_birth: null,
    });
    expect(result.success).toBe(true);
  });

  it("accepts an admission number that includes letters or hyphens (e.g. '23-0421', 'NCS-04')", () => {
    // School admission numbers aren't always numeric. NCS Delhi uses a
    // 6-digit numeric format, but other schools mix letters / hyphens /
    // year prefixes. The schema is plain string + nullable; this test
    // pins that there's no implicit numeric-only restriction.
    const numeric = ParsedStudentSchema.safeParse({
      roll_no: "01",
      admission_no: "4521",
      full_name: "Aarav",
      father_name: null,
      mother_name: null,
      date_of_birth: null,
    });
    const hyphenated = ParsedStudentSchema.safeParse({
      roll_no: "01",
      admission_no: "23-0421",
      full_name: "Aarav",
      father_name: null,
      mother_name: null,
      date_of_birth: null,
    });
    expect(numeric.success).toBe(true);
    expect(hyphenated.success).toBe(true);
  });

  it("rejects a student row with the wrong field type", () => {
    // Empty string is technically valid for the schema's `string` type — the
    // API route filters those out before bulk insert. What the schema DOES
    // reject is the wrong type, e.g. an integer roll_no.
    const wrongType = ParsedStudentSchema.safeParse({
      roll_no: 1, // number, not string
      admission_no: null,
      full_name: "Aarav",
      father_name: null,
      mother_name: null,
      date_of_birth: null,
    });
    expect(wrongType.success).toBe(false);
  });

  it("rejects undefined fields (must be explicit null)", () => {
    // Anthropic's structured outputs require nullability over optionality —
    // the AI must say "this field is null" rather than omit it. The schema
    // enforces this so we catch drift early.
    const result = ParsedStudentSchema.safeParse({
      full_name: "Aarav Sharma",
      // missing roll_no, admission_no, father_name, mother_name, date_of_birth
    });
    expect(result.success).toBe(false);
  });
});

describe("ParseRosterResultSchema", () => {
  it("accepts the standard envelope shape", () => {
    const result = ParseRosterResultSchema.safeParse({
      students: [
        {
          roll_no: "01",
          admission_no: "4521",
          full_name: "Aarav Sharma",
          father_name: "Rajesh Sharma",
          mother_name: null,
          date_of_birth: "2014-05-12",
        },
      ],
      notes: null,
    });
    expect(result.success).toBe(true);
  });

  it("accepts an empty student array (parser found no rows)", () => {
    // The API route handles the 'zero students' case separately — at the
    // schema level, an empty array is valid.
    const result = ParseRosterResultSchema.safeParse({
      students: [],
      notes: "Looked like a header without any student rows.",
    });
    expect(result.success).toBe(true);
  });

  it("rejects when students field is missing", () => {
    const result = ParseRosterResultSchema.safeParse({
      notes: null,
    });
    expect(result.success).toBe(false);
  });
});
