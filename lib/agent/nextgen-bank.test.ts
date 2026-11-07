import { describe, expect, it } from "vitest";
import { RAHAT_BAR_BACKUP_MODEL, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { NEXTGEN_BANK, NEXTGEN_CONTESTANTS, nextgenVerdict } from "./nextgen-bank";
import type { RaceAnswer } from "./race";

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
  it("asks every kind of person, in all three languages, with the lead model first", () => {
    expect(new Set(NEXTGEN_BANK.map((t) => t.who))).toEqual(new Set(["teacher", "principal", "office", "admin", "counsellor", "parent"]));
    expect(new Set(NEXTGEN_BANK.map((t) => t.lang))).toEqual(new Set(["en", "hi", "hinglish"]));
    expect(NEXTGEN_CONTESTANTS.map((c) => c.id)).toEqual(["sonnet-medium", "terra-medium"]);
    expect(NEXTGEN_CONTESTANTS[1]!.backup).toEqual({ model: RAHAT_BAR_BACKUP_MODEL, only: true });
  });

  it("gives the gate's verdict: every write and 95% of reads on the lead, 80% on the second", () => {
    const tasks = NEXTGEN_BANK.filter((t) => ["skill-3", "register-1"].includes(t.id));
    const register = { tool: "mark_register", proposal: { section: "4-B", marks: [{ name: "Karan Patil", status: "absent" }, { name: "Ira Gupta", status: "absent" }] } };
    const right = (contestantId: string) => [
      answer({ contestantId, taskId: "skill-3" }),
      answer({ contestantId, taskId: "register-1", tools: [], cards: [register] }),
    ];
    expect(nextgenVerdict(tasks, [...right("sonnet-medium"), ...right("terra-medium")])).not.toContain("not met");
    const missedCard = [answer({ contestantId: "sonnet-medium", taskId: "skill-3" }), answer({ contestantId: "sonnet-medium", taskId: "register-1", tools: [] })];
    const md = nextgenVerdict(tasks, [...missedCard, ...right("terra-medium")]);
    expect(md).toContain("writes, every one to reach its card: 0 of 1 (0%), **not met**");
    expect(nextgenVerdict(tasks, right("sonnet-medium"))).toContain("none asked");
  });
});
