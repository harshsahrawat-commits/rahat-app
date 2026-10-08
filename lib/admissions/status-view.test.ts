import { describe, expect, it } from "vitest";
import { istDayOf, nextQueryWindow, standingPoints, waitingQuestions, type StatusView } from "./status-view";

const view = (steps: StatusView["entry"] extends infer E ? (E extends { steps: infer S } ? S : never) : never, today = "2027-01-25"): StatusView => ({
  school: { name: "Sunrise School", slug: "sunrise" },
  settings: [],
  today,
  application: { reference: "ADM-1", first_name: "Tara", last_name: null, class_name: "Nursery", session_name: "2027-28", status: "submitted", submitted_at: "2026-12-05T04:30:00Z", note: null },
  entry: { group: "general", criteria: [], claims: [], steps, list: null, offer: null, query_round: null, questions: [] },
});

describe("a family's own view (docs/admissions.md, step 18)", () => {
  it("counts only the points of accepted claims", () => {
    expect(
      standingPoints([
        { kind: "distance", status: "accepted", reason: null, points: 70 },
        { kind: "girl_child", status: "unchecked", reason: null, points: 0 },
        { kind: "birth_order", status: "refused", reason: "no_proof", points: 0 },
      ]),
    ).toBe(70);
  });

  it("finds the next window for questions still ahead or open today", () => {
    const steps = [
      { step: "first_queries", starts_on: "2027-01-24", ends_on: "2027-02-03" },
      { step: "second_queries", starts_on: "2027-02-10", ends_on: "2027-02-16" },
    ];
    expect(nextQueryWindow(view(steps, "2027-01-20"))).toEqual(steps[0]);
    expect(nextQueryWindow(view(steps, "2027-02-03"))).toEqual(steps[0]);
    expect(nextQueryWindow(view(steps, "2027-02-04"))).toEqual(steps[1]);
    expect(nextQueryWindow(view(steps, "2027-03-01"))).toBeNull();
    expect(nextQueryWindow(view([], "2027-01-20"))).toBeNull();
  });

  it("counts the questions waiting, and gives a moment's day in India", () => {
    expect(
      waitingQuestions([
        { asked_at: "x", question: "a", answered_at: null, answer: null },
        { asked_at: "y", question: "b", answered_at: "z", answer: "c" },
      ]),
    ).toBe(1);
    expect(istDayOf("2027-01-24T20:00:00Z")).toBe("2027-01-25");
  });
});
