import { describe, expect, it } from "vitest";
import { ageInMonths, ageRuleInWords, monthsInWords, opensAdmissionForm, referenceDateFor, toMonths } from "./settings";

describe("ages in months, said in years", () => {
  it("says months as years and months", () => {
    expect(monthsInWords(36)).toBe("3 years");
    expect(monthsInWords(42)).toBe("3 years 6 months");
    expect(monthsInWords(13)).toBe("1 year 1 month");
    expect(monthsInWords(6)).toBe("6 months");
    expect(ageRuleInWords(36, 48)).toBe("3 years to under 4 years");
    expect(ageRuleInWords(60, null)).toBe("5 years or older");
  });

  it("reads typed years and months, and refuses what is not an age", () => {
    expect(toMonths("3", "")).toBe(36);
    expect(toMonths("3", "6")).toBe(42);
    expect(toMonths("", "9")).toBe(9);
    expect(toMonths("", "")).toBeNull();
    expect(toMonths("3", "12")).toBeNull();
    expect(toMonths("-1", "0")).toBeNull();
    expect(toMonths("2.5", "0")).toBeNull();
  });

  it("counts a child's age in whole months on a day", () => {
    expect(ageInMonths("2022-03-31", "2026-03-31")).toBe(48);
    expect(ageInMonths("2022-04-01", "2026-03-31")).toBe(47);
    expect(ageInMonths("2023-01-15", "2026-03-31")).toBe(38);
  });

  it("counts a session's ages on 31 March of the year it starts", () => {
    expect(referenceDateFor("2026-04-01")).toBe("2026-03-31");
    expect(referenceDateFor("2027-04-01")).toBe("2027-03-31");
  });
});

describe("opensAdmissionForm", () => {
  it("opens the admission form only for an open Class", () => {
    expect(opensAdmissionForm("open")).toBe(true);
    for (const state of ["closed", "not_offered", "waiting_list", "full", "needs_seats"] as const) {
      expect(opensAdmissionForm(state), state).toBe(false);
    }
  });
});
