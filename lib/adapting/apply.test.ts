import { describe, expect, it } from "vitest";
import { planBody, planNow, type PlanCase } from "@/app/team/[school]/plan/plan-view";
import { salaryLayoutProposal } from "./proposals";
import { APPLY_WORDS, batchForCase, countAfter, stillByHand, type Application, type PlanVersion } from "./apply";

/**
 * Applying the week-two plan (A12, part 2): only the version carrying the
 * heads' go-ahead, only while the case still says exactly what it says, one
 * application at a time; the rulebook carries no word of who backs a line;
 * and the count names everything that does not match.
 */

const person = (id: string, name: string, role: string) => ({ id, full_name: name, role, role_plural: null, removed_at: null });
const source = (id: string, personId: string | null, over: Record<string, unknown> = {}) => ({ id, person_id: personId, removed_at: null, ...over });
const finding = (id: string, sourceId: string, sentence: string, over: Record<string, unknown> = {}) => ({
  id,
  source_id: sourceId,
  sentence,
  outcome: "written_down",
  place: null,
  gap_why: null,
  owner_answer: null,
  // A gap in these fixtures has had the team's check (A17) unless a test says otherwise.
  library_mark: over.outcome === "gap" ? "new" : null,
  library_found: over.outcome === "gap" ? "Nothing like it in Rahat." : null,
  same_as: null,
  struck_at: null,
  ...over,
});

const sheet = salaryLayoutProposal([["Employee Name", "Basic", "Net Pay"]], "excel");
if (!sheet.ok) throw new Error("the salary sheet should read");

const base = (): PlanCase => ({
  schoolName: "Sunrise School",
  people: [
    person("p1", "Asha Rao", "Class teacher"),
    person("p2", "Meena Iyer", "Class teacher"),
    person("p3", "Ravi Das", "Class teacher"),
    person("p4", "Sunil Verma", "Class teacher"),
    person("p5", "Mr Gupta", "Accountant"),
  ],
  sources: [source("s1", "p1"), source("s2", "p2"), source("s3", "p3"), source("s5", "p5"), source("doc", null)],
  findings: [
    finding("f1", "s1", "The leave form is not used."),
    finding("f2", "s2", "Nobody uses the leave form.", { same_as: "f1" }),
    finding("f3", "s3", "The leave form is skipped.", { same_as: "f1" }),
    finding("f5", "s5", "Payslips are prepared outside Rahat."),
    finding("f6", "doc", "The pass mark is 40 percent.", { outcome: "fits", place: "setting.pass_mark_percent" }),
    finding("f7", "doc", "Mrs Rao is the exam in-charge.", { outcome: "fits", place: "responsibilities" }),
    finding("f8", "s1", "Attendance is taken every period.", { outcome: "gap", gap_why: "A register for every period.", owner_answer: "not_planned" }),
  ],
  contradictions: [],
  links: [],
  proposals: [
    { id: "r1", source_id: "doc", kind: "salary_sheet", body: sheet.proposal, checked_at: "2026-11-26T00:00:00Z", added_at: "2026-11-26T00:00:00Z", removed_at: null },
    // Not checked against the file: not in the plan, so not applied.
    { id: "r2", source_id: "doc", kind: "salary_sheet", body: sheet.proposal, checked_at: null, added_at: "2026-11-27T00:00:00Z", removed_at: null },
  ],
});

const LINES = { finance: ["Mr Gupta"], access: ["Mr Gupta in Accounts will be able to see every employee's payslip"] };

/** The case's plan as version n, with the go-ahead or not. */
const version = (c: PlanCase, n: number, goAhead: boolean, lines = LINES): PlanVersion => ({
  id: `v${n}`,
  version_no: n,
  body: JSON.parse(JSON.stringify(planBody(planNow(c, "2026-11-27", lines)))),
  go_ahead_at: goAhead ? "2026-11-27T10:00:00Z" : null,
});

describe("what applying the plan writes", () => {
  it("takes the version with the go-ahead, made again from the case today, and writes its rulebook, Finance and checked readings", () => {
    const c = base();
    const answer = batchForCase(c, [version(c, 1, false), version(c, 2, true)], [], "2026-11-28");
    expect(answer).toEqual({
      ok: true,
      batch: {
        planId: "v2",
        version: 2,
        rulebook: [
          { place: "responsibilities", words: "Mrs Rao is the exam in-charge.", forKind: null, forCode: null },
          { place: "setting.pass_mark_percent", words: "The pass mark is 40 percent.", forKind: null, forCode: null },
          { place: "procedure", words: "The leave form is not used.", forKind: null, forCode: null },
          { place: "procedure", words: "Payslips are prepared outside Rahat.", forKind: null, forCode: null },
        ],
        finance: ["Mr Gupta"],
        readings: [{ id: "r1", kind: "salary_sheet", body: sheet.proposal }],
      },
    });
    // The rulebook carries no word of who backs a line, though the plan says three Class teachers do.
    const rules = answer.ok ? answer.batch.rulebook.map((r) => r.words).join(" ") : "";
    expect(rules).not.toMatch(/Class teachers? say|Accountant/);
    // What Rahat does not do yet is not a rule.
    expect(rules).not.toContain("every period");
  });

  it("makes no rule of a sentence that is nothing but spaces", () => {
    const c = base();
    c.findings = [...c.findings, finding("f11", "doc", "  ", { outcome: "written_down" })];
    const answer = batchForCase(c, [version(c, 1, true)], [], "2026-11-28");
    expect(answer.ok && answer.batch.rulebook.every((r) => r.words.trim() !== "")).toBe(true);
    expect(answer.ok && answer.batch.rulebook.length).toBe(4);
  });

  it("applies nothing without a go-ahead, while a plan stands applied, or once the case says something else", () => {
    const c = base();
    expect(batchForCase(c, [version(c, 1, false)], [], "2026-11-28")).toEqual({ ok: false, why: APPLY_WORDS.noGoAhead });

    const plans = [version(c, 1, true)];
    const standing: Application[] = [{ id: "a1", plan_id: "v1", put_back_at: null }];
    expect(batchForCase(c, plans, standing, "2026-11-28")).toEqual({ ok: false, why: APPLY_WORDS.applied(1) });
    // Once put back, it may be applied again.
    expect(batchForCase(c, plans, [{ ...standing[0]!, put_back_at: "2026-11-28T09:00:00Z" }], "2026-11-28").ok).toBe(true);

    // A finding struck since the go-ahead, a reading set aside, a new finding: the heads agreed to something else.
    const struck = base();
    struck.findings = struck.findings.map((f) => (f.id === "f5" ? { ...f, struck_at: "2026-11-28T01:00:00Z" } : f));
    const setAside = base();
    setAside.proposals = setAside.proposals.map((p) => (p.id === "r1" ? { ...p, removed_at: "2026-11-28T01:00:00Z" } : p));
    const added = base();
    added.findings = [...added.findings, finding("f9", "doc", "Assembly is at 7:45.")];
    for (const changed of [struck, setAside, added]) {
      expect(batchForCase(changed, plans, [], "2026-11-28")).toEqual({ ok: false, why: APPLY_WORDS.changed(1) });
    }
    // The owner's own lines are the version's: Finance is whoever that version names.
    const named = batchForCase(c, [version(c, 1, true, { finance: ["Mr Gupta", "Ms Kapoor"], access: [] })], [], "2026-11-28");
    expect(named.ok && named.batch.finance).toEqual(["Mr Gupta", "Ms Kapoor"]);
  });

  it("never applies a version the heads could not have agreed to: unreadable, not ready, or with a choice still open", () => {
    const c = base();
    expect(batchForCase(c, [{ ...version(c, 1, true), body: { nonsense: true } }], [], "2026-11-28")).toEqual({ ok: false, why: APPLY_WORDS.cannotRead(1) });
    const noFinance = { ...version(c, 1, true, { finance: [], access: [] }) };
    expect(batchForCase(c, [noFinance], [], "2026-11-28")).toEqual({ ok: false, why: APPLY_WORDS.notReady(1) });
    const open = base();
    open.findings = [...open.findings, finding("f10", "s2", "The leave form is used.")];
    open.contradictions = [{ id: "x1", what: "Whether the leave form is used.", chosen_finding_id: null, chosen_at: null }];
    open.links = [
      { contradiction_id: "x1", finding_id: "f1" },
      { contradiction_id: "x1", finding_id: "f10" },
    ];
    expect(batchForCase(open, [version(open, 1, true)], [], "2026-11-28")).toEqual({ ok: false, why: APPLY_WORDS.openChoices(1) });
  });

  it("writes into the rulebook only the account the heads chose where the school said two things", () => {
    const c = base();
    c.findings = [...c.findings, finding("f10", "s4", "The leave form is used every time.")];
    c.sources = [...c.sources, source("s4", "p4")];
    c.contradictions = [{ id: "x1", what: "Whether the leave form is used.", chosen_finding_id: "f10", chosen_at: "2026-11-27T09:00:00Z" }];
    c.links = [
      { contradiction_id: "x1", finding_id: "f1" },
      { contradiction_id: "x1", finding_id: "f10" },
    ];
    const answer = batchForCase(c, [version(c, 1, true)], [], "2026-11-28");
    expect(answer.ok && answer.batch.rulebook.filter((r) => r.place === "procedure").map((r) => r.words)).toEqual([
      "Payslips are prepared outside Rahat.",
      "The leave form is used every time.",
    ]);
  });
});

describe("the count once the batch is in", () => {
  const good = {
    sections: { inRahat: 24, inList: 24 },
    staff: { inRahat: 62, inList: 62 },
    children: { inRahat: 1010, inList: 1010 },
    sectionsWithoutClassTeacher: [],
    finance: { on: true, canSignIn: ["Mr Gupta"] },
  };

  it("matches when the school's Rahat holds what its lists say, every Section has a Class teacher and Finance has someone who can sign in", () => {
    expect(countAfter(good)).toEqual({ ...good, matches: true, lines: [] });
  });

  it("names everything that does not match, in plain words", () => {
    const counted = countAfter({
      sections: { inRahat: 23, inList: 24 },
      staff: { inRahat: 61, inList: 62 },
      children: { inRahat: 1, inList: 2 },
      sectionsWithoutClassTeacher: ["8-B", "9-A"],
      finance: { on: true, canSignIn: [] },
    });
    expect(counted.matches).toBe(false);
    expect(counted.lines).toEqual([
      "Rahat holds 23 Sections; the school's student list has 24.",
      "Rahat holds 61 staff; the school's staff list has 62.",
      "Rahat holds 1 child; the school's student list has 2.",
      "2 Sections have no Class teacher: 8-B, 9-A.",
      "Nobody in Finance can sign in yet.",
    ]);
    expect(countAfter({ ...good, sectionsWithoutClassTeacher: ["8-B"], finance: { on: false, canSignIn: [] } }).lines).toEqual([
      "Section 8-B has no Class teacher.",
      "Finance is not switched on.",
    ]);
  });

  it("counts nothing against a list the school did not hand over", () => {
    const counted = countAfter({ ...good, staff: { inRahat: 5, inList: null }, children: { inRahat: 0, inList: null } });
    expect(counted).toMatchObject({ matches: true, lines: [] });
  });

  it("names each reading the plan does not set up yet once, in the plan's order, and never the lists or the calendar it loads, nor a timetable it put in", () => {
    const reading = (id: string, kind: string) => ({ id, kind, body: {} });
    const left = { timetable: true };
    expect(stillByHand([reading("a", "staff_list"), reading("b", "student_list"), reading("c", "calendar")], left)).toEqual([]);
    const both = [reading("a", "salary_sheet"), reading("b", "staff_list"), reading("c", "timetable"), reading("d", "calendar"), reading("e", "timetable")];
    expect(stillByHand(both, left)).toEqual(["the timetable", "the salary sheet's columns"]);
    expect(stillByHand(both, { timetable: false })).toEqual(["the salary sheet's columns"]);
  });
});
