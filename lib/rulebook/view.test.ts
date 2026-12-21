import { describe, expect, it } from "vitest";
import { checkRuleWords, ruleForChoices, rulebookView, whoForFromRows, type RulebookRow } from "./view";
import { RULEBOOK_WORDS as W } from "./words";

/**
 * School rules as the page shows them (audit F-045, Harsh's answer a of 8
 * December 2026). Which lines a person reads is the database's answer,
 * proven in the RLS suite ("the school rules for each person ..."); here,
 * how the lines the read returned are shown: under the plan's headings, and
 * for the admin with who each is for, the words as agreed and the lines
 * taken out. whoForFromRows is compared with school_who_for() on a real
 * database in lib/adapting/apply-db.integration.test.ts.
 */

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const OFFICE = "kkkkkkkk-0000-4000-8000-000000000001";
const TEACHERS = "kkkkkkkk-0000-4000-8000-000000000002";

const line = (id: string, place: string, words: string, more: Partial<RulebookRow> = {}): RulebookRow => ({
  id,
  place,
  words,
  applied_words: words,
  for_kind: null,
  for_code: null,
  changed_at: null,
  removed_at: null,
  ...more,
});

const leaveAhead = line("r1", "leave", "Apply for leave two days ahead");
const fees = line("r2", "procedure", "The office collects fees in the first week", { for_kind: OFFICE });
const passMark = line("r3", "setting.pass_mark_percent", "The pass mark is 40%");
const oldRule = line("r4", "procedure", "Late slips go to the Class teacher", { removed_at: "2026-12-09T05:00:00Z" });
const approvers = line("r5", "procedure", "Approve leave within a day", { for_code: "leave_approver" });

const whoFor = { kinds: [{ id: OFFICE, name: "Office" }, { id: TEACHERS, name: "Teacher" }], responsibilities: [{ code: "leave_approver", name: "Leave approver" }] };
const kindNames = new Map([
  [OFFICE, "Office"],
  [TEACHERS, "Teacher"],
]);

describe("School rules for a member of staff", () => {
  it("shows Mr Dev (teacher; Maths, Class 6) 'Apply for leave two days ahead', a line for everyone, under the plan's own heading", () => {
    expect(rulebookView([leaveAhead], null)).toEqual([
      { heading: "Staff leave", lines: [{ id: "r1", words: "Apply for leave two days ahead", applied: null, forWho: "everyone", forLine: null, forName: null, takenOut: null }] },
    ]);
  });

  it("shows only what his read returned, so the office's fees line his read leaves out is not on his page", () => {
    const words = rulebookView([leaveAhead, passMark], null).flatMap((p) => p.lines.map((l) => l.words));
    expect(words).toEqual(["Apply for leave two days ahead", "The pass mark is 40%"]);
    expect(words).not.toContain("The office collects fees in the first week");
  });

  it("never shows a member of staff a line taken out, even if one reached the page", () => {
    expect(rulebookView([oldRule], null)).toEqual([]);
  });

  it("shows Mrs Das (office) the fees line, and nobody but the admin who a line is for", () => {
    expect(rulebookView([fees], null)).toEqual([
      { heading: W.procedures, lines: [{ id: "r2", words: "The office collects fees in the first week", applied: null, forWho: `kind:${OFFICE}`, forLine: null, forName: null, takenOut: null }] },
    ]);
  });

  it("puts the headings in the plan's order: Rahat's places, then the settings, then how the school does things", () => {
    expect(rulebookView([fees, passMark, leaveAhead], null).map((p) => p.heading)).toEqual(["Staff leave", "Settings", W.procedures]);
  });
});

describe("School rules for the admin", () => {
  it("shows Mrs Rao (admin) every line, the one taken out included, each saying who it is for", () => {
    const view = rulebookView([leaveAhead, fees, oldRule, approvers], { whoFor, kindNames });
    expect(view.flatMap((p) => p.lines.map((l) => [l.words, l.forLine, l.takenOut]))).toEqual([
      ["Apply for leave two days ahead", "For: Everyone.", null],
      ["The office collects fees in the first week", "For: Office.", null],
      ["Late slips go to the Class teacher", "For: Everyone.", "Taken out on 9 December 2026. Only you see it."],
      ["Approve leave within a day", "For: Leave approver.", null],
    ]);
  });

  it("keeps the words as agreed beside a line she corrected", () => {
    const corrected = line("r6", "leave", "Apply for leave three days ahead", { applied_words: "Apply for leave two days ahead", changed_at: "2026-12-10T05:00:00Z" });
    expect(rulebookView([corrected], { whoFor, kindNames })[0]!.lines[0]!.applied).toBe("Apply for leave two days ahead");
  });

  it("still names a kind of account the school has since retired, and says so of a responsibility it no longer has", () => {
    const retired = "kkkkkkkk-0000-4000-8000-000000000009";
    const view = rulebookView(
      [line("r7", "procedure", "Drivers sign in at the gate", { for_kind: retired }), line("r8", "procedure", "Report a bus late", { for_code: "transport_in_charge" })],
      { whoFor, kindNames: new Map([...kindNames, [retired, "Driver"]]) },
    );
    expect(view[0]!.lines.map((l) => l.forLine)).toEqual(["For: Driver.", `For: ${W.unknownWho}.`]);
    // The For box names the retired kind too, as the one choice outside the lists.
    expect(view[0]!.lines.map((l) => l.forName)).toEqual(["Driver", W.unknownWho]);
  });

  it("offers her everyone, then the school's kinds in use, then the responsibilities", () => {
    expect(ruleForChoices(whoFor)).toEqual([
      { value: "everyone", label: "Everyone" },
      { value: `kind:${OFFICE}`, label: "Office" },
      { value: `kind:${TEACHERS}`, label: "Teacher" },
      { value: "code:leave_approver", label: "Leave approver" },
    ]);
  });
});

describe("what a rule can be for, from the rows the admin reads", () => {
  it("lists the kinds in use by name and the responsibilities, the school's own word winning, one it stopped using and another school's left out", () => {
    const other = "aaaaaaaa-0000-4000-8000-000000000002";
    const made = whoForFromRows(
      [
        { id: TEACHERS, name: "Teacher", status: "active" },
        { id: OFFICE, name: "Office", status: "active" },
        { id: "kkkkkkkk-0000-4000-8000-000000000003", name: "Driver", status: "retired" },
        { id: "kkkkkkkk-0000-4000-8000-000000000004", name: "Draft", status: "draft" },
      ],
      [
        { code: "class_teacher", label: "Class teacher", sort_order: 1, archived_at: null, school_id: null },
        { code: "leave_approver", label: "Leave approver", sort_order: 2, archived_at: null, school_id: null },
        { code: "leave_approver", label: "Leave sanctioning officer", sort_order: 2, archived_at: null, school_id: SCHOOL },
        { code: "exam_in_charge", label: "Exam in charge", sort_order: 3, archived_at: "2026-12-01T00:00:00Z", school_id: SCHOOL },
        { code: "exam_in_charge", label: "Exam in charge", sort_order: 3, archived_at: null, school_id: null },
        { code: "bus_in_charge", label: "Bus in charge", sort_order: null, archived_at: null, school_id: other },
      ],
      SCHOOL,
    );
    expect(made).toEqual({
      kinds: [
        { id: OFFICE, name: "Office" },
        { id: TEACHERS, name: "Teacher" },
      ],
      responsibilities: [
        { code: "class_teacher", name: "Class teacher" },
        { code: "leave_approver", name: "Leave sanctioning officer" },
      ],
    });
  });
});

describe("a corrected rule's words", () => {
  it("are trimmed, and refused when empty or longer than the rulebook holds", () => {
    expect(checkRuleWords("  Apply three days ahead.  ")).toEqual({ ok: true, words: "Apply three days ahead." });
    expect(checkRuleWords("   ")).toEqual({ ok: false, error: W.errors.empty });
    expect(checkRuleWords(42)).toEqual({ ok: false, error: W.errors.empty });
    expect(checkRuleWords("x".repeat(2001))).toEqual({ ok: false, error: W.errors.tooLong });
    expect(checkRuleWords("x".repeat(2000)).ok).toBe(true);
  });
});
