import { afterEach, describe, expect, it, vi } from "vitest";
import { IDS_PER_READ } from "@/lib/requests/read";
import { recipientRow, requestRow } from "@/lib/test-utils/staff-parent-school";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { anthropicAdapter } from "./adapters/anthropic";
import { realPrepareDeps } from "./prepare-deps";
import { memoryRecords } from "./records-in-memory";
import { standInModel } from "./stand-in";

/**
 * The reads behind preparing replies name every waiting conversation, which
 * can be several hundred now that a busy school's lists hold every open one
 * (#960), so they go in batches: an address of about 205 ids is refused.
 */

const SCHOOL = "s1";
const asker = { userId: "u1", schoolId: SCHOOL, staffId: "staff-me" };
const ids = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => `${prefix}${String(i).padStart(3, "0")}`);
const named = (db: ReturnType<typeof createMockSupabase>, table: string) =>
  db.callsFor(table).filter((c) => c.method === "in").map((c) => c.args[1] as string[]);

describe("realPrepareDeps", () => {
  it("keeps the conversation's id with the question, so a later question in the chat finds it", async () => {
    const mem = memoryRecords();
    const deps = realPrepareDeps({
      db: createMockSupabase({ responses: {} }) as never,
      asker: { ...asker, side: "staff" } as never,
      deps: {
        records: mem.records,
        briefing: async () => ({ cached: "RULES", person: "You are answering Tarun Rao." }),
        adapterFor: () => ({ ...anthropicAdapter, model: () => standInModel([{ text: "Done." }]) }),
        router: null,
      } as never,
      tools: [],
    });
    const conversation = { id: "eeeeeeee-0000-4000-8000-000000000001", title: "Friday's test", askerName: "Pooja Mehta", lastMessageAt: "2026-11-09T01:00:00.000Z" };
    await deps.run({ conversation, requestKey: "key-1", words: "Prepare my reply to this message.", title: "Reply to Pooja Mehta: Friday's test", note: "A note." });
    expect((await mem.records.history(mem.chats[0].id)).map((m) => m.about)).toEqual([conversation.id, undefined]);
  });

  it("looks for waiting reply cards in batches, and keeps each conversation's newest (#960)", async () => {
    const requestIds = ids(230, "r");
    const db = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "rahat_cards.select": (chain) => {
          const batch = chain.find((c) => c.method === "in")!.args[1] as string[];
          return {
            data: batch.includes("r225")
              ? [
                  { proposal: { requestId: "r225" }, created_at: "2026-11-20T04:00:00Z" },
                  { proposal: { requestId: "r225" }, created_at: "2026-11-21T04:00:00Z" },
                ]
              : batch.includes("r010")
                ? [{ proposal: { requestId: "r010" }, created_at: "2026-11-19T04:00:00Z" }]
                : [],
          };
        },
      },
    });
    const deps = realPrepareDeps({ db: db as never, asker: asker as never, deps: {} as never, tools: [] });
    const cards = await deps.replyCards(requestIds);
    expect(named(db, "rahat_cards").map((b) => b.length)).toEqual([IDS_PER_READ, IDS_PER_READ, IDS_PER_READ, IDS_PER_READ, 30]);
    expect(named(db, "rahat_cards").flat()).toEqual(requestIds);
    expect(cards).toEqual(
      new Map([
        ["r010", "2026-11-19T04:00:00Z"],
        ["r225", "2026-11-21T04:00:00Z"],
      ]),
    );
  });

  it("asks which runs started in batches too, and reads nothing for none", async () => {
    const keys = ids(120, "k");
    const db = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "rahat_runs.select": (chain) => {
          const batch = chain.find((c) => c.method === "in")!.args[1] as string[];
          return { data: batch.filter((k) => k === "k001" || k === "k119").map((k) => ({ request_key: k })) };
        },
      },
    });
    const deps = realPrepareDeps({ db: db as never, asker: asker as never, deps: {} as never, tools: [] });
    expect(await deps.started(keys)).toEqual(new Set(["k001", "k119"]));
    expect(named(db, "rahat_runs").map((b) => b.length)).toEqual([IDS_PER_READ, IDS_PER_READ, 20]);
    expect(await deps.started([])).toEqual(new Set());
    expect(await deps.replyCards([])).toEqual(new Map());
    expect(db.callsFor("rahat_cards")).toEqual([]);
    expect(named(db, "rahat_runs")).toHaveLength(3);
  });

  it("throws when a later batch fails, rather than preparing a reply twice", async () => {
    const db = createMockSupabase({
      user: { id: "u1" },
      responses: {
        "rahat_runs.select": (chain) => {
          const batch = chain.find((c) => c.method === "in")!.args[1] as string[];
          return batch.includes("k060") ? { data: null, error: { message: "boom" } } : { data: [] };
        },
      },
    });
    const deps = realPrepareDeps({ db: db as never, asker: asker as never, deps: {} as never, tools: [] });
    await expect(deps.started(ids(70, "k"))).rejects.toThrow();
  });
});

describe("the replies Rahat prepares for a Class teacher whose own child is in her Class (#934)", () => {
  afterEach(() => vi.useRealTimers());

  const RAO = "staff-rao";
  const KABIR = "child-kabir";
  const DIYA = "child-diya";
  const toRao = { staffId: RAO, name: "Meera Rao" };
  const questions = [
    requestRow("r-kabir", { asker_name: "Vikram Rao", asker_student_id: KABIR, title: "Kabir's homework diary" }),
    requestRow("r-diya", { asker_name: "Sunil Nair", asker_student_id: DIYA, title: "Diya's homework diary" }),
  ];

  /**
   * Ms Rao (teacher; Class teacher of 3-A) is Kabir's mother: Kabir's father asked her by name about Kabir's
   * homework diary, and Diya's father asked her about Diya's. `children` are the children the database says are hers.
   */
  const waiting = async (children: string[]) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T05:00:00Z"));
    const db = createMockSupabase({
      user: { id: "u-rao" },
      responses: {
        "rpc.parent_children_display": { data: children.map((student_id) => ({ student_id, class_label: "3-A" })) },
        "requests.select": (chain) => ({ data: chain.some((c) => c.method === "eq" && c.args[0] === "state" && c.args[1] === "open") ? questions : [] }),
        "request_recipients.select": { data: questions.map((q) => recipientRow(q.id, toRao)) },
      },
    });
    const deps = realPrepareDeps({ db: db as never, asker: { userId: "u-rao", schoolId: "s1", staffId: RAO } as never, deps: {} as never, tools: [] });
    return (await deps.waiting()).map((w) => w.id).sort();
  };

  it("prepares Ms Rao, Kabir's mother, a reply to Diya's father and none to Kabir's father, whose question is her own family's", async () => {
    expect(await waiting([KABIR])).toEqual(["r-diya"]);
  });

  it("prepares another Class teacher, who is no parent here, a reply to both, as before", async () => {
    expect(await waiting([])).toEqual(["r-diya", "r-kabir"]);
  });
});
