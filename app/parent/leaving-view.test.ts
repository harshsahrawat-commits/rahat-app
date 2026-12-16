import { describe, expect, it } from "vitest";
import type { FamilyLeavingNotice } from "./parent-api";
import { leavingShows } from "./leaving-view";

const notice = (o: Partial<FamilyLeavingNotice> = {}): FamilyLeavingNotice => ({
  id: "n1",
  lastDay: "2027-01-15",
  reason: "Moving to Pune",
  newSchool: null,
  toldByName: "Mr Verma",
  toldAt: "2026-12-10T05:00:00Z",
  takenBackAt: null,
  settledAt: null,
  settledLastDay: null,
  ...o,
});

describe("what Leaving the school shows Aarav's parents (#1131)", () => {
  it("the office recorded Aarav's leaving after a phone call, with no notice from his parents: they read that the school has recorded it, with his last day, and no form", () => {
    expect(leavingShows([], "2027-01-31")).toEqual({ kind: "recorded", day: "2027-01-31" });
  });

  it("his parents' notice is still open when the office records his leaving: the recorded last day shows, not the notice and Take back", () => {
    expect(leavingShows([notice()], "2027-01-31")).toEqual({ kind: "recorded", day: "2027-01-31" });
  });

  it("the office recorded his parents' notice: its recorded last day shows", () => {
    expect(leavingShows([notice({ settledAt: "2026-12-11T05:00:00Z", settledLastDay: "2027-01-20" })], "2027-01-20")).toEqual({ kind: "recorded", day: "2027-01-20" });
  });

  it("nothing recorded and no notice: the form to tell the school", () => {
    expect(leavingShows([], null)).toEqual({ kind: "form" });
  });

  it("nothing recorded and a notice told: the notice with Take back; a notice taken back leaves the form", () => {
    const told = notice();
    expect(leavingShows([told], null)).toEqual({ kind: "open", notice: told });
    expect(leavingShows([notice({ takenBackAt: "2026-12-12T05:00:00Z" })], null)).toEqual({ kind: "form" });
  });
});
