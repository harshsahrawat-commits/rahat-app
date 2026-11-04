import { createAnthropic } from "@ai-sdk/anthropic";
import { describe, expect, it, vi } from "vitest";
import { RAHAT_BAR_MODEL } from "@/lib/ai-models";
import type { DatedCalendar } from "@/lib/calendar/days";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { runLoop } from "../loop";
import { CALENDAR_SPAN, calendarTools, type CalendarReads } from "./calendar";
import { childrenTools, whereInWords, type ChildReads } from "./children";
import { findSection, readSessionSections, staffToolContext, type ServerSupabase, type StaffToolContext } from "./context";
import { diaryTools } from "./diary";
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
    schoolId: "school-dev",
    today: "2026-11-04",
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
    const ctx = staffToolContext(db as unknown as ServerSupabase, "school-dev", "2026-11-04");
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
    ...over,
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

  it("says when the school has no calendar for the dates", async () => {
    const done = await tool(calendarTools(context(), reads([])), "school_calendar").run({ from: "2026-11-04", to: "2026-11-05" }, undefined);
    expect(done.output).toMatchObject({ entries: [], closedDays: [], note: expect.stringContaining("no calendar") });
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

describe("add_to_diary", () => {
  const diary = () => tool(diaryTools(context()), "add_to_diary");

  it("proposes a promise as a card and writes nothing, telling the model nothing has changed", async () => {
    const done = await diary().run({ words: "  Call Aarav's mother ", dueOn: "2026-11-06" }, undefined);
    expect(done.card).toEqual({ tool: "add_to_diary", title: "Add to your diary", proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" }, cannotUndo: false });
    expect(done.output).toEqual({ waiting: CARD_WAITING });
    expect(done.line).toBe("Card waiting: add to diary");
    expect(diary().does).toBe("draft");
  });

  it("proposes a note with no day, and one due today", async () => {
    expect((await diary().run({ words: "Aarav's mother prefers calls after 5", dueOn: null }, undefined)).card?.proposal).toEqual({
      words: "Aarav's mother prefers calls after 5",
      dueOn: null,
    });
    expect((await diary().run({ words: "Check the fee list", dueOn: "2026-11-04" }, undefined)).card).toBeDefined();
  });

  it("proposes nothing for a day that has passed, or no words, and says why", async () => {
    const past = await diary().run({ words: "Call Aarav's mother", dueOn: "2026-11-03" }, undefined);
    expect(past.card).toBeUndefined();
    expect(past.output).toEqual({ notProposed: expect.stringContaining("today is 2026-11-04") });
    const empty = await diary().run({ words: "   ", dueOn: null }, undefined);
    expect(empty.card).toBeUndefined();
    expect(empty.line).toBe("Nothing to propose");
  });

  it("takes a date as YYYY-MM-DD or null", () => {
    const input = diary().input;
    expect(input.safeParse({ words: "Call", dueOn: null }).success).toBe(true);
    expect(input.safeParse({ words: "Call", dueOn: "Friday" }).success).toBe(false);
  });
});

describe("the registry", () => {
  it("offers every member of staff the same tools, by name, each with a valid name and a description", () => {
    const one = staffTools(context()).map((t) => t.name);
    const other = staffTools(context([])).map((t) => t.name);
    expect(one).toEqual(["add_to_diary", "find_child", "school_calendar", "section_children"]);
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
    expect(body.tools?.map((t) => t.name)).toEqual(["add_to_diary", "find_child", "school_calendar", "section_children"]);
    const calendar = body.tools!.find((t) => t.name === "school_calendar")!;
    expect(calendar.input_schema.properties.from.type).toBe("string");
    expect(calendar.input_schema.properties.to.type).toBe("string");
    const diary = body.tools!.find((t) => t.name === "add_to_diary")!;
    expect(Object.keys(diary.input_schema.properties)).toEqual(["words", "dueOn"]);
  });
});
