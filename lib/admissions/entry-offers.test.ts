import { describe, expect, it } from "vitest";
import { deadlinePassed, offerDeadline } from "./entry-offers";

/**
 * The day a family offered a seat has until (docs/admissions.md, step 21a;
 * the owner, 8 October 2026): the day before the next list. The database
 * works it out the same way (entry_offer_state), proven in the
 * tenant-isolation suite.
 */
describe("offerDeadline", () => {
  const steps = [
    { step: "first_list", starts_on: "2027-01-23" },
    { step: "first_queries", starts_on: "2027-01-24" },
    { step: "second_list", starts_on: "2027-02-09" },
    { step: "later_list", starts_on: "2027-03-05" },
    { step: "closing", starts_on: "2027-03-19" },
  ];

  it("is the day before the next list after the first", () => {
    expect(offerDeadline(steps, "2027-01-23")).toBe("2027-02-08");
    expect(offerDeadline(steps.filter((s) => s.step !== "second_list"), "2027-01-23")).toBe("2027-03-04");
  });

  it("is the closing day when no list follows, and nothing without one", () => {
    expect(offerDeadline(steps.filter((s) => !s.step.endsWith("_list") || s.step === "first_list"), "2027-01-23")).toBe("2027-03-19");
    expect(offerDeadline([{ step: "first_list", starts_on: "2027-01-23" }], "2027-01-23")).toBeNull();
  });

  it("crosses a month end", () => {
    expect(offerDeadline([{ step: "second_list", starts_on: "2027-03-01" }], "2027-02-10")).toBe("2027-02-28");
  });
});

describe("deadlinePassed", () => {
  it("lets the seat lapse from the day after the family's last day", () => {
    expect(deadlinePassed("2027-02-08", "2027-02-08")).toBe(false);
    expect(deadlinePassed("2027-02-08", "2027-02-09")).toBe(true);
    expect(deadlinePassed(null, "2027-02-09")).toBe(false);
  });
});
