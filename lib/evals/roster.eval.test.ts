import { describe, it, expect } from "vitest";
import {
  ParseRosterResultSchema,
  ParsedStudentSchema,
} from "@/lib/roster-schema";

/**
 * Roster-parse EVAL CORPUS — the growing contract-regression library for the
 * AI roster import feature.
 *
 * The roster parser's deterministic guardrail is the Zod schema
 * (lib/roster-schema.ts) that every model response must satisfy via
 * messages.parse(). This corpus pins that contract: which shapes are accepted,
 * which are rejected, and the field rules that matter for Indian rosters —
 * roll and admission numbers must stay STRINGS so leading zeros ("01") and
 * letters ("4A-12") survive. Add a case whenever a real paste exposes a gap.
 *
 * NOTE: the behavioural quality of the parse itself (does messy pasted text map
 * to the right rows and fields?) is model-dependent and belongs in the
 * SKIP_LLM-gated live tests — schema validation cannot judge it. The one
 * schema-level gap worth knowing is called out as a DOCUMENTED GAP below.
 *
 * No LLM is called; runs on every `npm test`.
 */

describe("roster eval corpus — schema contract (accepted shapes)", () => {
  it("accepts a well-formed multi-field result", () => {
    const r = ParseRosterResultSchema.safeParse({
      students: [
        {
          roll_no: "1",
          admission_no: "4521",
          full_name: "Aarav Gupta",
          father_name: "Suresh Gupta",
          mother_name: null,
          date_of_birth: "2014-05-12",
        },
      ],
      notes: null,
    });
    expect(r.success).toBe(true);
  });

  it("preserves a leading-zero roll number as a string (not coerced to 1)", () => {
    const r = ParsedStudentSchema.safeParse({
      roll_no: "01",
      admission_no: null,
      full_name: "Meera Nair",
      father_name: null,
      mother_name: null,
      date_of_birth: null,
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.roll_no).toBe("01");
  });

  it("accepts an alphanumeric, section-prefixed roll and a hyphenated admission no", () => {
    const r = ParsedStudentSchema.safeParse({
      roll_no: "4A-12",
      admission_no: "23-0421",
      full_name: "Kabir Khan",
      father_name: null,
      mother_name: null,
      date_of_birth: null,
    });
    expect(r.success).toBe(true);
  });

  it("accepts every optional field as null (a sparse roster row)", () => {
    const r = ParsedStudentSchema.safeParse({
      roll_no: null,
      admission_no: null,
      full_name: "Name Only",
      father_name: null,
      mother_name: null,
      date_of_birth: null,
    });
    expect(r.success).toBe(true);
  });

  it("accepts an empty student list (the route handles the 'no rows' case, not the schema)", () => {
    const r = ParseRosterResultSchema.safeParse({
      students: [],
      notes: "No student rows found.",
    });
    expect(r.success).toBe(true);
  });

  it("DOCUMENTED GAP: a non-ISO date string still passes the schema (ISO normalisation is the model's job, not schema-enforced)", () => {
    const r = ParsedStudentSchema.safeParse({
      roll_no: "5",
      admission_no: null,
      full_name: "Isha Verma",
      father_name: null,
      mother_name: null,
      date_of_birth: "12/05/2014", // ambiguous DD/MM vs MM/DD — schema is z.string(), format not validated here
    });
    expect(r.success).toBe(true);
  });
});

describe("roster eval corpus — schema contract (rejected shapes)", () => {
  it("rejects a student missing full_name (the one required field)", () => {
    const r = ParsedStudentSchema.safeParse({
      roll_no: "1",
      admission_no: null,
      father_name: null,
      mother_name: null,
      date_of_birth: null,
    });
    expect(r.success).toBe(false);
  });

  it("rejects a numeric roll_no (must stay a string to keep leading zeros / letters)", () => {
    const r = ParsedStudentSchema.safeParse({
      roll_no: 1,
      admission_no: null,
      full_name: "Numeric Roll",
      father_name: null,
      mother_name: null,
      date_of_birth: null,
    });
    expect(r.success).toBe(false);
  });

  it("rejects a students value that is not an array", () => {
    const r = ParseRosterResultSchema.safeParse({
      students: "Aarav, Meera",
      notes: null,
    });
    expect(r.success).toBe(false);
  });

  it("rejects a non-object student row", () => {
    const r = ParseRosterResultSchema.safeParse({
      students: ["Aarav Gupta"],
      notes: null,
    });
    expect(r.success).toBe(false);
  });
});
