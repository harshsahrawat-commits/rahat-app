import { describe, expect, it } from "vitest";
import type { RequestSummary } from "@/lib/requests/read";
import { familiesWaitingForOffice, joiningPlaces, OFFICE_TODAY_WORDS as w, officeTodayLines, type OfficeToday } from "./office-today";

const SLUG = "nextgen";
const OFFICE = "11111111-1111-4111-8111-111111111111";
const FINANCE = "22222222-2222-4222-8222-222222222222";

let n = 0;
/** A message on the receiving side of a department, as Messages reads it for someone in it. */
function message(over: { askerKind?: "family" | "staff"; kind?: "office" | "department"; departmentId?: string; claimedBy?: string | null; state?: "open" | "closed" } = {}): RequestSummary {
  n += 1;
  return {
    id: `r${n}`,
    schoolId: "s",
    kind: "question",
    title: "A question",
    state: over.state ?? "open",
    side: "recipient",
    askerKind: over.askerKind ?? "family",
    askerName: "Sunita Mehta",
    askerStaffId: null,
    askerStudentId: "kabir",
    recipient: {
      kind: over.kind ?? "office",
      staffId: null,
      studentId: null,
      name: "the office",
      label: null,
      departmentId: over.departmentId ?? OFFICE,
      claimedBy: over.claimedBy ?? null,
      handedAt: null,
      accepted: false,
      acceptedBy: null,
      firstReplyAt: null,
      reachedAt: "2026-12-02T02:00:00Z",
    },
    aboutStudentId: null,
    aboutSectionId: null,
    aboutOn: null,
    neededBy: null,
    closesBy: null,
    sentAt: "2026-12-02T02:00:00Z",
    sentOn: "2026-12-02",
    lastMessageAt: "2026-12-02T02:00:00Z",
    lastMessageSide: "asker",
    expiresOn: "2026-12-16",
    closedAt: null,
    closedSide: null,
    declineReason: null,
    declineWords: null,
  } as RequestSummary;
}

describe("The office today, on the office's home page", () => {
  it("On Wednesday 2 December at 8:45 Mrs Gupta's home page says 4 families' messages not taken, counting only the messages Rahat passed on to the office, and tapping it opens exactly those four", () => {
    // What reached the office: four families' questions nobody has taken. Rahat answered the
    // parents' simple questions itself, so they never became messages and are not here.
    const reached = [message(), message(), message(), message()];
    // Not counted: one Mrs Gupta took ("Mine"), one closed, a colleague's message to the office, and a family's to Finance.
    const others = [
      message({ claimedBy: "mrs-gupta" }),
      message({ state: "closed" }),
      message({ askerKind: "staff" }),
      message({ kind: "department", departmentId: FINANCE }),
    ];
    const list = [...reached, ...others];
    const waiting = familiesWaitingForOffice(list, OFFICE);
    expect(waiting.map((r) => r.id)).toEqual(reached.map((r) => r.id));

    const today: OfficeToday = { familiesNotTaken: waiting.length, officeDepartmentId: OFFICE, applications: null, joining: [] };
    const [first] = officeTodayLines(today, SLUG, "2026-12-02");
    expect(first).toEqual({ text: "4 families' messages not taken", href: `/${SLUG}/messages?view=waiting&from=families&to=${OFFICE}` });
  });

  it("says one family's message in the singular, and leaves the line out when nothing waits", () => {
    expect(officeTodayLines({ familiesNotTaken: 1, officeDepartmentId: OFFICE, applications: null, joining: [] }, SLUG, "2026-12-02")[0]!.text).toBe(
      "1 family's message not taken",
    );
    expect(officeTodayLines({ familiesNotTaken: 0, officeDepartmentId: OFFICE, applications: null, joining: [] }, SLUG, "2026-12-02")).toEqual([]);
  });

  it("counts the applications to decide for whoever admits children, opening the new applications", () => {
    const lines = officeTodayLines({ familiesNotTaken: 0, officeDepartmentId: OFFICE, applications: 2, joining: [] }, SLUG, "2026-12-02");
    expect(lines).toEqual([{ text: "2 applications to decide", href: `/${SLUG}/admissions?status=submitted` }]);
    expect(officeTodayLines({ familiesNotTaken: 0, officeDepartmentId: OFFICE, applications: 1, joining: [] }, SLUG, "2026-12-02")[0]!.text).toBe(
      "1 application to decide",
    );
  });

  it("names each child joining the school in the next week with the Section and the day, opening the child's record", () => {
    const lines = officeTodayLines(
      {
        familiesNotTaken: 0,
        officeDepartmentId: OFFICE,
        applications: 0,
        joining: [
          { studentId: "riya", name: "Riya Sharma", sectionLabel: "5-A", firstDay: "2026-12-07" },
          { studentId: "aarav", name: "Aarav Mehta", sectionLabel: "4-A", firstDay: "2026-12-03" },
        ],
      },
      SLUG,
      "2026-12-02",
    );
    expect(lines).toEqual([
      { text: "Aarav Mehta joins 4-A tomorrow", href: `/${SLUG}/students/aarav` },
      { text: "Riya Sharma joins 5-A on Monday 7 December", href: `/${SLUG}/students/riya` },
    ]);
  });

  it("says plainly when nothing is waiting for the office", () => {
    expect(officeTodayLines({ familiesNotTaken: 0, officeDepartmentId: OFFICE, applications: 0, joining: [] }, SLUG, "2026-12-02")).toEqual([]);
    expect(w.none).toBe("Nothing is waiting for the office right now.");
  });
});

describe("Which children join the school in the next week", () => {
  const admission = (id: string, section: string, from: string, status = "active") => ({ admission_id: id, section_id: section, valid_from: from, status });

  it("keeps a child's first place in the next seven days, and leaves out a move between Sections and a child already started", () => {
    const places = [
      { student_id: "riya", admission_id: "a1", section_id: "5a", valid_from: "2026-12-07" },
      { student_id: "rohan", admission_id: "a2", section_id: "6a", valid_from: "2026-12-07" },
      { student_id: "ira", admission_id: "a3", section_id: "4b", valid_from: "2026-12-02" },
      { student_id: "late", admission_id: "a4", section_id: "4b", valid_from: "2026-12-10" },
    ];
    const all = [
      admission("a1", "5a", "2026-12-07"),
      admission("a2", "6b", "2026-04-01", "section_changed"),
      admission("a2", "6a", "2026-12-07"),
      admission("a3", "4b", "2026-12-02"),
      admission("a4", "4b", "2026-12-10"),
    ];
    expect(joiningPlaces(places, all, "2026-12-02").map((p) => p.student_id)).toEqual(["riya"]);
  });
});
