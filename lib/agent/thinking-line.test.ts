import { describe, expect, it } from "vitest";
import type { RaceAnswer } from "./race";
import { REGISTER_10_TIMES, taskIdOf, THINKING_LINE_IDS, thinkingLineReport, thinkingLineSet } from "./thinking-line";
import { TASK_BANK } from "./task-bank";

const answer = (taskId: string, over: Partial<RaceAnswer> = {}): RaceAnswer => ({
  taskId,
  contestantId: "sonnet-medium",
  outcome: "done",
  tools: [],
  cards: [],
  text: "",
  models: ["claude-sonnet-5-5"],
  firstWordsMs: 3000,
  totalMs: 4000,
  costUsd: 0.01,
  modelCalls: 2,
  jevCalls: 0,
  ...over,
});

describe("the thinking-line test's questions", () => {
  const set = thinkingLineSet(TASK_BANK);

  it("are twenty from the bank, from every kind of person, eight in Hindi or Hinglish, each reading before it answers", () => {
    const twenty = set.slice(0, 20);
    expect(new Set(twenty.map((t) => t.id)).size).toBe(20);
    expect(new Set(twenty.map((t) => t.who))).toEqual(new Set(["teacher", "principal", "office", "admin", "counsellor", "parent"]));
    expect(twenty.filter((t) => t.lang !== "en")).toHaveLength(8);
    expect(twenty.filter((t) => t.id !== "register-10").every((t) => t.reads.length > 0)).toBe(true);
  });

  it("then ask register-10 again, so it is asked five times in all under ids of their own (#631)", () => {
    expect(set).toHaveLength(THINKING_LINE_IDS.length + REGISTER_10_TIMES - 1);
    const register10 = set.filter((t) => taskIdOf(t.id) === "register-10");
    expect(register10.map((t) => t.id)).toEqual(["register-10", "register-10~2", "register-10~3", "register-10~4", "register-10~5"]);
    expect(new Set(register10.map((t) => t.words)).size).toBe(1);
    expect(new Set(set.map((t) => t.id)).size).toBe(set.length);
  });

  it("refuse a bank that no longer holds one of them", () => {
    expect(() => thinkingLineSet(TASK_BANK.filter((t) => t.id !== "parent-3"))).toThrow(/parent-3/);
  });
});

describe("the thinking-line report", () => {
  const set = thinkingLineSet(TASK_BANK);
  const r5 = set.find((t) => t.id === "register-5")!;
  const r10 = set.filter((t) => taskIdOf(t.id) === "register-10");
  const report = thinkingLineReport({
    tasks: [r5, ...r10.slice(0, 2)],
    answers: [
      answer("register-5", {
        tools: ["section_attendance"],
        timeline: [
          { ms: 1800, kind: "note", text: "Let me check 4-A's register | for October." },
          { ms: 2100, kind: "doing", text: "Reading 4-A's register from 1 to 31 October…" },
          { ms: 3600, kind: "words", text: "Two children" },
        ],
      }),
      answer("register-10", { cards: [{ tool: "mark_register", proposal: { section: "4-A", children: [] } }], timeline: [{ ms: 2500, kind: "doing", text: "Preparing 4-A's register for today…" }] }),
      answer("register-10~2", { cards: [], text: "Call each child's name, then mark them.", timeline: [] }),
    ],
    ranOn: "7 November 2026",
  });

  it("sets each answer's lines and notes side by side, in the order they came, in one table cell each", () => {
    expect(report).toContain("| 1.8 s |  | Let me check 4-A's register / for October. |");
    expect(report).toContain("| 2.1 s | Reading 4-A's register from 1 to 31 October… |  |");
    expect(report).toContain("First words at 3.6 s");
  });

  it("says how often and how soon each way had something to show, and which came first", () => {
    expect(report).toContain("Rahat's lines on 2 of 3 answers (2 lines in all); Claude's notes on 1 of 3 (1 notes in all)");
    expect(report).toContain("Claude's note on 1, neither on 1");
    expect(report).toContain("US$0.0300 for 3 answers");
  });

  it("scores register-10's asks on their own", () => {
    expect(report).toContain("register-10, asked 2 times (#631)");
    expect(report).toContain("right 1 of 2 times");
    expect(report).toContain("- register-10: wrong (proposed mark_register where no card was right");
    expect(report).toContain("- register-10~2: right");
  });
});
