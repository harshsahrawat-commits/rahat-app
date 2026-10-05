import { describe, expect, it } from "vitest";
import {
  ACCEPTS_FROM,
  childName,
  hasAdmissionTest,
  maskedAadhaar,
  NEXT_STEPS,
  STATUSES,
  filtersFrom,
  inScope,
  likelyDuplicates,
  receivedAt,
  shownStatuses,
  statusCounts,
  type ApplicationRow,
} from "./applications";

const row = (over: Partial<ApplicationRow>): ApplicationRow => ({
  id: "a1",
  reference: "ADM-0000-0001",
  status: "submitted",
  kind: "application",
  first_name: "Aarav",
  last_name: "Sharma",
  date_of_birth: "2019-01-01",
  session_id: "s1",
  class_level_id: "c1",
  submitted_at: "2026-10-05T05:12:00Z",
  age_outside_rule: false,
  contact: null,
  documents: 0,
  ...over,
});

describe("the office's list of applications", () => {
  it("names the child, with or without a last name", () => {
    expect(childName({ first_name: "Aarav", last_name: "Sharma" })).toBe("Aarav Sharma");
    expect(childName({ first_name: "Ira", last_name: null })).toBe("Ira");
  });

  it("flags the same child applied twice: the same name, any case or spacing, and date of birth", () => {
    const rows = [
      row({ id: "a1" }),
      row({ id: "a2", first_name: "aarav", last_name: " SHARMA", class_level_id: "c2" }),
      row({ id: "a3", date_of_birth: "2019-01-02" }),
      row({ id: "a4", first_name: "Diya" }),
    ];
    expect([...likelyDuplicates(rows)].sort()).toEqual(["a1", "a2"]);
  });

  it("reads the filters from the address and ignores what isn't one", () => {
    expect(filtersFrom({ session: "s1", class: "c1", status: "waiting_list" })).toEqual({ session: "s1", klass: "c1", status: "waiting_list" });
    expect(filtersFrom({ status: "nonsense", session: ["a", "b"] })).toEqual({ session: null, klass: null, status: null });
  });

  it("narrows to a session and Class, counts each status, and offers the statuses that matter", () => {
    const rows = [row({ id: "a1" }), row({ id: "a2", status: "waiting_list", class_level_id: "c2" }), row({ id: "a3", session_id: "s2" })];
    expect(inScope(rows, { session: "s1", klass: null, status: null }).map((r) => r.id)).toEqual(["a1", "a2"]);
    expect(inScope(rows, { session: "s1", klass: "c2", status: null }).map((r) => r.id)).toEqual(["a2"]);
    const counts = statusCounts(rows);
    expect(counts).toMatchObject({ submitted: 2, waiting_list: 1, accepted: 0 });
    expect(shownStatuses(counts)).toEqual(["submitted", "waiting_list"]);
    expect(shownStatuses({ ...counts, declined: 1 })).toEqual(["submitted", "waiting_list", "declined"]);
  });

  it("says when an application came in, in India's time", () => {
    const now = new Date("2026-10-05T12:00:00Z");
    expect(receivedAt("2026-10-05T05:12:00Z", now)).toMatch(/^5 Oct,? 10:42\s?am$/i);
    // 31 December, 8 pm in London, is already New Year's Day in India: this year.
    expect(receivedAt("2025-12-31T20:00:00Z", now)).toMatch(/^1 Jan,? 1:30\s?am$/i);
    expect(receivedAt("2025-06-01T05:00:00Z", now)).toMatch(/^1 Jun 2025,? 10:30\s?am$/i);
  });

  it("moves along the same steps as the database, and never accepts here", () => {
    expect(NEXT_STEPS.submitted).toEqual(["under_review", "waiting_list", "declined", "withdrawn"]);
    expect(NEXT_STEPS.waiting_list).toContain("offered");
    expect(NEXT_STEPS.under_review).not.toContain("offered");
    for (const s of STATUSES) expect(NEXT_STEPS[s]).not.toContain("accepted");
    expect(NEXT_STEPS.accepted).toEqual([]);
  });

  it("accepts an application while it is new, under review, on the waiting list or offered a seat; a declined or withdrawn one is reopened first", () => {
    expect([...ACCEPTS_FROM]).toEqual(["submitted", "under_review", "waiting_list", "offered"]);
    for (const s of ["declined", "withdrawn", "accepted"] as const) expect(ACCEPTS_FROM).not.toContain(s);
    expect(NEXT_STEPS.declined).toEqual(["under_review"]);
    expect(NEXT_STEPS.withdrawn).toEqual(["under_review"]);
  });

  it("holds an admission test only for Classes IX and XI, and shows only an Aadhaar number's last four digits", () => {
    expect([8, 9, 10, 11, 12, null].map(hasAdmissionTest)).toEqual([false, true, false, true, false, false]);
    expect(maskedAadhaar("123412349012")).toBe("•••• •••• 9012");
  });
});
