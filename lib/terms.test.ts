import { describe, expect, it } from "vitest";
import { CLASS_WORDS, SECTION_WORDS } from "@/lib/settings/registry";
import { DEFAULT_TERMS, termsFor } from "./terms";

describe("the school's words for Class and Section", () => {
  it("uses Class and Section until the school chooses otherwise", () => {
    expect(DEFAULT_TERMS).toEqual({ Class: "Class", Classes: "Classes", Section: "Section", Sections: "Sections" });
  });

  it("follows the admin's choice, in the singular and the plural", () => {
    expect(termsFor({ termForClass: "Grade", termForSection: "Division" })).toEqual({
      Class: "Grade",
      Classes: "Grades",
      Section: "Division",
      Sections: "Divisions",
    });
    expect(termsFor({ termForClass: "Standard", termForSection: "Section" }).Classes).toBe("Standards");
  });

  it("has a capitalised word for every option the settings offer", () => {
    for (const c of CLASS_WORDS) {
      for (const s of SECTION_WORDS) {
        const t = termsFor({ termForClass: c, termForSection: s });
        for (const w of Object.values(t)) expect(w).toMatch(/^[A-Z][a-z]+$/);
      }
    }
  });
});
