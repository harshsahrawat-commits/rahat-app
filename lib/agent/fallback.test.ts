import { describe, expect, it } from "vitest";
import { RAHAT_BAR_BACKUP_MODEL, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { CANT_ANSWER } from "./bar-words";
import { FALLBACK_PARTS, fallbackReport, fallbackScore, fallbackSet } from "./fallback";
import type { RaceAnswer } from "./race";
import { TASK_BANK } from "./task-bank";

const answer = (over: Partial<RaceAnswer>): RaceAnswer => ({
  taskId: "skill-3",
  contestantId: "bar",
  outcome: "done",
  tools: ["my_skills"],
  cards: [],
  text: "You have one skill.",
  models: [RAHAT_BAR_MODEL],
  firstWordsMs: 900,
  totalMs: 2000,
  costUsd: 0.01,
  modelCalls: 2,
  jevCalls: 0,
  ...over,
});
const task = (id: string) => TASK_BANK.find((t) => t.id === id)!;

describe("the fallback run", () => {
  it("asks nine of the bank's questions in three parts, each with fewer keys", () => {
    const set = fallbackSet(TASK_BANK);
    expect(set.map((s) => s.part)).toEqual(["both", "both", "both", "claude_gone", "claude_gone", "claude_gone", "claude_gone", "both_gone", "both_gone"]);
    expect(FALLBACK_PARTS.map((p) => p.keys.length)).toEqual([2, 1, 0]);
    expect(() => fallbackSet(TASK_BANK.filter((t) => t.id !== "marks-5"))).toThrow("marks-5");
  });

  it("wants Claude alone with both keys, then the backup taking over twice before the questions go straight to it", () => {
    expect(fallbackScore("both", 0, task("skill-3"), answer({})).passed).toBe(true);
    expect(fallbackScore("both", 0, task("skill-3"), answer({ models: [RAHAT_BAR_MODEL, RAHAT_BAR_BACKUP_MODEL] })).passed).toBe(false);

    const handedOver = answer({ taskId: "marks-5", tools: ["my_tests"], models: [RAHAT_BAR_MODEL, RAHAT_BAR_BACKUP_MODEL] });
    const straight = answer({ taskId: "marks-5", tools: ["my_tests"], models: [RAHAT_BAR_BACKUP_MODEL] });
    expect(fallbackScore("claude_gone", 0, task("marks-5"), handedOver)).toEqual({ passed: true, right: true, misses: [] });
    expect(fallbackScore("claude_gone", 1, task("marks-5"), handedOver).passed).toBe(true);
    expect(fallbackScore("claude_gone", 2, task("marks-5"), handedOver).passed).toBe(false);
    expect(fallbackScore("claude_gone", 2, task("marks-5"), straight).passed).toBe(true);
    // An answer the bank scores wrong still finished on the backup: reported, not failed.
    expect(fallbackScore("claude_gone", 3, task("marks-5"), { ...straight, tools: [] })).toMatchObject({ passed: true, right: false });
    expect(fallbackScore("claude_gone", 3, task("marks-5"), { ...straight, outcome: "unavailable", text: "", notice: CANT_ANSWER }).passed).toBe(false);
  });

  it("wants the line for no answer, no card and nothing spent once both keys are gone", () => {
    const none = answer({ taskId: "settings-1", outcome: "unavailable", text: "", notice: CANT_ANSWER, tools: [], costUsd: 0 });
    expect(fallbackScore("both_gone", 0, task("settings-1"), none).passed).toBe(true);
    expect(fallbackScore("both_gone", 0, task("settings-1"), { ...none, costUsd: 0.002 }).misses).toEqual(["spent US$0.0020"]);
    expect(fallbackScore("both_gone", 0, task("settings-1"), { ...none, outcome: "done", text: "Dev School" }).passed).toBe(false);
  });

  it("reports each part, and says when the runs' record of hand-overs differs from the answers", () => {
    const rows = fallbackSet(TASK_BANK).map(({ task: t, part }, i) => {
      const a =
        part === "both"
          ? answer({ taskId: t.id })
          : part === "claude_gone"
            ? answer({ taskId: t.id, models: i < 5 ? [RAHAT_BAR_MODEL, RAHAT_BAR_BACKUP_MODEL] : [RAHAT_BAR_BACKUP_MODEL] })
            : answer({ taskId: t.id, outcome: "unavailable", text: "", notice: CANT_ANSWER, costUsd: 0 });
      return { task: t, part, answer: a, score: fallbackScore(part, part === "claude_gone" ? i - 3 : 0, t, a) };
    });
    const md = fallbackReport({ rows, ranOn: "7 November 2026", standIn: false, handedOverLogged: 2 });
    expect(md).toContain("**Passed.** 9 of 9 answers as the gate asks");
    expect(md).toContain("## Claude's key removed");
    expect(md).toContain(`| marks-5 | teacher | ${RAHAT_BAR_MODEL} then ${RAHAT_BAR_BACKUP_MODEL} | done | yes |`);
    expect(fallbackReport({ rows, ranOn: "7 November 2026", standIn: false, handedOverLogged: 1 })).toContain("**Not passed.**");
  });
});
