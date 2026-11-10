import { describe, expect, it } from "vitest";
import { RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { NEXTGEN_BANK, NEXTGEN_CONTESTANTS, NEXTGEN_REPORT_AT, nextgenVerdict } from "./nextgen-bank";
import { raceReport, type RaceAnswer } from "./race";

const answer = (over: Partial<RaceAnswer>): RaceAnswer => ({
  taskId: "skill-3",
  contestantId: "sonnet-medium",
  outcome: "done",
  tools: ["my_skills"],
  cards: [],
  text: "You have no skills yet.",
  models: [RAHAT_BAR_MODEL],
  firstWordsMs: 900,
  totalMs: 2000,
  costUsd: 0.01,
  modelCalls: 2,
  jevCalls: 0,
  ...over,
});

describe("NextGen's bank", () => {
  it("asks every kind of person, in all three languages, of the lead model alone", () => {
    expect(new Set(NEXTGEN_BANK.map((t) => t.who))).toEqual(new Set(["teacher", "principal", "office", "admin", "counsellor", "parent"]));
    expect(new Set(NEXTGEN_BANK.map((t) => t.lang))).toEqual(new Set(["en", "hi", "hinglish"]));
    // Anthropic's models alone, with no backup (the owner, 10 November 2026).
    expect(NEXTGEN_CONTESTANTS.map((c) => c.id)).toEqual(["sonnet-medium"]);
    expect(NEXTGEN_CONTESTANTS.every((c) => c.vendor === "anthropic")).toBe(true);
  });

  it("gives the gate's verdict: every write and 95% of reads on the lead", () => {
    const tasks = NEXTGEN_BANK.filter((t) => ["skill-3", "register-1"].includes(t.id));
    const register = { tool: "mark_register", proposal: { section: "4-B", marks: [{ name: "Karan Patil", status: "absent" }, { name: "Ira Gupta", status: "absent" }] } };
    const right = (contestantId: string) => [
      answer({ contestantId, taskId: "skill-3" }),
      answer({ contestantId, taskId: "register-1", tools: [], cards: [register] }),
    ];
    expect(nextgenVerdict(tasks, right("sonnet-medium"))).not.toContain("not met");
    expect(nextgenVerdict(tasks, right("sonnet-medium"))).not.toContain("second model");
    const missedCard = [answer({ contestantId: "sonnet-medium", taskId: "skill-3" }), answer({ contestantId: "sonnet-medium", taskId: "register-1", tools: [] })];
    const md = nextgenVerdict(tasks, missedCard);
    expect(md).toContain("writes, every one to reach its card: 0 of 1 (0%), **not met**");
    expect(nextgenVerdict(tasks, [])).toContain("none asked");
  });

  it("names NextGen's bank and school in the report, not the race's", () => {
    const tasks = NEXTGEN_BANK.filter((t) => t.id === "skill-3");
    const md = raceReport({ tasks, answers: [answer({})], contestants: NEXTGEN_CONTESTANTS, ranOn: "7 November 2026", at: NEXTGEN_REPORT_AT });
    expect(md).toContain("# NextGen's bank, 7 November 2026");
    expect(md).toContain("1 questions from NextGen's bank, 0 of them in Hindi or Hinglish, asked of 1 contestants at NextGen Public School, on its own local stack.");
    expect(md).not.toContain("seeded dev school");
  });
});
