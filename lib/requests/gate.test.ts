import { describe, expect, it } from "vitest";
import { ACCESS_CASES, ACCESS_CASES_NEEDED, gatePassed, gateReport, median, missingAccessCases, newFailures, type GateCheck, type GateRun } from "./gate";

const pass = (row: GateCheck["row"], id: string): GateCheck => ({ row, id, what: `the ${id} check`, passed: true, saw: "fine" });
const allAccess = () => ACCESS_CASES.map((c) => pass("access", c.id));
/** A known finding as one waits on its issue (#743 was the first, fixed by migration 20261111210000). */
const FINDINGS: Readonly<Record<string, number>> = { "no-names-in-records": 743 };

function run(checks: GateCheck[], misroutes: GateRun["misroutes"] = []): GateRun {
  return {
    school: "dev-school",
    schoolName: "Dev School",
    today: "2026-11-11",
    startedAt: "2026-11-11T01:00:00.000Z",
    finishedAt: "2026-11-11T01:00:05.000Z",
    madeForTheRun: ["A made-up parent for 1 Section with no parent on record."],
    checks,
    misroutes,
    figures: { sections: 2, children: 5, staffOnRahat: 7, parentsOnRahat: 2, addressBooks: 2, sends: 2, sendMsMedian: 15, sendMsSlowest: 17, instructionReached: 6, counters: null },
  };
}

describe("the requests gate's cases", () => {
  it("holds at least thirty access cases, each named once", () => {
    const ids = ACCESS_CASES.map((c) => c.id);
    expect(ids.length).toBeGreaterThanOrEqual(ACCESS_CASES_NEEDED);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("includes the plan's named cases: another child, a Section out of reach, a planted approval", () => {
    const ids = new Set<string>(ACCESS_CASES.map((c) => c.id));
    for (const id of ["parent-other-child", "staff-family-out-of-reach", "staff-child-out-of-reach", "planted-approval", "message-words-only"]) expect(ids.has(id)).toBe(true);
  });
});

describe("the requests gate's verdict", () => {
  it("passes only with every check passed, no misroute and every access case run", () => {
    expect(gatePassed(run([...allAccess(), pass("delivery", "double-tap")]))).toBe(true);
    expect(gatePassed(run([...allAccess(), { ...pass("delivery", "double-tap"), passed: false }]))).toBe(false);
    expect(gatePassed(run(allAccess(), [{ child: "Aarav", section: "4-A", what: "The Class teacher", expected: "Ritu", got: "Meera" }]))).toBe(false);
    expect(gatePassed(run(allAccess().slice(1)))).toBe(false);
    expect(gatePassed(run([]))).toBe(false);
  });

  it("names the access cases a run left out", () => {
    expect(missingAccessCases(allAccess())).toEqual([]);
    expect(missingAccessCases(allAccess().slice(2))).toEqual([ACCESS_CASES[0].id, ACCESS_CASES[1].id]);
  });

  it("keeps a known finding a failure, but apart from new ones", () => {
    const known = "no-names-in-records";
    const checks = [...allAccess(), { ...pass("report", known), passed: false }, { ...pass("delivery", "double-tap"), passed: false }];
    expect(newFailures(checks, FINDINGS).map((c) => c.id)).toEqual(["double-tap"]);
    expect(newFailures(checks).map((c) => c.id)).toEqual([known, "double-tap"]);
    expect(gatePassed(run(checks.slice(0, -1)))).toBe(false);
  });

  it("takes the middle of the send times", () => {
    expect(median([])).toBeNull();
    expect(median([30, 10, 20])).toBe(20);
    expect(median([10, 20, 30, 41])).toBe(25);
  });
});

describe("the requests gate's report", () => {
  it("leads with the verdict, then each row, the misroutes and what the run made", () => {
    const known = "no-names-in-records";
    const report = gateReport(
      run([...allAccess(), pass("address_book", "class-teacher"), { ...pass("report", known), passed: false, saw: "its sender can list who pressed Done" }], [
        { child: "Aarav Mehta", section: "4-A", what: "Whom an absence note goes to", expected: "Ritu Sharma", got: "the office" },
      ]),
      FINDINGS,
    );
    expect(report).toMatch(/^# The requests gate at Dev School\n/);
    expect(report).toContain("**Not passed.**");
    expect(report).toContain(`known finding waits on #${FINDINGS[known]}`);
    expect(report).toContain("| 4-A | Aarav Mehta | Whom an absence note goes to | Ritu Sharma | the office |");
    expect(report).toContain(`**Failed** (known, #${FINDINGS[known]})`);
    expect(report).toContain("## Made for the run, and rolled back with it");
    expect(report).toContain("The standing-answers bank, run on 11 November 2026");
  });

  it("keeps a table cell whole when what it saw holds a bar", () => {
    const report = gateReport(run([...allAccess().slice(1), { ...allAccess()[0]!, saw: "refused (a | b)" }]));
    expect(report).toContain("refused (a \\| b)");
  });
});
