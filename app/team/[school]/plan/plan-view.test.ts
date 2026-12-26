import { describe, expect, it } from "vitest";
import { planText } from "@/lib/adapting/plan";
import { salaryLayoutProposal } from "@/lib/adapting/proposals";
import { choicesView, cleanGoAheadFrom, headsLine, cleanLines, gapsView, planBody, proceduresView, planInputFrom, planNow, procedureHolders, ruleForChoices, rulesView, samePlan, savedPlan, versionsView, type PlanCase } from "./plan-view";

/**
 * The week-two plan's page, read from a school's case (A11): only what the
 * case still stands by goes in, a role backs a line only by N1's rule (never
 * a name), the owner is asked only what the plan waits on, and only the
 * newest version takes a check or a go-ahead.
 */

const person = (id: string, name: string, role: string, over: Record<string, unknown> = {}) => ({ id, full_name: name, role, role_plural: null, removed_at: null, ...over });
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

const base = (): PlanCase => ({
  schoolName: "Sunrise School",
  people: [
    person("p1", "Asha Rao", "Class teacher"),
    person("p2", "Meena Iyer", "Class teacher"),
    person("p3", "Ravi Das", "Class teacher"),
    person("p4", "Sunil Verma", "Class teacher"),
    person("p6", "Neha Sen", "Class teacher"),
    person("p5", "Mr Gupta", "Accountant"),
  ],
  sources: [source("s1", "p1"), source("s2", "p2"), source("s3", "p3"), source("s5", "p5"), source("doc", null)],
  findings: [
    finding("f1", "s1", "The leave form is not used."),
    finding("f2", "s2", "Nobody uses the leave form.", { same_as: "f1" }),
    finding("f3", "s3", "The leave form is skipped.", { same_as: "f1" }),
    finding("f5", "s5", "Payslips are prepared outside Rahat."),
  ],
  contradictions: [],
  links: [],
  proposals: [],
});

const lines = { finance: ["Mr Gupta"], access: [] };

describe("the plan made from the case", () => {
  it("backs a line by a role at least three hold, with a count, and never by the one Accountant", () => {
    const { plan, ready } = planNow(base(), "2026-11-28", lines);
    expect(ready).toBe(true);
    expect(plan.procedures).toEqual([
      { text: "The leave form is not used.", whoSays: "Three Class teachers say" },
      { text: "Payslips are prepared outside Rahat.", whoSays: null },
    ]);
    const text = planText(plan);
    for (const name of ["Asha", "Meena", "Ravi", "Sunil", "Neha", "Accountant"]) expect(text).not.toContain(name);
  });

  it("leaves out what the case no longer stands by: struck findings, removed sources and what someone taken off said", () => {
    const c = base();
    c.findings = [...c.findings, finding("f9", "s9", "Struck.", { struck_at: "2026-11-25T00:00:00Z" })];
    c.sources = [...c.sources, source("s9", null)];
    c.people = c.people.map((p) => (p.id === "p3" ? { ...p, removed_at: "2026-11-25T00:00:00Z" } : p));
    c.sources = c.sources.map((s) => (s.id === "s5" ? { ...s, removed_at: "2026-11-25T00:00:00Z" } : s));
    const input = planInputFrom(c, "2026-11-28", lines);
    expect(input.people.map((p) => p.id)).toEqual(["p1", "p2", "p4", "p6", "p5"]);
    expect(input.findings.map((f) => f.id)).toEqual(["f1", "f2"]);
    // What the Class teacher taken off said no longer backs the line.
    expect(planNow(c, "2026-11-28", lines).plan.procedures).toEqual([{ text: "The leave form is not used.", whoSays: "Two Class teachers say" }]);
  });

  it("puts a document's reading in only once the team checked it, under the place it fills", () => {
    const c = base();
    const sheet = salaryLayoutProposal([["Employee Name", "Basic", "Net Pay"]], "excel");
    if (!sheet.ok) throw new Error("should read");
    const reading = (id: string, over: Record<string, unknown>) => ({ id, source_id: "doc", kind: "salary_sheet", body: sheet.proposal, checked_at: null, added_at: "2026-11-24T00:00:00Z", removed_at: null, ...over });
    c.proposals = [
      reading("r1", {}),
      reading("r2", { checked_at: "2026-11-25T00:00:00Z" }),
      reading("r3", { checked_at: "2026-11-25T00:00:00Z", removed_at: "2026-11-26T00:00:00Z" }),
    ];
    const docs = planInputFrom(c, "2026-11-28", lines).fromDocuments;
    expect(docs).toEqual([{ place: "salary_sheet", text: "The monthly salary sheet read as the school writes it, with 1 pay line and 0 deductions." }]);
    expect(planNow(c, "2026-11-28", lines).plan.setUp.map((s) => s.heading)).toContain("The salary sheet");
  });

  it("tells the heads what will be set up from a document, never the team's working notes", () => {
    const staff = { kind: "staff_list", headingsRow: 2, columns: [], columnProblems: [], answers: {}, rows: 87, records: Array.from({ length: 84 }, () => ({})), problems: [{}, {}, {}], notes: [], posts: [], adminName: null, cutShort: false };
    expect(headsLine("staff_list", staff)).toBe("84 staff from the school's staff list.");
    const letterhead = { kind: "letterhead", preset: "centred", name: "", lines: [], font: "x", logo: false, boardLogo: false };
    expect(headsLine("letterhead", letterhead)).toBe("The school's letterhead, as on its own paper.");
    expect(headsLine("report_card", { kind: "report_card", body: {}, unplaced: [{}, {}], placed: 12 })).toBe("The report card, laid out as the school's own.");
    expect(headsLine("staff_list", { kind: "timetable" })).toBeNull();
    for (const line of [headsLine("staff_list", staff), headsLine("letterhead", letterhead)]) expect(line).not.toMatch(/fix|settle|look at|left out|no logo/);
  });

  it("is not ready without someone in Finance", () => {
    const { ready, missing } = planNow(base(), "2026-11-28", { finance: [], access: [] });
    expect(ready).toBe(false);
    expect(missing).toContain("Nobody in Finance who can sign in is named yet: ask who handles salaries and fees.");
  });

  it("says two versions are the same whatever day each was made and whatever order the database keeps their keys in", () => {
    const a = planBody(planNow(base(), "2026-11-28", lines));
    const b = planBody(planNow(base(), "2026-11-29", lines));
    expect(samePlan(a, b)).toBe(true);
    // As jsonb gives a body back: shorter keys first.
    const reordered = JSON.parse(JSON.stringify({ ready: a.ready, missing: a.missing, namesToCheck: a.namesToCheck, plan: { setUp: a.plan.setUp, access: a.plan.access, madeOn: a.plan.madeOn, notYet: a.plan.notYet, choices: a.plan.choices, finance: a.plan.finance, procedures: a.plan.procedures, schoolName: a.plan.schoolName } }));
    expect(samePlan(reordered, b)).toBe(true);
    expect(samePlan(a, planBody(planNow(base(), "2026-11-28", { finance: ["Ms Rao"], access: [] })))).toBe(false);
  });

  it("sees a version that became ready as changed, though its words are the same", () => {
    const c = base();
    c.findings = [...c.findings, finding("u", "s1", "Unsorted.", { outcome: null })];
    const before = planBody(planNow(c, "2026-11-28", lines));
    c.findings = c.findings.map((f) => (f.id === "u" ? { ...f, struck_at: "2026-11-28T00:00:00Z" } : f));
    const after = planBody(planNow(c, "2026-11-28", lines));
    expect(before.plan.procedures).toEqual(after.plan.procedures);
    expect([before.ready, after.ready]).toEqual([false, true]);
    expect(samePlan(before, after)).toBe(false);
  });
});

describe("what the plan waits on from the owner", () => {
  it("asks for an answer only on a gap that speaks for its group, unanswered first", () => {
    const c = base();
    c.findings = [
      finding("g1", "s1", "Fees by UPI.", { outcome: "gap", gap_why: "a way to take fees", owner_answer: "not_planned" }),
      finding("g2", "s2", "Bus tracking.", { outcome: "gap" }),
      finding("g3", "s3", "Fees by UPI too.", { outcome: "gap", same_as: "g1" }),
    ];
    expect(gapsView(c).map((g) => [g.id, g.answer])).toEqual([
      ["g2", null],
      ["g1", "not_planned"],
    ]);
  });

  it("offers each thing the school said once, and marks the one the heads chose", () => {
    const c = base();
    c.findings = [
      finding("a", "s1", "Half-day leave needs the vice principal."),
      finding("a2", "s2", "The vice principal signs half-day leave.", { same_as: "a" }),
      finding("b", "s3", "Half-day leave needs the principal."),
    ];
    c.contradictions = [{ id: "x", what: "Who signs half-day leave", chosen_finding_id: "a2", chosen_at: "2026-11-27T05:00:00Z" }];
    c.links = [
      { contradiction_id: "x", finding_id: "a" },
      { contradiction_id: "x", finding_id: "a2" },
      { contradiction_id: "x", finding_id: "b" },
    ];
    const [choice] = choicesView(c);
    expect(choice!.accounts).toEqual([
      { findingId: "a", sentence: "Half-day leave needs the vice principal.", chosen: true },
      { findingId: "b", sentence: "Half-day leave needs the principal.", chosen: false },
    ]);
    expect(choice!.chosenOn).not.toBeNull();
  });

  it("offers no choice, and asks no answer, on what the heads turned down in another choice", () => {
    const c = base();
    c.findings = [finding("a", "s1", "A."), finding("b", "s2", "B.", { outcome: "gap" }), finding("c", "s3", "C.")];
    c.contradictions = [
      { id: "x", what: "X", chosen_finding_id: "a", chosen_at: "2026-11-27T05:00:00Z" },
      { id: "y", what: "Y", chosen_finding_id: null, chosen_at: null },
    ];
    c.links = [
      { contradiction_id: "x", finding_id: "a" },
      { contradiction_id: "x", finding_id: "b" },
      { contradiction_id: "y", finding_id: "b" },
      { contradiction_id: "y", finding_id: "c" },
    ];
    expect(choicesView(c).map((v) => v.id)).toEqual(["x"]);
    expect(planNow(c, "2026-11-28", lines).plan.choices).toEqual([]);
    expect(gapsView(c)).toEqual([]);
  });

  it("drops a contradiction left with one account once the others are struck", () => {
    const c = base();
    c.findings = [finding("a", "s1", "One."), finding("b", "s2", "Two.", { struck_at: "2026-11-27T00:00:00Z" })];
    c.contradictions = [{ id: "x", what: "What", chosen_finding_id: null, chosen_at: null }];
    c.links = [
      { contradiction_id: "x", finding_id: "a" },
      { contradiction_id: "x", finding_id: "b" },
    ];
    expect(choicesView(c)).toEqual([]);
  });
});

describe("the versions", () => {
  const body = (over: Partial<ReturnType<typeof planBody>> = {}) => ({ ...planBody(planNow(base(), "2026-11-28", lines)), ...over });
  const row = (n: number, over: Record<string, unknown> = {}) => ({ id: `v${n}`, version_no: n, body: body(), checked_at: null, go_ahead_at: null, go_ahead_from: null, added_at: "2026-11-28T00:00:00Z", ...over });

  it("reads a saved body back, and refuses one that is not a plan", () => {
    expect(savedPlan(body())?.ready).toBe(true);
    expect(savedPlan({})).toBeNull();
    expect(savedPlan({ ...body(), plan: { ...body().plan, notYet: [{ text: "x", whoSays: null, why: null, answer: "maybe" }] } })).toBeNull();
  });

  it("lets only the newest ready version be checked, and the go-ahead only on the newest checked one", () => {
    const [v2, v1] = versionsView([row(1), row(2)]);
    expect([v2!.number, v2!.canCheck, v1!.canCheck]).toEqual([2, true, false]);
    const [checked] = versionsView([row(1, { checked_at: "2026-11-28T06:00:00Z" })]);
    expect([checked!.canCheck, checked!.canTakeBackCheck, checked!.canRecordGoAhead]).toEqual([false, true, true]);
    const [notReady] = versionsView([row(1, { body: body({ ready: false }) })]);
    expect(notReady!.canCheck).toBe(false);
  });

  it("holds the go-ahead while the heads have a choice open, and while another version carries one", () => {
    const open = body();
    open.plan = { ...open.plan, choices: [{ what: "Who signs", accounts: [] }] };
    const [held] = versionsView([row(1, { body: open, checked_at: "2026-11-28T06:00:00Z" })]);
    expect([held!.canRecordGoAhead, held!.goAheadHeld]).toEqual([false, "The heads still have a choice to make in this version. Record their choices, then make the next version."]);
    const [v2, v1] = versionsView([row(1, { checked_at: "2026-11-28T06:00:00Z", go_ahead_at: "2026-11-28T07:00:00Z", go_ahead_from: "Mrs Kapoor" }), row(2, { checked_at: "2026-11-28T08:00:00Z" })]);
    expect([v2!.canRecordGoAhead, v1!.canTakeBackGoAhead, v1!.canTakeBackCheck]).toEqual([false, true, false]);
  });
});

describe("what the owner types", () => {
  it("keeps one line each, tidied, with no empty lines or repeats", () => {
    expect(cleanLines(" Mr  Gupta \n\nMr Gupta\nMs Rao", 20, 200)).toEqual(["Mr Gupta", "Ms Rao"]);
    expect(cleanLines(undefined, 20, 200)).toEqual([]);
    expect(cleanLines("a\nb\nc", 2, 200)).toBeNull();
    expect(cleanLines("x".repeat(201), 20, 200)).toBeNull();
    expect(cleanLines(5, 20, 200)).toBeNull();
  });

  it("takes who gave the go-ahead as one line, never empty", () => {
    expect(cleanGoAheadFrom("  Mrs Kapoor \n and Mr Verma ")).toBe("Mrs Kapoor and Mr Verma");
    expect(cleanGoAheadFrom("   ")).toBeNull();
    expect(cleanGoAheadFrom("x".repeat(301))).toBeNull();
  });
});

describe("who each rule is for (audit F-045)", () => {
  const WHO = { kinds: [{ id: "k-office", name: "Office" }], responsibilities: [{ code: "leave_approver", name: "Leave approver" }] };

  it("asks the team who each rule is for: the findings that fit at a place or are written down, never a gap or what the heads turned down", () => {
    const c = base();
    c.findings = [
      finding("a", "s1", "The office collects fees in the first week.", { for_kind: "k-office" }),
      finding("a2", "s2", "Fees are collected in week one.", { same_as: "a" }),
      finding("b", "s3", "The pass mark is 33.", { outcome: "fits", place: "setting.pass_mark_percent", for_code: "leave_approver" }),
      finding("c", "s1", "Fits nowhere.", { outcome: "fits", place: null }),
      finding("d", "s2", "Bus tracking.", { outcome: "gap" }),
      finding("e", "s3", "Turned down."),
    ];
    c.contradictions = [{ id: "x", what: "Which", chosen_finding_id: "a", chosen_at: "2026-11-27T05:00:00Z" }];
    c.links = [
      { contradiction_id: "x", finding_id: "a" },
      { contradiction_id: "x", finding_id: "e" },
    ];
    expect(rulesView(c)).toEqual([
      { id: "a", sentence: "The office collects fees in the first week.", forWho: "kind:k-office" },
      { id: "b", sentence: "The pass mark is 33.", forWho: "code:leave_approver" },
    ]);
    expect(ruleForChoices(WHO)).toEqual([
      { value: "everyone", label: "Everyone" },
      { value: "kind:k-office", label: "Office" },
      { value: "code:leave_approver", label: "Leave approver" },
    ]);
  });

  it("makes the plan with who each rule is for, and reads back a version saved before lines named it", () => {
    const c = { ...base(), whoFor: WHO };
    c.findings = [...c.findings, finding("f6", "doc", "The office collects fees in the first week.", { for_kind: "k-office" })];
    const now = planNow(c, "2026-11-28", lines);
    expect(now.plan.procedures).toContainEqual({ text: "The office collects fees in the first week.", whoSays: null, forWho: "Office" });
    expect(savedPlan(JSON.parse(JSON.stringify(planBody(now))))).not.toBeNull();
    // A version saved before: its lines have no forWho at all, and still read as the same plan when nothing is marked.
    const before = JSON.parse(JSON.stringify(planBody(planNow(base(), "2026-11-28", lines))));
    expect(samePlan(savedPlan(before)!, planBody(planNow({ ...base(), whoFor: WHO }, "2026-11-29", lines)))).toBe(true);
    expect(savedPlan({ ...before, plan: { ...before.plan, procedures: [{ text: "x", whoSays: null, forWho: 3 }] } })).toBeNull();
  });
});

describe("a procedure's name and steps (Harsh, 28 November 2026)", () => {
  const STEPS = "Ring the driver\nIf the bus is more than 15 minutes late: ring each parent";

  it("asks the team for steps on each rule the school's own words made, never on one that fits a place, a gap or a rule the heads turned down", () => {
    const c = base();
    c.findings = [
      finding("a", "s1", "A late bus is told to the parents.", { procedure_name: "Late bus", procedure_steps: STEPS }),
      finding("a2", "s2", "Parents hear of a late bus.", { same_as: "a" }),
      finding("b", "s3", "The pass mark is 33.", { outcome: "fits", place: "setting.pass_mark_percent" }),
      finding("c", "s1", "Cash is counted every evening."),
      finding("d", "s2", "Bus tracking.", { outcome: "gap" }),
      finding("e", "s3", "Turned down."),
    ];
    c.contradictions = [{ id: "x", what: "Which", chosen_finding_id: "a", chosen_at: "2026-11-27T05:00:00Z" }];
    c.links = [
      { contradiction_id: "x", finding_id: "a" },
      { contradiction_id: "x", finding_id: "e" },
    ];
    expect(proceduresView(c)).toEqual([
      { id: "a", sentence: "A late bus is told to the parents.", name: "Late bus", steps: ["Ring the driver", "If the bus is more than 15 minutes late: ring each parent"] },
      { id: "c", sentence: "Cash is counted every evening.", name: null, steps: [] },
    ]);
  });

  it("shows Late bus and its steps under the rule that now speaks for both when another interview says the same, as the plan does", () => {
    const c = base();
    c.findings = [
      finding("n", "s2", "Parents hear of a late bus."),
      finding("a", "s1", "A late bus is told to the parents.", { same_as: "n", procedure_name: "Late bus", procedure_steps: STEPS }),
    ];
    c.contradictions = [];
    c.links = [];
    expect(proceduresView(c)).toEqual([{ id: "n", sentence: "Parents hear of a late bus.", name: "Late bus", steps: STEPS.split("\n") }]);
    expect(procedureHolders(c, "n")).toEqual(["a"]);
    expect(planNow(c, "2026-11-28", lines).plan.procedures[0]!.procedure).toEqual({ name: "Late bus", steps: STEPS.split("\n") });
    c.findings[0]!.procedure_name = "Bus is late";
    c.findings[0]!.procedure_steps = "Ring the office";
    expect(proceduresView(c)[0]).toMatchObject({ name: "Bus is late", steps: ["Ring the office"] });
    expect(procedureHolders(c, "n")).toEqual(["n", "a"]);
    const two = planNow(c, "2026-11-28", lines);
    expect(two.plan.procedures[0]!.procedure).toEqual({ name: "Bus is late", steps: ["Ring the office"] });
    expect(two.ready).toBe(false);
    expect(two.missing).toContain('Two sets of steps stand for one rule: "Parents hear of a late bus." The plan shows "Bus is late". The other is "Late bus": Ring the driver; If the bus is more than 15 minutes late: ring each parent. Open the steps and save the set you want: it takes the place of both.');
  });

  it("makes the plan with Late bus and its steps, reads that version back, and refuses one whose steps are not words", () => {
    const c = base();
    c.findings = [...c.findings, finding("f6", "doc", "A late bus is told to the parents.", { procedure_name: "Late bus", procedure_steps: STEPS })];
    const now = planBody(planNow(c, "2026-11-28", lines));
    const drawn = { text: "A late bus is told to the parents.", whoSays: null, procedure: { name: "Late bus", steps: STEPS.split("\n") } };
    expect(now.plan.procedures).toContainEqual(drawn);
    const saved = JSON.parse(JSON.stringify(now));
    expect(samePlan(savedPlan(saved)!, now)).toBe(true);
    for (const procedure of [{ name: "Late bus", steps: "Ring" }, { name: 3, steps: ["Ring"] }, { name: "Late bus", steps: [] }, null]) {
      expect(savedPlan({ ...saved, plan: { ...saved.plan, procedures: [{ ...drawn, procedure }] } })).toBeNull();
    }
    // A step changed is a new version.
    c.findings = c.findings.map((f) => (f.id === "f6" ? { ...f, procedure_steps: `${STEPS}\nTell the front desk` } : f));
    expect(samePlan(savedPlan(saved)!, planBody(planNow(c, "2026-11-28", lines)))).toBe(false);
  });
});
