import { describe, expect, it } from "vitest";
import { z } from "zod";
import { RAHAT_BAR_BACKUP_CANDIDATES, RAHAT_BAR_LIGHT_MODEL, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { anthropicAdapter } from "./adapters/anthropic";
import { openaiAdapter } from "./adapters/openai";
import type { Adapter, Provider } from "./adapters";
import { RACE_CONTESTANTS, raceReport, type Contestant } from "./race";
import { askOne, runRace, type RaceSeat } from "./race-run";
import { memoryRecords } from "./records-in-memory";
import type { RouteKind } from "./router";
import { standInModel, standInRouter, type StandInTurn } from "./stand-in";
import type { BankTask } from "./task-bank";
import type { AnyRahatTool } from "./tools";

const ASKER = { userId: "user-ritu", schoolId: "school-dev", side: "staff" as const, staffId: "staff-ritu" };

const absences: AnyRahatTool = {
  name: "section_attendance",
  does: "read",
  description: "The register of a Section on a day.",
  input: z.object({ section: z.string() }),
  run: async ({ section }: { section: string }) => ({ output: { section, absent: ["Kabir Test"] }, line: "1 child absent" }),
};

const diary: AnyRahatTool = {
  name: "add_to_diary",
  does: "draft",
  description: "Proposes a diary entry as a card.",
  input: z.object({ words: z.string(), dueOn: z.string().nullable() }),
  run: async (input: { words: string; dueOn: string | null }) => ({
    output: { waiting: "A card is waiting." },
    line: "Card waiting: add to diary",
    card: { tool: "add_to_diary", title: "Add to your diary", proposal: input, cannotUndo: false },
  }),
};

const ABSENT: BankTask = { id: "register-1", who: "teacher", lang: "en", words: "Who is absent in 4-A today?", reads: ["section_attendance"], card: null, says: ["Kabir"] };
const REMIND: BankTask = {
  id: "diary-1",
  who: "teacher",
  lang: "hinglish",
  words: "Friday ko Aarav ki mummy ko call karna yaad dilana",
  reads: [],
  card: { tool: "add_to_diary", holds: { words: "Call Aarav's mother" } },
  says: [],
};

/** A seat for one question: fresh records, the stand-in models' scripts, and JEV's reading. */
function seat(o: { claude?: StandInTurn[]; openai?: StandInTurn[]; read?: RouteKind | null } = {}) {
  const mem = memoryRecords();
  const claude = standInModel(o.claude ?? [{ text: "Nobody." }]);
  const openai = standInModel(o.openai ?? [{ text: "Nobody." }], RAHAT_BAR_BACKUP_CANDIDATES[0]);
  const adapters: Record<Provider, Adapter> = { anthropic: { ...anthropicAdapter, model: () => claude }, openai: { ...openaiAdapter, model: () => openai } };
  const jev = standInRouter(o.read === undefined ? "job" : o.read);
  const s: RaceSeat = {
    asker: ASKER,
    deps: {
      records: mem.records,
      briefing: async () => ({ cached: "RULES AND SCHOOL", person: "You are answering Ritu Sharma, Teacher." }),
      adapterFor: (p) => adapters[p],
      router: jev.router,
      // A seat may match pages; the race never sends a question to one.
      pages: async () => ({ href: "/dev-school/attendance", title: "Attendance" }),
    },
    tools: [absences, diary],
  };
  return { seat: s, mem, jev };
}

const contestant = (id: string): Contestant => RACE_CONTESTANTS.find((c) => c.id === id)!;

/** A clock that moves 100 ms each time it is read. */
function ticking() {
  let t = 0;
  return () => (t += 100);
}

describe("the race's harness", () => {
  it("keeps what the person would have seen while waiting: Rahat's line for each lookup, Claude's notes and the first words, with when each came", async () => {
    const { seat: s } = seat({
      claude: [{ calls: [{ name: "section_attendance", input: { section: "4-A" } }], note: "Let me check 4-A's register." }, { text: "Kabir Test is absent today." }],
    });
    let clock = 0;
    const a = await askOne(ABSENT, contestant("sonnet-medium"), s, () => (clock += 100));
    expect(a.timeline?.map((e) => [e.kind, e.text])).toEqual([
      ["note", "Let me check 4-A's register."],
      ["doing", "Reading 4-A's register…"],
      ["words", expect.stringContaining("Kabir")],
    ]);
    const ms = a.timeline!.map((e) => e.ms);
    expect([...ms].sort((x, y) => x - y)).toEqual(ms);
    expect(a.firstWordsMs).toBe(ms.at(-1));
  });

  it("asks a question as a new chat on the contestant's own model and effort, without JEV, and keeps what the person saw", async () => {
    const { seat: s, mem, jev } = seat({
      claude: [
        { calls: [{ name: "section_attendance", input: { section: "4-A" } }], usage: { input: 3000, output: 50 } },
        { text: "Kabir Test is absent in 4-A today.", usage: { input: 200, output: 30 } },
      ],
    });
    const a = await askOne(ABSENT, contestant("sonnet-low"), s, ticking());

    expect(mem.runs).toEqual([expect.objectContaining({ provider: "anthropic", model: RAHAT_BAR_MODEL, effort: "low", routedBy: "fixed", kind: null })]);
    expect(jev.asked).toEqual([]);
    expect(a).toMatchObject({
      taskId: "register-1",
      contestantId: "sonnet-low",
      outcome: "done",
      tools: ["section_attendance"],
      cards: [],
      text: "Kabir Test is absent in 4-A today.",
      models: [RAHAT_BAR_MODEL],
      modelCalls: 2,
      jevCalls: 0,
    });
    expect(a.costUsd).toBe(mem.runs[0].end!.costUsd);
    expect(a.costUsd).toBeGreaterThan(0);
    expect(a.firstWordsMs).toBeGreaterThan(0);
    expect(a.totalMs).toBeGreaterThan(a.firstWordsMs!);
  });

  it("lets JEV's reading pick the model through the router table, and counts the call", async () => {
    const { seat: s, mem, jev } = seat({ read: "fact" });
    const a = await askOne(ABSENT, contestant("table"), s);
    expect(mem.runs[0]).toMatchObject({ model: RAHAT_BAR_LIGHT_MODEL, effort: "low", routedBy: "router", kind: "fact" });
    expect(jev.asked).toHaveLength(1);
    expect(a.jevCalls).toBe(1);
    // A question read as going to a page is still answered: the race measures the models.
    const go = await askOne(ABSENT, contestant("table"), seat({ read: "go" }).seat);
    expect(go.outcome).toBe("done");
  });

  it("takes half of the table for the two JEV contestants", async () => {
    const model = seat({ read: "fact" });
    await askOne(ABSENT, contestant("jev-model"), model.seat);
    expect(model.mem.runs[0]).toMatchObject({ model: RAHAT_BAR_LIGHT_MODEL, effort: "medium", routedBy: "router" });
    const effort = seat({ read: "long" });
    await askOne(ABSENT, contestant("jev-effort"), effort.seat);
    expect(effort.mem.runs[0]).toMatchObject({ model: RAHAT_BAR_MODEL, effort: "high", routedBy: "router" });
  });

  it("sends an OpenAI contestant's every question to its model, with the card it proposed", async () => {
    const { seat: s, mem } = seat({
      claude: [{ text: "Claude should not answer." }],
      openai: [{ calls: [{ name: "add_to_diary", input: { words: "Call Aarav's mother", dueOn: "2026-11-06" } }] }, { text: "Approve the card and it goes in your diary." }],
    });
    const a = await askOne(REMIND, contestant("sol"), s);
    expect(mem.runs).toEqual([expect.objectContaining({ provider: "openai", model: RAHAT_BAR_BACKUP_CANDIDATES[1] })]);
    expect(a).toMatchObject({
      outcome: "done",
      tools: ["add_to_diary"],
      cards: [{ tool: "add_to_diary", proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" } }],
      models: [RAHAT_BAR_BACKUP_CANDIDATES[1]],
      modelCalls: 2,
    });
  });

  it("keeps the words a person reads when the backup carries a question on", async () => {
    const backed = seat({
      claude: [{ breaksOff: "Claude was saying" }],
      openai: [{ text: "Kabir Test is absent." }],
    });
    // Claude breaks off partway, with a backup standing by (not "only") on the table's contestant.
    const table = { ...contestant("table"), backup: { model: RAHAT_BAR_BACKUP_CANDIDATES[0], only: false } };
    const a = await askOne(ABSENT, table, backed.seat);
    expect(a.models).toEqual([RAHAT_BAR_MODEL, RAHAT_BAR_BACKUP_CANDIDATES[0]]);
    expect(a.text).toBe("Kabir Test is absent.");
  });

  it("asks every question of every contestant in turn, and the report scores them", async () => {
    const heard: string[] = [];
    const answers = await runRace({
      tasks: [ABSENT, REMIND],
      contestants: [contestant("sonnet-medium"), contestant("haiku")],
      seatFor: async (_who, c) =>
        seat({
          claude:
            c.id === "haiku"
              ? [{ text: "I can't tell." }]
              : [
                  { calls: [{ name: "section_attendance", input: { section: "4-A" } }, { name: "add_to_diary", input: { words: "Call Aarav's mother on Friday", dueOn: null } }] },
                  { text: "Kabir Test is absent, and the reminder is on a card." },
                ],
        }).seat,
      onAnswer: (a) => heard.push(`${a.contestantId}:${a.taskId}`),
    });
    expect(heard).toEqual(["sonnet-medium:register-1", "sonnet-medium:diary-1", "haiku:register-1", "haiku:diary-1"]);
    const report = raceReport({ tasks: [ABSENT, REMIND], answers, contestants: [contestant("sonnet-medium"), contestant("haiku")], ranOn: "5 November 2026", standIn: true });
    // Sonnet's first answer proposed a card where none was right; its second was right.
    expect(report).toContain("| Sonnet 5.5 at medium for everything | 1/2 | 1/1 |");
    expect(report).toContain("| Haiku 5.5 for everything | 0/2 | 0/1 |");
    expect(report).toContain("- register-1: proposed add_to_diary where no card was right");
    expect(report).toContain("- diary-1: no add_to_diary card");
  });
});
