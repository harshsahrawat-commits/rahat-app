import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockSupabase } from "@/lib/test-utils/supabase-mock";
import type { DueTask } from "./due";
import type { AskInput, SocketEvent } from "./socket";
import type { ServerSupabase } from "./tools/context";

const { admin, asked, events } = vi.hoisted(() => ({
  admin: { current: null as unknown },
  asked: [] as unknown[],
  events: { current: [] as unknown[] },
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin.current }));
vi.mock("./socket", () => ({
  ask: async function* (input: unknown) {
    asked.push(input);
    for (const e of events.current) yield e;
  },
}));

import { realDueDeps } from "./due-deps";

const ASKER = { userId: "user-sharma", schoolId: "school-dev", side: "staff" as const, staffId: "staff-sharma" };
const TASK: DueTask = {
  id: "dddddddd-0000-4000-8000-000000000001",
  title: "Friday marks",
  words: "Tell me which of my tests still have missing marks",
  weekdays: [5],
  onDate: null,
  at: "15:00",
  nextRunAt: "2026-11-06T09:30:00+00:00",
  skillId: null,
};

function wire(person: MockSupabase, service: MockSupabase) {
  admin.current = service;
  return realDueDeps({ db: person as unknown as ServerSupabase, asker: ASKER, deps: {} as never, tools: [] });
}

beforeEach(() => {
  asked.length = 0;
  events.current = [];
});

describe("the real reads, writes and run of a person's due tasks", () => {
  it("reads only the person's own running staff tasks that are due, under their sign-in, the earliest first", async () => {
    const person = createMockSupabase({
      user: { id: ASKER.userId },
      responses: {
        "rahat_scheduled_tasks.select": {
          data: [{ id: TASK.id, title: TASK.title, words: TASK.words, weekdays: [5], on_date: null, at_time: "15:00:00", next_run_at: TASK.nextRunAt, skill_id: null }],
          error: null,
        },
      },
    });
    const service = createMockSupabase({ user: null, responses: {} });
    const now = new Date("2026-11-06T10:30:00.000Z");
    expect(await wire(person, service).due(now)).toEqual([TASK]);
    const calls = person.callsFor("rahat_scheduled_tasks").map((c) => [c.method, ...c.args]);
    expect(calls).toEqual(
      expect.arrayContaining([
        ["eq", "school_id", ASKER.schoolId],
        ["eq", "user_id", ASKER.userId],
        ["eq", "side", "staff"],
        ["is", "stopped_at", null],
        ["lte", "next_run_at", now.toISOString()],
        ["order", "next_run_at"],
      ]),
    );
    expect(service.calls).toEqual([]);
  });

  it("claims a task only while it still holds the moment read and is not stopped, through Rahat's server", async () => {
    const service = createMockSupabase({ user: null, responses: { "rahat_scheduled_tasks.update": { data: [{ id: TASK.id }], error: null } } });
    const deps = wire(createMockSupabase({ user: { id: ASKER.userId }, responses: {} }), service);
    const next = new Date("2026-11-20T09:30:00.000Z");
    expect(await deps.claim(TASK.id, TASK.nextRunAt, next, false)).toBe(true);
    const calls = service.callsFor("rahat_scheduled_tasks").map((c) => [c.method, ...c.args]);
    expect(calls).toEqual([
      ["update", { next_run_at: next.toISOString() }],
      ["eq", "id", TASK.id],
      ["eq", "next_run_at", TASK.nextRunAt],
      ["is", "stopped_at", null],
      ["select", "id"],
    ]);

    // Another visit moved it first: nothing changed.
    const lost = createMockSupabase({ user: null, responses: { "rahat_scheduled_tasks.update": { data: [], error: null } } });
    expect(await wire(createMockSupabase({ user: { id: ASKER.userId }, responses: {} }), lost).claim(TASK.id, TASK.nextRunAt, next, false)).toBe(false);
  });

  it("stops a task on one date as it claims it, and says when the claim failed", async () => {
    const service = createMockSupabase({ user: null, responses: { "rahat_scheduled_tasks.update": { data: [{ id: TASK.id }], error: null } } });
    await wire(createMockSupabase({ user: { id: ASKER.userId }, responses: {} }), service).claim(TASK.id, TASK.nextRunAt, null, true);
    const update = service.callsFor("rahat_scheduled_tasks")[0]!;
    expect(update.args[0]).toMatchObject({ next_run_at: null, stopped_at: expect.any(String) });

    const broken = createMockSupabase({ user: null, responses: { "rahat_scheduled_tasks.update": { data: null, error: { message: "denied" } } } });
    await expect(wire(createMockSupabase({ user: { id: ASKER.userId }, responses: {} }), broken).claim(TASK.id, TASK.nextRunAt, null, true)).rejects.toThrow("claim scheduled task: denied");
  });

  it("runs the task's words as the person's question, tied to the task, and answers the run it started", async () => {
    const deps = wire(createMockSupabase({ user: { id: ASKER.userId }, responses: {} }), createMockSupabase({ user: null, responses: {} }));
    events.current = [
      { type: "start", chatId: "chat-1", runId: "run-1" },
      { type: "text", text: "3 tests." },
      { type: "end", outcome: "done", notice: null },
    ] satisfies SocketEvent[];
    expect(await deps.run(TASK, "key-1")).toBe("run-1");
    expect(asked[0]).toMatchObject({
      asker: ASKER,
      words: TASK.words,
      chatId: null,
      place: null,
      requestKey: "key-1",
      scheduled: { taskId: TASK.id, title: TASK.title, startedBy: "on_arrival" },
    } satisfies Partial<AskInput>);

    // The same due run asked again starts nothing.
    events.current = [{ type: "refused", reason: "duplicate" }] satisfies SocketEvent[];
    expect(await deps.run(TASK, "key-1")).toBeNull();
  });

  it("marks the run as prepared while the person was away when Rahat's clock runs it", async () => {
    admin.current = createMockSupabase({ user: null, responses: {} });
    const deps = realDueDeps({ db: createMockSupabase({ user: null, responses: {} }) as unknown as ServerSupabase, asker: ASKER, deps: {} as never, tools: [] }, "while_away");
    events.current = [{ type: "start", chatId: "chat-1", runId: "run-2" }] satisfies SocketEvent[];
    expect(await deps.run(TASK, "key-2")).toBe("run-2");
    expect(asked[0]).toMatchObject({ scheduled: { taskId: TASK.id, title: TASK.title, startedBy: "while_away" } });
  });

  it("reads whether a task's skill is still in use under the person's sign-in, and hands the run its skill", async () => {
    const SKILL = "eeeeeeee-0000-4000-8000-000000000001";
    const skill = (status: string) =>
      createMockSupabase({
        user: { id: ASKER.userId },
        responses: {
          "rahat_skills.select": { data: { id: SKILL, current_version: 2, status, name: "Friday absences", scope: "personal", side: "staff" }, error: null },
          "rahat_skill_versions.select": { data: { id: "version-2", skill_id: SKILL, n: 2, steps: "List who was absent" }, error: null },
        },
      });
    const service = createMockSupabase({ user: null, responses: {} });
    const person = skill("active");
    expect(await wire(person, service).skillInUse(SKILL)).toBe(true);
    expect(person.callsFor("rahat_skills")).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", SKILL] }));
    expect(await wire(skill("stopped"), service).skillInUse(SKILL)).toBe(false);
    expect(service.calls).toEqual([]);

    const deps = wire(createMockSupabase({ user: { id: ASKER.userId }, responses: {} }), service);
    events.current = [{ type: "start", chatId: "chat-1", runId: "run-3" }] satisfies SocketEvent[];
    expect(await deps.run({ ...TASK, skillId: SKILL }, "key-3")).toBe("run-3");
    expect(asked[0]).toMatchObject({ scheduled: { taskId: TASK.id, skillId: SKILL } });
  });

  it("asks Rahat's server whether a school skill the person can't read is only waiting for its rule in School rules", async () => {
    const SKILL = "eeeeeeee-0000-4000-8000-000000000001";
    const person = createMockSupabase({ user: { id: ASKER.userId }, responses: {} });
    const service = createMockSupabase({ user: null, responses: { "rahat_skills.select": { data: [{ id: SKILL }], error: null } } });
    expect(await wire(person, service).skillWaits(SKILL)).toBe(true);
    expect(person.calls).toEqual([]);
    expect(service.callsFor("rahat_skills").map((c) => [c.method, ...c.args])).toEqual([
      ["select", "id"],
      ["eq", "school_id", ASKER.schoolId],
      ["eq", "scope", "school"],
      ["eq", "status", "active"],
      ["not", "rulebook_id", "is", null],
      ["in", "id", [SKILL]],
    ]);
    expect(await wire(person, createMockSupabase({ user: null, responses: { "rahat_skills.select": { data: [], error: null } } })).skillWaits(SKILL)).toBe(false);
  });

  it("keeps when the task ran last, and the run", async () => {
    const service = createMockSupabase({ user: null, responses: { "rahat_scheduled_tasks.update": { error: null } } });
    const at = new Date("2026-11-06T10:31:00.000Z");
    await wire(createMockSupabase({ user: { id: ASKER.userId }, responses: {} }), service).ran(TASK.id, "run-1", at);
    expect(service.callsFor("rahat_scheduled_tasks").map((c) => [c.method, ...c.args])).toEqual([
      ["update", { last_run_at: at.toISOString(), last_run_id: "run-1" }],
      ["eq", "id", TASK.id],
    ]);
  });
});
