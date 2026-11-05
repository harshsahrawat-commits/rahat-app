import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type SchoolSettings } from "@/lib/settings/registry";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion, fieldsOf } from "./index";
import { SETUP_WORDS } from "./setup-run";
import {
  classWordChange,
  detailsChange,
  guideChange,
  passMarkChange,
  sectionWordChange,
  SETUP_SETTINGS_CHANGES,
  type ClassWordSet,
  type Details,
  type DetailsSet,
  type Guide,
  type GuideSave,
} from "./setup-settings";
import { setupSettingsRuntimes, type SetupSettingsActions, type SetupSettingsNow } from "./setup-settings-run";
import { TICKED } from "./spec";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };
const SCHOOL = uid(1);

const CLASSES = [
  { id: uid(10), name: "Nursery" },
  { id: uid(11), name: "Class I" },
  { id: uid(12), name: "Class II" },
  { id: uid(14), name: "Class IV" },
];
const GRADES = CLASSES.map((c) => ({ ...c, name: c.name.replace(/^Class /, "Grade ") }));
const RENAMES = CLASSES.slice(1).map((c) => ({ id: c.id, from: c.name, to: c.name.replace(/^Class /, "Grade ") }));
const CLASS_WORD: ClassWordSet = { schoolId: SCHOOL, from: "Class", to: "Grade", renameClasses: true, renames: RENAMES };
const BEFORE: Details = { name: "Dev School (local only)", board: "CBSE", udise: null };
const DETAILS: DetailsSet = { schoolId: SCHOOL, before: BEFORE, name: "Dev Public School", board: "CBSE", udise: "0914-0100-105" };
const EMPTY: Guide = { timings: "", first_day: "", uniform: "", contacts: "" };
const GUIDE: GuideSave = { schoolId: SCHOOL, before: EMPTY, ...EMPTY, timings: "7:45 am to 2 pm.", contacts: "The office: 011 2345 6789, 8 am to 3 pm." };

function actions(over: Partial<SetupSettingsActions> = {}): SetupSettingsActions {
  return {
    saveClassWord: vi.fn(async () => ({ ok: true as const, id: uid(91), renamed: 3 })),
    saveSectionWord: vi.fn(async () => ({ ok: true as const, id: uid(92) })),
    savePassMark: vi.fn(async () => ({ ok: true as const, id: uid(93) })),
    removePassMark: vi.fn(async () => ({ ok: true as const })),
    saveSchoolDetails: vi.fn(async () => ({ ok: true as const, id: SCHOOL })),
    saveWelcomeGuide: vi.fn(async () => ({ ok: true as const })),
    ...over,
  };
}
function now(over: { settings?: Partial<SchoolSettings>; classes?: { id: string; name: string }[]; details?: Details | null; guide?: Guide } = {}): SetupSettingsNow {
  return {
    settings: vi.fn(async () => ({ ...DEFAULT_SETTINGS, ...over.settings })),
    classes: vi.fn(async () => over.classes ?? CLASSES),
    details: vi.fn(async () => (over.details === undefined ? BEFORE : over.details)),
    guide: vi.fn(async () => over.guide ?? EMPTY),
  };
}

describe("School set-up's cards for settings and the welcome guide", () => {
  it("are the changes Rahat knows, each with its own server half", () => {
    for (const spec of SETUP_SETTINGS_CHANGES) {
      expect(changeSpec(spec.tool), spec.tool).toBe(spec);
      expect(changeRuntime(spec.tool), spec.tool).not.toBeNull();
    }
    expect(SETUP_SETTINGS_CHANGES).toHaveLength(5);
  });

  it("read what each one does", () => {
    expect(classWordChange.lines(CLASS_WORD)).toEqual([
      "The school's word for Class becomes Grade (it is Class now)",
      'School set-up and the staff screens say "Grade" where they said "Class". "Class teacher" keeps its name.',
      "3 Classes are renamed: Class I to Grade I, …, Class IV to Grade IV.",
    ]);
    expect(classWordChange.lines({ ...CLASS_WORD, renameClasses: false })[2]).toBe("The Classes keep their names, such as Class I.");
    expect(sectionWordChange.lines({ schoolId: SCHOOL, from: "Section", to: "Division" })).toEqual(["The school's word for Section becomes Division (it is Section now)", "Labels such as 4-A stay as they are."]);
    expect(passMarkChange.lines({ schoolId: SCHOOL, from: null, to: 33 })[0]).toBe("The pass mark becomes 33%");
    expect(passMarkChange.lines({ schoolId: SCHOOL, from: 33, to: null })[0]).toBe("Remove the pass mark (it is 33% now)");
    expect(detailsChange.lines(DETAILS)).toEqual(["The school's name becomes Dev Public School", "Parents see the school's name.", "The UDISE code becomes 09140100105"]);
    expect(guideChange.lines(GUIDE)).toEqual([
      "School timings: 7:45 am to 2 pm.",
      "Whom to contact: The office: 011 2345 6789, 8 am to 3 pm.",
      "New families read the guide after their first sign-in, as it is once saved.",
    ]);
  });

  it("open the page's own boxes in Edit, and refuse an edit the page would refuse or that changes nothing", () => {
    expect(fieldsOf(classWordChange, CLASS_WORD).map((f) => f.key)).toEqual(["renameClasses"]);
    expect(fieldsOf(classWordChange, { ...CLASS_WORD, renameClasses: false, renames: [] })).toEqual([]);
    expect(editedVersion(classWordChange, CLASS_WORD, { renameClasses: "" })).toMatchObject({ renameClasses: false });
    expect(draftFrom(classWordChange, CLASS_WORD)).toEqual({ renameClasses: TICKED });

    const mark = { schoolId: SCHOOL, from: 33, to: 40 };
    expect(editedVersion(passMarkChange, mark, { to: "35" })).toMatchObject({ to: 35 });
    expect(editedVersion(passMarkChange, mark, { to: "" })).toMatchObject({ to: null });
    expect(editedVersion(passMarkChange, mark, { to: "33" })).toBeNull();
    expect(editedVersion(passMarkChange, mark, { to: "120" })).toBeNull();

    expect(editedVersion(detailsChange, DETAILS, { name: "Dev Public School", board: "", udise: "123" })).toBeNull();
    expect(editedVersion(detailsChange, DETAILS, { name: BEFORE.name, board: "CBSE", udise: "" })).toBeNull();
    expect(editedVersion(detailsChange, DETAILS, { name: BEFORE.name, board: "", udise: "" })).toMatchObject({ board: null });

    expect(editedVersion(guideChange, GUIDE, { timings: "", first_day: "", uniform: "", contacts: "" })).toBeNull();
    expect(editedVersion(guideChange, GUIDE, { timings: "x".repeat(2001), first_day: "", uniform: "", contacts: "" })).toBeNull();
  });

  it("carry out each one through the page's own action", async () => {
    const a = actions();
    const r = setupSettingsRuntimes(a, now());
    expect(await r.set_class_word!.carryOut(CLASS_WORD, CTX)).toMatchObject({ ok: true, summary: "The school's word for Class is Grade, and 3 Classes were renamed" });
    expect(a.saveClassWord).toHaveBeenCalledWith("dev-school", "Grade", { renameClasses: true });
    await r.set_section_word!.carryOut({ schoolId: SCHOOL, from: "Section", to: "Division" }, CTX);
    expect(a.saveSectionWord).toHaveBeenCalledWith("dev-school", "Division");
    await r.set_pass_mark!.carryOut({ schoolId: SCHOOL, from: null, to: 33 }, CTX);
    expect(a.savePassMark).toHaveBeenCalledWith("dev-school", "33");
    await setupSettingsRuntimes(a, now({ settings: { passMarkPercent: 33 } })).set_pass_mark!.carryOut({ schoolId: SCHOOL, from: 33, to: null }, CTX);
    expect(a.removePassMark).toHaveBeenCalledWith("dev-school");
    await r.set_school_details!.carryOut(DETAILS, CTX);
    expect(a.saveSchoolDetails).toHaveBeenCalledWith("dev-school", { name: "Dev Public School", board: "CBSE", udise: "0914-0100-105" });
    await r.save_welcome_guide!.carryOut(GUIDE, CTX);
    expect(a.saveWelcomeGuide).toHaveBeenCalledWith("dev-school", { ...EMPTY, timings: "7:45 am to 2 pm.", contacts: "The office: 011 2345 6789, 8 am to 3 pm." });
  });

  it("carry out a card only on what it showed", async () => {
    const a = actions();
    const changed = { ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince };
    expect(await setupSettingsRuntimes(a, now({ settings: { termForClass: "Standard" } })).set_class_word!.carryOut(CLASS_WORD, CTX)).toEqual(changed);
    // A Class added since would be renamed too, so the card no longer shows what happens.
    expect(await setupSettingsRuntimes(a, now({ classes: [...CLASSES, { id: uid(15), name: "Class V" }] })).set_class_word!.carryOut(CLASS_WORD, CTX)).toEqual(changed);
    expect(await setupSettingsRuntimes(a, now({ settings: { termForSection: "Division" } })).set_section_word!.carryOut({ schoolId: SCHOOL, from: "Section", to: "Division" }, CTX)).toEqual(changed);
    expect(await setupSettingsRuntimes(a, now({ settings: { passMarkPercent: 40 } })).set_pass_mark!.carryOut({ schoolId: SCHOOL, from: 33, to: 35 }, CTX)).toEqual(changed);
    expect(await setupSettingsRuntimes(a, now({ details: { ...BEFORE, board: "ICSE" } })).set_school_details!.carryOut(DETAILS, CTX)).toEqual(changed);
    expect(await setupSettingsRuntimes(a, now({ guide: { ...EMPTY, uniform: "Grey and white." } })).save_welcome_guide!.carryOut(GUIDE, CTX)).toEqual(changed);
    expect(a.saveClassWord).not.toHaveBeenCalled();
    expect(a.saveSectionWord).not.toHaveBeenCalled();
    expect(a.savePassMark).not.toHaveBeenCalled();
    expect(a.saveSchoolDetails).not.toHaveBeenCalled();
    expect(a.saveWelcomeGuide).not.toHaveBeenCalled();
  });

  it("undo the word for Class, renaming back exactly the Classes it renamed, unless anything changed since", async () => {
    const a = actions();
    const done = await setupSettingsRuntimes(a, now()).set_class_word!.carryOut(CLASS_WORD, CTX);
    const card = { undoWith: (done as { undoWith: unknown }).undoWith } as never;
    expect(await setupSettingsRuntimes(a, now({ settings: { termForClass: "Grade" }, classes: GRADES })).set_class_word!.undo(card, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.saveClassWord).toHaveBeenLastCalledWith("dev-school", "Class", { renameClasses: true });
    for (const since of [now({ settings: { termForClass: "Standard" }, classes: GRADES }), now({ settings: { termForClass: "Grade" }, classes: [...GRADES, { id: uid(15), name: "Grade V" }] })]) {
      const b = actions();
      expect(await setupSettingsRuntimes(b, since).set_class_word!.undo(card, CTX)).toEqual({ ok: true, outcome: "changed_since" });
      expect(b.saveClassWord).not.toHaveBeenCalled();
    }
    // Without renaming, only the word goes back, whatever the Classes are called.
    const kept = await setupSettingsRuntimes(a, now()).set_class_word!.carryOut({ ...CLASS_WORD, renameClasses: false }, CTX);
    const c = actions();
    expect(await setupSettingsRuntimes(c, now({ settings: { termForClass: "Grade" } })).set_class_word!.undo({ undoWith: (kept as { undoWith: unknown }).undoWith } as never, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(c.saveClassWord).toHaveBeenCalledWith("dev-school", "Class", { renameClasses: false });
  });

  it("undo the word for Section, the pass mark, the details and the guide, unless they changed since", async () => {
    const a = actions();
    const at = (u: Record<string, unknown>) => ({ undoWith: u }) as never;
    expect(await setupSettingsRuntimes(a, now({ settings: { termForSection: "Division" } })).set_section_word!.undo(at({ schoolId: SCHOOL, from: "Section", to: "Division" }), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.saveSectionWord).toHaveBeenCalledWith("dev-school", "Section");
    expect(await setupSettingsRuntimes(a, now({ settings: { passMarkPercent: 33 } })).set_pass_mark!.undo(at({ schoolId: SCHOOL, from: null, to: 33 }), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removePassMark).toHaveBeenCalledWith("dev-school");
    expect(await setupSettingsRuntimes(a, now()).set_pass_mark!.undo(at({ schoolId: SCHOOL, from: 33, to: null }), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.savePassMark).toHaveBeenCalledWith("dev-school", "33");
    expect(await setupSettingsRuntimes(a, now({ settings: { passMarkPercent: 40 } })).set_pass_mark!.undo(at({ schoolId: SCHOOL, from: null, to: 33 }), CTX)).toEqual({ ok: true, outcome: "changed_since" });

    const after = { name: "Dev Public School", board: "CBSE", udise: "0914-0100-105" };
    const stored = { name: "Dev Public School", board: "CBSE", udise: "09140100105" };
    expect(await setupSettingsRuntimes(a, now({ details: stored })).set_school_details!.undo(at({ schoolId: SCHOOL, now: after, before: BEFORE }), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.saveSchoolDetails).toHaveBeenCalledWith("dev-school", { name: BEFORE.name, board: "CBSE", udise: "" });
    expect(await setupSettingsRuntimes(a, now({ details: { ...stored, board: null } })).set_school_details!.undo(at({ schoolId: SCHOOL, now: after, before: BEFORE }), CTX)).toEqual({ ok: true, outcome: "changed_since" });

    const written = { ...EMPTY, timings: "7:45 am to 2 pm." };
    expect(await setupSettingsRuntimes(a, now({ guide: written })).save_welcome_guide!.undo(at({ schoolId: SCHOOL, now: written, before: EMPTY }), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.saveWelcomeGuide).toHaveBeenLastCalledWith("dev-school", EMPTY);
    expect(await setupSettingsRuntimes(a, now({ guide: { ...written, uniform: "Grey." } })).save_welcome_guide!.undo(at({ schoolId: SCHOOL, now: written, before: EMPTY }), CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await setupSettingsRuntimes(a, now()).save_welcome_guide!.undo(at({}), CTX)).toEqual({ ok: false, words: SETUP_WORDS.lost });
  });

  it("pass the page's own refusal on", async () => {
    const a = actions({ saveClassWord: vi.fn(async () => ({ ok: false as const, error: "There is already a Class called Grade I." })) });
    expect(await setupSettingsRuntimes(a, now()).set_class_word!.carryOut(CLASS_WORD, CTX)).toMatchObject({ ok: false, words: expect.stringContaining("There is already a Class called Grade I.") });
  });
});
