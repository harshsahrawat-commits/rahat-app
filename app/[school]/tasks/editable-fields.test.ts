import { describe, it, expect } from "vitest";
import type { FieldKey } from "@/lib/ingestion/fields";
import { editableFields } from "./editable-fields";

const task = (field: FieldKey | null) => ({ field });

describe("editableFields — what the clerk can type into", () => {
  it("gives every doubted field an input, in first-doubt order", () => {
    expect(editableFields([task("father_name"), task("date_of_birth")])).toEqual([
      "father_name",
      "date_of_birth",
      "admission_no",
    ]);
  });

  it("keeps the admission number editable when the doubts are document-level", () => {
    // The collision case: a name_contradiction / weak_name_match / dob_contradiction
    // carries no field, so nothing used to be editable — and "add as a new
    // student" re-sent the misread number into the same register conflict.
    expect(editableFields([task(null), task(null)])).toEqual(["admission_no"]);
  });

  it("never renders the admission number twice when it IS the doubted field", () => {
    expect(editableFields([task("admission_no"), task("admission_no")])).toEqual([
      "admission_no",
    ]);
  });

  it("dedupes a field carrying two doubts", () => {
    expect(editableFields([task("full_name"), task("full_name"), task(null)])).toEqual([
      "full_name",
      "admission_no",
    ]);
  });

  it("still offers the admission number on a document with no tasks at all", () => {
    expect(editableFields([])).toEqual(["admission_no"]);
  });
});
