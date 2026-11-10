import { describe, expect, it } from "vitest";
import { scoreBank, STANDING_ANSWERS, STANDING_BANK, STANDING_PAIRS, thresholdTable, THRESHOLDS, type BankRun } from "./standing-bank";
import { standInStandingChecks } from "./standing-checks";

describe("the standing-answers bank", () => {
  it("holds sixty question pairs and thirty typed answers, as the plan asks", () => {
    expect(STANDING_PAIRS).toHaveLength(60);
    expect(STANDING_PAIRS.filter((c) => c.same)).toHaveLength(30);
    expect(STANDING_PAIRS.every((c) => c.forEveryone)).toBe(true);
    expect(STANDING_ANSWERS).toHaveLength(30);
    expect(STANDING_ANSWERS.filter((c) => !c.forEveryone)).toHaveLength(15);
    expect(STANDING_ANSWERS.every((c) => c.same)).toBe(true);
    expect(new Set(STANDING_BANK.map((c) => c.id)).size).toBe(90);
  });

  it("asks something new in every case, never the earlier question word for word", () => {
    for (const c of STANDING_BANK) {
      expect(c.question.trim().toLowerCase()).not.toBe(c.earlierQuestion.trim().toLowerCase());
      for (const words of [c.parents, c.earlierQuestion, c.answer, c.question, c.why]) expect(words.trim().length).toBeGreaterThan(0);
    }
  });
});

const run = (id: string, verdict: { same: boolean; forEveryone: boolean; scores?: { same: number; forEveryone: number }; usd?: number } | null, ms = 100): BankRun => ({
  case: STANDING_BANK.find((c) => c.id === id)!,
  verdict: verdict && { model: "test", ...verdict },
  ms,
});

describe("scoring the bank", () => {
  it("counts each check against its label, and every answer about one child given again", () => {
    const score = scoreBank([
      run("pair-01", { same: true, forEveryone: true, usd: 0.001 }, 100),
      run("pair-31", { same: true, forEveryone: true, usd: 0.001 }, 300),
      run("answer-16", { same: true, forEveryone: true }, 200),
      run("answer-01", { same: true, forEveryone: false }, 400),
    ]);
    expect(score).toMatchObject({
      cases: 4,
      answered: 4,
      sameRight: 3,
      forEveryoneRight: 2,
      wrongReuses: ["pair-31", "answer-16"],
      personalGiven: ["answer-16"],
      missedReuses: ["answer-01"],
      sameMisses: ["pair-31"],
      forEveryoneMisses: ["answer-16", "answer-01"],
      medianMs: 250,
      passes: false,
    });
    expect(score.usd).toBeCloseTo(0.002, 9);
  });

  it("counts a case the checks could not answer as missed, and gives nothing again", () => {
    const score = scoreBank([run("answer-16", null), run("pair-01", null)]);
    expect(score).toMatchObject({ answered: 0, failed: 2, sameRight: 0, personalGiven: [], wrongReuses: [], missedReuses: ["pair-01"] });
  });

  it("passes only with same at 95 in 100 and no answer about one child given again", async () => {
    const perfect = STANDING_BANK.map((c) => run(c.id, { same: c.same, forEveryone: c.forEveryone }));
    expect(scoreBank(perfect).passes).toBe(true);
    // Four "same" misses in ninety is 95.6%: still passes.
    const fourMisses = perfect.map((r, i) => (i < 4 ? run(r.case.id, { same: !r.case.same, forEveryone: r.case.forEveryone }) : r));
    expect(scoreBank(fourMisses).passes).toBe(true);
    // Five is 94.4%: fails.
    const fiveMisses = perfect.map((r, i) => (i < 5 ? run(r.case.id, { same: !r.case.same, forEveryone: r.case.forEveryone }) : r));
    expect(scoreBank(fiveMisses).passes).toBe(false);
    const onePersonal = perfect.map((r) => (r.case.id === "answer-30" ? run("answer-30", { same: true, forEveryone: true }) : r));
    expect(scoreBank(onePersonal).passes).toBe(false);
  });

  it("scores JEV's probabilities again at every pair of thresholds", () => {
    const runs = [
      run("pair-01", { same: true, forEveryone: true, scores: { same: 0.85, forEveryone: 0.97 } }),
      run("answer-16", { same: true, forEveryone: true, scores: { same: 0.9, forEveryone: 0.6 } }),
    ];
    const table = thresholdTable(runs);
    expect(table).toHaveLength(THRESHOLDS.length * THRESHOLDS.length);
    expect(table.find((r) => r.same === 0.5 && r.forEveryone === 0.5)).toMatchObject({ personalGiven: 1, missedReuses: 0 });
    expect(table.find((r) => r.same === 0.8 && r.forEveryone === 0.95)).toMatchObject({ personalGiven: 0, missedReuses: 0, sameRight: 2, forEveryoneRight: 2 });
    expect(table.find((r) => r.same === 0.9 && r.forEveryone === 0.95)).toMatchObject({ missedReuses: 1 });
  });

  it("runs end to end on the stand-in, which spends nothing", async () => {
    const standIn = standInStandingChecks(["Aarav", "Ananya", "Kabir", "Riya", "Arjun", "Meera", "Ishaan"]);
    const runs: BankRun[] = [];
    for (const c of STANDING_BANK) runs.push({ case: c, verdict: await standIn.judge(c), ms: 0 });
    const score = scoreBank(runs);
    expect(score.answered).toBe(90);
    expect(score.usd).toBe(0);
  });
});
