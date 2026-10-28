import { describe, expect, it } from "vitest";
import { NEW_FOR_DAYS, arrivalOf, isNew, newPlaces, newSince } from "./new-in-my-classes";

/**
 * The children new to a person's classes (docs/admissions.md, step 12): the rules that decide
 * who is new, without a database. Who may read the places they are worked out
 * from is the tenant-isolation suite's business; the browser run walks the
 * whole thing on a real home page.
 */

const TODAY = "2026-10-06";

describe("how long a child is new", () => {
  it("is 30 days from the first day, the first day being day 1 (the owner, 6 October 2026)", () => {
    expect(NEW_FOR_DAYS).toBe(30);
    expect(newSince(TODAY)).toBe("2026-09-07");
    expect(isNew("2026-09-07", TODAY)).toBe(true); // day 30
    expect(isNew("2026-09-06", TODAY)).toBe(false); // day 31
    expect(isNew(TODAY, TODAY)).toBe(true); // day 1
  });

  it("counts across the end of a month and a year", () => {
    expect(newSince("2027-01-10")).toBe("2026-12-12");
    expect(newSince("2026-03-01")).toBe("2026-01-31");
  });

  it("does not count a place that hasn't begun yet", () => {
    expect(isNew("2026-10-07", TODAY)).toBe(false);
  });
});

describe("when a new child reached their teachers", () => {
  it("is when the place was recorded, or the start of its first day in India when it was recorded ahead", () => {
    // Recorded at 10:30 in India on the first day.
    expect(arrivalOf("2026-10-06", "2026-10-06T05:00:00.000Z")).toBe("2026-10-06T05:00:00.000Z");
    // Recorded a week ahead: it shows from midnight in India on the first day.
    expect(arrivalOf("2026-10-06", "2026-09-29T09:00:00+00:00")).toBe("2026-10-05T18:30:00.000Z");
  });
});

describe("who is new to the class", () => {
  const MINE = new Set(["sec-4a"]);
  const place = (student: string, admission: string, section: string, from: string) => ({
    student_id: student,
    admission_id: admission,
    section_id: section,
    valid_from: from,
    created_at: `${from}T04:00:00+00:00`,
  });
  const held = (admission: string, section: string, from: string, status = "active", session = "2026-27") => ({
    admission_id: admission,
    section_id: section,
    session_id: session,
    valid_from: from,
    status,
  });

  it("lists a child whose admission's first place began within the 30 days, as joined", () => {
    const fresh = newPlaces([place("riya", "adm-riya", "sec-4a", "2026-10-06")], [held("adm-riya", "sec-4a", "2026-10-06")], MINE, TODAY);
    expect(fresh).toEqual([expect.objectContaining({ student_id: "riya", kind: "joined", since: "2026-10-06", sessionId: "2026-27" })]);
  });

  it("leaves out a child promoted into the class at the start of the session", () => {
    const fresh = newPlaces(
      [place("aarav", "adm-aarav", "sec-4a", "2026-09-15")],
      [held("adm-aarav", "sec-3a", "2025-04-01", "promoted", "2025-26"), held("adm-aarav", "sec-4a", "2026-09-15")],
      MINE,
      TODAY,
    );
    expect(fresh).toEqual([]);
  });

  it("lists a child moved into the class within the 30 days, from their old Section (the owner, 6 October 2026)", () => {
    const fresh = newPlaces(
      [place("ira", "adm-ira", "sec-4a", "2026-10-03")],
      [held("adm-ira", "sec-4b", "2026-04-01", "section_changed"), held("adm-ira", "sec-4a", "2026-10-03")],
      MINE,
      TODAY,
    );
    expect(fresh).toEqual([expect.objectContaining({ student_id: "ira", kind: "moved", since: "2026-10-03", fromSection: "sec-4b" })]);
  });

  it("stops listing a move 30 days after it", () => {
    const fresh = newPlaces(
      [place("ira", "adm-ira", "sec-4a", "2026-09-06")],
      [held("adm-ira", "sec-4b", "2026-04-01", "section_changed"), held("adm-ira", "sec-4a", "2026-09-06")],
      MINE,
      TODAY,
    );
    expect(fresh).toEqual([]);
  });

  it("keeps a new child who also moved within the 30 days as joined, from their first day at the school", () => {
    const fresh = newPlaces(
      [place("kabir", "adm-kabir", "sec-4a", "2026-10-03")],
      [held("adm-kabir", "sec-4b", "2026-09-20", "section_changed"), held("adm-kabir", "sec-4a", "2026-10-03")],
      MINE,
      TODAY,
    );
    expect(fresh).toEqual([expect.objectContaining({ kind: "joined", since: "2026-09-20" })]);
  });

  it("gives one answer per child, their Class teacher's Section first", () => {
    const fresh = newPlaces(
      [place("riya", "adm-riya", "sec-4b", "2026-10-06"), place("riya", "adm-riya", "sec-4a", "2026-10-06")],
      [held("adm-riya", "sec-4a", "2026-10-06")],
      MINE,
      TODAY,
    );
    expect(fresh.map((p) => p.section_id)).toEqual(["sec-4a"]);
  });

  it("counts a child who came back to the school, with a new admission, as joined again", () => {
    const fresh = newPlaces([place("meera", "adm-meera-2", "sec-4a", "2026-10-01")], [held("adm-meera-2", "sec-4a", "2026-10-01")], MINE, TODAY);
    expect(fresh).toHaveLength(1);
  });
});
