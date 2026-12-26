import { createAnthropic } from "@ai-sdk/anthropic";
import { describe, expect, it, vi } from "vitest";
import { RAHAT_BAR_MODEL } from "@/lib/ai-models";
import type { DatedCalendar } from "@/lib/calendar/days";
import { SCOPE_PAGE } from "@/lib/permissions/children-in-scope";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { runLoop } from "../loop";
import { CALENDAR_SPAN, calendarTools, notSetUpNote, type CalendarReads } from "./calendar";
import { childrenTools, whereInWords, type ChildReads } from "./children";
import { findSection, readSessionSections, staffToolContext, type ServerSupabase, type StaffToolContext } from "./context";
import { childOnCard, childrenIMayWriteAbout, diaryTools, type DiaryReads } from "./diary";
import { matchChild, namedByNobody, REAL_REGISTER_READS, registerTools, saidBy, type RegisterReads, type RosterChild } from "./register";
import { CARD_WAITING } from "../cards";
import { staffTools, TOOL_NAME, type AnyRahatTool } from "./index";

const SECTIONS = [
  { id: "sec-4a", label: "4-A" },
  { id: "sec-4b", label: "4-B" },
  { id: "sec-nur", label: "Nursery" },
];

function context(sections = SECTIONS): StaffToolContext & { reads: number } {
  const ctx = {
    db: {} as ServerSupabase,
    userId: "user-sharma",
    schoolId: "school-dev",
    slug: "dev-school",
    today: "2026-11-04",
    who: { admin: false, codes: [] },
    reads: 0,
    async sections() {
      ctx.reads += 1;
      return sections;
    },
  };
  return ctx;
}

const tool = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;

describe("the Section a tool names", () => {
  it("is found by its label whatever the spacing, dash or case, and not when two or none match", () => {
    expect(findSection(SECTIONS, "4-A")).toEqual(SECTIONS[0]);
    expect(findSection(SECTIONS, " 4 a ")).toEqual(SECTIONS[0]);
    expect(findSection(SECTIONS, "4b")).toEqual(SECTIONS[1]);
    expect(findSection(SECTIONS, "nursery")).toEqual(SECTIONS[2]);
    expect(findSection(SECTIONS, "4-C")).toBeNull();
    expect(findSection(SECTIONS, "--")).toBeNull();
    expect(findSection([...SECTIONS, { id: "x", label: "4 A" }], "4-A")).toBeNull();
  });

  it("keeps Sections named in another script apart", () => {
    const hindi = [
      { id: "a", label: "4-अ" },
      { id: "b", label: "4-ब" },
      { id: "c", label: "5-कि" },
    ];
    expect(findSection(hindi, "4-अ")).toEqual(hindi[0]);
    expect(findSection(hindi, "4 ब")).toEqual(hindi[1]);
    expect(findSection(hindi, "5कि")).toEqual(hindi[2]);
    expect(findSection(hindi, "5-क")).toBeNull();
    expect(findSection(hindi, "4")).toBeNull();
  });

  it("comes from this session's Sections, labelled as the briefing labels them, and none without a session", async () => {
    const db = createMockSupabase({
      responses: {
        "schools.select": { data: { current_session_id: "session-1" } },
        "sections.select": {
          data: [
            { id: "sec-4a", name: "A", class_levels: { name: "Class 4", short_name: "4" } },
            { id: "sec-nur", name: null, class_levels: { name: "Nursery", short_name: "Nur" } },
          ],
        },
      },
    });
    expect(await readSessionSections(db as unknown as ServerSupabase, "school-dev")).toEqual([
      { id: "sec-4a", label: "4-A" },
      { id: "sec-nur", label: "Nursery" },
    ]);
    expect(db.callsFor("sections").find((c) => c.method === "eq" && c.args[0] === "session_id")?.args[1]).toBe("session-1");

    const none = createMockSupabase({ responses: { "schools.select": { data: { current_session_id: null } } } });
    expect(await readSessionSections(none as unknown as ServerSupabase, "school-dev")).toEqual([]);
    expect(none.callsFor("sections")).toHaveLength(0);
  });

  it("is read once a question, however many tools ask", async () => {
    const db = createMockSupabase({ responses: { "schools.select": { data: { current_session_id: null } } } });
    const ctx = staffToolContext(db as unknown as ServerSupabase, { id: "school-dev", slug: "dev-school" }, "2026-11-04", { admin: false, codes: [] }, "user-sharma");
    await Promise.all([ctx.sections(), ctx.sections()]);
    expect(db.callsFor("schools").filter((c) => c.method === "select")).toHaveLength(1);
  });
});

describe("the children tools", () => {
  const reads = (over: Partial<ChildReads> = {}): ChildReads => ({
    searchChildren: vi.fn(async () => ({
      children: [
        { id: "c1", name: "Aarav Sharma", admissionNo: "1021", place: { kind: "in" as const, label: "4-A" } },
        { id: "c2", name: "Aarav Singh", admissionNo: "1188", place: { kind: "joins" as const, label: "5-B", on: "2027-04-01" } },
      ],
      more: false,
    })),
    readSectionChildren: vi.fn(async () => [
      { id: "c1", name: "Aarav Sharma", admissionNo: "1021", rollNo: "1" },
      { id: "c3", name: "Diya Patel", admissionNo: "1022", rollNo: "2" },
    ]),
    searchChildrenBySound: vi.fn(async () => ({ children: [], more: false })),
    ...over,
  });
  const kabir = { id: "c13", name: "Kabir Test", admissionNo: "DEV-003", place: { kind: "in" as const, label: "4-A" } };
  const kabeer = { id: "c14", name: "Kabeer Shah", admissionNo: "DEV-004", place: { kind: "in" as const, label: "4-B" } };

  it("finds Kabir Test when asked for \"Kabeer Test\", and says his name is written another way (#1536)", async () => {
    const r = reads({ searchChildren: vi.fn(async () => ({ children: [], more: false })), searchChildrenBySound: vi.fn(async () => ({ children: [kabir], more: false })) });
    const ctx = context();
    const done = await tool(childrenTools(ctx, r), "find_child").run({ name: "Kabeer Test" }, undefined);
    expect(r.searchChildrenBySound).toHaveBeenCalledWith({ supabase: ctx.db, schoolId: "school-dev" }, "Kabeer Test", "2026-11-04");
    expect(done.output).toMatchObject({ children: [{ id: "c13", name: "Kabir Test", admissionNo: "DEV-003", where: "4-A" }], soundsAlike: expect.stringContaining('"Kabeer Test"') });
    expect(done.line).toBe("1 child found");
  });

  it("also lists a child whose name only sounds like the one asked for, so Rahat asks which (#1536)", async () => {
    const r = reads({ searchChildren: vi.fn(async () => ({ children: [kabeer], more: false })), searchChildrenBySound: vi.fn(async () => ({ children: [kabeer, kabir], more: false })) });
    const done = await tool(childrenTools(context(), r), "find_child").run({ name: "Kabeer" }, undefined);
    expect(done.output).toMatchObject({ children: [{ name: "Kabeer Shah" }, { name: "Kabir Test" }], soundsAlike: expect.any(String) });
    expect(done.line).toBe("2 children found");
  });

  it("looks no further by sound when more children match the letters than it shows (#1536)", async () => {
    const r = reads({ searchChildren: vi.fn(async () => ({ children: [kabir], more: true })) });
    const done = await tool(childrenTools(context(), r), "find_child").run({ name: "Test" }, undefined);
    expect(r.searchChildrenBySound).not.toHaveBeenCalled();
    expect(done.output).not.toHaveProperty("soundsAlike");
  });

  it("says more children sound like the name than it shows, so Rahat asks for more of it (#1536)", async () => {
    const r = reads({ searchChildren: vi.fn(async () => ({ children: [], more: false })), searchChildrenBySound: vi.fn(async () => ({ children: [kabir, kabeer], more: true })) });
    const done = await tool(childrenTools(context(), r), "find_child").run({ name: "Kabeer" }, undefined);
    expect(done.output).toMatchObject({ children: [{ name: "Kabir Test" }, { name: "Kabeer Shah" }], more: expect.stringContaining("Ask for more of the name"), soundsAlike: expect.any(String) });
    expect(done.line).toBe("2+ children found");
  });

  it("finds children by name with where each is today, so Rahat can ask which one", async () => {
    const r = reads();
    const ctx = context();
    const done = await tool(childrenTools(ctx, r), "find_child").run({ name: "Aarav" }, undefined);
    expect(r.searchChildren).toHaveBeenCalledWith({ supabase: ctx.db, schoolId: "school-dev" }, "Aarav", "2026-11-04");
    expect(done).toEqual({
      output: {
        children: [
          { id: "c1", name: "Aarav Sharma", admissionNo: "1021", where: "4-A" },
          { id: "c2", name: "Aarav Singh", admissionNo: "1188", where: "joins 5-B on 2027-04-01" },
        ],
      },
      line: "2 children found",
    });
  });

  it("says when more children match than it shows", async () => {
    const r = reads({ searchChildren: vi.fn(async () => ({ children: [], more: true })) });
    const done = await tool(childrenTools(context(), r), "find_child").run({ name: "a" }, undefined);
    expect(done.output).toMatchObject({ more: expect.any(String) });
    expect(done.line).toBe("0+ children found");
  });

  it("lists a Section's children in roll order, and names the Sections there are when asked for one that isn't", async () => {
    const r = reads();
    const ctx = context();
    const tools = childrenTools(ctx, r);
    expect(await tool(tools, "section_children").run({ section: "4a" }, undefined)).toEqual({
      output: {
        section: "4-A",
        count: 2,
        children: [
          { name: "Aarav Sharma", rollNo: "1", admissionNo: "1021" },
          { name: "Diya Patel", rollNo: "2", admissionNo: "1022" },
        ],
      },
      line: "2 children in 4-A",
    });
    expect(r.readSectionChildren).toHaveBeenCalledWith({ supabase: ctx.db, schoolId: "school-dev" }, "sec-4a", "2026-11-04");

    const missing = await tool(tools, "section_children").run({ section: "9-Z" }, undefined);
    expect(missing).toEqual({ output: { notFound: 'No Section called "9-Z" this session.', sections: ["4-A", "4-B", "Nursery"] }, line: "No such Section" });
    expect(r.readSectionChildren).toHaveBeenCalledTimes(1);
  });

  it("puts where a child is in words", () => {
    expect(whereInWords({ kind: "withdrawn", label: "4-A", on: "2026-09-30" })).toBe("withdrawn from 4-A on 2026-09-30");
    expect(whereInWords({ kind: "completed", label: "10-A", on: "2026-03-31" })).toBe("finished 10-A on 2026-03-31");
    expect(whereInWords({ kind: "ended", label: "3-B", on: "2026-06-30" })).toBe("was in 3-B until 2026-06-30");
    expect(whereInWords({ kind: "never" })).toBe("not in a Section");
  });
});

describe("the school calendar tool", () => {
  // 1 November 2026 is a Sunday; the school keeps its second and fourth Saturdays off.
  const SESSION: DatedCalendar = {
    startsOn: "2026-04-01",
    endsOn: "2027-03-31",
    calendar: {
      saturdays: "second_fourth_off",
      classSaturdays: new Map(),
      days: [
        { id: "d1", kind: "closed", name: "Diwali break", startsOn: "2026-11-08", endsOn: "2026-11-12", wholeSchool: true, classLevelIds: [], marksDueOn: null, createdAt: "2026-04-01T00:00:00Z" },
        { id: "d2", kind: "exam", name: "Half-yearly exams", startsOn: "2026-11-16", endsOn: "2026-11-20", wholeSchool: false, classLevelIds: ["c9", "c10"], marksDueOn: null, createdAt: "2026-04-01T00:00:00Z" },
        { id: "d3", kind: "ptm", name: "PTM", startsOn: "2026-12-05", endsOn: "2026-12-05", wholeSchool: true, classLevelIds: [], marksDueOn: null, createdAt: "2026-04-01T00:00:00Z" },
      ],
    },
  };
  const reads = (calendars: DatedCalendar[] = [SESSION]): CalendarReads => ({
    calendars: vi.fn(async () => calendars),
    classNames: vi.fn(async () => new Map([["c9", "Class 9"], ["c10", "Class 10"]])),
  });

  it("gives what is on between two dates, for whom, and the closed days with why, leaving Sundays out", async () => {
    const done = await tool(calendarTools(context(), reads()), "school_calendar").run({ from: "2026-11-04", to: "2026-11-16" }, undefined);
    expect(done.output).toEqual({
      from: "2026-11-04",
      to: "2026-11-16",
      entries: [
        { kind: "Holiday or break", name: "Diwali break", from: "2026-11-08", to: "2026-11-12", for: "the whole school" },
        { kind: "Exam week", name: "Half-yearly exams", from: "2026-11-16", to: "2026-11-20", for: "Class 9, Class 10" },
      ],
      closedDays: [
        { date: "2026-11-08", why: "Diwali break" },
        { date: "2026-11-09", why: "Diwali break" },
        { date: "2026-11-10", why: "Diwali break" },
        { date: "2026-11-11", why: "Diwali break" },
        { date: "2026-11-12", why: "Diwali break" },
        { date: "2026-11-14", why: "Second Saturday" },
      ],
    });
    expect(done.line).toBe("2 on the calendar, 6 closed days");
  });

  it("says plainly that nothing is on when the school has not set up its calendar for the dates (#664, #616)", async () => {
    // "The school has no calendar for some of these dates, so only Sundays are known to be closed" read as a gap,
    // and drew "I can only tell you that Sunday, 15 November 2026 is closed".
    const done = await tool(calendarTools(context(), reads([])), "school_calendar").run({ from: "2026-11-04", to: "2026-11-05" }, undefined);
    expect(done.output).toMatchObject({
      entries: [],
      closedDays: [],
      note: "The school hasn't set up its calendar for these dates yet, so nothing is on the school calendar then, and every day but Sunday counts as a school day.",
    });
    // A Sunday with no calendar set up is left out like any Sunday, never listed as the one day known to be closed.
    const weekend = await tool(calendarTools(context(), reads([])), "school_calendar").run({ from: "2026-11-14", to: "2026-11-16" }, undefined);
    expect(weekend.output).toMatchObject({ closedDays: [] });
    // A stretch that runs past the session's last day names the days with no calendar.
    const past = await tool(calendarTools(context(), reads()), "school_calendar").run({ from: "2027-03-30", to: "2027-04-02" }, undefined);
    expect((past.output as { note: string }).note).toBe(
      "The school hasn't set up its calendar yet for Thursday, 1 April 2027 to Friday, 2 April 2027, so nothing is on the school calendar on those days, and every day but Sunday counts as a school day then.",
    );
    // Every date with a calendar: no note.
    expect((await tool(calendarTools(context(), reads()), "school_calendar").run({ from: "2026-11-04", to: "2026-11-05" }, undefined)).output).not.toHaveProperty("note");
  });

  it("names separate stretches with no calendar in order", () => {
    const dates = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"];
    expect(notSetUpNote(dates, new Set())).toBeNull();
    expect(notSetUpNote(dates, new Set(["2026-11-01", "2026-11-02", "2026-11-05"]))).toContain("for Sunday, 1 November 2026 to Monday, 2 November 2026 and Thursday, 5 November 2026, so");
  });

  it("refuses dates the wrong way round or too far apart, without reading", async () => {
    const r = reads();
    const tools = calendarTools(context(), r);
    expect((await tool(tools, "school_calendar").run({ from: "2026-11-10", to: "2026-11-01" }, undefined)).line).toBe("Dates the wrong way round");
    expect((await tool(tools, "school_calendar").run({ from: "2026-01-01", to: "2026-12-31" }, undefined)).output).toEqual({
      notRead: `Ask for at most ${CALENDAR_SPAN} days at a time.`,
    });
    expect(r.calendars).not.toHaveBeenCalled();
  });

  it("takes only dates", () => {
    const input = tool(calendarTools(context(), reads()), "school_calendar").input;
    expect(input.safeParse({ from: "2026-11-04", to: "2026-11-05" }).success).toBe(true);
    expect(input.safeParse({ from: "4 November", to: "2026-11-05" }).success).toBe(false);
  });
});

describe("the children a person may write about in their diary", () => {
  /** A database whose reach answers in pages of SCOPE_PAGE, as max_rows does, and whose one-child check answers from `perChild`. */
  function db(scope: string[], perChild: Record<string, string[]> = {}) {
    const calls: { fn: string; args: unknown; range?: [number, number] }[] = [];
    return {
      calls,
      rpc(fn: string, args: unknown) {
        if (fn === "codes_for_child") {
          calls.push({ fn, args });
          return Promise.resolve({ data: perChild[(args as { p_student: string }).p_student] ?? [], error: null });
        }
        return {
          range(from: number, to: number) {
            calls.push({ fn, args, range: [from, to] });
            return Promise.resolve({ data: scope.slice(from, Math.min(to + 1, from + SCOPE_PAGE)), error: null });
          },
        };
      },
    };
  }
  const many = (n: number) => Array.from({ length: n }, (_, i) => `stu-${i}`);

  it("reads a reach that fits one read once, and asks about no child by itself", async () => {
    const d = db(["stu-aarav", "stu-other"]);
    expect(await childrenIMayWriteAbout(d as never, "school-1", ["stu-aarav", "stu-aarav-k"])).toEqual(new Set(["stu-aarav"]));
    expect(d.calls).toEqual([{ fn: "children_in_scope", args: { p_code: "pupils.details" }, range: [0, SCOPE_PAGE - 1] }]);
  });

  it("finds a child past the first thousand in a principal's reach", async () => {
    const scope = many(2500);
    const d = db(scope);
    expect(await childrenIMayWriteAbout(d as never, "school-1", ["stu-2400"])).toEqual(new Set(["stu-2400"]));
    expect(d.calls.map((c) => c.range)).toEqual([
      [0, SCOPE_PAGE - 1],
      [SCOPE_PAGE, 2 * SCOPE_PAGE - 1],
      [2 * SCOPE_PAGE, 3 * SCOPE_PAGE - 1],
    ]);
  });

  it("once the reach ran past one read, asks about a child not seen in it by itself", async () => {
    const d = db(many(1500), { "stu-new": ["pupils.details", "pupils.family"], "stu-away": ["attendance.see"] });
    expect(await childrenIMayWriteAbout(d as never, "school-1", ["stu-3", "stu-new", "stu-away"])).toEqual(new Set(["stu-3", "stu-new"]));
    expect(d.calls.filter((c) => c.fn === "codes_for_child").map((c) => c.args)).toEqual([
      { s: "school-1", p_student: "stu-new" },
      { s: "school-1", p_student: "stu-away" },
    ]);
  });

  it("asks nothing for no children", async () => {
    const d = db(["stu-aarav"]);
    expect(await childrenIMayWriteAbout(d as never, "school-1", [])).toEqual(new Set());
    expect(d.calls).toEqual([]);
  });
});

describe("add_to_diary", () => {
  const AARAV = { id: "stu-aarav", name: "Aarav Sharma", admissionNo: "1023", place: { kind: "in" as const, label: "4-A" } };
  const AARAV_K = { id: "stu-aarav-k", name: "Aarav Kumar", admissionNo: "2051", place: { kind: "in" as const, label: "7-A" } };
  const AARAV_J = { id: "stu-aarav-j", name: "Aarav Jain", admissionNo: "1088", place: { kind: "in" as const, label: "4-B" } };
  /** The children a search finds, and those of them the person may write about. */
  function reads(found: (typeof AARAV)[], mine: string[], more = false) {
    return {
      searchChildren: vi.fn(async () => ({ children: found, more })),
      mayWriteAbout: vi.fn(async (_db: unknown, _school: string, ids: string[]) => new Set(ids.filter((id) => mine.includes(id)))),
    } as unknown as DiaryReads & { searchChildren: ReturnType<typeof vi.fn>; mayWriteAbout: ReturnType<typeof vi.fn> };
  }
  const diary = (r = reads([], [])) => tool(diaryTools(context(), r), "add_to_diary");

  it("proposes a promise as a card and writes nothing, telling the model nothing has changed", async () => {
    const r = reads([], []);
    const done = await diary(r).run({ words: "  Call Aarav's mother ", dueOn: "2026-11-06", child: null }, undefined);
    expect(done.card).toEqual({ tool: "add_to_diary", title: "Add to your diary", proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" }, cannotUndo: false });
    expect(done.output).toEqual({ waiting: CARD_WAITING });
    expect(done.line).toBe("Card waiting: add to diary");
    expect(diary().does).toBe("draft");
    expect(r.searchChildren).not.toHaveBeenCalled();
  });

  it("proposes a note with no day, and one due today", async () => {
    expect((await diary().run({ words: "Aarav's mother prefers calls after 5", dueOn: null, child: null }, undefined)).card?.proposal).toEqual({
      words: "Aarav's mother prefers calls after 5",
      dueOn: null,
    });
    expect((await diary().run({ words: "Check the fee list", dueOn: "2026-11-04", child: null }, undefined)).card).toBeDefined();
  });

  it("files an entry about a child, or the child's parent, under the one child the person may write about", async () => {
    // Aarav Kumar of 7-A is on the register, but not one she may write about.
    const r = reads([AARAV, AARAV_K], ["stu-aarav"]);
    const done = await diary(r).run({ words: "Call Aarav's mother", dueOn: "2026-11-06", child: "Aarav" }, undefined);
    expect(r.searchChildren).toHaveBeenCalledWith({ supabase: expect.anything(), schoolId: "school-dev" }, "Aarav", "2026-11-04");
    expect(r.mayWriteAbout).toHaveBeenCalledWith(expect.anything(), expect.any(String), ["stu-aarav", "stu-aarav-k"]);
    expect(done.card?.proposal).toEqual({ words: "Call Aarav's mother", dueOn: "2026-11-06", studentId: "stu-aarav", about: "Aarav Sharma, 4-A" });
    expect(done.output).toEqual({ waiting: CARD_WAITING });
  });

  it("asks which child when two the person may write about fit, and for more of the name when too many do", async () => {
    const two = await diary(reads([AARAV, AARAV_J], ["stu-aarav", "stu-aarav-j"])).run({ words: "Call Aarav's mother", dueOn: null, child: "Aarav" }, undefined);
    expect(two.card).toBeUndefined();
    expect(two.line).toBe("Which child?");
    expect(two.output).toEqual({
      whichChild: expect.stringContaining("Ask the person which one"),
      children: [
        { name: "Aarav Sharma", admissionNo: "1023", where: "4-A" },
        { name: "Aarav Jain", admissionNo: "1088", where: "4-B" },
      ],
    });
    const many = await diary(reads([AARAV], ["stu-aarav"], true)).run({ words: "Call Aarav's mother", dueOn: null, child: "Aa" }, undefined);
    expect(many.card).toBeUndefined();
    expect(many.output).toEqual({ notProposed: expect.stringContaining("full name or admission number") });
  });

  it("files it under no child, and tells the model so, when no child the person may write about fits", async () => {
    const done = await diary(reads([AARAV_K], [])).run({ words: "Call Aarav's mother", dueOn: null, child: "Aarav Kumar" }, undefined);
    expect(done.card?.proposal).toEqual({ words: "Call Aarav's mother", dueOn: null });
    expect(done.output).toEqual({ waiting: CARD_WAITING, notFiled: expect.stringContaining("filed under no child") });
  });

  it("names a child not in a Section today by name alone, within the card's 120 characters", () => {
    expect(childOnCard(AARAV)).toBe("Aarav Sharma, 4-A");
    expect(childOnCard({ name: "Diya Test", place: { kind: "joins", label: "4-A", on: "2027-04-01" } })).toBe("Diya Test");
    expect(childOnCard({ name: "A".repeat(130), place: { kind: "never" } }).length).toBeLessThanOrEqual(120);
  });

  it("proposes nothing for a day that has passed, or no words, and says why", async () => {
    const past = await diary().run({ words: "Call Aarav's mother", dueOn: "2026-11-03", child: null }, undefined);
    expect(past.card).toBeUndefined();
    expect(past.output).toEqual({ notProposed: expect.stringContaining("today is 2026-11-04") });
    const empty = await diary().run({ words: "   ", dueOn: null, child: null }, undefined);
    expect(empty.card).toBeUndefined();
    expect(empty.line).toBe("Nothing to propose");
  });

  it("takes a date as YYYY-MM-DD or null, and a child's name or null", () => {
    const input = diary().input;
    expect(input.safeParse({ words: "Call", dueOn: null, child: null }).success).toBe(true);
    expect(input.safeParse({ words: "Call", dueOn: null, child: "Aarav" }).success).toBe(true);
    expect(input.safeParse({ words: "Call", dueOn: "Friday", child: null }).success).toBe(false);
  });
});

describe("the registry", () => {
  it("offers every member of staff the same tools, by name, each with a valid name and a description", () => {
    const one = staffTools(context()).map((t) => t.name);
    const other = staffTools(context([])).map((t) => t.name);
    expect(one).toEqual(["accept_application", "add_chart", "add_in_bulk", "add_to_calendar", "add_to_diary", "admission_questions", "answer_admission_question", "answer_school_skill", "application", "applications", "apply_for_leave", "arrange_cover", "attendance_rules", "build_entry_list", "cancel_meeting", "change_ability", "change_calendar_day", "change_class", "change_class_teacher", "change_department", "change_department_job", "change_department_member", "change_house_club_team", "change_house_club_team_captain", "change_house_club_team_children", "change_kind_of_account", "change_layout", "change_post_title", "change_responsibility", "change_responsibility_list", "change_saturdays", "change_school_settings", "change_section", "change_session", "change_skill", "change_staff", "change_subject", "change_teacher", "change_teaching_group", "change_term", "check_entry_claims", "class_subjects", "create_file", "decide_entry_claim", "draft_message", "draft_notice", "draft_reply", "edit_cells", "edit_slides", "edit_text", "end_entry_offer", "entry_claims", "entry_level", "find_child", "give_house_points", "give_parent_sign_in", "houses_clubs_teams", "keep_as_skill", "kinds_of_account", "mark_register", "move_application", "my_calendar", "my_documents", "my_leave", "my_messages", "my_pay", "my_scheduled_tasks", "my_skills", "my_tests", "notices_for_me", "parent_sign_ins", "published_results", "read_file", "read_layout", "read_message", "record_test_result", "report_absence", "save_marks", "schedule_task", "school_attendance", "school_calendar", "school_departments", "school_responsibilities", "school_rules", "school_settings", "school_staff", "school_structure", "school_subjects", "section_attendance", "section_children", "section_timetable", "sent_notices", "session_calendar", "set_reminder", "skill_versions", "stop_scheduled_task", "stop_skill", "test_marks", "use_skill_version", "who_is_on_leave", "who_teaches_what", "write_welcome_guide"]);
    expect(other).toEqual(one);
    for (const t of staffTools(context())) {
      expect(t.name).toMatch(TOOL_NAME);
      // A tool reads, or proposes a card; none changes a record itself.
      expect(["read", "draft"]).toContain(t.does);
      expect(t.description.length).toBeGreaterThan(30);
    }
  });

  it("reaches Anthropic as tools in that order, each with its input as a JSON schema", async () => {
    let body: { tools?: { name: string; description: string; input_schema: { properties: Record<string, { type: string }> } }[] } = {};
    const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "stand-in" } }), { status: 400 });
    }) as typeof fetch;
    const model = createAnthropic({ apiKey: "not-a-real-key", fetch: fetchImpl })(RAHAT_BAR_MODEL);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ends = [];
    for await (const e of runLoop({ model, instructions: [{ role: "system", content: "R" }], messages: [{ role: "user", content: "Hi" }], tools: staffTools(context()), onStep: async () => {}, maxRetries: 0 })) {
      // The stand-in vendor refuses; only the request matters.
      if (e.type === "end") ends.push(e.outcome);
    }
    expect(ends).toEqual(["unavailable"]);
    expect(body.tools?.map((t) => t.name)).toEqual(["accept_application", "add_chart", "add_in_bulk", "add_to_calendar", "add_to_diary", "admission_questions", "answer_admission_question", "answer_school_skill", "application", "applications", "apply_for_leave", "arrange_cover", "attendance_rules", "build_entry_list", "cancel_meeting", "change_ability", "change_calendar_day", "change_class", "change_class_teacher", "change_department", "change_department_job", "change_department_member", "change_house_club_team", "change_house_club_team_captain", "change_house_club_team_children", "change_kind_of_account", "change_layout", "change_post_title", "change_responsibility", "change_responsibility_list", "change_saturdays", "change_school_settings", "change_section", "change_session", "change_skill", "change_staff", "change_subject", "change_teacher", "change_teaching_group", "change_term", "check_entry_claims", "class_subjects", "create_file", "decide_entry_claim", "draft_message", "draft_notice", "draft_reply", "edit_cells", "edit_slides", "edit_text", "end_entry_offer", "entry_claims", "entry_level", "find_child", "give_house_points", "give_parent_sign_in", "houses_clubs_teams", "keep_as_skill", "kinds_of_account", "mark_register", "move_application", "my_calendar", "my_documents", "my_leave", "my_messages", "my_pay", "my_scheduled_tasks", "my_skills", "my_tests", "notices_for_me", "parent_sign_ins", "published_results", "read_file", "read_layout", "read_message", "record_test_result", "report_absence", "save_marks", "schedule_task", "school_attendance", "school_calendar", "school_departments", "school_responsibilities", "school_rules", "school_settings", "school_staff", "school_structure", "school_subjects", "section_attendance", "section_children", "section_timetable", "sent_notices", "session_calendar", "set_reminder", "skill_versions", "stop_scheduled_task", "stop_skill", "test_marks", "use_skill_version", "who_is_on_leave", "who_teaches_what", "write_welcome_guide"]);
    const calendar = body.tools!.find((t) => t.name === "school_calendar")!;
    expect(calendar.input_schema.properties.from.type).toBe("string");
    expect(calendar.input_schema.properties.to.type).toBe("string");
    const diary = body.tools!.find((t) => t.name === "add_to_diary")!;
    expect(Object.keys(diary.input_schema.properties)).toEqual(["words", "dueOn", "child"]);
    const register = body.tools!.find((t) => t.name === "mark_register")!;
    expect(Object.keys(register.input_schema.properties)).toEqual(["section", "day", "children"]);
    // Rahat takes its words from the tool: a day's attendance is never "marks",
    // which in a school are a test's (the browser check of 5 November 2026).
    expect(JSON.stringify(register.input_schema)).not.toMatch(/\bmarks?\b/i);
    expect(register.description).toContain("never as marks");
    expect(register.description.replace("never as marks", "")).not.toMatch(/\bmarks?\b/i);
    const sectionRegister = body.tools!.find((t) => t.name === "section_attendance")!;
    expect(sectionRegister.description).not.toMatch(/\bmarks?\b/i);
  });
});

// ── The register (pull request 9) ───────────────────────────────────────────

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SEC_4A = { id: id(41), label: "4-A" };
const SEC_4B = { id: id(42), label: "4-B" };
const ROSTER: RosterChild[] = [
  { id: id(1), name: "Aarav Mehta", rollNo: "1", admissionNo: "A-101" },
  { id: id(2), name: "Riya Kapoor", rollNo: "2", admissionNo: "A-102" },
  { id: id(3), name: "Ishaan Verma", rollNo: "3", admissionNo: "A-103" },
  { id: id(4), name: "Aarav Shah", rollNo: "4", admissionNo: "A-104" },
];
// The dev school's 4-A (supabase/seed.sql), where the spoken request bank said "Kabeer" for Kabir (#1536).
const HEARD: RosterChild[] = [
  { id: id(11), name: "Aarav Test", rollNo: "1", admissionNo: "DEV-001" },
  { id: id(12), name: "Diya Test", rollNo: "2", admissionNo: "DEV-002" },
  { id: id(13), name: "Kabir Test", rollNo: "3", admissionNo: "DEV-003" },
];
const TWO_KABIRS: RosterChild[] = [
  { id: id(13), name: "Kabir Test", rollNo: "3", admissionNo: "DEV-003" },
  { id: id(14), name: "Kabeer Shah", rollNo: "4", admissionNo: "DEV-004" },
];
// The cases of the review of #1544 at 8b0d173.
const DEV_AND_KABIR: RosterChild[] = [
  { id: id(13), name: "Kabir Test", rollNo: "3", admissionNo: "DEV-003" },
  { id: id(15), name: "Dev Shah", rollNo: "5", admissionNo: "DEV-005" },
];
const LONGER_NAMES: RosterChild[] = [
  { id: id(16), name: "Kabir Shah Rao", rollNo: "6", admissionNo: "DEV-006" },
  { id: id(17), name: "Kabeer Shah Khan", rollNo: "7", admissionNo: "DEV-007" },
];
const KUMAR_AND_DSOUZA: RosterChild[] = [
  { id: id(18), name: "Kabir Kumar Shah", rollNo: "8", admissionNo: "DEV-008" },
  { id: id(19), name: "Joel D'Souza", rollNo: "9", admissionNo: "DEV-009" },
];
const VED_AND_RIYA: RosterChild[] = [
  { id: id(20), name: "Ved Shah", rollNo: "10", admissionNo: "DEV-010" },
  { id: id(21), name: "Riya Shah", rollNo: "11", admissionNo: "DEV-011" },
];
const WITH_AN_INITIAL: RosterChild[] = [
  { id: id(22), name: "Kavya A", rollNo: "12", admissionNo: "DEV-012" },
  { id: id(23), name: "Riya Shah", rollNo: "13", admissionNo: "DEV-013" },
];
const SHARED_BY_PART: RosterChild[] = [
  { id: id(24), name: "Joel D'Souza", rollNo: "14", admissionNo: "DEV-014" },
  { id: id(25), name: "Maria Souza", rollNo: "15", admissionNo: "DEV-015" },
  { id: id(26), name: "Mohd.Arif Khan", rollNo: "16", admissionNo: "DEV-016" },
  { id: id(27), name: "Arif Shah", rollNo: "17", admissionNo: "DEV-017" },
];

function registerReads(over: Partial<RegisterReads> = {}) {
  return {
    access: vi.fn(async () => ({ reads: new Set([SEC_4A.id, SEC_4B.id]), takes: new Set([SEC_4A.id, SEC_4B.id]), coversToday: new Set<string>() })),
    roster: vi.fn(async () => ROSTER),
    marks: vi.fn(async () => [] as Awaited<ReturnType<RegisterReads["marks"]>>),
    schoolDay: vi.fn(async () => ({ placed: [], marks: [] })),
    toldOnLeave: vi.fn(async () => [] as string[]),
    ...over,
  } satisfies RegisterReads;
}

const registerTool = (name: string, reads = registerReads()) => tool(registerTools(context([SEC_4A, SEC_4B]), reads), name);

describe("who a name on the register picks out", () => {
  it("finds a child by admission number, roll number, whole name, one of their names or how the name begins", () => {
    expect(matchChild(ROSTER, "A-103")).toEqual({ found: ROSTER[2] });
    expect(matchChild(ROSTER, "roll 2")).toEqual({ found: ROSTER[1] });
    expect(matchChild(ROSTER, "3")).toEqual({ found: ROSTER[2] });
    expect(matchChild(ROSTER, " riya  KAPOOR ")).toEqual({ found: ROSTER[1] });
    expect(matchChild(ROSTER, "Riya")).toEqual({ found: ROSTER[1] });
    expect(matchChild(ROSTER, "Verma")).toEqual({ found: ROSTER[2] });
    expect(matchChild(ROSTER, "Aarav M")).toEqual({ found: ROSTER[0] });
  });

  it("names every child a shared first name fits, and none for a stranger", () => {
    expect(matchChild(ROSTER, "Aarav")).toEqual({ several: [ROSTER[0], ROSTER[3]] });
    expect(matchChild(ROSTER, "Kabir")).toEqual({ none: true });
    expect(matchChild(ROSTER, "  ")).toEqual({ none: true });
  });

  it("finds Kabir Test when the speech service wrote Kabeer, as marks dictation does, and nobody for a name that only looks alike (#1536)", () => {
    expect(matchChild(HEARD, "Kabeer")).toEqual({ found: HEARD[2] });
    expect(matchChild(HEARD, "Kabeer Test")).toEqual({ found: HEARD[2] });
    expect(matchChild(HEARD, "Kabul")).toEqual({ none: true });
  });

  it("asks which child when the name said sounds like two children's names, whichever spelling the speech service chose (#1536)", () => {
    expect(matchChild(TWO_KABIRS, "Kabeer")).toEqual({ several: TWO_KABIRS });
    expect(matchChild(TWO_KABIRS, "Kabir")).toEqual({ several: TWO_KABIRS });
    expect(matchChild(TWO_KABIRS, "Kabeer Shah")).toEqual({ found: TWO_KABIRS[1] });
  });

  it("asks which child when two words of a longer name sound like two children's, and finds Kabir Kumar Shah when Kabeer Kumar is heard", () => {
    expect(matchChild(LONGER_NAMES, "Kabir Shah")).toEqual({ several: LONGER_NAMES });
    expect(matchChild(KUMAR_AND_DSOUZA, "Kabeer Kumar")).toEqual({ found: KUMAR_AND_DSOUZA[0] });
    expect(matchChild(KUMAR_AND_DSOUZA, "Dsouza")).toEqual({ found: KUMAR_AND_DSOUZA[1] });
  });

  it("never takes an admission number said without its dash for a child's name", () => {
    expect(matchChild(DEV_AND_KABIR, "DEV003")).toEqual({ none: true });
  });
});

describe("a name spelt as the speech service heard it, on the register card (#1536)", () => {
  const run = (children: { child: string; status: "present" | "absent" }[], heard: string, roster: RosterChild[]) =>
    registerTool("mark_register", registerReads({ roster: vi.fn(async () => roster) })).run({ section: "4-A", day: "2026-11-04", children }, undefined, { heard });

  it("puts Diya Test and Kabir Test on the card when the teacher says \"Mark Diya and Kabeer absent today\"", async () => {
    const done = await run(
      [
        { child: "Diya", status: "absent" },
        { child: "Kabeer", status: "absent" },
      ],
      "Mark Diya and Kabeer absent today.",
      HEARD,
    );
    expect(done.card?.proposal).toMatchObject({ marks: [{ name: "Diya Test", status: "absent" }, { name: "Kabir Test", status: "absent" }] });
  });

  it("takes a name said as the speech service heard it as naming that child, but not when it sounds like two children", () => {
    expect(saidBy("Mark Diya and Kabeer absent today.", "Kabeer", HEARD[2]!, HEARD)).toBe(true);
    expect(saidBy("Mark Kabeer absent", "Kabeer Shah", TWO_KABIRS[1]!, TWO_KABIRS)).toBe(false);
    expect(saidBy("Mark Kabeer Shah absent", "Kabeer Shah", TWO_KABIRS[1]!, TWO_KABIRS)).toBe(true);
  });

  it("takes \"Mark Dsouza absent\" as naming Joel D'Souza, as finding him does", () => {
    expect(saidBy("Mark Dsouza absent", "Dsouza", KUMAR_AND_DSOUZA[1]!, KUMAR_AND_DSOUZA)).toBe(true);
    expect(saidBy("Mark D'Souza absent", "D'Souza", KUMAR_AND_DSOUZA[1]!, KUMAR_AND_DSOUZA)).toBe(true);
    expect(saidBy("Mark Kabeer Kumar absent", "Kabeer Kumar", KUMAR_AND_DSOUZA[0]!, KUMAR_AND_DSOUZA)).toBe(true);
  });

  it("never takes an everyday word for a child's name: \"Wed\" does not name Ved", () => {
    expect(saidBy("Mark Shah absent on Wed", "Ved Shah", VED_AND_RIYA[0]!, VED_AND_RIYA)).toBe(false);
    expect(saidBy("Mark Ved Shah absent on Wed", "Ved Shah", VED_AND_RIYA[0]!, VED_AND_RIYA)).toBe(true);
  });

  it("never takes an admission number said without its dash for a child's name on the card", () => {
    expect(saidBy("Mark DEV003 absent", "Dev Shah", DEV_AND_KABIR[1]!, DEV_AND_KABIR)).toBe(false);
  });

  it("takes \"Mark Kabeer absent\" as naming Kabir Test when Rahat asks for him as the school writes him, and \"Kabeer's\" or \"Kabeer,Diya\" too", () => {
    const kabir = HEARD[2]!;
    expect(saidBy("Mark Kabeer absent", "Kabir Test", kabir, HEARD)).toBe(true);
    expect(saidBy("Mark Kabeer absent", "Kabir", kabir, HEARD)).toBe(true);
    expect(saidBy("Kabeer's absent today", "Kabeer", kabir, HEARD)).toBe(true);
    expect(saidBy("Kabeer,Diya absent", "Kabeer", kabir, HEARD)).toBe(true);
  });

  it("never takes a lone letter for a child's initial: \"4-A\" or \"a child\" does not name Kavya A", () => {
    const kavya = WITH_AN_INITIAL[0]!;
    expect(saidBy("Mark everyone in 4-A present today", "Kavya A", kavya, WITH_AN_INITIAL)).toBe(false);
    expect(saidBy("Mark a child absent", "Kavya A", kavya, WITH_AN_INITIAL)).toBe(false);
    expect(saidBy("Mark Kavya A absent", "Kavya A", kavya, WITH_AN_INITIAL)).toBe(true);
  });

  it("asks which child when the part of a name said is another child's name too: \"Souza\" with Maria Souza, \"Arif\" with Arif Shah", () => {
    const [joel, , arif] = SHARED_BY_PART as [RosterChild, RosterChild, RosterChild, RosterChild];
    expect(saidBy("Mark Souza absent", "Joel D'Souza", joel, SHARED_BY_PART)).toBe(false);
    expect(saidBy("Mark D'Souza absent", "Joel D'Souza", joel, SHARED_BY_PART)).toBe(true);
    expect(saidBy("Mark D'Souza absent", "Joel", joel, SHARED_BY_PART)).toBe(true);
    expect(saidBy("Mark Arif absent", "Mohd.Arif Khan", arif, SHARED_BY_PART)).toBe(false);
    expect(saidBy("Mark Mohd Arif absent", "Mohd.Arif Khan", arif, SHARED_BY_PART)).toBe(true);
    expect(saidBy("Mark Arif Khan absent", "Mohd.Arif Khan", arif, SHARED_BY_PART)).toBe(true);
  });

  it("asks which child whichever of the two Rahat asked for: \"Souza\" for Maria Souza, \"Arif\" for Arif Shah", () => {
    const [, maria, , arifShah] = SHARED_BY_PART as [RosterChild, RosterChild, RosterChild, RosterChild];
    expect(saidBy("Mark Souza absent", "Maria Souza", maria, SHARED_BY_PART)).toBe(false);
    expect(saidBy("Mark Maria Souza absent", "Maria Souza", maria, SHARED_BY_PART)).toBe(true);
    expect(saidBy("Mark Arif absent", "Arif Shah", arifShah, SHARED_BY_PART)).toBe(false);
    expect(saidBy("Mark Arif Shah absent", "Arif Shah", arifShah, SHARED_BY_PART)).toBe(true);
  });

  it("never takes a short everyday word for a child's name by its sound: \"this week\" does not name Vik Shah, though \"Kabeer\" names Kabir", () => {
    const said: [string, string][] = [
      ["this week", "Vik"], ["das din", "Dass"], ["after the meet", "Mit"], ["full day", "Phool"], ["fool", "Phool"], ["good", "Gud"],
      ["after tea", "Thea"], ["too", "Tu"], ["I wish", "Vish"], ["root", "Ruth"], ["moon", "Mun"], ["teen din", "Tin"], ["on Wed", "Ved"],
    ];
    for (const [words, first] of said) {
      const roster: RosterChild[] = [
        { id: id(30), name: `${first} Shah`, rollNo: "20", admissionNo: "DEV-020" },
        { id: id(31), name: "Riya Shah", rollNo: "21", admissionNo: "DEV-021" },
      ];
      expect(saidBy(`Mark Shah absent ${words}`, `${first} Shah`, roster[0]!, roster), words).toBe(false);
      expect(saidBy(`Mark ${first} Shah absent ${words}`, `${first} Shah`, roster[0]!, roster), words).toBe(true);
    }
    expect(saidBy("Mark Kabeer absent", "Kabir Test", HEARD[2]!, HEARD)).toBe(true);
  });
});

describe("mark_register", () => {
  it("proposes the named marks as a card, with each child's mark before, and writes nothing", async () => {
    const reads = registerReads({ marks: vi.fn(async () => [{ studentId: id(2), day: "2026-11-04", status: "present" as const }]) });
    const done = await registerTool("mark_register", reads).run(
      { section: "4 a", day: "2026-11-04", children: [{ child: "Aarav Mehta", status: "absent" }, { child: "Riya", status: "absent" }] },
      undefined,
    );
    expect(done.card).toEqual({
      tool: "mark_register",
      title: "Mark 4-A's register",
      cannotUndo: false,
      proposal: {
        sectionId: SEC_4A.id,
        section: "4-A",
        day: "2026-11-04",
        marks: [
          { studentId: id(1), name: "Aarav Mehta", rollNo: "1", status: "absent", was: null },
          { studentId: id(2), name: "Riya Kapoor", rollNo: "2", status: "absent", was: "present" },
        ],
      },
    });
    expect(done.output).toEqual({ waiting: CARD_WAITING, children: 2 });
    expect(reads.roster).toHaveBeenCalledWith(expect.anything(), SEC_4A.id, "2026-11-04", "2026-11-04");
  });

  it("leaves a child already so off the card, in roll order, and says who already was", async () => {
    const reads = registerReads({
      marks: vi.fn(async () => [
        { studentId: id(3), day: "2026-11-04", status: "medical_leave" as const },
        { studentId: id(2), day: "2026-11-04", status: "absent" as const },
      ]),
    });
    const done = await registerTool("mark_register", reads).run(
      {
        section: "4-A",
        day: "2026-11-04",
        children: [
          { child: "Aarav Shah", status: "present" },
          { child: "Riya", status: "absent" },
          { child: "roll 1", status: "present" },
          { child: "Ishaan", status: "present" },
        ],
      },
      undefined,
    );
    expect((done.card?.proposal as { marks: { name: string; status: string; was: string | null }[] }).marks.map((m) => [m.name, m.status, m.was])).toEqual([
      ["Aarav Mehta", "present", null],
      ["Ishaan Verma", "present", "medical_leave"],
      ["Aarav Shah", "present", null],
    ]);
    expect(done.output).toMatchObject({ alreadyMarkedSo: ["Riya Kapoor: Absent"] });
  });

  it("marks no Section all at once: each child is named, as the register asks", async () => {
    const none = await registerTool("mark_register").run({ section: "4-A", day: "2026-11-04", children: [] }, undefined);
    expect(none.card).toBeUndefined();
    expect(none.output).toEqual({ notProposed: expect.stringContaining("calls each child's name") });
    expect(tool(registerTools(context()), "mark_register").description).toContain("no marking a whole Section");
    // NextGen's bank, 7 November 2026: "a day's register needs all of 4-B's children named" was untrue.
    expect(tool(registerTools(context()), "mark_register").description).toContain("only the children the person named, one or many: the rest of the Section stays as it is");
  });

  it("asks which child when a name fits several or none, and proposes nothing", async () => {
    const done = await registerTool("mark_register").run(
      { section: "4-A", day: "2026-11-04", children: [{ child: "Aarav", status: "absent" }, { child: "Kabir", status: "absent" }] },
      undefined,
    );
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({
      unclear: [{ asked: "Aarav", children: ["Aarav Mehta (roll 1)", "Aarav Shah (roll 4)"] }, { asked: "Kabir" }],
    });
  });

  it("proposes nothing for a day still to come, a day past the seven, a register already so, or a Section the person does not take", async () => {
    const run = (day: string, reads = registerReads()) =>
      registerTool("mark_register", reads).run({ section: "4-A", day, children: [{ child: "Riya", status: "absent" }] }, undefined);
    expect((await run("2026-11-05")).output).toEqual({ notProposed: expect.stringContaining("has not come yet") });
    expect((await run("2026-10-28")).output).toEqual({ notProposed: expect.stringContaining("from 2026-10-29") });
    expect((await run("2026-10-29")).card).toBeDefined();
    const already = await run("2026-11-04", registerReads({ marks: vi.fn(async () => [{ studentId: id(2), day: "2026-11-04", status: "absent" as const }]) }));
    expect(already.card).toBeUndefined();
    expect(already.line).toBe("Already marked");
    const notTheirs = await run("2026-11-04", registerReads({ access: vi.fn(async () => ({ reads: new Set([SEC_4A.id]), takes: new Set<string>(), coversToday: new Set<string>() })) }));
    expect(notTheirs.card).toBeUndefined();
    expect(notTheirs.output).toEqual({ notProposed: expect.stringContaining("does not take 4-A's attendance") });
    const noSection = await registerTool("mark_register").run({ section: "9-Z", day: "2026-11-04", children: [{ child: "Riya", status: "absent" }] }, undefined);
    expect(noSection.output).toMatchObject({ sections: ["4-A", "4-B"] });
  });
});

describe("the bar and a register someone covers today (#735)", () => {
  // The principal said "I'll do it" on 4-A's teacher's cover request: she takes 4-A's register today alone (#718).
  const covering = () =>
    registerReads({ access: vi.fn(async () => ({ reads: new Set<string>(), takes: new Set<string>(), coversToday: new Set([SEC_4A.id]) })) });
  const mark = (day: string, reads = covering(), section = "4-A") =>
    registerTool("mark_register", reads).run({ section, day, children: [{ child: "Riya", status: "absent" }] }, undefined);
  const read = (from: string, to: string, reads = covering()) =>
    registerTool("section_attendance", reads).run({ section: "4-A", from, to, child: null }, undefined);

  it("proposes today's card for the register they cover, though they don't take it by their role", async () => {
    const done = await mark("2026-11-04");
    expect(done.card).toMatchObject({ tool: "mark_register", proposal: { sectionId: SEC_4A.id, day: "2026-11-04" } });
  });

  it("proposes no card for another day of that register, and says they took it on for today alone", async () => {
    const reads = covering();
    const yesterday = await mark("2026-11-03", reads);
    expect(yesterday.card).toBeUndefined();
    expect(yesterday.line).toBe("Today's register only");
    expect(yesterday.output).toEqual({ notProposed: expect.stringContaining("today's (2026-11-04) and no other day's") });
    expect(reads.roster).not.toHaveBeenCalled();
  });

  it("still refuses a register they neither take nor cover", async () => {
    const other = await mark("2026-11-04", covering(), "4-B");
    expect(other.card).toBeUndefined();
    expect(other.output).toEqual({ notProposed: expect.stringContaining("does not take 4-B's attendance") });
  });

  it("reads that register for today, and refuses a stretch or another day rather than show the days they can't read as empty", async () => {
    expect((await read("2026-11-04", "2026-11-04")).output).toMatchObject({ section: "4-A", day: "2026-11-04" });
    // A stretch that runs past today is read up to today, which is still today alone.
    expect((await read("2026-11-04", "2026-11-06")).output).toMatchObject({ section: "4-A", day: "2026-11-04" });
    const reads = covering();
    const week = await read("2026-11-01", "2026-11-04", reads);
    expect(week.output).toEqual({ notAllowed: expect.stringContaining("read today's (2026-11-04)") });
    expect(week.line).toBe("Today's register only");
    expect(reads.marks).not.toHaveBeenCalled();
  });

  it("asks the database for today's covers and keeps today's alone", async () => {
    const db = createMockSupabase({
      responses: {
        "rpc.sections_in_scope_list": (calls) => ({ data: (calls[0]!.args[0] as { p_code: string }).p_code === "attendance.see" ? [SEC_4B.id] : [] }),
        "rpc.schools_i_admin": { data: [] },
        "rpc.registers_i_cover": {
          data: [
            { section_id: SEC_4A.id, day: "2026-11-04" },
            { section_id: SEC_4B.id, day: "2026-11-05" },
          ],
        },
      },
    });
    const ctx = { ...context([SEC_4A, SEC_4B]), db: db as unknown as ServerSupabase };
    const access = await REAL_REGISTER_READS.access(ctx);
    expect(access).toEqual({ reads: new Set([SEC_4B.id]), takes: new Set(), coversToday: new Set([SEC_4A.id]) });
    expect(db.callsFor("rpc.registers_i_cover")).toHaveLength(1);
  });

  it("takes the registers the database says the person keeps, not every Section the attendance tick reaches (audit F-046)", async () => {
    const db = createMockSupabase({
      responses: {
        "rpc.sections_in_scope_list": (calls) => ({ data: (calls[0]!.args[0] as { p_code: string }).p_code === "attendance.mark" ? [SEC_4A.id, SEC_4B.id] : [] }),
        "rpc.registers_i_keep": { data: [SEC_4A.id] },
        "rpc.schools_i_admin": { data: [] },
        "rpc.registers_i_cover": { data: [] },
      },
    });
    const ctx = { ...context([SEC_4A, SEC_4B]), db: db as unknown as ServerSupabase };
    const access = await REAL_REGISTER_READS.access(ctx);
    // The tick still lets the person read both registers; they take only the one they keep.
    expect(access).toEqual({ reads: new Set([SEC_4A.id, SEC_4B.id]), takes: new Set([SEC_4A.id]), coversToday: new Set() });
  });

  it("surfaces a failed read of the covers as an error, never as no cover", async () => {
    const db = createMockSupabase({ responses: { "rpc.registers_i_cover": { error: { message: "boom", code: "XX000" } } } });
    const ctx = { ...context([SEC_4A, SEC_4B]), db: db as unknown as ServerSupabase };
    await expect(REAL_REGISTER_READS.access(ctx)).rejects.toThrow();
  });
});

describe("mark_register takes only children the person named (#631)", () => {
  const all = (status: "present" | "absent") => ROSTER.map((c) => ({ child: c.name, status }));
  const run = (children: { child: string; status: "present" | "absent" }[], heard: string) =>
    registerTool("mark_register").run({ section: "4-A", day: "2026-11-04", children }, undefined, { heard });

  it("refuses a card filled from the Section's list when the person asked for everyone", async () => {
    const done = await run(all("present"), "Mark everyone in 4-A present today");
    expect(done.card).toBeUndefined();
    expect(done.line).toBe("Not named by the person");
    expect(done.output).toMatchObject({
      notProposed: expect.stringContaining("calls each child's name"),
      notNamedByThem: ["Aarav Mehta", "Riya Kapoor", "Ishaan Verma", "Aarav Shah"],
    });
  });

  it("refuses everyone else as well: the rest are named by nobody", async () => {
    const done = await run([...ROSTER.slice(0, 3).map((c) => ({ child: c.name, status: "present" as const })), { child: "roll 4", status: "absent" }], "Roll 4 is absent, mark the rest present");
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ notNamedByThem: ["Aarav Mehta", "Riya Kapoor", "Ishaan Verma"] });
  });

  it("proposes the card when the person named each child, as they named them, earlier in the chat too", async () => {
    const named = await run([{ child: "Riya", status: "absent" }, { child: "Ishaan Verma", status: "absent" }], "Riya and Ishaan are absent today");
    expect(named.card).toBeDefined();
    const byRoll = await run([{ child: "roll 1", status: "present" }, { child: "A-104", status: "absent" }], "Roll no. 1 present, A-104 absent");
    expect(byRoll.card).toBeDefined();
    const everyChild = await run(all("present"), "Which Aarav?\nAarav Mehta, Riya, Ishaan and Aarav Shah are all present");
    expect(everyChild.card).toBeDefined();
  });

  it("can't find a Devanagari name in the roster's spelling, so then refuses only the whole Section", async () => {
    const some = await run([{ child: "Riya", status: "absent" }], "रिया आज अनुपस्थित है");
    expect(some.card).toBeDefined();
    const whole = await run(all("present"), "4-A में सबको आज उपस्थित कर दो");
    expect(whole.card).toBeUndefined();
    expect(whole.line).toBe("Not named by the person");
  });

  it("is not asked outside a chat: a run with no turn proposes as before", async () => {
    const done = await registerTool("mark_register").run({ section: "4-A", day: "2026-11-04", children: all("present") }, undefined);
    expect(done.card).toBeDefined();
  });

  it("does not take a name two children share as naming either of them", async () => {
    const done = await run(all("present"), "Mark Aarav Mehta, Riya Kapoor and Ishaan Verma present; everyone else present");
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ notNamedByThem: ["Aarav Shah"] });
    const bySurname = await run([{ child: "Aarav Shah", status: "absent" }], "Shah is absent today");
    expect(bySurname.card).toBeDefined();
  });

  it("finds a child by words of the name that pick them out, a roll number or an admission number, never a part of a word", () => {
    const [mehta, riya, ishaan, shah] = ROSTER as [RosterChild, RosterChild, RosterChild, RosterChild];
    expect(saidBy("Mark Riya absent", "Riya", riya, ROSTER)).toBe(true);
    expect(saidBy("Mark Aarav absent", "Aarav Mehta", mehta, ROSTER)).toBe(false);
    expect(saidBy("Mark Aarav Mehta absent", "Aarav Mehta", mehta, ROSTER)).toBe(true);
    expect(saidBy("Mehta is absent", "Aarav Mehta", mehta, ROSTER)).toBe(true);
    expect(saidBy("roll 4 absent", "roll 4", shah, ROSTER)).toBe(true);
    expect(saidBy("roll 41 absent", "roll 4", shah, ROSTER)).toBe(false);
    expect(saidBy("Mark A-103 absent", "A-103", ishaan, ROSTER)).toBe(true);
    expect(saidBy("Mark A-101 absent", "A-103", ishaan, ROSTER)).toBe(false);
    expect(saidBy("Mark Riyaan absent", "Riya", riya, ROSTER)).toBe(false);
    expect(saidBy("Mark everyone in 4-A present today", "A-102", riya, ROSTER)).toBe(false);
    expect(namedByNobody("Mark everyone present", [{ asked: "Riya", child: riya }], ROSTER, false)).toEqual(["Riya Kapoor"]);
    expect(namedByNobody("सब उपस्थित", [{ asked: "Riya", child: riya }], ROSTER, false)).toEqual([]);
  });
});

describe("section_attendance", () => {
  const run = (input: { from: string; to: string; child?: string | null; section?: string }, reads = registerReads()) =>
    registerTool("section_attendance", reads).run({ section: input.section ?? "4-A", from: input.from, to: input.to, child: input.child ?? null }, undefined);

  it("reads one day: each child's mark or not marked yet, with the totals", async () => {
    const reads = registerReads({
      marks: vi.fn(async () => [
        { studentId: id(1), day: "2026-11-04", status: "absent" as const },
        { studentId: id(2), day: "2026-11-04", status: "present" as const },
        { studentId: id(3), day: "2026-11-04", status: "approved_leave" as const },
      ]),
    });
    const read = await run({ from: "2026-11-04", to: "2026-11-04" }, reads);
    expect(read.output).toEqual({
      section: "4-A",
      day: "2026-11-04",
      totals: { present: 1, absent: 1, onLeave: 1, notMarkedYet: 1, children: 4 },
      children: [
        { name: "Aarav Mehta", rollNo: "1", attendance: "Absent" },
        { name: "Riya Kapoor", rollNo: "2", attendance: "Present" },
        { name: "Ishaan Verma", rollNo: "3", attendance: "Approved leave" },
        { name: "Aarav Shah", rollNo: "4", attendance: "Not marked yet" },
      ],
      toldOnLeave: [],
    });
  });

  it("names the children the school was told are on leave that day, unless the register marks them present", async () => {
    const toldOnLeave = vi.fn(async () => [id(4), id(1), id(2), "someone-not-placed-here"]);
    const reads = registerReads({
      toldOnLeave,
      marks: vi.fn(async () => [
        { studentId: id(1), day: "2026-11-04", status: "absent" as const },
        // Came in after all: not away, so not named.
        { studentId: id(2), day: "2026-11-04", status: "present" as const },
      ]),
    });
    const read = await run({ from: "2026-11-04", to: "2026-11-04" }, reads);
    expect(toldOnLeave).toHaveBeenCalledWith(expect.anything(), SEC_4A.id, "2026-11-04");
    expect(read.output).toMatchObject({ toldOnLeave: ["Aarav Mehta", "Aarav Shah"] });
    // One child asked for: only that child is named.
    expect((await run({ from: "2026-11-04", to: "2026-11-04", child: "Riya" }, reads)).output).toMatchObject({ toldOnLeave: [] });
    // A stretch of days reads the register alone.
    toldOnLeave.mockClear();
    await run({ from: "2026-11-02", to: "2026-11-04" }, reads);
    expect(toldOnLeave).not.toHaveBeenCalled();
  });

  it("reads a stretch of days: each child's days and the dates they were away, up to today", async () => {
    const marks = vi.fn(async () => [
      { studentId: id(1), day: "2026-10-06", status: "absent" as const },
      { studentId: id(1), day: "2026-10-05", status: "absent" as const },
      { studentId: id(1), day: "2026-10-07", status: "present" as const },
      { studentId: id(2), day: "2026-10-05", status: "medical_leave" as const },
    ]);
    const read = await run({ from: "2026-10-01", to: "2026-12-31", child: "Aarav M" }, registerReads({ marks }));
    expect(marks).toHaveBeenCalledWith(expect.anything(), SEC_4A.id, "2026-10-01", "2026-11-04");
    expect(read.output).toEqual({
      section: "4-A",
      from: "2026-10-01",
      to: "2026-11-04",
      daysTaken: 3,
      children: [{ name: "Aarav Mehta", rollNo: "1", present: 1, absent: 2, absentOn: ["2026-10-05", "2026-10-06"], onLeave: 0, leaveOn: [] }],
    });
  });

  it("names the days the register was taken over a month or less (#616)", async () => {
    // "Taken on 3 days, from Monday 2 to Friday 6 November" read as if all five had a register.
    const marks = vi.fn(async () => [
      { studentId: id(1), day: "2026-11-04", status: "present" as const },
      { studentId: id(1), day: "2026-11-02", status: "absent" as const },
      { studentId: id(2), day: "2026-11-02", status: "present" as const },
      { studentId: id(2), day: "2026-11-03", status: "present" as const },
    ]);
    const week = await run({ from: "2026-11-02", to: "2026-11-06", child: null }, registerReads({ marks }));
    expect(week.output).toMatchObject({ from: "2026-11-02", to: "2026-11-04", daysTaken: 3, takenOn: ["2026-11-02", "2026-11-03", "2026-11-04"] });
    // A longer stretch gives the count alone, to keep the read short.
    const long = await run({ from: "2026-10-01", to: "2026-11-04", child: null }, registerReads({ marks }));
    expect(long.output).not.toHaveProperty("takenOn");
  });

  it("says plainly when the person does not see the Section's attendance, never an empty register", async () => {
    const reads = registerReads({ access: vi.fn(async () => ({ reads: new Set([SEC_4B.id]), takes: new Set<string>(), coversToday: new Set<string>() })) });
    const read = await run({ from: "2026-11-04", to: "2026-11-04" }, reads);
    expect(read.output).toEqual({ notAllowed: expect.stringContaining("4-A") });
    expect(reads.marks).not.toHaveBeenCalled();
    // The school's admin reads every Section's.
    const admin = registerReads({ access: vi.fn(async () => ({ reads: "all" as const, takes: new Set<string>(), coversToday: new Set<string>() })) });
    expect((await run({ from: "2026-11-04", to: "2026-11-04" }, admin)).output).toMatchObject({ section: "4-A" });
  });

  it("refuses days the wrong way round, too many, or still to come, and asks which child when a name fits two", async () => {
    expect((await run({ from: "2026-11-04", to: "2026-11-01" })).output).toEqual({ notRead: expect.stringContaining("before the first") });
    expect((await run({ from: "2025-01-01", to: "2026-11-04" })).output).toEqual({ notRead: expect.stringContaining("366") });
    expect((await run({ from: "2026-11-05", to: "2026-11-06" })).output).toEqual({ notRead: expect.stringContaining("has not come yet") });
    expect((await run({ from: "2026-11-04", to: "2026-11-04", child: "Aarav" })).output).toMatchObject({ children: ["Aarav Mehta (roll 1)", "Aarav Shah (roll 4)"] });
  });
});

describe("school_attendance", () => {
  it("counts each Section the person sees on the day, with the school's totals", async () => {
    const reads = registerReads({
      access: vi.fn(async () => ({ reads: new Set([SEC_4A.id]), takes: new Set<string>(), coversToday: new Set<string>() })),
      schoolDay: vi.fn(async () => ({
        placed: [
          { sectionId: SEC_4A.id, studentId: id(1) },
          { sectionId: SEC_4A.id, studentId: id(2) },
          { sectionId: SEC_4B.id, studentId: id(3) },
        ],
        marks: [
          { sectionId: SEC_4A.id, studentId: id(1), status: "absent" as const },
          { sectionId: SEC_4B.id, studentId: id(3), status: "absent" as const },
        ],
      })),
    });
    const read = await registerTool("school_attendance", reads).run({ day: "2026-11-04" }, undefined);
    expect(read.output).toEqual({
      day: "2026-11-04",
      sections: [{ section: "4-A", present: 0, absent: 1, onLeave: 0, notMarkedYet: 1, children: 2 }],
      totals: { present: 0, absent: 1, onLeave: 0, notMarkedYet: 1, children: 2 },
    });
    const none = registerReads({ access: vi.fn(async () => ({ reads: new Set<string>(), takes: new Set<string>(), coversToday: new Set<string>() })) });
    expect((await registerTool("school_attendance", none).run({ day: "2026-11-04" }, undefined)).output).toEqual({ notAllowed: expect.any(String) });
    expect((await registerTool("school_attendance").run({ day: "2026-11-05" }, undefined)).output).toEqual({ notRead: expect.stringContaining("has not come yet") });
  });
});
