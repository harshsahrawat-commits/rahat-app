import { describe, expect, it } from "vitest";
import { IDS_PER_READ } from "@/lib/requests/read";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { realPrepareDeps } from "./prepare-deps";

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
