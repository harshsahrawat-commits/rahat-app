import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";

/**
 * The week-two plan's actions, with Supabase mocked (the plan itself is
 * tested in lib/adapting/plan.test.ts and plan/plan-view.test.ts). Each asks
 * who is signed in and whether they are on the Rahat team first, reads and
 * writes the case only through the team's functions, makes each version from
 * the case on the server, and holds the owner's check and the heads'
 * go-ahead to the newest version, ready, with no choice left open.
 */

const { mockCreateClient, mockRevalidatePath } = vi.hoisted(() => ({ mockCreateClient: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { CASE_COPY } from "@/app/team/[school]/case-view";
import { PLAN_COPY, planBody, planNow, type PlanCase } from "@/app/team/[school]/plan/plan-view";
import { answerCaseGap, checkCasePlan, chooseCaseAccount, makeCasePlan, markCaseGapLibrary, markCaseRuleFor, recordCasePlanGoAhead, saveCaseProcedure } from "./case-plan";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);
const CASE = id(3);
const r = PLAN_COPY.refusals;

const people = [
  { id: id(10), full_name: "Mr Gupta", role: "Accountant", role_plural: null, removed_at: null },
  { id: id(11), full_name: "Asha Rao", role: "Class teacher", role_plural: null, removed_at: null },
];
const sources = [
  { id: id(20), person_id: id(10), removed_at: null },
  { id: id(21), person_id: id(11), removed_at: null },
];
const finding = (n: number, over: Record<string, unknown> = {}) => ({
  id: id(n),
  source_id: id(20),
  sentence: `Finding ${n}.`,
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

type Sent = { p_table: string; p_case?: string; p_id?: string; p_row?: Record<string, unknown>; p_change?: Record<string, unknown> };
type Answer = { data?: unknown; error?: unknown };
let last: ReturnType<typeof createMockSupabase> | null = null;

const caseOf = (rows: Record<string, unknown[]>): PlanCase => ({
  schoolName: "Sunrise School",
  people: (rows.case_people ?? people) as PlanCase["people"],
  sources: (rows.case_sources ?? sources) as PlanCase["sources"],
  findings: (rows.case_findings ?? []) as PlanCase["findings"],
  contradictions: (rows.case_contradictions ?? []) as PlanCase["contradictions"],
  links: (rows.case_contradiction_findings ?? []) as PlanCase["links"],
  proposals: [],
});

/** A version row whose body is what the case of `rows` makes with these lines. */
const version = (n: number, over: Record<string, unknown> = {}, made: { finance: string[]; rows?: Record<string, unknown[]> } = { finance: ["Mr Gupta"] }) => ({
  id: id(60 + n),
  case_id: CASE,
  version_no: n,
  body: planBody(planNow(caseOf(made.rows ?? {}), "2026-11-27", { finance: made.finance, access: [] })),
  checked_at: null,
  go_ahead_at: null,
  go_ahead_from: null,
  added_at: "2026-11-27T05:00:00+00:00",
  ...over,
});

function setup(rows: Record<string, unknown[]> = {}, answers: Record<string, Answer> = {}, opts: { user?: { id: string } | null; onTeam?: boolean; plans?: () => unknown[]; whoFor?: unknown } = {}) {
  const all: Record<string, unknown[]> = { case_people: people, case_sources: sources, case_findings: [], case_contradictions: [], case_contradiction_findings: [], case_proposals: [], case_plans: [], ...rows };
  const forTable = (fn: string, saved: (sent: Sent) => unknown) => (chain: CallRecord[]) => {
    const sent = chain[0]!.args[0] as Sent;
    return answers[`${fn}:${sent.p_table}`] ?? { data: saved(sent) };
  };
  const supabase = createMockSupabase({
    user: opts.user === undefined ? { id: USER } : opts.user,
    responses: {
      "rpc.is_rahat_team": { data: opts.onTeam ?? true },
      "rpc.team_schools": { data: opts.onTeam === false ? [] : [{ school_id: SCHOOL, slug: "sunrise", name: "Sunrise School", case_id: CASE, case_opened_at: "2026-11-20T04:00:00+00:00" }] },
      "rpc.case_rows": forTable("case_rows", (sent) => (sent.p_table === "case_plans" && opts.plans ? opts.plans() : (all[sent.p_table] ?? []))),
      "rpc.case_add": forTable("case_add", (sent) => ({ id: id(99), ...sent.p_row })),
      "rpc.case_change": forTable("case_change", (sent) => ({ id: sent.p_id, ...sent.p_change })),
      "rpc.case_who_for": { data: opts.whoFor ?? { kinds: [], responsibilities: [] } },
    },
  });
  mockCreateClient.mockResolvedValue(supabase);
  last = supabase;
  return supabase;
}

const sent = (s: ReturnType<typeof setup>, fn: string, table: string) => s.callsFor(`rpc.${fn}`).map((c) => c.args[0] as Sent).filter((a) => a.p_table === table);

afterEach(() => {
  // Nobody holds a right on a case table: only the team's functions, and only these tables are written.
  expect((last?.calls ?? []).filter((c) => !c.table.startsWith("rpc."))).toEqual([]);
  expect(last?.callsFor("rpc.case_unlink") ?? []).toEqual([]);
  const tables = new Set([...(last?.callsFor("rpc.case_add") ?? []), ...(last?.callsFor("rpc.case_change") ?? [])].map((c) => (c.args[0] as Sent).p_table));
  for (const t of tables) expect(["case_plans", "case_findings", "case_contradictions"]).toContain(t);
  last = null;
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("who may work on the plan", () => {
  it("tells anyone not on the team the page doesn't exist, and writes nothing", async () => {
    const s = setup({}, {}, { onTeam: false });
    expect(await makeCasePlan("sunrise", { finance: "Mr Gupta" })).toEqual({ ok: false, error: CASE_COPY.refusals.notFound });
    expect(s.callsFor("rpc.case_add")).toEqual([]);
  });

  it("asks someone signed out to sign in", async () => {
    setup({}, {}, { user: null });
    expect(await checkCasePlan("sunrise", { planId: id(61), on: true })).toEqual({ ok: false, error: CASE_COPY.refusals.signIn });
  });
});

describe("making a version", () => {
  it("makes the first version from the case on the server, with the owner's lines", async () => {
    const s = setup({ case_findings: [finding(30)] });
    expect(await makeCasePlan("sunrise", { finance: " Mr Gupta \n", access: "Mr Gupta in Accounts will be able to see every payslip" })).toEqual({ ok: true, value: { version: 1 } });
    const [add] = sent(s, "case_add", "case_plans");
    expect(add!.p_row).toMatchObject({ case_id: CASE, school_id: SCHOOL, version_no: 1 });
    const body = add!.p_row!.body as ReturnType<typeof planBody>;
    expect(body.ready).toBe(true);
    expect(body.plan.finance).toEqual(["Mr Gupta"]);
    expect(body.plan.procedures).toEqual([{ text: "Finding 30.", whoSays: null }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team/sunrise/plan");
  });

  it("refuses a version that says what the newest one says", async () => {
    const s = setup({ case_plans: [version(1)] });
    expect(await makeCasePlan("sunrise", { finance: "Mr Gupta" })).toEqual({ ok: false, error: r.sameAsLatest(1) });
    expect(sent(s, "case_add", "case_plans")).toEqual([]);
  });

  it("numbers the next version after the newest, and says so when another was made at the same moment", async () => {
    const s = setup({ case_plans: [version(1), version(2)] }, { "case_add:case_plans": { error: { code: "23505", message: "dup" } } });
    expect(await makeCasePlan("sunrise", { finance: "Ms Rao" })).toEqual({ ok: false, error: r.raced });
    expect(sent(s, "case_add", "case_plans")[0]!.p_row).toMatchObject({ version_no: 3 });
  });

  it("refuses too many names before reading anything", async () => {
    const s = setup();
    expect(await makeCasePlan("sunrise", { finance: Array.from({ length: 21 }, (_, i) => `Name ${i}`).join("\n") })).toEqual({ ok: false, error: r.finance, field: "finance" });
    expect(s.callsFor("rpc.case_rows")).toEqual([]);
  });
});

describe("the owner's check", () => {
  it("checks the newest ready version", async () => {
    const s = setup({ case_plans: [version(1)] });
    expect(await checkCasePlan("sunrise", { planId: id(61), on: true })).toEqual({ ok: true, value: undefined });
    expect(Object.keys(sent(s, "case_change", "case_plans")[0]!.p_change!)).toEqual(["checked_at"]);
  });

  it("refuses a version that is not ready, and one with a newer version beside it", async () => {
    setup({ case_plans: [version(1, {}, { finance: [] })] });
    expect(await checkCasePlan("sunrise", { planId: id(61), on: true })).toEqual({ ok: false, error: r.notReady });
    setup({ case_plans: [version(1), version(2)] });
    expect(await checkCasePlan("sunrise", { planId: id(61), on: true })).toEqual({ ok: false, error: r.notLatest });
  });

  it("will not take back a check while the go-ahead stands on it", async () => {
    setup({ case_plans: [version(1, { checked_at: "2026-11-27T06:00:00Z", go_ahead_at: "2026-11-27T07:00:00Z", go_ahead_from: "Mrs Kapoor" })] });
    expect(await checkCasePlan("sunrise", { planId: id(61), on: false })).toEqual({ ok: false, error: r.hasGoAhead });
  });

  it("takes the check off again when another version was made in the moment before it", async () => {
    let reads = 0;
    const s = setup({}, {}, { plans: () => (reads++ === 0 ? [version(1)] : [version(1), version(2)]) });
    expect(await checkCasePlan("sunrise", { planId: id(61), on: true })).toEqual({ ok: false, error: r.notLatest });
    expect(sent(s, "case_change", "case_plans").map((c) => c.p_change)).toEqual([expect.objectContaining({ checked_at: expect.any(String) }), { checked_at: null }]);
  });

  it("refuses a version that is not this case's", async () => {
    setup({ case_plans: [version(1)] });
    expect(await checkCasePlan("sunrise", { planId: id(77), on: true })).toEqual({ ok: false, error: r.gone });
  });
});

describe("the heads' go-ahead", () => {
  const checked = { checked_at: "2026-11-27T06:00:00Z" };

  it("records it on the newest checked version, with who gave it", async () => {
    const s = setup({ case_plans: [version(1, checked)] });
    expect(await recordCasePlanGoAhead("sunrise", { planId: id(61), on: true, from: " Mrs Kapoor and Mr Verma " })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "case_change", "case_plans")[0]!.p_change).toMatchObject({ go_ahead_from: "Mrs Kapoor and Mr Verma" });
  });

  it("refuses it before the check, with no one named, and while the heads have a choice open", async () => {
    setup({ case_plans: [version(1)] });
    expect(await recordCasePlanGoAhead("sunrise", { planId: id(61), on: true, from: "Mrs Kapoor" })).toEqual({ ok: false, error: r.notChecked });
    setup({ case_plans: [version(1, checked)] });
    expect(await recordCasePlanGoAhead("sunrise", { planId: id(61), on: true, from: " " })).toEqual({ ok: false, error: r.from, field: "from" });
    const rows = {
      case_findings: [finding(30), finding(31, { source_id: id(21) })],
      case_contradictions: [{ id: id(40), what: "Who signs leave", chosen_finding_id: null, chosen_at: null }],
      case_contradiction_findings: [
        { contradiction_id: id(40), finding_id: id(30) },
        { contradiction_id: id(40), finding_id: id(31) },
      ],
    };
    setup({ ...rows, case_plans: [version(1, checked, { finance: ["Mr Gupta"], rows })] });
    expect(await recordCasePlanGoAhead("sunrise", { planId: id(61), on: true, from: "Mrs Kapoor" })).toEqual({ ok: false, error: r.openChoices });
  });

  it("refuses a second go-ahead while one stands, and takes one back", async () => {
    setup({ case_plans: [version(1, { ...checked, go_ahead_at: "2026-11-27T07:00:00Z", go_ahead_from: "Mrs Kapoor" }), version(2, checked)] });
    expect(await recordCasePlanGoAhead("sunrise", { planId: id(62), on: true, from: "Mrs Kapoor" })).toEqual({ ok: false, error: r.hasGoAhead });
    const s = setup({ case_plans: [version(1, { ...checked, go_ahead_at: "2026-11-27T07:00:00Z", go_ahead_from: "Mrs Kapoor" })] });
    expect(await recordCasePlanGoAhead("sunrise", { planId: id(61), on: false })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "case_change", "case_plans")[0]!.p_change).toEqual({ go_ahead_at: null, go_ahead_from: null });
  });

  it("keeps the go-ahead while the plan stands applied, and says to put it back first", async () => {
    setup(
      { case_plans: [version(1, { ...checked, go_ahead_at: "2026-11-27T07:00:00Z", go_ahead_from: "Mrs Kapoor" })] },
      { "case_change:case_plans": { data: null, error: { message: "the go-ahead stays", code: "23514", hint: "case_plan_applied" } } },
    );
    expect(await recordCasePlanGoAhead("sunrise", { planId: id(61), on: false })).toEqual({ ok: false, error: r.applied });
  });
});

describe("the owner's answers the plan waits on", () => {
  it("saves an answer on a gap that speaks for its group, and refuses one that does not", async () => {
    const rows = { case_findings: [finding(30, { outcome: "gap" }), finding(31, { outcome: "gap", same_as: id(30) }), finding(32)] };
    const s = setup(rows);
    expect(await answerCaseGap("sunrise", { findingId: id(30), answer: "not_planned" })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "case_change", "case_findings")[0]).toMatchObject({ p_id: id(30), p_change: { owner_answer: "not_planned" } });
    setup(rows);
    expect(await answerCaseGap("sunrise", { findingId: id(31), answer: "not_planned" })).toEqual({ ok: false, error: r.notGap });
    setup(rows);
    expect(await answerCaseGap("sunrise", { findingId: id(32), answer: "not_planned" })).toEqual({ ok: false, error: r.notGap });
    setup(rows);
    expect(await answerCaseGap("sunrise", { findingId: id(30), answer: "maybe" })).toEqual({ ok: false, error: r.gone });
    // Built as a module for this school is the third answer (A16).
    const here = setup(rows);
    expect(await answerCaseGap("sunrise", { findingId: id(30), answer: "build_for_this_school" })).toEqual({ ok: true, value: undefined });
    expect(sent(here, "case_change", "case_findings")[0]).toMatchObject({ p_id: id(30), p_change: { owner_answer: "build_for_this_school" } });
  });

  it("saves the team's check of what Rahat already has on a gap, with what was found, and takes it back", async () => {
    const rows = { case_findings: [finding(30, { outcome: "gap", library_mark: null, library_found: null }), finding(32)] };
    const s = setup(rows);
    expect(await markCaseGapLibrary("sunrise", { findingId: id(30), mark: "partly_built", found: "  Substitution keeps who takes a period.  " })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "case_change", "case_findings")[0]).toMatchObject({
      p_id: id(30),
      p_change: { library_mark: "partly_built", library_found: "Substitution keeps who takes a period." },
    });
    const back = setup({ case_findings: [finding(30, { outcome: "gap", library_mark: "new", library_found: "Nothing." })] });
    expect(await markCaseGapLibrary("sunrise", { findingId: id(30), mark: null })).toEqual({ ok: true, value: undefined });
    expect(sent(back, "case_change", "case_findings")[0]).toMatchObject({ p_change: { library_mark: null, library_found: null } });
    // A check says what was found; it is one of the three; and only a gap is checked.
    setup(rows);
    expect(await markCaseGapLibrary("sunrise", { findingId: id(30), mark: "new", found: "  " })).toEqual({ ok: false, error: r.found, field: "found" });
    setup(rows);
    expect(await markCaseGapLibrary("sunrise", { findingId: id(30), mark: "new", found: "x".repeat(2001) })).toEqual({ ok: false, error: r.found, field: "found" });
    setup(rows);
    expect(await markCaseGapLibrary("sunrise", { findingId: id(30), mark: "maybe", found: "x" })).toEqual({ ok: false, error: r.gone });
    setup(rows);
    expect(await markCaseGapLibrary("sunrise", { findingId: id(32), mark: "new", found: "x" })).toEqual({ ok: false, error: r.notGap });
    setup(rows);
    expect(await markCaseGapLibrary("sunrise", { findingId: id(30), mark: "built", found: "x", place: "nowhere" })).toEqual({ ok: false, error: r.place, field: "place" });
  });

  it("a gap Rahat already does is sorted again as a finding that fits, at the place the team chose, and keeps what the team found", async () => {
    const built = setup({ case_findings: [finding(30, { outcome: "gap", library_mark: null, library_found: null })] });
    expect(await markCaseGapLibrary("sunrise", { findingId: id(30), mark: "built", found: "  Substitution already keeps who takes each period.  ", place: "teaching" })).toEqual({ ok: true, value: undefined });
    expect(sent(built, "case_change", "case_findings")).toHaveLength(1);
    expect(sent(built, "case_change", "case_findings")[0]).toMatchObject({
      p_id: id(30),
      p_change: {
        outcome: "fits",
        place: "teaching",
        gap_why: null,
        owner_answer: null,
        library_mark: "built",
        library_found: "Substitution already keeps who takes each period.",
      },
    });
  });

  it("counts what the team found as the database does, by character: 2,000 emoji are kept and 2,001 are refused", async () => {
    const rows = { case_findings: [finding(30, { outcome: "gap", library_mark: null, library_found: null })] };
    const kept = setup(rows);
    expect(await markCaseGapLibrary("sunrise", { findingId: id(30), mark: "new", found: "\u{1F68C}".repeat(2000) })).toEqual({ ok: true, value: undefined });
    expect(sent(kept, "case_change", "case_findings")).toHaveLength(1);
    setup(rows);
    expect(await markCaseGapLibrary("sunrise", { findingId: id(30), mark: "new", found: "\u{1F68C}".repeat(2001) })).toEqual({ ok: false, error: r.found, field: "found" });
  });

  it("asks the owner's answer only once the team's check says Rahat does not already do it", async () => {
    for (const library_mark of [null, "built"]) {
      setup({ case_findings: [finding(30, { outcome: "gap", library_mark, library_found: library_mark ? "Found." : null })] });
      expect(await answerCaseGap("sunrise", { findingId: id(30), answer: "not_planned" }), String(library_mark)).toEqual({ ok: false, error: r.unchecked });
    }
    // Taking an answer back is never refused.
    const s = setup({ case_findings: [finding(30, { outcome: "gap", library_mark: null, library_found: null, owner_answer: "not_planned" })] });
    expect(await answerCaseGap("sunrise", { findingId: id(30), answer: null })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "case_change", "case_findings")[0]).toMatchObject({ p_change: { owner_answer: null } });
  });

  it("records the heads' choice only among what the school said, and takes it back", async () => {
    const rows = {
      case_findings: [finding(30), finding(31, { source_id: id(21) }), finding(32)],
      case_contradictions: [{ id: id(40), what: "Who signs leave", chosen_finding_id: null, chosen_at: null }],
      case_contradiction_findings: [
        { contradiction_id: id(40), finding_id: id(30) },
        { contradiction_id: id(40), finding_id: id(31) },
      ],
    };
    const s = setup(rows);
    expect(await chooseCaseAccount("sunrise", { contradictionId: id(40), findingId: id(31) })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "case_change", "case_contradictions")[0]!.p_change).toMatchObject({ chosen_finding_id: id(31) });
    setup(rows);
    expect(await chooseCaseAccount("sunrise", { contradictionId: id(40), findingId: id(32) })).toEqual({ ok: false, error: r.notAccount });
    const chosen = { ...rows, case_contradictions: [{ ...rows.case_contradictions[0]!, chosen_finding_id: id(31), chosen_at: "2026-11-27T05:00:00Z" }] };
    const back = setup(chosen);
    expect(await chooseCaseAccount("sunrise", { contradictionId: id(40), findingId: null })).toEqual({ ok: true, value: undefined });
    expect(sent(back, "case_change", "case_contradictions")[0]!.p_change).toEqual({ chosen_finding_id: null, chosen_at: null });
  });
});

describe("who each rule is for (audit F-045)", () => {
  const OFFICE = id(70);
  const WHO = { kinds: [{ id: OFFICE, name: "Office" }], responsibilities: [{ code: "leave_approver", name: "Leave approver" }] };
  const rows = { case_findings: [finding(30, { sentence: "The office collects fees in the first week." }), finding(31, { outcome: "gap" })] };

  it("marks the fees rule for the office, then for whoever approves leave, then for everyone again", async () => {
    const s = setup(rows, {}, { whoFor: WHO });
    expect(await markCaseRuleFor("sunrise", { findingId: id(30), forWho: `kind:${OFFICE}` })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "case_change", "case_findings")[0]).toMatchObject({ p_id: id(30), p_change: { for_kind: OFFICE, for_code: null } });
    const t = setup(rows, {}, { whoFor: WHO });
    expect(await markCaseRuleFor("sunrise", { findingId: id(30), forWho: "code:leave_approver" })).toEqual({ ok: true, value: undefined });
    expect(sent(t, "case_change", "case_findings")[0]).toMatchObject({ p_change: { for_kind: null, for_code: "leave_approver" } });
    const u = setup({ case_findings: [finding(30, { for_kind: OFFICE })] }, {}, { whoFor: WHO });
    expect(await markCaseRuleFor("sunrise", { findingId: id(30), forWho: "everyone" })).toEqual({ ok: true, value: undefined });
    expect(sent(u, "case_change", "case_findings")[0]).toMatchObject({ p_change: { for_kind: null, for_code: null } });
  });

  it("refuses a kind or a responsibility the school's list does not hold, and a finding that is no rule", async () => {
    const s = setup(rows, {}, { whoFor: WHO });
    expect(await markCaseRuleFor("sunrise", { findingId: id(30), forWho: `kind:${id(71)}` })).toEqual({ ok: false, error: r.whoFor });
    setup(rows, {}, { whoFor: WHO });
    expect(await markCaseRuleFor("sunrise", { findingId: id(30), forWho: "code:bus_duty" })).toEqual({ ok: false, error: r.whoFor });
    setup(rows, {}, { whoFor: WHO });
    expect(await markCaseRuleFor("sunrise", { findingId: id(31), forWho: `kind:${OFFICE}` })).toEqual({ ok: false, error: r.notRule });
    expect(sent(s, "case_change", "case_findings")).toEqual([]);
    expect(sent(last!, "case_change", "case_findings")).toEqual([]);
  });

  it("tells anyone not on the team the page doesn't exist, and marks nothing", async () => {
    const s = setup(rows, {}, { onTeam: false, whoFor: WHO });
    const answer = await markCaseRuleFor("sunrise", { findingId: id(30), forWho: `kind:${OFFICE}` });
    expect(answer.ok).toBe(false);
    expect(sent(s, "case_change", "case_findings")).toEqual([]);
  });
});

describe("a procedure's name and steps (Harsh, 28 November 2026)", () => {
  const LATE = finding(30, { sentence: "A late bus is told to the parents." });
  const rows = { case_findings: [LATE, finding(31, { outcome: "gap" }), finding(32, { outcome: "fits", place: "setting.pass_mark_percent" })] };
  const typed = { findingId: id(30), name: "  Late   bus ", steps: "1. Ring the driver\n\n2) If the bus is more than 15 minutes late: ring each parent\n" };
  const kept = { procedure_name: "Late bus", procedure_steps: "Ring the driver\nIf the bus is more than 15 minutes late: ring each parent" };

  it("keeps Late bus with one step a line, without the numbers typed before them", async () => {
    const s = setup(rows);
    expect(await saveCaseProcedure("sunrise", typed)).toEqual({ ok: true, value: undefined });
    expect(sent(s, "case_change", "case_findings")).toEqual([{ p_table: "case_findings", p_case: CASE, p_id: id(30), p_change: kept }]);
    const again = setup({ case_findings: [{ ...LATE, ...kept }] });
    expect(await saveCaseProcedure("sunrise", typed)).toEqual({ ok: true, value: undefined });
    expect(sent(again, "case_change", "case_findings")).toEqual([]);
  });

  it("makes it a rule without steps again when both boxes are emptied", async () => {
    const s = setup({ case_findings: [{ ...LATE, ...kept }] });
    expect(await saveCaseProcedure("sunrise", { findingId: id(30), name: " ", steps: "\n" })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "case_change", "case_findings")[0]).toMatchObject({ p_id: id(30), p_change: { procedure_name: null, procedure_steps: null } });
  });

  it("writes one set of steps on the rule itself and wherever they were kept, when another interview now speaks for the rule, and empties every one that has them", async () => {
    const first = finding(29, { sentence: "Parents hear of a late bus." });
    const change = { procedure_name: "Late bus", procedure_steps: "Ring the driver" };
    const s = setup({ case_findings: [first, { ...LATE, ...kept, same_as: id(29) }] });
    expect(await saveCaseProcedure("sunrise", { findingId: id(29), name: "Late bus", steps: "Ring the driver" })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "case_change", "case_findings").map((c) => [c.p_id, c.p_change])).toEqual([
      [id(29), change],
      [id(30), change],
    ]);
    const both = setup({ case_findings: [{ ...first, procedure_name: "Bus is late", procedure_steps: "Ring the office" }, { ...LATE, ...kept, same_as: id(29) }] });
    expect(await saveCaseProcedure("sunrise", { findingId: id(29), name: "", steps: "" })).toEqual({ ok: true, value: undefined });
    expect(sent(both, "case_change", "case_findings").map((c) => [c.p_id, c.p_change])).toEqual([
      [id(29), { procedure_name: null, procedure_steps: null }],
      [id(30), { procedure_name: null, procedure_steps: null }],
    ]);
  });

  it("settles a plan that waits, also when the team saves the steps as they stand: two sets become one, and the office's steps become the rule's own", async () => {
    const first = finding(29, { sentence: "Parents hear of a late bus." });
    const asKept = { findingId: id(29), name: kept.procedure_name, steps: kept.procedure_steps };
    const two = setup({ case_findings: [{ ...first, ...kept }, { ...LATE, procedure_name: "Bus is late", procedure_steps: "Ring the office", same_as: id(29) }] });
    expect(await saveCaseProcedure("sunrise", asKept)).toEqual({ ok: true, value: undefined });
    expect(sent(two, "case_change", "case_findings").map((c) => [c.p_id, c.p_change])).toEqual([[id(30), kept]]);
    const office = setup({ case_findings: [first, { ...LATE, ...kept, for_kind: id(70), same_as: id(29) }] });
    expect(await saveCaseProcedure("sunrise", asKept)).toEqual({ ok: true, value: undefined });
    expect(sent(office, "case_change", "case_findings").map((c) => [c.p_id, c.p_change])).toEqual([[id(29), kept]]);
  });

  it("draws the page again when the second of two saves fails, so the team sees what did go through", async () => {
    const first = finding(29, { sentence: "Parents hear of a late bus." });
    const s = setup({ case_findings: [first, { ...LATE, ...kept, same_as: id(29) }] });
    let n = 0;
    const plain = s.rpc;
    s.rpc = ((...args: Parameters<typeof plain>) => (args[0] === "case_change" && ++n === 2 ? Promise.resolve({ data: null, error: { message: "connection lost" } }) : plain(...args))) as typeof plain;
    expect((await saveCaseProcedure("sunrise", { findingId: id(29), name: "Late bus", steps: "Ring the driver" })).ok).toBe(false);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team/sunrise/plan");
  });

  it("refuses a name without steps, steps without a name, more than 12 steps, and a step over 300 characters, and says which box", async () => {
    const s = setup(rows);
    const steps = (n: number) => Array.from({ length: n }, (_, i) => `Do ${i + 1}`).join("\n");
    expect(await saveCaseProcedure("sunrise", { ...typed, steps: "" })).toEqual({ ok: false, error: r.steps, field: "steps" });
    expect(await saveCaseProcedure("sunrise", { ...typed, steps: steps(13) })).toEqual({ ok: false, error: r.steps, field: "steps" });
    expect(await saveCaseProcedure("sunrise", { ...typed, steps: "x".repeat(301) })).toEqual({ ok: false, error: r.steps, field: "steps" });
    expect(await saveCaseProcedure("sunrise", { ...typed, name: "" })).toEqual({ ok: false, error: r.procedureName, field: "name" });
    expect(await saveCaseProcedure("sunrise", { ...typed, name: "x".repeat(81) })).toEqual({ ok: false, error: r.procedureName, field: "name" });
    expect(sent(s, "case_change", "case_findings")).toEqual([]);
    expect(await saveCaseProcedure("sunrise", { ...typed, steps: steps(12) })).toEqual({ ok: true, value: undefined });
  });

  it("refuses a gap, a rule that fits one of Rahat's places, and a finding of no case of this school", async () => {
    const s = setup(rows);
    for (const n of [31, 32, 77]) expect(await saveCaseProcedure("sunrise", { ...typed, findingId: id(n) })).toEqual({ ok: false, error: r.notProcedure });
    expect(await saveCaseProcedure("sunrise", { ...typed, findingId: "late-bus" })).toEqual({ ok: false, error: r.gone });
    expect(sent(s, "case_change", "case_findings")).toEqual([]);
  });

  it("tells anyone not on the team the page doesn't exist, and keeps nothing", async () => {
    const s = setup(rows, {}, { onTeam: false });
    expect((await saveCaseProcedure("sunrise", typed)).ok).toBe(false);
    expect(sent(s, "case_change", "case_findings")).toEqual([]);
  });
});
