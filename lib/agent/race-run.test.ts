import { describe, expect, it } from "vitest";
import { z } from "zod";
import { RAHAT_BAR_LIGHT_MODEL, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { anthropicAdapter } from "./adapters/anthropic";
import type { Adapter, Provider } from "./adapters";
import { RACE_CONTESTANTS, raceReport, type Contestant } from "./race";
import { CANT_ANSWER } from "./socket";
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
function seat(o: { claude?: StandInTurn[]; read?: RouteKind | null } = {}) {
  const mem = memoryRecords();
  const claude = standInModel(o.claude ?? [{ text: "Nobody." }]);
  const adapters: Record<Provider, Adapter> = { anthropic: { ...anthropicAdapter, model: () => claude } };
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

  it("keeps where a step failed, so an answer from a lookup that did not answer is not counted right (#739)", async () => {
    const { seat: s } = seat({
      claude: [
        { calls: [{ name: "section_attendance", input: { section: "4-A" } }] },
        { calls: [{ name: "section_attendance", input: { section: "4-A" } }] },
        { text: "The register lookup for 4-A failed." },
      ],
    });
    let calls = 0;
    const flaky: AnyRahatTool = {
      ...absences,
      run: async (input: { section: string }, signal?: AbortSignal) => {
        calls += 1;
        if (calls === 1) throw new Error("function public.registers_i_cover() does not exist");
        return absences.run(input, signal);
      },
    };
    const a = await askOne(ABSENT, contestant("sonnet-medium"), { ...s, tools: [flaky, diary] });
    expect(a.tools).toEqual(["section_attendance", "section_attendance"]);
    expect(a.failedAt).toEqual([0]);
    const clean = await askOne(ABSENT, contestant("sonnet-medium"), seat({ claude: [{ calls: [{ name: "section_attendance", input: { section: "4-A" } }] }, { text: "Kabir Test is absent." }] }).seat);
    expect(clean.failedAt).toBeUndefined();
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

  it("asked as the bar asks, opens a page first with no model and keeps it, and keeps the buttons under an answer (the spoken bank)", async () => {
    const { seat: s, mem, jev } = seat();
    const go = await askOne({ ...ABSENT, words: "Open the register for 4A." }, contestant("sonnet-medium"), s, ticking(), true);
    expect(go).toMatchObject({ outcome: "done", went: { href: "/dev-school/attendance", title: "Attendance" }, links: [], text: "", modelCalls: 0, costUsd: 0 });
    expect(mem.runs).toEqual([]);
    // The bar reads no kind first, so JEV is not asked.
    expect(jev.asked).toEqual([]);

    const linked: AnyRahatTool = {
      ...absences,
      run: async ({ section }: { section: string }) => ({ output: { section, absent: ["Kabir Test"] }, line: "1 child absent", links: [{ href: "/dev-school/sections/s-4a/attendance", title: "4-A register" }] }),
    };
    const noPage = seat({ claude: [{ calls: [{ name: "section_attendance", input: { section: "4-A" } }] }, { text: "Kabir Test is absent." }] }).seat;
    const answered = await askOne(ABSENT, contestant("sonnet-medium"), { ...noPage, deps: { ...noPage.deps, pages: async () => null }, tools: [linked, diary] }, ticking(), true);
    expect(answered).toMatchObject({ outcome: "done", went: null, links: [{ href: "/dev-school/sections/s-4a/attendance", title: "4-A register" }], text: "Kabir Test is absent." });
    // A contestant that would ask JEV asks it nothing here: the bar reads no kind.
    const jevSeat = seat({ read: "fact" });
    const byJev = await askOne({ ...ABSENT, words: "Open the register for 4A." }, contestant("jev-model"), jevSeat.seat, ticking(), true);
    expect(byJev).toMatchObject({ went: { title: "Attendance" }, jevCalls: 0 });
    expect(jevSeat.jev.asked).toEqual([]);
    // Rahat's own "Which Section?" is its whole answer: its buttons, and no model (#1583).
    const links = [
      { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" },
      { href: "/dev-school/sections/s-8b/attendance", title: "8-B register" },
    ];
    const choosing = seat().seat;
    const asked = await askOne({ ...ABSENT, words: "Rahat, open the register." }, contestant("sonnet-medium"), { ...choosing, deps: { ...choosing.deps, pages: async () => ({ ask: "Which Section?", links }) } }, ticking(), true);
    expect(asked).toMatchObject({ outcome: "done", went: null, links, text: "Which Section?", modelCalls: 0, costUsd: 0 });
    // The race itself keeps neither.
    const raced = await askOne(ABSENT, contestant("sonnet-medium"), seat().seat);
    expect(raced).not.toHaveProperty("went");
    expect(raced).not.toHaveProperty("links");
  });

  it("takes half of the table for the two JEV contestants", async () => {
    const model = seat({ read: "fact" });
    await askOne(ABSENT, contestant("jev-model"), model.seat);
    expect(model.mem.runs[0]).toMatchObject({ model: RAHAT_BAR_LIGHT_MODEL, effort: "medium", routedBy: "router" });
    const effort = seat({ read: "long" });
    await askOne(ABSENT, contestant("jev-effort"), effort.seat);
    expect(effort.mem.runs[0]).toMatchObject({ model: RAHAT_BAR_MODEL, effort: "high", routedBy: "router" });
  });

  it("asks no other model when Claude breaks off, and keeps the line the person reads", async () => {
    // Anthropic's models alone, with no backup (the owner, 10 November 2026).
    const broke = seat({ claude: [{ breaksOff: "Claude was saying" }] });
    const a = await askOne(ABSENT, contestant("sonnet-medium"), broke.seat);
    expect(a.models).toEqual([RAHAT_BAR_MODEL]);
    expect(broke.mem.runs).toEqual([expect.objectContaining({ provider: "anthropic", model: RAHAT_BAR_MODEL })]);
    expect(a.notice).toBe(CANT_ANSWER);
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
