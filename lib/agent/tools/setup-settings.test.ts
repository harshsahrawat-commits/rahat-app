import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type SchoolSettings } from "@/lib/settings/registry";
import type { Details, Guide } from "../changes/setup-settings";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import { setupSettingsTools, type SetupSettingsReads } from "./setup-settings";
import type { AnyRahatTool } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ADMIN: StaffWho = { admin: true, codes: ["setup.school"] };
const TEACHER: StaffWho = { admin: false, codes: ["attendance.take"] };
const ctxFor = (who: StaffWho): StaffToolContext => ({ db: {} as ServerSupabase, userId: "user-sharma", schoolId: uid(1), slug: "dev-school", today: "2026-11-05", sections: async () => [], who });

const CLASSES = [
  { id: uid(10), name: "Nursery" },
  { id: uid(11), name: "Class I" },
  { id: uid(12), name: "Class II" },
];
const DETAILS: Details = { name: "Dev School (local only)", board: "CBSE", udise: null };
const GUIDE: Guide = { timings: "7:45 am to 2 pm.", first_day: "", uniform: "", contacts: "" };

function reads(over: { settings?: Partial<SchoolSettings>; classes?: { id: string; name: string }[]; details?: Details | null; guide?: Guide } = {}): SetupSettingsReads {
  return {
    settings: vi.fn(async () => ({ ...DEFAULT_SETTINGS, ...over.settings })),
    classes: vi.fn(async () => over.classes ?? CLASSES),
    details: vi.fn(async () => (over.details === undefined ? DETAILS : over.details)),
    guide: vi.fn(async () => over.guide ?? GUIDE),
  };
}

const named = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;
const run = (tools: AnyRahatTool[], name: string, input: unknown) => named(tools, name).run(named(tools, name).input.parse(input), undefined);
const asAdmin = (r: SetupSettingsReads = reads()) => setupSettingsTools(ctxFor(ADMIN), r);

const SET = { do: "class_word", classWord: null, renameClasses: null, sectionWord: null, passMark: null, name: null, board: null, udise: null };
const WRITE = { timings: null, first_day: null, uniform: null, contacts: null };

describe("Rahat's School set-up, settings and the welcome guide", () => {
  it("is the admin's: anyone else gets no card", async () => {
    const tools = setupSettingsTools(ctxFor(TEACHER), reads());
    for (const [name, input] of [
      ["school_settings", {}],
      ["change_school_settings", { ...SET, do: "pass_mark", passMark: 33 }],
      ["write_welcome_guide", { ...WRITE, uniform: "Grey and white." }],
    ] as const) {
      const out = await run(tools, name, input);
      expect(out.card, name).toBeUndefined();
      expect(out.output, name).toMatchObject({ notForThisPerson: expect.stringContaining("admin") });
    }
  });

  it("reads the settings, the details and the guide as their pages hold them", async () => {
    expect((await run(asAdmin(), "school_settings", {})).output).toEqual({
      wordForClass: "Class",
      wordForSection: "Section",
      passMark: "None set: no pass line is shown",
      school: { name: "Dev School (local only)", board: "CBSE", udise: "None written" },
      welcomeGuide: { "School timings": "7:45 am to 2 pm.", "The first day": "Not written yet", Uniform: "Not written yet", "Whom to contact": "Not written yet" },
    });
  });

  it("proposes a new word for Class, renaming the Classes named with the old one unless told not to", async () => {
    const out = await run(asAdmin(), "change_school_settings", { ...SET, classWord: "Grade" });
    expect(out.card).toMatchObject({
      tool: "set_class_word",
      title: 'Call each year of school "Grade"',
      cannotUndo: false,
      proposal: { from: "Class", to: "Grade", renameClasses: true, renames: [{ id: uid(11), from: "Class I", to: "Grade I" }, { id: uid(12), from: "Class II", to: "Grade II" }] },
    });
    expect((await run(asAdmin(), "change_school_settings", { ...SET, classWord: "Grade", renameClasses: false })).card?.proposal).toMatchObject({ renameClasses: false });
    expect((await run(asAdmin(), "change_school_settings", { ...SET, classWord: "Class" })).output).toMatchObject({ notProposed: "The school's word for Class is Class already." });
    // A clash is said before the card, as the page says it before the save.
    const clash = reads({ classes: [...CLASSES, { id: uid(13), name: "Grade I" }] });
    expect((await run(asAdmin(clash), "change_school_settings", { ...SET, classWord: "Grade" })).output).toMatchObject({ notProposed: expect.stringContaining("already a Class called Grade I") });
    expect((await run(asAdmin(clash), "change_school_settings", { ...SET, classWord: "Grade", renameClasses: false })).card).toMatchObject({ tool: "set_class_word" });
    const long = reads({ classes: [{ id: uid(11), name: `Class ${"X".repeat(40)}` }] });
    expect((await run(asAdmin(long), "change_school_settings", { ...SET, classWord: "Standard" })).output).toMatchObject({ notProposed: expect.stringContaining("too long") });
  });

  it("proposes the word for Section and the pass mark, set or removed", async () => {
    expect((await run(asAdmin(), "change_school_settings", { ...SET, do: "section_word", sectionWord: "Division" })).card).toMatchObject({ tool: "set_section_word", title: 'Call each subdivision "Division"', proposal: { from: "Section", to: "Division" } });
    expect((await run(asAdmin(), "change_school_settings", { ...SET, do: "section_word", sectionWord: "Section" })).output).toMatchObject({ notProposed: expect.stringContaining("already") });
    expect((await run(asAdmin(), "change_school_settings", { ...SET, do: "pass_mark", passMark: 33 })).card).toMatchObject({ tool: "set_pass_mark", title: "Set the pass mark to 33%", proposal: { from: null, to: 33 } });
    const set = reads({ settings: { passMarkPercent: 33 } });
    expect((await run(asAdmin(set), "change_school_settings", { ...SET, do: "pass_mark", passMark: null })).card).toMatchObject({ title: "Remove the pass mark", proposal: { from: 33, to: null } });
    expect((await run(asAdmin(), "change_school_settings", { ...SET, do: "pass_mark", passMark: null })).output).toMatchObject({ notProposed: "The school has no pass mark already." });
    expect(() => named(asAdmin(), "change_school_settings").input.parse({ ...SET, do: "pass_mark", passMark: 0 })).toThrow();
  });

  it("proposes the school's details as the page stores them, and refuses ones it would refuse", async () => {
    const out = await run(asAdmin(), "change_school_settings", { ...SET, do: "details", udise: "0914 0100 105" });
    expect(out.card).toMatchObject({ tool: "set_school_details", proposal: { name: "Dev School (local only)", board: "CBSE", udise: "09140100105", before: DETAILS } });
    expect((await run(asAdmin(), "change_school_settings", { ...SET, do: "details", board: "" })).card?.proposal).toMatchObject({ board: null });
    expect((await run(asAdmin(), "change_school_settings", { ...SET, do: "details", udise: "12345" })).output).toMatchObject({ notProposed: expect.stringContaining("11 digits") });
    expect((await run(asAdmin(), "change_school_settings", { ...SET, do: "details", board: "CBSE" })).output).toMatchObject({ notProposed: "Those are the school's details already." });
  });

  it("proposes the welcome guide's parts, keeping the ones not given", async () => {
    const out = await run(asAdmin(), "write_welcome_guide", { ...WRITE, uniform: "  Grey shirt, navy trousers; from the school shop.  " });
    expect(out.card).toMatchObject({ tool: "save_welcome_guide", title: "Write the welcome guide", cannotUndo: false, proposal: { timings: "7:45 am to 2 pm.", uniform: "Grey shirt, navy trousers; from the school shop.", before: GUIDE } });
    expect((await run(asAdmin(), "write_welcome_guide", { ...WRITE, timings: "" })).card?.proposal).toMatchObject({ timings: "" });
    expect((await run(asAdmin(), "write_welcome_guide", { ...WRITE, timings: "7:45 am to 2 pm." })).output).toMatchObject({ notProposed: "That is how the welcome guide reads already." });
    expect((await run(asAdmin(), "write_welcome_guide", { ...WRITE, contacts: "x".repeat(2100) })).output).toMatchObject({ notProposed: expect.stringContaining("Whom to contact is longer") });
  });
});
