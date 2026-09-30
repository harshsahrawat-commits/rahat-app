import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TRIGGER_HINTS, setupErrorKind } from "./setup-errors";

// Every migration whose triggers raise a hint the app puts into words. A new
// structure migration is added here, and its hints to TRIGGER_HINTS.
const STRUCTURE_MIGRATIONS = [
  "20260922180000_school_structure.sql",
  "20260929120000_staff_kinds_and_designations.sql",
  "20260930120000_teaching_groups_and_responsibilities.sql",
];
const MIGRATION = STRUCTURE_MIGRATIONS.map((file) =>
  readFileSync(path.join(__dirname, "../../supabase/migrations", file), "utf8"),
).join("\n");

describe("setupErrorKind", () => {
  it("reads the database's own error codes", () => {
    expect(setupErrorKind({ code: "23505", message: "duplicate key value violates unique constraint" })).toBe("duplicate");
    expect(setupErrorKind({ code: "23503", message: "violates foreign key constraint" })).toBe("in_use");
    expect(setupErrorKind({ code: "42501", message: "new row violates row-level security policy" })).toBe("not_admin");
    expect(setupErrorKind({ code: "23514", message: "violates check constraint" })).toBe("invalid");
  });

  it("prefers a trigger's hint to its error code", () => {
    expect(setupErrorKind({ code: "23514", message: "anything", hint: "session_overlap" })).toBe("session_overlap");
    expect(setupErrorKind({ code: "42501", hint: "not_admin" })).toBe("not_admin");
  });

  it("knows exactly the hints the structure migrations raise", () => {
    const raised = [...MIGRATION.matchAll(/hint = '([a-z_]+)'/g)].map((m) => m[1]);
    expect(new Set(raised)).toEqual(new Set(TRIGGER_HINTS));
  });

  it("calls anything else unknown", () => {
    expect(setupErrorKind(null)).toBe("unknown");
    expect(setupErrorKind({ code: "08006", message: "connection failure" })).toBe("unknown");
    expect(setupErrorKind({ code: "P0001", hint: "something_new" })).toBe("unknown");
  });
});
