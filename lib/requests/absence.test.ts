import { describe, expect, it } from "vitest";
import {
  ABSENCE_WORDS,
  absenceBody,
  absenceRecipient,
  absenceTitle,
  alreadyTold,
  canTell,
  dayName,
  isAbsenceAnswer,
  isAbsenceNote,
  isAbsenceReason,
  lastChangeableDay,
  markedLine,
  noteWith,
  registerOffer,
  toldLine,
} from "./absence";
import type { RequestPerson, RequestSummary } from "./read";

/** What a parent tells the school about an absence, and what the Class teacher may do with it (R7). */

const TODAY = "2026-11-10";

const person = (over: Partial<RequestPerson>): RequestPerson => ({
  kind: "staff",
  staffId: "t1",
  studentId: null,
  departmentId: null,
  name: "Ritu Sharma",
  label: "Class teacher of 3-A",
  via: "class_teacher",
  sortOrder: 1,
  ...over,
});

const note = (over: Partial<RequestSummary> = {}): RequestSummary => ({
  id: "r1",
  schoolId: "s1",
  kind: "question",
  title: "Aarav was unwell on 10 November",
  state: "done",
  side: "recipient",
  askerKind: "family",
  askerName: "Sunita Mehta",
  askerStaffId: null,
  askerStudentId: "aarav",
  recipient: { kind: "staff", staffId: "t1", studentId: null, name: "Ritu Sharma", label: "Class teacher of 3-A", departmentId: null, claimedBy: null, handedAt: null, accepted: false, acceptedBy: null, firstReplyAt: null, reachedAt: "2026-11-10T06:00:00Z" },
  aboutStudentId: "aarav",
  aboutSectionId: null,
  aboutOn: TODAY,
  neededBy: null,
  sentAt: "2026-11-10T06:00:00Z",
  sentOn: TODAY,
  lastMessageAt: "2026-11-10T06:00:00Z",
  lastMessageSide: "asker",
  expiresOn: "2026-11-17",
  closedAt: "2026-11-10T06:00:00Z",
  closedSide: "asker",
  closedBy: null,
  declineReason: null,
  declineWords: null,
  handedOnLine: null,
  closesBy: null,
  ...over,
});

describe("the parent's note", () => {
  it("knows the answers it takes", () => {
    for (const a of ["unwell", "family", "travelling", "other", "present"]) expect(isAbsenceAnswer(a)).toBe(true);
    expect(isAbsenceAnswer("late")).toBe(false);
    expect(isAbsenceAnswer(undefined)).toBe(false);
  });

  it("titles it by the child's first name and the day, without the year", () => {
    expect(absenceTitle("unwell", "Aarav Mehta", "2026-11-10")).toBe("Aarav was unwell on 10 November");
    expect(absenceTitle("family", "Aarav Mehta", "2026-11-10")).toBe("Aarav was away on 10 November for a family matter");
    expect(absenceTitle("travelling", "Aarav Mehta", "2026-11-03")).toBe("Aarav was travelling on 3 November");
    expect(absenceTitle("other", "Aarav Mehta", "2026-11-03")).toBe("Aarav was absent on 3 November");
    expect(absenceTitle("present", "Aarav Mehta", "2026-11-03")).toBe("Aarav was present on 3 November");
  });

  it("writes the reason in a word or two, the parent's own words for Other, and the ask for a correction", () => {
    expect(absenceBody("unwell", "Aarav Mehta", TODAY, "ignored")).toBe("Unwell.");
    expect(absenceBody("other", "Aarav Mehta", TODAY, "  A wedding   in Jaipur ")).toBe("A wedding in Jaipur");
    expect(absenceBody("other", "Aarav Mehta", TODAY, "   ")).toBeNull();
    expect(absenceBody("present", "Aarav Mehta", "2026-11-03", "")).toBe("Aarav was at school on 3 November, but the register shows absent. Could you check it?");
    expect(absenceBody("present", "Aarav Mehta", "2026-11-03", "He came late, at 9:30.")).toBe(
      "Aarav was at school on 3 November, but the register shows absent. Could you check it?\n\nHe came late, at 9:30.",
    );
  });

  it("takes a reason within 30 days, and a correction only while the register can change", () => {
    expect(canTell("unwell", TODAY, TODAY)).toBe("ok");
    expect(canTell("unwell", "2026-10-12", TODAY)).toBe("ok");
    expect(canTell("unwell", "2026-10-11", TODAY)).toBe("too_old");
    expect(canTell("unwell", "2026-11-11", TODAY)).toBe("too_old");
    expect(canTell("present", "2026-11-04", TODAY)).toBe("ok");
    expect(canTell("present", "2026-11-03", TODAY)).toBe("too_late");
    expect(lastChangeableDay("2026-11-04")).toBe("2026-11-10");
  });

  it("goes to the child's Class teacher, not a co-Class teacher while there is one, else the office", () => {
    const office = person({ kind: "office", staffId: null, name: "The office", label: null, via: "office", sortOrder: 3 });
    const co = person({ staffId: "t2", name: "Anil Rao", label: "Co-Class teacher of 3-A" });
    const subject = person({ staffId: "t3", name: "Meera Iyer", label: "Hindi teacher of 3-A", via: "subject_teacher", sortOrder: 2 });
    expect(absenceRecipient([co, person({}), office])?.name).toBe("Ritu Sharma");
    expect(absenceRecipient([co, office])?.name).toBe("Anil Rao");
    expect(absenceRecipient([subject, office])?.name).toBe("The office");
    expect(absenceRecipient([subject])).toBeNull();
  });

  it("is known by being a family's request about one day, a reason having no needed-by day", () => {
    expect(isAbsenceNote(note())).toBe(true);
    expect(isAbsenceNote(note({ aboutOn: null }))).toBe(false);
    expect(isAbsenceNote(note({ askerKind: "staff" }))).toBe(false);
    expect(isAbsenceReason(note())).toBe(true);
    expect(isAbsenceReason(note({ neededBy: "2026-11-16" }))).toBe(false);
  });

  it("finds the same kind of note the family already sent about the child's day, leaving out one taken back", () => {
    const list = [note({ id: "reason" }), note({ id: "fix", neededBy: "2026-11-16", state: "open" })];
    expect(alreadyTold(list, "aarav", TODAY, "unwell")?.id).toBe("reason");
    expect(alreadyTold(list, "aarav", TODAY, "other")?.id).toBe("reason");
    expect(alreadyTold(list, "aarav", TODAY, "present")?.id).toBe("fix");
    expect(alreadyTold(list, "aarav", "2026-11-09", "unwell")).toBeNull();
    expect(alreadyTold(list, "riya", TODAY, "unwell")).toBeNull();
    expect(alreadyTold([note({ state: "withdrawn" })], "aarav", TODAY, "unwell")).toBeNull();
  });

  it("closes the family's own conversation for a reason with what happened", () => {
    expect(toldLine(note({ side: "asker" }))).toBe("You told Ritu Sharma. Nothing more is needed.");
    expect(toldLine(note({ side: "asker", recipient: null }))).toBe("You told the office. Nothing more is needed.");
    expect(toldLine(note())).toBeNull();
    expect(toldLine(note({ side: "asker", neededBy: "2026-11-16" }))).toBeNull();
    expect(toldLine(note({ side: "asker", state: "withdrawn" }))).toBeNull();
  });
});

describe("the Class teacher's register note", () => {
  it("adds the reason and who said it after whatever the note says", () => {
    expect(noteWith(null, "Unwell.", "Sunita Mehta")).toEqual({ kind: "note", note: "Unwell (Sunita Mehta)" });
    expect(noteWith("Came late.", "Unwell.", "Sunita Mehta")).toEqual({ kind: "note", note: "Came late. Unwell (Sunita Mehta)" });
    expect(noteWith("Mother called: unwell", "Unwell.", "Sunita Mehta")).toEqual({ kind: "said" });
    expect(noteWith("x".repeat(490), "A long trip to Jaipur", "Sunita Mehta")).toEqual({ kind: "no_room" });
    // A parent's own 500 characters for Other fill a note by themselves, with the name beside them.
    expect(noteWith(null, "y".repeat(500), "Sunita Mehta")).toEqual({ kind: "no_room" });
    expect(noteWith(null, "  ", "Sunita Mehta")).toEqual({ kind: "empty" });
  });

  it("offers the note for a reason while the register can change, and says so once it's there", () => {
    expect(registerOffer(note(), { status: "absent", notes: null }, "Unwell.", TODAY)).toEqual({ kind: "add_note", note: "Unwell (Sunita Mehta)" });
    expect(registerOffer(note(), { status: "absent", notes: "Unwell (Sunita Mehta)" }, "Unwell.", TODAY)).toEqual({ kind: "in_note" });
    expect(registerOffer(note(), null, "Unwell.", TODAY)).toEqual({ kind: "not_marked" });
  });

  it("says when the note has no room for the reason, rather than that it's there", () => {
    expect(registerOffer(note(), { status: "absent", notes: "x".repeat(490) }, "A long trip to Jaipur", TODAY)).toEqual({ kind: "no_room" });
    expect(registerOffer(note(), { status: "absent", notes: null }, "y".repeat(500), TODAY)).toEqual({ kind: "no_room" });
    expect(registerOffer(note(), { status: "absent", notes: null }, " ", TODAY)).toEqual({ kind: "none" });
  });

  it("offers Mark present for an open correction while the mark is absent", () => {
    const fix = note({ neededBy: "2026-11-16", state: "open" });
    expect(registerOffer(fix, { status: "absent", notes: null }, "Aarav was at school", TODAY)).toEqual({ kind: "mark_present" });
    expect(registerOffer(fix, { status: "present", notes: null }, null, TODAY)).toEqual({ kind: "is_present" });
    expect(registerOffer({ ...fix, state: "done" }, { status: "absent", notes: null }, null, TODAY)).toEqual({ kind: "none" });
  });

  it("tells a Class teacher who marked Aarav present to write to Sunita Mehta, who sent the correction", () => {
    expect(markedLine("Aarav", { side: "recipient", askerName: "Sunita Mehta" })).toBe("Marked Aarav present. Write to Sunita Mehta below to say so.");
  });

  it("tells Ms Rao, who marked Kabir present on the correction she sent as his mother, to press Done, never to write to herself (#934)", () => {
    expect(markedLine("Kabir", { side: "asker", askerName: "Meera Rao" })).toBe("Marked Kabir present. Press Done below to close it.");
  });

  it("proposes nothing once the day has locked, and nothing to the asker or on any other conversation", () => {
    expect(registerOffer(note({ aboutOn: "2026-11-03" }), { status: "absent", notes: null }, "Unwell.", TODAY)).toEqual({ kind: "locked" });
    expect(registerOffer(note({ side: "asker" }), { status: "absent", notes: null }, "Unwell.", TODAY)).toEqual({ kind: "none" });
    expect(registerOffer(note({ aboutOn: null }), { status: "absent", notes: null }, "Unwell.", TODAY)).toEqual({ kind: "none" });
  });

  it("offers Ms Rao, the only Class teacher of 3-A, Add note on the reason she sent about Kabir, which Rahat sent to the office (#934)", () => {
    // Rahat never offers a parent themselves, so her own reason went to the office; on the staff side she reads it as its
    // asker. Whether she takes 3-A's attendance register that day is the database's to say (may_take_register(), asked by
    // the page), not whom the note went to (the coordinator's choice of 22 December 2026, 13:32 UTC).
    const office = { kind: "office" as const, staffId: null, studentId: null, name: "The office", label: null, departmentId: "office", claimedBy: null, handedAt: null, accepted: false, acceptedBy: null, firstReplyAt: null, reachedAt: "2026-11-10T06:00:00Z" };
    const hers = note({ side: "asker", askerName: "Meera Rao", recipient: office });
    expect(registerOffer(hers, { status: "absent", notes: null }, "Unwell.", TODAY, "t1")).toEqual({ kind: "add_note", note: "Unwell (Meera Rao)" });
    expect(registerOffer({ ...hers, neededBy: "2026-11-16", state: "open" }, { status: "absent", notes: null }, "Kabir was at school", TODAY, "t1")).toEqual({ kind: "mark_present" });
    // Kabir's father wrote to her by name, as Kabir's Class teacher: the same.
    const byName = note({ side: "asker", askerName: "Vikram Rao" });
    expect(registerOffer(byName, { status: "absent", notes: null }, "Unwell.", TODAY, "t1")).toEqual({ kind: "add_note", note: "Unwell (Vikram Rao)" });
  });

  it("offers no register note on the family side, where Ms Rao reads her own reason as Kabir's mother (#934)", () => {
    expect(registerOffer(note({ side: "asker" }), { status: "absent", notes: null }, "Unwell.", TODAY)).toEqual({ kind: "none" });
  });

  it("says the child and the day above the register buttons, which only say Add note and Mark present", () => {
    const staff = ABSENCE_WORDS.staff;
    expect([staff.addButton, staff.markPresent]).toEqual(["Add note", "Mark present"]);
    expect(staff.addsTo("today")).toBe("Adds to today's register note.");
    expect(staff.addsTo("3 November")).toBe("Adds to 3 November's register note.");
    expect(staff.willMark("Aarav", "3 November")).toBe("Marks Aarav present on 3 November.");
  });

  it("names the day beside today", () => {
    expect(dayName(TODAY, TODAY)).toBe("today");
    expect(dayName("2026-11-09", TODAY)).toBe("yesterday");
    expect(dayName("2026-11-03", TODAY)).toBe("3 November");
  });
});
