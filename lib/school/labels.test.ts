import { describe, expect, it } from "vitest";
import { SECTION_LABEL_CASES } from "@/lib/test-utils/section-label-cases";
import { sectionLabel } from "./labels";

// The RLS suite runs the same cases through the database's section_label().
describe("sectionLabel", () => {
  it.each(SECTION_LABEL_CASES)("writes $label", ({ klass, section, label }) => {
    expect(sectionLabel(klass, section)).toBe(label);
  });
});
