import { describe, expect, it, vi } from "vitest";
import type { ChildPlace } from "@/lib/calendar/parent";
import type { FamilyNotice } from "@/lib/notices/parent-items";
import type { ResultRow } from "@/lib/parent/results";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { PARENT_DIARY_TOOL, parentDiaryChange } from "../changes/parent-diary";
import { PARENT_MESSAGE_TOOL, PARENT_REPLY_TOOL } from "../changes/parent-messages";
import type { FamilyMeeting } from "@/lib/my-calendar/family";
import type { ServerSupabase } from "./context";
import type { ChildLeave } from "@/lib/children-leave/leave";
import { BUTTON, findChild, momentDay, NOTICE_BUTTONS, noticeState, parentTools, REAL_PARENT_READS, subjectFits, TESTS_SHOWN, type ParentChild, type ParentReads, type ParentToolContext } from "./parents";
import { ownPath, TOOL_NAME, type AnyRahatTool } from "./shape";
import { KEPT_ANSWER_TOOL, type KeptReads } from "./parent-kept";

const AARAV: ParentChild = { id: "s-aarav", name: "Aarav Mehta", section: "3-A" };
const RIYA: ParentChild = { id: "s-riya", name: "Riya Mehta", section: "5-B" };
const SCHOOL = "school-dev";

const context = (children: ParentChild[] = [AARAV]): ParentToolContext => ({ db: {} as ServerSupabase, schoolId: SCHOOL, today: "2026-11-04", children: async () => children });

const test = (over: Partial<ResultRow> = {}): ResultRow => ({
  testId: "t1",
  name: "Sample test 1",
  subject: "Mathematics",
  component: null,
  conductedOn: "2026-10-28",
  maxMarks: 50,
  obtainedMarks: 35,
  absent: false,
  classAverage: null,
  firstSharedAt: "2026-10-30T06:00:00Z",
  correctedAt: null,
  session: "2026-27",
  term: "Term I",
  ...over,
});

const notice = (over: Partial<FamilyNotice> = {}): FamilyNotice => ({
  id: "n1",
  schoolId: SCHOOL,
  title: "Trip forms",
  body: "Please send the signed trip form.",
  senderName: "Mrs Sunita Sharma",
  audienceLabel: "Parents of 3-A",
  sentAt: "2026-11-02T05:00:00Z",
  dueOn: "2026-11-06",
  leadDays: 1,
  level: "waiting",
  withdrawnAt: null,
  withdrawnByName: null,
  closedAt: null,
  closedByName: null,
  children: [{ id: AARAV.id, name: AARAV.name }],
  doneAt: null,
  asksReply: false,
  repliesCloseOn: null,
  reply: null,
  remindedAt: null,
  ...over,
});

const place = (days: ChildPlace["calendar"]["days"], over: Partial<ChildPlace> = {}): ChildPlace => ({
  from: "2026-04-01",
  to: "2027-03-31",
  sessionStarts: "2026-04-01",
  sessionEnds: "2027-03-31",
  calendar: { saturdays: "second_fourth_off", classSaturdays: new Map(), days },
  ...over,
});

function reads(over: Partial<ParentReads> = {}): ParentReads {
  return {
    details: vi.fn(async () => ({ admissionNo: "A-101", dateOfBirth: "2018-05-14", fatherName: "Rohit Mehta", motherName: null })),
    attendance: vi.fn(async () => []),
    results: vi.fn(async () => []),
    remarks: vi.fn(async () => []),
    documents: vi.fn(async () => []),
    leaves: vi.fn(async () => []),
    notices: vi.fn(async () => []),
    places: vi.fn(async () => []),
    meetings: vi.fn(async () => []),
    guide: vi.fn(async () => null),
    notes: vi.fn(async () => []),
    ...over,
  };
}

const tool = (name: string, r: ParentReads = reads(), ctx: ParentToolContext = context()): AnyRahatTool => parentTools(ctx, r).find((t) => t.name === name)!;
const run = (t: AnyRahatTool, input: unknown) => t.run(t.input.parse(input), undefined);

describe("the parent's tools", () => {
  it("are named once each, in name order, and only read, but for the diary card and the Messages cards", () => {
    const tools = parentTools(context(), reads());
    const names = tools.map((t) => t.name);
    expect(names).toEqual([
      "add_note_to_diary",
      "child_attendance",
      "child_attendance_rules",
      "child_details",
      "child_documents",
      "child_house_clubs_teams",
      "child_leave",
      "child_remarks",
      "child_results",
      "family_calendar",
      "family_conversation",
      "family_messages",
      "family_notices",
      "kept_answer",
      "message_school",
      "my_notes",
      "reply_to_school",
      "welcome_guide",
    ]);
    // A teacher's kept answer is offered only while a checker is switched on (R13): Sonnet at low, since 11 November 2026.
    const on: KeptReads = { on: true, audiences: async () => ({ sections: new Map(), groups: new Map() }), deps: async () => ({ kept: async () => [], countGiven: async () => {}, checks: null }) };
    expect(parentTools(context(), reads(), undefined, on).map((t) => t.name)).toContain(KEPT_ANSWER_TOOL);
    expect(parentTools(context(), reads(), undefined, { ...on, on: false }).map((t) => t.name)).not.toContain(KEPT_ANSWER_TOOL);
    const cards = new Set<string>([PARENT_DIARY_TOOL, PARENT_MESSAGE_TOOL, PARENT_REPLY_TOOL]);
    for (const t of tools) {
      expect(t.name).toMatch(TOOL_NAME);
      expect(t.does).toBe(cards.has(t.name) ? "draft" : "read");
      expect(t.description).not.toMatch(/\b(agent|assistant|bot|AI)\b/);
    }
  });
});

describe("add_note_to_diary", () => {
  // A card keeps a child's real id, as the database gives it.
  const KABIR: ParentChild = { id: "bbbbbbbb-0000-4000-8000-000000000001", name: "Kabir Mehta", section: "2-A" };
  const MIRA: ParentChild = { id: "bbbbbbbb-0000-4000-8000-000000000002", name: "Mira Mehta", section: null };

  it("asks for a day the parent named to be written as its date, since a note keeps none (#616)", () => {
    // "Note that Aarav's fees are due on Friday" was kept with no date: today, or next week?
    expect(tool(PARENT_DIARY_TOOL).description).toContain("write a day the parent named into its words as its date");
  });

  it("proposes a note about the child the parent named, as a card, and writes nothing", async () => {
    const r = reads();
    const out = await run(tool(PARENT_DIARY_TOOL, r, context([KABIR, MIRA])), { words: "Kabir's fees are due on Friday", kind: "note", child: "Kabir" });
    expect(out.card).toEqual({
      tool: PARENT_DIARY_TOOL,
      title: "Add to your diary",
      proposal: { words: "Kabir's fees are due on Friday", kind: "note", child: { id: KABIR.id, name: "Kabir Mehta" } },
      cannotUndo: false,
    });
    expect(out.line).toBe("Card waiting: add to diary");
    expect(parentDiaryChange.schema.safeParse(out.card!.proposal).success).toBe(true);
    for (const read of Object.values(r)) expect(read).not.toHaveBeenCalled();
  });

  it("proposes a preference about no child, even with two children, and asks which child for a name that fits two", async () => {
    const none = await run(tool(PARENT_DIARY_TOOL, reads(), context([KABIR, MIRA])), { words: "Call me after 5 pm", kind: "preference", child: null });
    expect(none.card?.proposal).toEqual({ words: "Call me after 5 pm", kind: "preference", child: null });
    const both = await run(tool(PARENT_DIARY_TOOL, reads(), context([KABIR, MIRA])), { words: "Picked up by their grandfather", kind: "note", child: "Mehta" });
    expect(both.card).toBeUndefined();
    expect(both.line).toBe("Which child?");
    const nobody = await run(tool(PARENT_DIARY_TOOL, reads(), context([KABIR])), { words: "Note", kind: "note", child: "Riya" });
    expect(nobody.card).toBeUndefined();
    expect(nobody.line).toBe("No such child");
  });

  it("proposes nothing it could not write", async () => {
    const blank = await run(tool(PARENT_DIARY_TOOL, reads(), context([KABIR])), { words: "   ", kind: "note", child: null });
    expect(blank.card).toBeUndefined();
    expect(blank.line).toBe("Nothing to propose");
    expect(() => tool(PARENT_DIARY_TOOL).input.parse({ words: "Remind me", kind: "promise", child: null })).toThrow();
  });
});

describe("the day a moment fell on", () => {
  it("is the day in India, never the UTC date cut from the timestamp", () => {
    expect(momentDay("2026-11-03T20:00:00Z")).toBe("Wednesday, 4 November 2026");
    expect(momentDay("2026-11-03T18:29:59Z")).toBe("Tuesday, 3 November 2026");
    expect(momentDay("2026-11-04T05:00:00+00:00")).toBe("Wednesday, 4 November 2026");
  });
});

describe("which child the parent means", () => {
  it("takes the one child when none is named, and asks which when there are two", () => {
    expect(findChild([AARAV], null)).toEqual({ child: AARAV });
    const which = findChild([AARAV, RIYA], null);
    expect(which).toMatchObject({ line: "Which child?", output: { children: ["Aarav Mehta (3-A)", "Riya Mehta (5-B)"] } });
  });

  it("matches a first name, a full name or a possessive, in any case", () => {
    expect(findChild([AARAV, RIYA], "Aarav")).toEqual({ child: AARAV });
    expect(findChild([AARAV, RIYA], "riya mehta")).toEqual({ child: RIYA });
    expect(findChild([AARAV, RIYA], "Aarav's")).toEqual({ child: AARAV });
  });

  it("asks which when two fit, and names the children when none does", () => {
    expect(findChild([AARAV, RIYA], "Mehta")).toMatchObject({ line: "Which child?" });
    expect(findChild([AARAV, RIYA], "Kabir")).toMatchObject({ line: "No such child", output: { children: ["Aarav Mehta (3-A)", "Riya Mehta (5-B)"] } });
  });

  it("never reads about a child who is not the parent's", async () => {
    const r = reads();
    const out = await run(tool("child_results", r, context([AARAV, RIYA])), { child: "Kabir", subject: null });
    expect(out.line).toBe("No such child");
    expect(r.results).not.toHaveBeenCalled();
  });
});

describe("child_results", () => {
  it("reads the shared tests, as the child's page shows them (#564)", async () => {
    const r = reads({ results: vi.fn(async () => [test({ classAverage: 31.5 }), test({ testId: "t0", name: "Unit test 1", subject: "English", obtainedMarks: null, absent: true, maxMarks: 25, conductedOn: null })]) });
    const out = await run(tool("child_results", r), { child: "Aarav", subject: null });
    expect(r.results).toHaveBeenCalledWith(expect.anything(), "s-aarav");
    expect(out.output).toMatchObject({
      child: "Aarav Mehta",
      shared: 2,
      tests: [
        { test: "Sample test 1", subject: "Mathematics", on: "Wednesday, 28 October 2026", mark: "35 out of 50 (70%)", classAverage: "31.5 out of 50", session: "2026-27", term: "Term I" },
        { test: "Unit test 1", subject: "English", on: null, mark: "Absent", classAverage: "Shown once five children have a mark" },
      ],
      subjects: ["English", "Mathematics"],
      onTheirPage: "Aarav Mehta's page, under Results",
    });
  });

  it("reads one subject, and names the subjects when it has none", async () => {
    const r = reads({ results: vi.fn(async () => [test(), test({ testId: "t2", subject: "English" })]) });
    const maths = await run(tool("child_results", r), { child: null, subject: "maths" });
    expect((maths.output as { tests: unknown[] }).tests).toHaveLength(1);
    const hindi = await run(tool("child_results", r), { child: null, subject: "Hindi" });
    expect(hindi.output).toMatchObject({ subjects: ["English", "Mathematics"] });
    expect(hindi.line).toBe("No such subject");
  });

  it("fits a subject as parents name it", () => {
    expect(subjectFits("Mathematics", "maths")).toBe(true);
    expect(subjectFits("Mathematics", "Math")).toBe(true);
    expect(subjectFits("English", "eng")).toBe(true);
    expect(subjectFits("Hindi", "Mathematics")).toBe(false);
    expect(subjectFits("Science", "s")).toBe(true);
    expect(subjectFits("English", "es")).toBe(false);
  });

  it("says the school has not shared any yet, never that there are none", async () => {
    const out = await run(tool("child_results"), { child: null, subject: null });
    expect(JSON.stringify(out.output)).toContain("has not shared any of Aarav Mehta's results yet");
  });

  it(`lists the newest ${TESTS_SHOWN}`, async () => {
    const many = Array.from({ length: TESTS_SHOWN + 5 }, (_, i) => test({ testId: `t${i}`, name: `Test ${i}` }));
    const out = await run(tool("child_results", reads({ results: vi.fn(async () => many) })), { child: null, subject: null });
    expect((out.output as { tests: unknown[] }).tests).toHaveLength(TESTS_SHOWN);
    expect(out.output).toMatchObject({ shared: TESTS_SHOWN + 5, note: `Only the newest ${TESTS_SHOWN} are listed.` });
  });
});

describe("child_attendance", () => {
  const year = {
    year: "2026-27",
    days: [
      { day: "2026-11-04", status: "present" as const },
      { day: "2026-11-03", status: "absent" as const },
      { day: "2026-10-12", status: "medical_leave" as const },
      { day: "2026-10-09", status: "absent" as const },
      { day: "2026-04-02", status: "present" as const },
    ],
  };
  const r = () => reads({ attendance: vi.fn(async () => [year]) });

  it("answers one day with the register's own words", async () => {
    const today = await run(tool("child_attendance", r()), { child: null, from: "2026-11-04", to: "2026-11-04" });
    expect(today.output).toMatchObject({ child: "Aarav Mehta", date: "Wednesday, 4 November 2026", attendance: "In school" });
    const unmarked = await run(tool("child_attendance", r()), { child: null, from: "2026-11-01", to: "2026-11-01" });
    expect(unmarked.output).toMatchObject({ attendance: "Not marked" });
  });

  it("counts a stretch and lists the days away, the earliest first", async () => {
    const out = await run(tool("child_attendance", r()), { child: null, from: "2026-10-01", to: "2026-11-04" });
    expect(out.output).toMatchObject({
      daysMarked: 4,
      inSchool: 1,
      absent: 2,
      medicalLeave: 1,
      approvedLeave: 0,
      daysAway: [
        { date: "Friday, 9 October 2026", attendance: "Absent" },
        { date: "Monday, 12 October 2026", attendance: "Medical leave" },
        { date: "Tuesday, 3 November 2026", attendance: "Absent" },
      ],
    });
  });

  it("reads the school year so far when no dates are given", async () => {
    const out = await run(tool("child_attendance", r()), { child: null, from: null, to: null });
    expect(out.output).toMatchObject({ from: "Thursday, 2 April 2026", to: "Wednesday, 4 November 2026", daysMarked: 5 });
  });

  it("refuses dates the wrong way round or a stretch over a year", async () => {
    expect((await run(tool("child_attendance", r()), { child: null, from: "2026-11-04", to: "2026-11-01" })).line).toBe("Dates the wrong way round");
    expect((await run(tool("child_attendance", r()), { child: null, from: "2025-01-01", to: "2026-11-04" })).line).toBe("Too many days");
  });
});

describe("child_leave", () => {
  const told = (over: Partial<ChildLeave> = {}): ChildLeave => ({
    id: "l1",
    startsOn: "2026-11-20",
    endsOn: "2026-11-22",
    endsOnWas: null,
    reason: "family",
    note: "Cousin's wedding in Jaipur",
    source: "family",
    toldByName: "Neha Mehta",
    toldByMe: true,
    toldAt: "2026-11-03T13:00:00Z",
    withdrawnAt: null,
    shortenedAt: null,
    takenBackSource: null,
    takenBackByName: null,
    reasonGivenAt: null,
    reasonGivenSource: null,
    reasonGivenByName: null,
    reasonNote: null,
    ...over,
  });

  it("lists an older leave still waiting for its reason beside the newest twenty (#972)", async () => {
    const newest = Array.from({ length: 20 }, (_, i) => told({ id: `n${i}`, startsOn: "2026-11-20", endsOn: "2026-11-20" }));
    const waiting = told({ id: "old", startsOn: "2026-09-01", endsOn: "2026-09-01", reason: null, note: null });
    const finished = told({ id: "old2", startsOn: "2026-08-01", endsOn: "2026-08-01" });
    const out = await run(tool("child_leave", reads({ leaves: vi.fn(async () => [...newest, finished, waiting]) })), { child: null });
    const shown = (out.output as { leaves: { away: string; waitingFor?: string }[] }).leaves;
    expect(shown).toHaveLength(21);
    expect(shown.at(-1)).toMatchObject({ away: "1 September", waitingFor: expect.stringContaining("waiting for the reason") });
  });

  it("reads the leaves the school holds, as the child's page lists them, with a button to Leave there", async () => {
    const leaves = vi.fn(async () => [
      told(),
      told({ id: "l2", startsOn: "2026-10-12", endsOn: "2026-10-12", reason: "unwell", note: null, source: "school", toldByName: "Ritu Sharma", toldByMe: false, toldAt: "2026-10-12T04:00:00Z" }),
      told({ id: "l3", startsOn: "2026-12-01", endsOn: "2026-12-02", toldByMe: false, toldByName: "Rohit Mehta", withdrawnAt: "2026-11-02T06:00:00Z", takenBackSource: "school", takenBackByName: "Meena Gupta" }),
    ]);
    const out = await run(tool("child_leave", reads({ leaves })), { child: null });
    expect(leaves).toHaveBeenCalledWith(expect.anything(), AARAV.id);
    expect(out.output).toMatchObject({
      child: "Aarav Mehta",
      leaves: [
        { away: "20 to 22 November", standing: "Coming up", reason: "Family matter", familysWords: "Cousin's wedding in Jaipur", toldBy: "This parent", toldOn: "Tuesday, 3 November 2026" },
        { away: "12 October", standing: "Over", reason: "Unwell", toldBy: "Recorded by the school (Ritu Sharma)" },
        { away: "1 to 2 December", standing: "Taken back", toldBy: "Rohit Mehta", takenBackBy: "the school (Meena Gupta)", takenBackOn: "Monday, 2 November 2026" },
      ],
    });
    expect(out.links).toEqual([BUTTON.leave(AARAV)]);
    expect(BUTTON.leave(AARAV).href).toBe(`/parent/children/${AARAV.id}#leave`);
  });

  it("says a child back sooner, and that nothing has been told when the school holds none", async () => {
    const early = told({ startsOn: "2026-11-02", endsOn: "2026-11-03", endsOnWas: "2026-11-06", shortenedAt: "2026-11-04T03:00:00Z", takenBackSource: "family", takenBackByName: "Neha Mehta" });
    const out = await run(tool("child_leave", reads({ leaves: vi.fn(async () => [early]) })), { child: "Aarav" });
    expect(out.output).toMatchObject({ leaves: [{ away: "2 to 3 November", standing: "Over", backSooner: "First told to Friday, 6 November 2026; Neha Mehta said on Wednesday, 4 November 2026 that Aarav is back" }] });
    const none = await run(tool("child_leave"), { child: null });
    expect(JSON.stringify(none.output)).toContain("The school holds no leave for Aarav Mehta");
    expect(none.links).toEqual([BUTTON.leave(AARAV)]);
  });

  it("says a reason still to come, and who gave a reason later, with their words", async () => {
    const waiting = told({ id: "l4", startsOn: "2026-11-04", endsOn: "2026-11-05", reason: null, note: null, toldAt: "2026-11-04T01:30:00Z" });
    const given = told({ id: "l5", startsOn: "2026-10-20", endsOn: "2026-10-20", reason: "unwell", note: null, toldAt: "2026-10-20T01:30:00Z", reasonGivenAt: "2026-10-21T09:00:00Z", reasonGivenSource: "family", reasonGivenByName: "Neha Mehta", reasonNote: "A fever since Sunday" });
    const out = await run(tool("child_leave", reads({ leaves: vi.fn(async () => [waiting, given]) })), { child: null });
    const [first, second] = (out.output as { leaves: Record<string, unknown>[] }).leaves;
    expect(first).toMatchObject({ away: "4 to 5 November", reason: "Reason not given yet" });
    expect(first.waitingFor).toContain("Give reason");
    expect(second).toMatchObject({ reason: "Unwell", reasonGivenOn: "Wednesday, 21 October 2026", wordsWithTheReason: "A fever since Sunday" });
    expect(second.reasonGivenBy).toContain("Neha Mehta");
    expect(second).not.toHaveProperty("waitingFor");
  });
});

describe("child_remarks, child_documents and child_details", () => {
  it("reads the remarks by meeting, the child as a whole first, each with the day it was written (audit F-267)", async () => {
    const r = reads({
      remarks: vi.fn(async () => [{ sharedAt: "2026-10-31T09:00:00Z", remarks: [{ remarkId: "r1", writtenBy: "Mrs Sunita Sharma", subject: null, body: "Aarav is attentive.", writtenAt: "2026-10-20T05:30:00Z" }, { remarkId: "r2", writtenBy: "Mr Rao", subject: "Mathematics", body: "Good with fractions.", writtenAt: "2026-10-22T05:30:00Z" }] }]),
    });
    const out = await run(tool("child_remarks", r), { child: null });
    expect(out.output).toMatchObject({
      meetings: [{ sharedOn: "Saturday, 31 October 2026", remarks: [{ about: "Aarav Mehta as a whole", by: "Mrs Sunita Sharma", writtenOn: "Tuesday, 20 October 2026" }, { about: "Mathematics", by: "Mr Rao", writtenOn: "Thursday, 22 October 2026" }] }],
    });
    expect(JSON.stringify((await run(tool("child_remarks"), { child: null })).output)).toContain("No remarks about Aarav Mehta have been shared yet");
  });

  it("reads the documents, with which copy a correction replaced", async () => {
    const r = reads({
      documents: vi.fn(async () => [
        { id: "d2", kind: "report_card", number: "DPS/RC/0002", title: "Report card, Term I", issuedOn: "2026-11-02", shownAt: "2026-11-02T10:00:00Z", replaces: "DPS/RC/0001", replacedBy: null, term: "Term I", stands: true },
        { id: "d1", kind: "report_card", number: "DPS/RC/0001", title: "Report card, Term I", issuedOn: "2026-10-30", shownAt: "2026-10-30T10:00:00Z", replaces: null, replacedBy: "DPS/RC/0002", term: "Term I", stands: true },
      ]),
    });
    const out = await run(tool("child_documents", r), { child: null });
    expect(out.output).toMatchObject({ documents: [{ number: "DPS/RC/0002", corrects: "DPS/RC/0001" }, { number: "DPS/RC/0001", replacedBy: "DPS/RC/0002" }] });
  });

  it("check 6: asked for Kabir's fee certificate after the bank returned a cheque it counted, Rahat is told it is no longer valid", async () => {
    const cert = { id: "d1", kind: "fee_tax_certificate", number: "DPS/FT/2026-27/0004", title: "Fee certificate for income tax", issuedOn: "2027-04-03", shownAt: "2027-04-03T10:00:00Z", replaces: null, replacedBy: null, term: null };
    const said = async (stands: boolean) => JSON.stringify((await run(tool("child_documents", reads({ documents: vi.fn(async () => [{ ...cert, stands }]) })), { child: null })).output);
    expect(await said(false)).toContain("No longer valid: a payment it counted was returned or cancelled");
    expect(await said(true)).not.toContain("No longer valid");
    // Once Sunita has the newer one, she is pointed to it and not sent to make it again.
    const [replaced] = ((await run(tool("child_documents", reads({ documents: vi.fn(async () => [{ ...cert, stands: false, replacedBy: "DPS/FT/2026-27/0005" }]) })), { child: null })).output as { documents: { replacedBy?: string; note?: string }[] }).documents;
    expect(replaced!.replacedBy).toBe("DPS/FT/2026-27/0005");
    expect(replaced!.note).toBeUndefined();
  });

  it("reads the child's details, saying what is not recorded", async () => {
    const out = await run(tool("child_details"), { child: "Aarav" });
    expect(out.output).toMatchObject({ section: "3-A", admissionNumber: "A-101", dateOfBirth: "Monday, 14 May 2018", fatherName: "Rohit Mehta", motherName: "Not recorded" });
  });
});

describe("family_notices", () => {
  it("says which of the family's own presses a notice waits for, and where", async () => {
    expect(noticeState(notice(), "2026-11-04")).toEqual({ state: "Your family has not marked it done yet", waitsFor: "Done" });
    // With no deadline there is nothing to press (Harsh, 22 December 2026): it is in this parent's list until they clear it, and Rahat never says who read it (audit F-076).
    expect(noticeState(notice({ dueOn: null }), "2026-11-04")).toEqual({ state: "In your Waiting for you until you clear it; it has no deadline and nothing to press on its page", waitsFor: null });
    expect(noticeState(notice({ dueOn: null, cleared: true }), "2026-11-04")).toEqual({ state: "You cleared it from your own list", waitsFor: null });
    expect(noticeState(notice({ asksReply: true, repliesCloseOn: "2026-11-07" }), "2026-11-04")).toMatchObject({ waitsFor: "Reply" });
    expect(noticeState(notice({ doneAt: "2026-11-03T08:00:00Z" }), "2026-11-04")).toEqual({ state: "Done on Tuesday, 3 November 2026", waitsFor: null });
    // Pressed at 1:30 am in India on the 4th: still the 3rd in UTC, and the notice page says the 4th.
    expect(noticeState(notice({ doneAt: "2026-11-03T20:00:00Z" }), "2026-11-04")).toEqual({ state: "Done on Wednesday, 4 November 2026", waitsFor: null });
    expect(noticeState(notice({ asksReply: true, reply: { text: "Yes, he will come", at: "2026-11-03T19:00:00Z" } }), "2026-11-04").state).toBe("Your family replied on Wednesday, 4 November 2026");
    expect(noticeState(notice({ level: "information" }), "2026-11-04")).toEqual({ state: "For information", waitsFor: null });
    expect(noticeState(notice({ withdrawnAt: "2026-11-03T08:00:00Z", body: null }), "2026-11-04").waitsFor).toBeNull();
    // Withdrawn by the colleague who took it over after Mrs Sharma left, not by her (#1149).
    expect(noticeState(notice({ withdrawnAt: "2026-11-03T08:00:00Z", withdrawnByName: "Arjun Rao", body: null }), "2026-11-04").state).toBe(
      "Withdrawn by Arjun Rao on Tuesday, 3 November 2026; its text is no longer shown",
    );
    // Closed by its sender after its deadline (decision 11, should-have a46): waits for nothing, and what the family did still shows.
    expect(noticeState(notice({ closedAt: "2026-11-07T05:00:00Z", closedByName: "Mrs Rao" }), "2026-11-08")).toEqual({
      state: "Closed by Mrs Rao on Saturday, 7 November 2026; it no longer needs anything from your family",
      waitsFor: null,
    });
    expect(noticeState(notice({ closedAt: "2026-11-07T05:00:00Z", closedByName: "Mrs Rao", doneAt: "2026-11-05T08:00:00Z" }), "2026-11-08").state).toBe(
      "Done on Thursday, 5 November 2026",
    );
    expect(
      noticeState(notice({ asksReply: true, repliesCloseOn: "2026-11-09", closedAt: "2026-11-07T05:00:00Z", closedByName: null }), "2026-11-08"),
    ).toEqual({ state: "Closed by Mrs Sunita Sharma on Saturday, 7 November 2026; it no longer needs anything from your family", waitsFor: null });
    // A state waiting on the family says it in plain words; only theirPress names the button (#730).
    for (const n of [notice(), notice({ dueOn: null }), notice({ dueOn: null, cleared: true }), notice({ asksReply: true, repliesCloseOn: "2026-11-07" })]) {
      expect(noticeState(n, "2026-11-04").state).not.toMatch(/\b(Done|I know)\b/);
    }
  });

  it("reads the notices, only those still waiting when asked, and one child's", async () => {
    const all = [notice(), notice({ id: "n2", title: "Holiday", level: "information", children: [{ id: RIYA.id, name: RIYA.name }] })];
    const r = reads({ notices: vi.fn(async () => all) });
    const ctx = context([AARAV, RIYA]);
    const every = await run(tool("family_notices", r, ctx), { child: null, waiting: false });
    expect((every.output as { notices: unknown[] }).notices).toHaveLength(2);
    expect(r.notices).toHaveBeenCalledWith(expect.anything(), SCHOOL, [AARAV, RIYA]);
    const waiting = await run(tool("family_notices", r, ctx), { child: null, waiting: true });
    expect(waiting.output).toMatchObject({ notices: [{ title: "Trip forms", deadline: "Friday, 6 November 2026", theirPress: "Press Done on the notice's own page under Notices; a button under your answer opens it" }] });
    const riya = await run(tool("family_notices", r, ctx), { child: "Riya", waiting: false });
    expect(riya.output).toMatchObject({ notices: [{ title: "Holiday", state: "For information" }] });
    const none = await run(tool("family_notices", reads(), ctx), { child: null, waiting: true });
    expect(none.output).toMatchObject({ notices: [], note: "Nothing is waiting for the family." });
  });

  it("opens Gate 2 is closed today for her with nothing to press, and leaves it out of what waits once she cleared it", async () => {
    const news = notice({ id: "n3", title: "Gate 2 is closed today", dueOn: null, level: "urgent" });
    const ask = async (n: FamilyNotice) => run(tool("family_notices", reads({ notices: vi.fn(async () => [n]) }), context([AARAV])), { child: null, waiting: true });
    const before = await ask(news);
    expect((before.output as { notices: object[] }).notices).toHaveLength(1);
    expect((before.output as { notices: object[] }).notices[0]).not.toHaveProperty("theirPress");
    expect(before.links).toEqual([{ href: "/parent/notices/n3", title: "Notice: Gate 2 is closed today" }]);
    expect((await ask({ ...news, cleared: true })).output).toMatchObject({ notices: [], note: "Nothing is waiting for the family." });
  });

  it("reads which of them this parent cleared from their own list", async () => {
    const row = (id: string, over: object = {}) => ({
      notice_id: id, school_id: SCHOOL, student_id: AARAV.id, audience_label: "Parents of 3-A", sender_name: "Mrs Sharma", title: id, body: "B",
      sent_at: "2026-11-02T05:00:00Z", due_on: null, lead_days: null, level: "waiting", asks_reply: false, replies_close_on: null, withdrawn_at: null, done_at: null, reply_text: null, replied_at: null, ...over,
    });
    const db = createMockSupabase({
      responses: { "rpc.parent_notices": { data: [row("gate"), row("fees", { due_on: "2026-11-06" })], error: null }, "cleared_items.select": { data: [{ item_key: "notice:gate" }] } },
    });
    const got = await REAL_PARENT_READS.notices(db as never, SCHOOL, [AARAV]);
    expect(Object.fromEntries(got.map((n) => [n.id, n.cleared]))).toEqual({ gate: true, fees: undefined });
    expect(db.callsFor("cleared_items")).toContainEqual(expect.objectContaining({ method: "in", args: ["item_key", ["notice:gate"]] }));
  });

  it("keeps to the notices of this school's children", async () => {
    const row = (school: string, student: string) => ({
      notice_id: `n-${school}`, school_id: school, student_id: student, audience_label: "Parents of 3-A", sender_name: "Mrs Sharma", title: "T", body: "B",
      sent_at: "2026-11-02T05:00:00Z", due_on: null, lead_days: null, level: "information", asks_reply: false, replies_close_on: null, withdrawn_at: null, done_at: null, reply_text: null, replied_at: null,
    });
    const db = createMockSupabase({ responses: { "rpc.parent_notices": { data: [row(SCHOOL, AARAV.id), row("school-other", "s-kabir")], error: null } } });
    const got = await REAL_PARENT_READS.notices(db as never, SCHOOL, [AARAV]);
    expect(got.map((n) => n.id)).toEqual([`n-${SCHOOL}`]);
  });
});

describe("family_calendar", () => {
  const diwali = { id: "d1", kind: "closed" as const, name: "Diwali break", startsOn: "2026-11-09", endsOn: "2026-11-11", wholeSchool: true, classLevelIds: [], marksDueOn: null, createdAt: "" };
  const ptm = { id: "d2", kind: "ptm" as const, name: "PTM", startsOn: "2026-11-14", endsOn: "2026-11-14", wholeSchool: true, classLevelIds: [], marksDueOn: null, createdAt: "" };

  it("lists what is on and the days closed, for which child, without Sundays", async () => {
    const r = reads({ places: vi.fn(async (_db, id: string) => (id === AARAV.id ? [place([diwali, ptm])] : [place([diwali])])) });
    const out = await run(tool("family_calendar", r, context([AARAV, RIYA])), { from: "2026-11-08", to: "2026-11-15" });
    expect(out.output).toMatchObject({
      entries: [
        { kind: "Holiday or break", name: "Diwali break", for: ["Aarav Mehta", "Riya Mehta"] },
        { kind: "PTM", name: "PTM", for: ["Aarav Mehta"] },
      ],
      closedDays: [
        { date: "Monday, 9 November 2026", why: "Diwali break", for: ["Aarav Mehta", "Riya Mehta"] },
        { date: "Tuesday, 10 November 2026", why: "Diwali break" },
        { date: "Wednesday, 11 November 2026", why: "Diwali break" },
        { date: "Saturday, 14 November 2026", why: "Second Saturday" },
      ],
    });
    expect(JSON.stringify((out.output as { closedDays: unknown }).closedDays)).not.toContain("Sunday");
  });

  it("gives each child's time on a PTM when the school gives times by roll number, as the family's School calendar does", async () => {
    const times = { from: "09:00", per_slot: 15, minutes: 60 };
    const r = reads({
      places: vi.fn(async (_db, id: string) => [{ ...place([ptm]), ptm: { rollNo: id === AARAV.id ? "16" : null, times } }]),
    });
    const out = await run(tool("family_calendar", r, context([AARAV, RIYA])), { from: "2026-11-08", to: "2026-11-15" });
    expect(out.output).toMatchObject({
      entries: [
        {
          kind: "PTM",
          name: "PTM",
          for: ["Aarav Mehta", "Riya Mehta"],
          times: ["Aarav Mehta: 10 am to 11 am (roll numbers 16 to 30)", "Riya Mehta: no time by roll number. Ask the Class teacher."],
        },
      ],
    });
  });

  it("gives no time to a holiday such as the Diwali break, only to the PTM, when the school gives times by roll number", async () => {
    const times = { from: "09:00", per_slot: 15, minutes: 60 };
    const r = reads({ places: vi.fn(async () => [{ ...place([diwali, ptm]), ptm: { rollNo: "16", times } }]) });
    const out = await run(tool("family_calendar", r, context([AARAV])), { from: "2026-11-08", to: "2026-11-15" });
    const entries = (out.output as { entries: { name: string; times?: string[] }[] }).entries;
    expect(entries.map((e) => [e.name, e.times])).toEqual([
      ["Diwali break", undefined],
      ["PTM", ["Aarav Mehta: 10 am to 11 am (roll numbers 16 to 30)"]],
    ]);
  });

  it("reads each place's roll number and the school's times with the child's calendar", async () => {
    const db = createMockSupabase({
      responses: {
        "rpc.parent_child_calendar": { data: [{ place_from: "2026-04-01", place_to: null, session_starts: "2026-04-01", session_ends: "2027-03-31", kind: "place", name: null, starts_on: null, ends_on: null, saturdays: null, day_id: null, whole_school: null, created_at: null }], error: null },
        "rpc.parent_child_ptm_times": { data: [{ place_from: "2026-04-01", place_to: null, session_starts: "2026-04-01", roll_no: "16", ptm_times: { from: "09:00", per_slot: 15, minutes: 60 } }], error: null },
      },
    });
    const [got] = await REAL_PARENT_READS.places(db as never, AARAV.id);
    expect(got!.ptm).toEqual({ rollNo: "16", times: { from: "09:00", per_slot: 15, minutes: 60 } });
  });

  it("refuses more than two months at once", async () => {
    expect((await run(tool("family_calendar"), { from: "2026-11-01", to: "2027-02-01" })).line).toBe("Too many days");
  });

  it("says plainly that nothing is on when the school has not set up its calendar (#664)", async () => {
    // "Nothing is on the school calendar… the school has no calendar for some of these dates" opened a parent's answer.
    const r = reads({ places: vi.fn(async () => [place([], { calendar: { saturdays: null, classSaturdays: new Map(), days: [] } })]) });
    const out = await run(tool("family_calendar", r), { from: "2026-11-09", to: "2026-11-22" });
    expect(out.output).toMatchObject({
      entries: [],
      closedDays: [],
      note: "The school hasn't set up its calendar for these dates yet, so nothing is on the school calendar then, and every day but Sunday counts as a school day.",
    });
    const set = await run(tool("family_calendar", reads({ places: vi.fn(async () => [place([diwali])]) })), { from: "2026-11-09", to: "2026-11-22" });
    expect(set.output).not.toHaveProperty("note");
  });

  it("lists the meetings and classes a member of staff invited the children to, each day they fall on, with a button to the family's own calendar", async () => {
    const olympiad: FamilyMeeting = {
      id: "m1",
      schoolId: SCHOOL,
      title: "Olympiad Maths class",
      note: "",
      link: "https://meet.google.com/abc-defg-hij",
      place: null,
      startsOn: "2026-11-07",
      startsAt: "16:00",
      minutes: 60,
      weekdays: [6],
      untilOn: "2027-03-27",
      organiserName: "Sunita Sharma",
      mine: false,
      organiserLeftOn: null,
      invitedAt: "2026-11-06T10:00:00Z",
      changedAt: null,
      cancelledAt: null,
      daysOff: [{ on: "2026-11-21", at: "2026-11-10T10:00:00Z" }],
      myCantCome: [],
      invited: null,
      cantCome: [],
      children: [{ studentId: AARAV.id, name: AARAV.name, invitedAt: "2026-11-06T10:00:00Z", cantCome: ["2026-11-14"] }],
    };
    const r = reads({ meetings: vi.fn(async () => [olympiad]) });
    const out = await run(tool("family_calendar", r), { from: "2026-11-09", to: "2026-11-22" });
    expect((out.output as { meetings: unknown }).meetings).toEqual([
      {
        date: "Saturday, 14 November 2026",
        meeting: "Olympiad Maths class",
        times: "4 pm to 5 pm",
        for: "Aarav Mehta",
        setUpBy: "Sunita Sharma",
        repeats: "Every Saturday until Saturday, 27 March 2027",
        join: "Join Meet",
        familySaidCantCome: "Aarav Mehta",
      },
      {
        date: "Saturday, 21 November 2026",
        meeting: "Olympiad Maths class",
        times: "4 pm to 5 pm",
        for: "Aarav Mehta",
        setUpBy: "Sunita Sharma",
        repeats: "Every Saturday until Saturday, 27 March 2027",
        join: "Join Meet",
        cancelled: "this day only",
      },
    ]);
    expect(r.meetings).toHaveBeenCalledWith(expect.anything(), SCHOOL, [AARAV]);
    expect(out.line).toBe("0 on the calendar, 0 closed, 2 meetings");
    expect(out.links).toEqual([
      { href: "/parent/calendar?on=2026-11-14", title: "Open your calendar" },
      { href: "/parent/calendar?tab=school", title: "Open the school calendar" },
    ]);
  });
});

describe("welcome_guide and my_notes", () => {
  it("says the school has not written its guide yet, and still names each child's Class teacher", async () => {
    const r = reads({ guide: vi.fn(async () => ({ text: null, children: [{ id: AARAV.id, className: "Class 3", section: "3-A", classTeacher: "Mrs Sunita Sharma", bookList: false }, { id: "s-kabir", className: "Class 1", section: "1-A", classTeacher: "X", bookList: false }] })) });
    const out = await run(tool("welcome_guide", r), {});
    expect(out.output).toMatchObject({ guide: null, children: [{ child: "Aarav Mehta", classTeacher: "Mrs Sunita Sharma", bookList: "Not uploaded yet" }] });
    expect(JSON.stringify(out.output)).not.toContain("s-kabir");
  });

  it("reads the guide's words", async () => {
    const r = reads({ guide: vi.fn(async () => ({ text: { timings: "8 am to 2 pm", firstDay: "Come by 7:45", uniform: "White shirt", contacts: "Office 011-1234", updatedAt: "2026-10-01T05:00:00Z" }, children: [] })) });
    expect((await run(tool("welcome_guide", r), {})).output).toMatchObject({ guide: { timings: "8 am to 2 pm", updatedOn: "Thursday, 1 October 2026" } });
  });

  it("reads the parent's own notes, one child's when named", async () => {
    const r = reads({
      notes: vi.fn(async () => [
        { body: "Aarav needs new shoes", kind: "note", aboutOn: "2026-11-02", childId: AARAV.id, childName: "Aarav Mehta", childMasked: false, closedFrom: null },
        { body: "Call after 6 pm", kind: "preference", aboutOn: "2026-10-20", childId: null, childName: null, childMasked: false, closedFrom: "2026-11-01" },
      ]),
    });
    const all = await run(tool("my_notes", r), { child: null });
    expect(all.output).toMatchObject({ notes: [{ kind: "A note", about: "Aarav Mehta" }, { kind: "A preference", about: "No child", noLongerTrueFrom: "Sunday, 1 November 2026" }] });
    const aarav = await run(tool("my_notes", r), { child: "Aarav" });
    expect((aarav.output as { notes: unknown[] }).notes).toHaveLength(1);
  });
});

describe("the buttons under Rahat's answer", () => {
  it("open the part of the parent's own pages each read read", async () => {
    const r = reads({ results: vi.fn(async () => [test()]) });
    expect((await run(tool("child_results", r), { child: null, subject: null })).links).toEqual([{ href: "/parent/children/s-aarav#results", title: "Aarav's results" }]);
    expect((await run(tool("child_attendance"), { child: null, from: "2026-11-04", to: "2026-11-04" })).links).toEqual([{ href: "/parent/children/s-aarav#register", title: "Aarav's attendance" }]);
    expect((await run(tool("child_remarks"), { child: null })).links).toEqual([BUTTON.remarks(AARAV)]);
    expect((await run(tool("child_documents"), { child: null })).links).toEqual([BUTTON.documents(AARAV)]);
    expect((await run(tool("child_details"), { child: null })).links).toEqual([{ href: "/parent/children/s-aarav", title: "Aarav's page" }]);
    expect((await run(tool("family_calendar"), { from: "2026-11-01", to: "2026-11-07" })).links).toEqual([{ href: "/parent/calendar?tab=school", title: "Open the school calendar" }]);
    expect((await run(tool("welcome_guide"), {})).links).toEqual([{ href: "/parent/guide", title: "Welcome guide" }]);
    expect((await run(tool("my_notes"), { child: null })).links).toEqual([{ href: "/parent/memory", title: "Open My memory" }]);
  });

  it("never open anything when the child is not the parent's", async () => {
    expect((await run(tool("child_results"), { child: "Kabir", subject: null })).links).toBeUndefined();
  });

  it(`open each notice that waits for the family's own press, at most ${NOTICE_BUTTONS}, else the one notice read, else Notices`, async () => {
    const waiting = Array.from({ length: NOTICE_BUTTONS + 1 }, (_, i) => notice({ id: `n${i}`, title: `Form ${i}` }));
    const many = await run(tool("family_notices", reads({ notices: vi.fn(async () => [notice({ id: "info", level: "information" }), ...waiting]) })), { child: null, waiting: false });
    expect(many.links).toEqual(waiting.slice(0, NOTICE_BUTTONS).map((n) => ({ href: `/parent/notices/${n.id}`, title: `Notice: ${n.title}` })));
    expect(JSON.stringify(many.output)).toContain("a button under your answer opens it");

    const one = await run(tool("family_notices", reads({ notices: vi.fn(async () => [notice({ level: "information", title: "Holiday on Monday" })]) })), { child: null, waiting: false });
    expect(one.links).toEqual([{ href: "/parent/notices/n1", title: "Notice: Holiday on Monday" }]);

    const none = await run(tool("family_notices"), { child: null, waiting: true });
    expect(none.links).toEqual([{ href: "/parent/notices", title: "Open Notices" }]);
  });

  it("are paths on Rahat's own site, with a notice's id made safe", () => {
    expect(BUTTON.notice({ id: "a/b?c", title: "T" }).href).toBe("/parent/notices/a%2Fb%3Fc");
    for (const link of [BUTTON.page(AARAV), BUTTON.results(AARAV), BUTTON.notices, BUTTON.calendar, BUTTON.guide, BUTTON.notes, BUTTON.notice(notice())]) {
      expect(ownPath(link.href), link.href).toBe(true);
    }
  });
});
