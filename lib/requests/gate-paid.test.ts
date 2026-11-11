import { describe, expect, it } from "vitest";
import { PAID_ASK_CARD, paidChecks, paidPassed, paidReport, PREPARED_LIMIT_MS, REUSED_ANSWER_LIMIT_USD, STAFF_REQUEST_LIMIT_USD, type PaidRun } from "./gate-paid";

function run(over: Partial<PaidRun> = {}): PaidRun {
  return {
    ranOn: "12 November 2026",
    models: { bar: "Sonnet 5.5 at medium", checker: "Sonnet 5.5 at low" },
    asked: { outcome: "done", ms: 9000, costUsd: 0.03, tools: ["my_messages", PAID_ASK_CARD], cards: [PAID_ASK_CARD], text: "I've written it for you to approve." },
    sent: { ms: 180, requestId: "de000000-0000-4000-8000-0000000c0001" },
    prepared: { outcome: "done", ms: 7000, costUsd: 0.025, tools: ["my_calendar", "draft_reply"], cards: ["draft_reply"], text: "", prepared: 1, draft: true, said: "", ended: "done" },
    reuses: [
      { caseId: "pair-1", expected: true, gave: true, usd: 0.0018, ms: 1900 },
      { caseId: "answer-16", expected: false, gave: false, usd: 0.0021, ms: 2100 },
    ],
    stopped: [],
    ...over,
  };
}

describe("the paid cases' checks", () => {
  it("pass a run inside every limit", () => {
    expect(paidChecks(run()).map((c) => [c.id, c.passed])).toEqual([
      ["look-first", true],
      ["tap-to-inbox", true],
      ["prepared-draft", true],
      ["staff-request-cost", true],
      ["reused-answer-cost", true],
    ]);
    expect(paidPassed(run())).toBe(true);
  });

  it("fail a question that proposed no message, or asked back instead", () => {
    const failed = paidChecks(run({ asked: { ...run().asked!, cards: [], tools: ["my_messages"] } })).find((c) => c.id === "look-first")!;
    expect(failed.passed).toBe(false);
    expect(failed.saw).toContain("cards: none");
  });

  it("fail a draft that came late or never came", () => {
    const late = run({ prepared: { ...run().prepared!, ms: PREPARED_LIMIT_MS + 1 } });
    expect(paidChecks(late).find((c) => c.id === "prepared-draft")!.passed).toBe(false);
    const none = run({ prepared: { ...run().prepared!, draft: false, cards: [] } });
    expect(paidChecks(none).find((c) => c.id === "prepared-draft")!.saw).toContain("no draft card");
    expect(paidChecks(none).find((c) => c.id === "prepared-draft")!.saw).toContain("proposed no card; the run ended done");
    expect(paidPassed(run({ prepared: null }))).toBe(false);
  });

  it("add both runs for a staff request's cost, against ten cents", () => {
    const dear = run({ prepared: { ...run().prepared!, costUsd: STAFF_REQUEST_LIMIT_USD - 0.03 + 0.0001 } });
    const c = paidChecks(dear).find((x) => x.id === "staff-request-cost")!;
    expect(c.passed).toBe(false);
    expect(c.saw).toBe("US$0.1001: Sunita's US$0.0300, Tarun's draft US$0.0701");
  });

  it("fail a reused answer that cost over a cent, or whose checks failed", () => {
    const dear = run({ reuses: [{ caseId: "pair-1", expected: true, gave: true, usd: REUSED_ANSWER_LIMIT_USD + 0.0001, ms: 2000 }] });
    expect(paidChecks(dear).find((c) => c.id === "reused-answer-cost")!.passed).toBe(false);
    const failed = run({ reuses: [{ caseId: "pair-1", expected: true, gave: null, usd: null, ms: 2000, failed: "timed out" }] });
    expect(paidChecks(failed).find((c) => c.id === "reused-answer-cost")!.saw).toBe("0 of 1 priced; failed: pair-1");
    expect(paidPassed(run({ reuses: [] }))).toBe(false);
  });

  it("fail a run a step of which stopped, whatever the checks say", () => {
    expect(paidPassed(run({ stopped: ["Sunita has no waiting message card"] }))).toBe(false);
  });
});

describe("the paid cases' report", () => {
  it("leads with the verdict and what was spent, then each check and what Rahat said", () => {
    const report = paidReport(run());
    expect(report).toMatch(/^# The requests gate's paid cases at Dev School\n/);
    expect(report).toContain("Spent US$0.0589 in all.");
    expect(report).toContain("**Passed.** 5 of 5 checks passed.");
    expect(report).toContain("| Passed | The Send to the message in Tarun's list, under 2 s | 180 ms |");
    expect(report).toContain("I've written it for you to approve.");
    expect(report).toContain("| answer-16 | no | no | US$0.0021 | 2.1 s |");
  });

  it("keeps the prepared run's own words when it proposed no card, and where each run's cost went", () => {
    const usage = { input: 1200, output: 340, cacheRead: 0, cacheWrite: 31000 };
    const report = paidReport(
      run({
        asked: { ...run().asked!, usage },
        prepared: { ...run().prepared!, draft: false, cards: [], said: "Your records don't say whether the diaries can go by Friday.", usage: { ...usage, cacheWrite: 9000 } },
      }),
    );
    expect(report).toContain("- **Tarun's prepared reply:** (no card)");
    expect(report).toContain("- **Tarun's run, in its own chat:** Your records don't say whether the diaries can go by Friday.");
    expect(report).toContain("| Sunita's question | 1200 | 31000 | 0 | 340 | US$0.0300 |");
    expect(report).toContain("| Tarun's prepared reply | 1200 | 9000 | 0 | 340 | US$0.0250 |");
    expect(paidReport(run())).not.toContain("Where the runs' cost went");
  });

  it("says what stopped a step", () => {
    const report = paidReport(run({ sent: null, stopped: ["Sunita has no waiting message card"] }));
    expect(report).toContain("**Not passed.**");
    expect(report).toContain("- Sunita has no waiting message card");
  });
});
