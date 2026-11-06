import { describe, expect, it, vi } from "vitest";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import { setupTools, type SetupClass, type SetupReads, type SetupSection, type SetupSession } from "./setup";
import type { AnyRahatTool } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ADMIN: StaffWho = { admin: true, codes: ["setup.school"] };
const PRINCIPAL: StaffWho = { admin: false, codes: ["pupils.admit", "attendance.take"] };
const ctxFor = (who: StaffWho): StaffToolContext => ({ db: {} as ServerSupabase, userId: "user-sharma", schoolId: "school-dev", slug: "dev-school", today: "2026-11-04", sections: async () => [], who });

const NOW: SetupSession = {
  id: uid(26),
  name: "2026-27",
  startsOn: "2026-04-01",
  endsOn: "2027-03-31",
  current: true,
  terms: [
    { id: uid(61), name: "Term I", startsOn: "2026-04-01", endsOn: "2026-09-30" },
    { id: uid(62), name: "Term II", startsOn: "2026-10-01", endsOn: "2027-03-31" },
  ],
  hasSections: true,
  hasSubjects: true,
};
const NEXT: SetupSession = { id: uid(27), name: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-31", current: false, terms: [], hasSections: false, hasSubjects: false };
const CLASSES: SetupClass[] = [
  { id: uid(1), name: "Nursery", shortName: "Nursery", standardLevel: -2 },
  { id: uid(4), name: "Class IV", shortName: "4", standardLevel: 4 },
  { id: uid(8), name: "Class VIII", shortName: "8", standardLevel: 8 },
];
const SECTIONS: SetupSection[] = [
  { id: uid(41), classId: uid(4), name: null, capacity: 30 },
  { id: uid(81), classId: uid(8), name: "A", capacity: 35 },
];

function reads(over: Partial<SetupReads> = {}): SetupReads {
  return {
    sessions: vi.fn(async () => [NEXT, NOW]),
    classes: vi.fn(async () => CLASSES),
    sections: vi.fn(async () => SECTIONS),
    classHasSections: vi.fn(async () => false),
    ...over,
  };
}

const named = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;
const run = (tools: AnyRahatTool[], name: string, input: unknown) => named(tools, name).run(named(tools, name).input.parse(input), undefined);
const asAdmin = (r: SetupReads = reads()) => setupTools(ctxFor(ADMIN), r);

const SESSION = { do: "add", session: null, name: null, startsOn: null, endsOn: null };
const TERM = { do: "add", session: null, term: null, name: null, startsOn: null, endsOn: null };
const KLASS = { do: "add", className: null, name: null, shortName: null, yearOfSchool: null, after: null };
const SECTION = { do: "add", session: null, className: null, section: null, name: null, noName: false, seats: null, firstSectionName: null };

describe("Rahat's School set-up, part 1", () => {
  it("reads the school's structure: sessions, terms, Classes and the session's Sections", async () => {
    const out = await run(asAdmin(), "school_structure", { session: null });
    expect(out.output).toMatchObject({
      sessions: [{ name: "2027-28" }, { name: "2026-27", current: true, terms: ["Term I: 1 Apr 2026 to 30 Sept 2026", "Term II: 1 Oct 2026 to 31 Mar 2027"] }],
      classes: [
        { name: "Nursery", yearOfSchool: "3 years before Class I, such as Nursery", sections: [] },
        { name: "Class IV", sections: ["Class IV (30 seats)"] },
        { name: "Class VIII", sections: ["8-A (35 seats)"] },
      ],
      sectionsAreFor: "2026-27",
    });
  });

  it("is the admin's: anyone else is told so, with no card", async () => {
    const tools = setupTools(ctxFor(PRINCIPAL), reads());
    for (const [name, input] of [
      ["school_structure", { session: null }],
      ["change_session", { ...SESSION, name: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-31" }],
      ["change_term", TERM],
      ["change_class", KLASS],
      ["change_section", SECTION],
    ] as const) {
      const out = await run(tools, name, input);
      expect(out.line, name).toBe("Not this person's work");
      expect(out.card, name).toBeUndefined();
    }
  });

  it("proposes adding, changing, making current and removing a session", async () => {
    const added = await run(asAdmin(), "change_session", { ...SESSION, name: "2028-29", startsOn: "2028-04-01", endsOn: "2029-03-31" });
    expect(added.card).toMatchObject({ tool: "add_session", title: "Add the session 2028-29", cannotUndo: false });
    expect((await run(asAdmin(), "change_session", { ...SESSION, name: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-31" })).line).toBe("Already there");
    const edited = await run(asAdmin(), "change_session", { ...SESSION, do: "edit", session: "2027-28", endsOn: "2028-03-15" });
    expect(edited.card?.proposal).toMatchObject({ sessionId: uid(27), name: "2027-28", endsOn: "2028-03-15", before: { endsOn: "2028-03-31" } });
    const current = await run(asAdmin(), "change_session", { ...SESSION, do: "make_current", session: "2027-28" });
    expect(current.card).toMatchObject({ tool: "make_session_current", proposal: { fromId: uid(26), fromName: "2026-27" }, cannotUndo: false });
    expect((await run(asAdmin(), "change_session", { ...SESSION, do: "make_current", session: "2026-27" })).line).toBe("Already current");
    expect((await run(asAdmin(), "change_session", { ...SESSION, do: "remove", session: "2026-27" })).line).toBe("It is current");
    const removed = await run(asAdmin(), "change_session", { ...SESSION, do: "remove", session: "2027-28" });
    expect(removed.card).toMatchObject({ tool: "remove_session", cannotUndo: true });
  });

  it("proposes a term in the current session by default", async () => {
    const out = await run(asAdmin(), "change_term", { ...TERM, name: "Term III", startsOn: "2027-01-01", endsOn: "2027-03-31" });
    expect(out.card).toMatchObject({ tool: "add_term", title: "Add Term III to 2026-27", proposal: { sessionId: uid(26) } });
    expect((await run(asAdmin(), "change_term", { ...TERM, do: "edit", term: "term ii", name: "Term 2" })).card?.proposal).toMatchObject({ termId: uid(62), name: "Term 2", before: { name: "Term II" } });
    expect((await run(asAdmin(), "change_term", { ...TERM, do: "remove", term: "Term IV" })).output).toMatchObject({ terms: ["Term I", "Term II"] });
  });

  it("proposes a Class added, changed, moved and removed", async () => {
    expect((await run(asAdmin(), "change_class", { ...KLASS, name: "Playgroup", shortName: "PG" })).line).toBe("Which year?");
    const added = await run(asAdmin(), "change_class", { ...KLASS, name: "Playgroup", shortName: "PG", yearOfSchool: -3, after: "start" });
    expect(added.card?.proposal).toEqual({ name: "Playgroup", shortName: "PG", level: -3, after: "start", afterName: null });
    expect((await run(asAdmin(), "change_class", { ...KLASS, name: "Class 4", shortName: "4", yearOfSchool: 4 })).line).toBe("Already there");

    const edited = await run(asAdmin(), "change_class", { ...KLASS, do: "edit", className: "8", shortName: "VIII" });
    expect(edited.card?.proposal).toMatchObject({ classId: uid(8), shortName: "VIII", level: 8, before: { shortName: "8" } });

    const moved = await run(asAdmin(), "change_class", { ...KLASS, do: "move", className: "Class VIII", after: "Nursery" });
    expect(moved.card?.proposal).toMatchObject({ order: [uid(1), uid(8), uid(4)], before: [uid(1), uid(4), uid(8)], afterName: "Nursery" });
    expect((await run(asAdmin(), "change_class", { ...KLASS, do: "move", className: "Class IV", after: "Nursery" })).line).toBe("Nothing to change");

    expect((await run(asAdmin(reads({ classHasSections: vi.fn(async () => true) })), "change_class", { ...KLASS, do: "remove", className: "Class IV" })).line).toBe("Sections hold it");
    expect((await run(asAdmin(), "change_class", { ...KLASS, do: "remove", className: "Nursery" })).card).toMatchObject({ tool: "remove_class", cannotUndo: true });
  });

  it("proposes a Section, naming a Class's one unnamed Section first", async () => {
    expect((await run(asAdmin(), "change_section", { ...SECTION, className: "Class IV", name: "B" })).line).toBe("Name the first one?");
    const added = await run(asAdmin(), "change_section", { ...SECTION, className: "Class IV", name: "B", seats: 35, firstSectionName: "A" });
    expect(added.card).toMatchObject({ tool: "add_section", title: "Add 4-B to 2026-27", proposal: { name: "B", capacity: 35, unnamed: { id: uid(41), capacity: 30 }, nameForUnnamed: "A" } });
    expect((await run(asAdmin(), "change_section", { ...SECTION, className: "Class VIII", name: "a" })).line).toBe("Already there");
    expect((await run(asAdmin(), "change_section", { ...SECTION, className: "Class VIII", noName: true })).line).toBe("Needs a name");

    const edited = await run(asAdmin(), "change_section", { ...SECTION, do: "edit", section: "8a", seats: 40 });
    expect(edited.card?.proposal).toMatchObject({ sectionId: uid(81), name: "A", capacity: 40, before: { capacity: 35 } });
    expect((await run(asAdmin(), "change_section", { ...SECTION, do: "remove", section: "Class IV" })).card).toMatchObject({ tool: "remove_section", proposal: { label: "Class IV" }, cannotUndo: true });
    expect((await run(asAdmin(), "change_section", { ...SECTION, do: "remove", section: "9-A" })).line).toBe("Which Section?");
  });
});
