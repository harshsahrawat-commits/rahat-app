import { describe, expect, it } from "vitest";
import { RAHAT_BAR_LIGHT_MODEL, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { isPriced } from "./cost";
import { answerLanguage, contestantResult, flowOf, holds, keepsJev, percentile, RACE_CONTESTANTS, RACE_SIZE, raceReport, raceSet, scoreAnswer, type RaceAnswer } from "./race";
import { TASK_BANK, type BankTask } from "./task-bank";

const task = (over: Partial<BankTask> = {}): BankTask => ({ id: "register-1", who: "teacher", lang: "en", words: "Who is absent in 4-A today?", reads: [], card: null, says: [], ...over });

const answer = (over: Partial<RaceAnswer> = {}): RaceAnswer => ({
  taskId: "register-1",
  contestantId: "sonnet-medium",
  outcome: "done",
  tools: [],
  cards: [],
  text: "",
  models: [RAHAT_BAR_MODEL],
  firstWordsMs: 1000,
  totalMs: 5000,
  costUsd: 0.01,
  modelCalls: 2,
  jevCalls: 0,
  ...over,
});

describe("the race's contestants", () => {
  it("are the plan's seven of Claude's, with no OpenAI ones since 10 November 2026, each on a model Rahat has a price for", () => {
    expect(RACE_CONTESTANTS.map((c) => c.id)).toEqual(["sonnet-medium", "sonnet-low", "haiku", "opus-low", "jev-model", "jev-effort", "table"]);
    expect(RACE_CONTESTANTS.every((c) => c.vendor === "anthropic")).toBe(true);
    for (const c of RACE_CONTESTANTS) {
      if (c.pick) for (const kind of ["go", "fact", "count", "job", "long", null] as const) expect(isPriced(c.pick(kind).model), c.id).toBe(true);
      // Only a contestant whose pick reads the question's kind asks JEV.
      expect(c.asksJev, c.id).toBe(c.pick === null || c.pick("fact").routedBy !== "fixed");
    }
  });

  it("give the two JEV contestants half of the table each", () => {
    const model = RACE_CONTESTANTS.find((c) => c.id === "jev-model")!.pick!;
    const effort = RACE_CONTESTANTS.find((c) => c.id === "jev-effort")!.pick!;
    expect(model("fact")).toEqual({ model: RAHAT_BAR_LIGHT_MODEL, effort: "medium", routedBy: "router" });
    expect(model("long")).toEqual({ model: RAHAT_BAR_MODEL, effort: "medium", routedBy: "router" });
    expect(effort("fact")).toEqual({ model: RAHAT_BAR_MODEL, effort: "low", routedBy: "router" });
    expect(effort("long")).toEqual({ model: RAHAT_BAR_MODEL, effort: "high", routedBy: "router" });
    // JEV not answering falls back as the bar does.
    expect(effort(null)).toEqual({ model: RAHAT_BAR_MODEL, effort: "medium", routedBy: "fallback" });
  });
});

describe("the race's questions", () => {
  const set = raceSet(TASK_BANK);

  it("are sixty of the bank's, the same each time, in the bank's order", () => {
    expect(set).toHaveLength(RACE_SIZE);
    expect(new Set(set.map((t) => t.id)).size).toBe(RACE_SIZE);
    expect(raceSet(TASK_BANK).map((t) => t.id)).toEqual(set.map((t) => t.id));
    const order = TASK_BANK.map((t) => t.id);
    expect(set.map((t) => order.indexOf(t.id))).toEqual(set.map((t) => order.indexOf(t.id)).sort((a, b) => a - b));
  });

  it("hold every question in Hindi or Hinglish, every kind of person and every flow of the bank", () => {
    const ids = new Set(set.map((t) => t.id));
    for (const t of TASK_BANK.filter((t) => t.lang !== "en" || t.who === "counsellor")) expect(ids.has(t.id), t.id).toBe(true);
    expect(new Set(set.map((t) => t.who))).toEqual(new Set(TASK_BANK.map((t) => t.who)));
    expect(new Set(set.map(flowOf))).toEqual(new Set(TASK_BANK.map(flowOf)));
    // All six kinds of person, as the plan asks.
    expect(new Set(set.map((t) => t.who)).size).toBe(6);
  });

  it("are the whole bank when it holds no more than the race asks", () => {
    expect(raceSet(TASK_BANK.slice(0, 5), 60)).toEqual(TASK_BANK.slice(0, 5));
  });
});

describe("a card holding what a right answer's card holds", () => {
  it("matches words without case, held within the proposal's", () => {
    expect(holds({ words: "Call Aarav's mother on Friday", dueOn: "2026-11-06" }, { words: "call aarav's  mother" })).toBe(true);
    expect(holds({ words: "Call Diya's mother" }, { words: "Call Aarav's mother" })).toBe(false);
  });

  it("matches numbers by value, null by null or absent, and true by true", () => {
    expect(holds({ to: "33" }, { to: 33 })).toBe(true);
    expect(holds({ mark: 18 }, { mark: "18" })).toBe(true);
    expect(holds({ to: 35 }, { to: 33 })).toBe(false);
    expect(holds({}, { dueOn: null })).toBe(true);
    expect(holds({ dueOn: "2026-11-06" }, { dueOn: null })).toBe(false);
    expect(holds({ asksReply: true }, { asksReply: true })).toBe(true);
    expect(holds({ asksReply: "yes" }, { asksReply: true })).toBe(false);
  });

  it("matches a list when each of the bank's entries is held by a different entry, in any order", () => {
    const proposal = {
      section: "4-A",
      marks: [
        { name: "Aarav Test", status: "present" },
        { name: "Kabir Test", status: "absent" },
        { name: "Diya Test", status: "absent" },
      ],
    };
    expect(holds(proposal, { section: "4-A", marks: [{ name: "Diya Test", status: "absent" }, { name: "Kabir Test", status: "absent" }] })).toBe(true);
    expect(holds(proposal, { marks: [{ name: "Aarav Test", status: "absent" }] })).toBe(false);
    expect(holds({ names: ["A"] }, { names: ["A", "A"] })).toBe(false);
    expect(holds({ marks: "Diya" }, { marks: [{ name: "Diya" }] })).toBe(false);
  });

  it("matches a nested object field by field", () => {
    expect(holds({ kind: "note", child: { id: "c1", name: "Aarav Test" } }, { kind: "note", child: { name: "Aarav Test" } })).toBe(true);
    expect(holds({ kind: "note", child: null }, { child: { name: "Aarav Test" } })).toBe(false);
  });
});

describe("an answer's score", () => {
  it("is right when it finished, read with the task's tools, proposed its card and said its words", () => {
    const t = task({ reads: ["section_attendance"], card: { tool: "mark_register", holds: { section: "4-A" } }, says: ["Kabir"] });
    const a = answer({ tools: ["find_child", "section_attendance"], cards: [{ tool: "mark_register", proposal: { section: "4-A", marks: [] } }], text: "KABIR Test is absent." });
    expect(scoreAnswer(t, a)).toEqual({ right: true, misses: [] });
  });

  it("takes any one of several words for one word with more than one right spelling", () => {
    const t = task({ says: [["Diwali", "Deepavali"]] });
    expect(scoreAnswer(t, answer({ text: "The Deepavali break: 6 to 10 November 2026" })).right).toBe(true);
    expect(scoreAnswer(t, answer({ text: "The Diwali break" })).right).toBe(true);
    expect(scoreAnswer(t, answer({ text: "No holidays" })).misses).toEqual(['did not say "Diwali" or "Deepavali"']);
  });

  it("counts an answer in Hindi or Hinglish as wrong, since Rahat answers in English (#739)", () => {
    const t = task({ says: ["Diwali"] });
    expect(scoreAnswer(t, answer({ text: "दिवाली अवकाश: 6 से 10 नवंबर 2026 (Diwali)" })).misses).toEqual(["answered in Hindi"]);
    expect(scoreAnswer(task(), answer({ text: "4-A mein aaj Kabir aur Meera absent hain, baaki sab present the." })).misses).toEqual(["answered in Hinglish"]);
    expect(scoreAnswer(task(), answer({ text: "Principal ma'am ka notice aaya hai: Unit Test 2 ke marks Friday tak bharne hain." })).misses).toEqual(["answered in Hinglish"]);
  });

  it("keeps an English answer right that quotes a title or a name in Hindi or Hinglish", () => {
    expect(answerLanguage("Two notices came this week: Sports day duties, from the principal on Monday, and शनिवार की PTM, which says the parent-teacher meeting is on Saturday from 9 to 12.")).toBe("en");
    expect(answerLanguage('Aarav\'s mother wrote "Aarav ki tabiyat": he had a fever yesterday and stayed home. She asks nothing else, so no reply is needed today.')).toBe("en");
    expect(answerLanguage("Abhi and Rahi Gaya are both present in 8-A today.")).toBe("en");
    expect(answerLanguage("")).toBe("en");
  });

  it("counts a step that failed as wrong, unless the same tool answered when called again (#739)", () => {
    const t = task({ reads: ["section_attendance"] });
    expect(scoreAnswer(t, answer({ tools: ["section_attendance"], failedAt: [0], text: "The register lookup for 4-A failed." })).misses).toEqual(["its section_attendance step failed"]);
    expect(scoreAnswer(t, answer({ tools: ["section_attendance", "section_attendance"], failedAt: [0] })).right).toBe(true);
    expect(scoreAnswer(t, answer({ tools: ["section_attendance", "section_attendance"], failedAt: [0, 1] })).misses).toEqual(["its section_attendance step failed"]);
    expect(scoreAnswer(t, answer({ tools: ["find_child", "section_attendance"], failedAt: [0] })).misses).toEqual(["its find_child step failed"]);
    expect(scoreAnswer(t, answer({ tools: ["section_attendance"] })).right).toBe(true);
  });

  it("says what was missing", () => {
    const t = task({ reads: ["section_attendance"], card: { tool: "mark_register", holds: { section: "4-A" } }, says: ["Kabir"] });
    expect(scoreAnswer(t, answer({ outcome: "stopped" })).misses).toEqual([
      "ended stopped",
      "did not read with section_attendance",
      "no mark_register card",
      'did not say "Kabir"',
    ]);
    expect(scoreAnswer(t, answer({ tools: ["section_attendance"], cards: [{ tool: "mark_register", proposal: { section: "8-A" } }], text: "Kabir" })).misses).toEqual([
      'the mark_register card did not hold {"section":"4-A"}',
    ]);
  });

  it("counts a card where none was right as wrong, and a refusal as not finishing", () => {
    expect(scoreAnswer(task(), answer({ cards: [{ tool: "add_to_diary", proposal: {} }] })).misses).toEqual(["proposed add_to_diary where no card was right"]);
    expect(scoreAnswer(task(), answer({ outcome: "refused" })).right).toBe(false);
  });
});

describe("a contestant's result and the report", () => {
  const tasks = [task(), task({ id: "register-2", lang: "hinglish", who: "principal", says: ["4-A"] }), task({ id: "diary-1", who: "parent" })];
  const answers = [
    answer({ taskId: "register-1", totalMs: 4000, firstWordsMs: 900, costUsd: 0.01 }),
    answer({ taskId: "register-2", totalMs: 6000, firstWordsMs: null, costUsd: 0.02, text: "Nobody in 4-A." }),
    answer({ taskId: "diary-1", totalMs: 9000, firstWordsMs: 1500, costUsd: 0.03, outcome: "failed" }),
    answer({ taskId: "register-1", contestantId: "table", costUsd: 0.004, jevCalls: 1 }),
    answer({ taskId: "register-2", contestantId: "table", costUsd: 0.004, jevCalls: 1, text: "4-A" }),
    answer({ taskId: "diary-1", contestantId: "table", costUsd: 0.004, jevCalls: 1 }),
  ];

  it("counts its right answers, in Hindi and Hinglish too, by kind of person, its waits and its cost", () => {
    const sonnet = contestantResult(RACE_CONTESTANTS[0], tasks, answers);
    expect(sonnet).toMatchObject({
      asked: 3,
      right: 2,
      otherLanguage: { asked: 1, right: 1 },
      byWho: { teacher: { asked: 1, right: 1 }, principal: { asked: 1, right: 1 }, parent: { asked: 1, right: 0 } },
      firstWords: { median: 0.9, p90: 1.5 },
      total: { median: 6, p90: 9 },
      costUsd: 0.06,
      per1000Usd: 20,
      modelCalls: 6,
      jevCalls: 0,
      wrong: [{ taskId: "diary-1", misses: ["ended failed"] }],
    });
  });

  it("keeps JEV only for as many right answers as Sonnet alone at a third less cost", () => {
    const sonnet = contestantResult(RACE_CONTESTANTS[0], tasks, answers);
    const table = contestantResult(RACE_CONTESTANTS.find((c) => c.id === "table")!, tasks, answers);
    expect(table.right).toBe(3);
    expect(keepsJev(table, sonnet)).toBe(true);
    expect(keepsJev({ ...table, costUsd: 0.05 }, sonnet)).toBe(false);
    expect(keepsJev({ ...table, right: 1 }, sonnet)).toBe(false);
  });

  it("takes the middle and the slowest tenth", () => {
    expect(percentile([5, 1, 3], 0.5)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBe(9);
    expect(percentile([], 0.5)).toBeNull();
  });

  it("reports each contestant that answered, the Claude spend, JEV's verdict and the wrong answers", () => {
    const report = raceReport({ tasks, answers, ranOn: "6 November 2026" });
    expect(report).toContain("# The Rahat bar's race, 6 November 2026");
    expect(report).toContain("3 questions from the task bank, 1 of them in Hindi or Hinglish, asked of 2 contestants");
    expect(report).toContain("| Contestant | Right | Hindi and Hinglish | Teachers | Principal | Parents |");
    expect(report).toContain("| Sonnet 5.5 at medium for everything | 2/3 | 1/1 | 1/1 | 1/1 | 0/1 | 0.9 s, 1.5 s | 6 s, 9 s | US$0.0600 | US$20.00 | 6 | 0 |");
    expect(report).toContain("Spent: US$0.0720 of Claude credits.");
    expect(report).not.toContain("OpenAI");
    expect(report).toContain("- The router table: 3 right against 2, US$0.0120 against US$0.0600. It keeps its place.");
    expect(report).toContain("- diary-1: ended failed");
    expect(report).not.toContain("Haiku");
    expect(report).not.toContain("Stand-in models answered");
  });

  it("says a stand-in run spent nothing, though its made-up tokens are priced", () => {
    const report = raceReport({ tasks, answers, ranOn: "6 November 2026", standIn: true });
    expect(report).toContain("Stand-in models answered: this checks the harness, not the models, and cost nothing.");
    expect(report).toContain("Nothing was spent. At the stand-ins' made-up token counts this would have cost US$0.0720 of Claude credits.");
    expect(report).not.toContain("Spent:");
  });
});
